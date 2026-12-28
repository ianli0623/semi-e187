from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import SimpleTestCase, TestCase
from django.urls import NoReverseMatch, reverse

from bakerydemo.account_security.services import sync_password_change
from bakerydemo.base.tests.test_bilingual_news import NewsFixtureMixin


class MessageManagementRouteTests(SimpleTestCase):
    def test_management_entry_is_registered(self):
        try:
            destination = reverse("message_management_index")
        except NoReverseMatch:
            destination = None
        self.assertIsNotNone(destination, "後台需要可進入的消息與公告管理入口")


class MessageManagementTests(NewsFixtureMixin, TestCase):
    def setUp(self):
        self.translation_model = apps.all_models["base"].get("messagetranslation")
        self.assertIsNotNone(
            self.translation_model, "消息需要各語系獨立的草稿與發布資料"
        )
        self.message = self.make_news(title_en="", external_url_en="")

    def translation(self, language="zh-hant", **values):
        return self.translation_model.objects.create(
            message=self.message,
            language=language,
            title=values.pop(
                "title", "中文版消息" if language == "zh-hant" else "English message"
            ),
            summary=values.pop("summary", "內容摘要"),
            **values,
        )

    def test_chinese_publishes_without_an_english_translation(self):
        zh = self.translation()
        zh.save_revision().publish()
        zh.refresh_from_db()
        self.assertTrue(zh.live)
        self.assertFalse(
            self.translation_model.objects.filter(
                message=self.message, language="en"
            ).exists()
        )

    def test_draft_edits_do_not_change_the_published_chinese(self):
        zh = self.translation()
        zh.save_revision().publish()
        zh.refresh_from_db()
        zh.title = "尚未發布的中文修改"
        zh.save_revision()
        zh.refresh_from_db()
        self.assertEqual(zh.title, "中文版消息")
        self.assertEqual(zh.get_latest_revision_as_object().title, "尚未發布的中文修改")

    def test_publishing_english_does_not_publish_the_chinese_draft(self):
        zh = self.translation()
        zh.save_revision().publish()
        zh.refresh_from_db()
        zh.title = "尚未發布的中文修改"
        zh.save_revision()
        en = self.translation("en")
        en.save_revision().publish()
        zh.refresh_from_db()
        en.refresh_from_db()
        self.assertTrue(en.live)
        self.assertEqual(zh.title, "中文版消息")
        self.assertTrue(zh.has_unpublished_changes)

    def test_unpublishing_english_keeps_chinese_live(self):
        zh = self.translation()
        en = self.translation("en")
        for item in (zh, en):
            item.save_revision().publish()
            item.refresh_from_db()
        en.unpublish()
        zh.refresh_from_db()
        en.refresh_from_db()
        self.assertTrue(zh.live)
        self.assertFalse(en.live)

    def test_summary_accepts_1000_chinese_characters_but_rejects_1001(self):
        zh = self.translation(summary="中" * 1000)
        zh.save_revision().publish()
        zh.summary += "文"
        with self.assertRaises(ValidationError):
            zh.save_revision()

    def test_only_the_selected_language_must_be_complete_for_publication(self):
        zh = self.translation(summary="")
        revision = zh.save_revision()
        with self.assertRaises(ValidationError):
            revision.publish()
        zh.refresh_from_db()
        self.assertFalse(zh.live)

    def test_dangerous_external_links_are_rejected(self):
        zh = self.translation(link_type="external", external_url="javascript:alert(1)")
        with self.assertRaises(ValidationError):
            zh.save_revision()

    def test_cross_site_internal_page_is_not_publishable(self):
        zh = self.translation(link_type="internal", internal_page=self.other_home)
        revision = zh.save_revision()
        with self.assertRaises(ValidationError):
            revision.publish()

    def test_editor_without_publish_permission_cannot_publish_or_unpublish(self):
        user = get_user_model().objects.create_user(
            username="message-editor", email="editor@example.com"
        )
        user.user_permissions.add(
            Permission.objects.get(codename="change_bilingualnews")
        )
        zh = self.translation()
        revision = zh.save_revision()
        with self.assertRaises(PermissionDenied):
            revision.publish(user=user)
        revision.publish()
        zh.refresh_from_db()
        with self.assertRaises(PermissionDenied):
            zh.unpublish(user=user)


class MessageManagementEntryTests(NewsFixtureMixin, TestCase):
    def test_administrator_can_open_the_two_tab_management_page(self):
        user = get_user_model().objects.create_superuser(
            username="message-admin",
            email="admin-messages@example.com",
            password="ExamplePassword123",
        )
        sync_password_change(user, must_change_password=False)
        self.client.force_login(user)
        response = self.client.get("/admin/messages/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "消息與公告管理")
        self.assertContains(response, "最新消息")
        self.assertContains(response, "公告資訊")
