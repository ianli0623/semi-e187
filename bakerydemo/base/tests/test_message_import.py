import json
from io import StringIO

from django.apps import apps
from django.core.management import call_command
from django.test import TestCase

from bakerydemo.base.tests.test_bilingual_news import NewsFixtureMixin
from bakerydemo.base.tests.test_news_api import legacy_block, legacy_card


class ManagedMessageImportTests(NewsFixtureMixin, TestCase):
    def import_messages(self):
        call_command(
            "import_message_management",
            site_id=self.site.pk,
            apply=True,
            stdout=StringIO(),
        )

    def published_home(self):
        return self.client.get(f"/api/v2/pages/{self.home.pk}/", {"fields": "*"}).json()

    def test_disabled_site_keeps_the_original_home_source(self):
        self.assertIsNone(self.published_home().get("managed_messages"))

    def test_import_preserves_duplicates_dates_summaries_and_separate_kinds(self):
        card = {
            **legacy_card("【官方文件】發布消息", number="NEWS-001"),
            "date": "2026-12-03",
            "summary": "中文摘要",
        }
        self.home.body = legacy_block([card, card.copy()]) + [
            (
                "card_grid",
                {
                    "heading": "公告資訊",
                    "introduction": "公告說明",
                    "display_mode": "news_list",
                    "cards": [
                        {
                            **legacy_card("無日期公告", number="A-001"),
                            "date": None,
                            "summary": "公告摘要",
                        }
                    ],
                },
            )
        ]
        self.home.save_revision().publish()
        self.home.refresh_from_db()
        before = json.dumps(self.home.body.get_prep_value(), sort_keys=True)
        self.import_messages()
        self.home.refresh_from_db()
        self.assertEqual(
            json.dumps(self.home.body.get_prep_value(), sort_keys=True), before
        )
        sections = self.published_home()["managed_messages"]
        self.assertEqual([len(s["items"]) for s in sections], [2, 1])
        self.assertEqual(sections[0]["items"][0]["title"], "【官方文件】發布消息")
        self.assertEqual(sections[0]["items"][0]["summary"], "中文摘要")
        self.assertEqual(sections[0]["items"][0]["date"], "2026-12-03")
        self.assertEqual(sections[1]["items"][0]["date"], "")
        self.assertEqual(
            sections[1]["items"][0]["link"]["href"], "https://example.com/old"
        )
        self.assertEqual(sections[1]["introduction"], "公告說明")
        retired_cards = [
            b["value"]["cards"]
            for b in self.published_home()["body"]
            if b["type"] == "card_grid"
            and b["value"].get("display_mode") == "news_list"
        ]
        self.assertTrue(
            all(not cards for cards in retired_cards),
            "公開 API 不得繼續暴露退役卡片資料",
        )

    def test_reimport_does_not_overwrite_later_management_edits(self):
        self.home.body = legacy_block([legacy_card()])
        self.home.save_revision().publish()
        self.import_messages()
        model = apps.get_model("base", "MessageTranslation")
        item = model.objects.get(language="zh-hant")
        item.title = "管理介面修改後的標題"
        item.save_revision().publish()
        self.import_messages()
        self.assertEqual(model.objects.filter(language="zh-hant").count(), 1)
        self.assertEqual(
            self.published_home()["managed_messages"][0]["items"][0]["title"],
            "管理介面修改後的標題",
        )

    def test_only_published_home_cards_become_live_and_existing_drafts_are_retained(
        self,
    ):
        self.home.body = legacy_block([legacy_card("公開消息")])
        self.home.save_revision().publish()
        self.home.body = legacy_block([legacy_card("未發布修改")])
        self.home.save_revision()
        self.import_messages()
        items = self.published_home()["managed_messages"][0]["items"]
        self.assertEqual([item["title"] for item in items], ["公開消息"])
        self.home.refresh_from_db()
        self.assertEqual(
            self.home.get_latest_revision_as_object()
            .body[0]
            .value["cards"][0]["title"],
            "未發布修改",
        )

        editions = apps.get_model("base", "MessageTranslation").objects.filter(
            language="zh-hant"
        )
        self.assertIn(
            "未發布修改",
            [item.get_latest_revision_as_object().title for item in editions],
        )

    def test_preflight_does_not_create_content_or_enable_management(self):
        before = apps.get_model("base", "BilingualNews").objects.count()
        call_command(
            "import_message_management", site_id=self.site.pk, stdout=StringIO()
        )
        self.news_settings.refresh_from_db()
        self.assertFalse(self.news_settings.message_management_enabled)
        self.assertEqual(
            apps.get_model("base", "BilingualNews").objects.count(), before
        )

    def test_unique_translated_destinations_are_paired_without_losing_titles(self):
        self.home.body = legacy_block(
            [{**legacy_card("中文消息"), "date": "2026-12-03"}]
        )
        self.en_home.body = legacy_block(
            [{**legacy_card("English message"), "date": "2026-12-03"}]
        )
        for home in (self.home, self.en_home):
            home.save_revision().publish()
        self.import_messages()
        editions = apps.get_model("base", "MessageTranslation").objects.all()
        self.assertEqual(editions.count(), 2)
        self.assertEqual(len(set(editions.values_list("message_id", flat=True))), 1)
        self.assertEqual(
            set(editions.values_list("title", flat=True)),
            {"中文消息", "English message"},
        )

    def test_old_bilingual_records_are_preserved_with_independent_languages(self):
        old = self.make_news()
        old.save_revision().publish()
        old.refresh_from_db()
        old.title_en = "Unpublished English edit"
        old.save_revision()
        self.news_settings.unified_news_enabled = True
        self.news_settings.save()
        self.import_messages()
        model = apps.get_model("base", "MessageTranslation")
        zh = model.objects.get(message=old, language="zh-hant")
        en = model.objects.get(message=old, language="en")
        self.assertTrue(zh.live)
        self.assertTrue(en.live)
        self.assertEqual(en.title, "Semiconductor news")
        self.assertEqual(
            en.get_latest_revision_as_object().title, "Unpublished English edit"
        )

    def test_draft_translations_and_other_site_messages_are_not_public(self):
        self.import_messages()
        model = apps.get_model("base", "MessageTranslation")
        message = self.make_news()
        zh = model.objects.create(
            message=message, language="zh-hant", title="中文公開", summary="中文摘要"
        )
        zh.save_revision().publish()
        en = model.objects.create(
            message=message,
            language="en",
            title="English draft",
            summary="Draft summary",
        )
        en.save_revision()
        outside = model.objects.create(
            message=self.make_news(site=self.other_site),
            language="zh-hant",
            title="其他網站內容",
            summary="摘要",
        )
        outside.save_revision().publish()
        self.assertEqual(
            [
                item["title"]
                for item in self.published_home()["managed_messages"][0]["items"]
            ],
            ["中文公開"],
        )
        english = self.client.get(
            f"/api/v2/pages/{self.en_home.pk}/", {"fields": "*"}
        ).json()
        self.assertEqual(english["managed_messages"][0]["items"], [])
        self.assertEqual(
            self.client.get("/api/v2/news/", {"locale": "en"}).json()["items"], []
        )
