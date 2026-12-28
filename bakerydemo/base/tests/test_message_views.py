from datetime import date

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.test import TestCase
from django.urls import reverse

from bakerydemo.account_security.services import sync_password_change
from bakerydemo.base.models import BilingualNews, MessageTranslation
from bakerydemo.base.tests.test_bilingual_news import NewsFixtureMixin


class MessageManagementViewTests(NewsFixtureMixin, TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(
            "message-ui-admin", "messages-admin@example.com", "ExamplePassword123"
        )
        sync_password_change(self.admin, must_change_password=False)
        self.client.force_login(self.admin)

    def data(self, **values):
        return {
            "title": "中文管理消息",
            "summary": "中文內容摘要",
            "link_type": "none",
            "revision_token": "0:0:0",
            "action": "draft",
            **values,
        }

    def create_url(self, kind="news", language="zh-hant"):
        return reverse("message_management_create", args=[kind, language])

    def test_add_save_and_publish_a_chinese_only_message(self):
        response = self.client.post(self.create_url(), self.data())
        self.assertEqual(response.status_code, 302)
        item = MessageTranslation.objects.get(title="中文管理消息")
        self.assertFalse(item.live)
        self.assertFalse(item.message.translations.filter(language="en").exists())
        response = self.client.post(
            response.url,
            self.data(
                revision_token=f"{item.latest_revision_id}:0:0", action="publish"
            ),
        )
        self.assertEqual(response.status_code, 302)
        item.refresh_from_db()
        self.assertTrue(item.live)

    def test_announcement_tab_keeps_its_own_items(self):
        self.client.post(self.create_url("announcement"), self.data())
        response = self.client.get(
            reverse("message_management_index"), {"kind": "announcement"}
        )
        self.assertContains(response, "中文管理消息")
        response = self.client.get(
            reverse("message_management_index"), {"kind": "news"}
        )
        self.assertNotContains(response, "中文管理消息")

    def test_new_message_uses_current_site_without_accepting_posted_site(self):
        response = self.client.post(
            self.create_url(), self.data(site=str(self.other_site.pk))
        )
        self.assertEqual(response.status_code, 302)
        item = MessageTranslation.objects.get(title="中文管理消息")
        self.assertEqual(item.message.site_id, self.site.pk)

    def test_new_message_keeps_the_site_context_when_switching_languages(self):
        url = self.create_url(language="en") + f"?site={self.other_site.pk}"
        response = self.client.get(url)
        self.assertContains(
            response,
            self.create_url() + f"?site={self.other_site.pk}",
        )
        response = self.client.post(url, self.data())
        self.assertEqual(response.status_code, 302)
        item = MessageTranslation.objects.get(title="中文管理消息")
        self.assertEqual(item.message.site_id, self.other_site.pk)

    def test_editing_preserves_legacy_number_and_site(self):
        self.client.post(self.create_url(), self.data())
        item = MessageTranslation.objects.get(title="中文管理消息")
        item.reference_number = "LEGACY-ARCHIVE-7391"
        item.save_revision().publish()
        item.refresh_from_db()
        response = self.client.post(
            reverse("message_management_edit", args=[item.message_id, "zh-hant"]),
            self.data(
                title="調整後的標題",
                site=str(self.other_site.pk),
                reference_number="UNWANTED-REPLACEMENT",
                revision_token=f"{item.latest_revision_id}:{item.live_revision_id}:1",
                action="publish",
            ),
        )
        self.assertEqual(response.status_code, 302)
        item.refresh_from_db()
        self.assertEqual(item.title, "調整後的標題")
        self.assertEqual(item.reference_number, "LEGACY-ARCHIVE-7391")
        self.assertEqual(item.message.site_id, self.site.pk)
        response = self.client.get(
            reverse("message_management_index"), {"q": "LEGACY-ARCHIVE-7391"}
        )
        self.assertNotContains(response, "調整後的標題")
        response = self.client.get(
            reverse("message_management_index"), {"q": "中文內容摘要"}
        )
        self.assertContains(response, "調整後的標題")
        self.assertNotContains(response, "LEGACY-ARCHIVE-7391")

    def test_english_only_title_opens_the_english_editor(self):
        self.client.post(
            self.create_url(language="en"),
            self.data(title="English-only message", summary="English summary"),
        )
        item = MessageTranslation.objects.get(title="English-only message")
        response = self.client.get(reverse("message_management_index"))
        target = reverse("message_management_edit", args=[item.message_id, "en"])
        self.assertContains(
            response, f'<a href="{target}">English-only message</a>', html=True
        )

    def test_old_management_entry_redirects_to_the_new_manager(self):
        response = self.client.get("/admin/snippets/base/bilingualnews/")
        self.assertRedirects(response, reverse("message_management_index"))

    def test_preview_does_not_save_or_publish(self):
        before = BilingualNews.objects.count()
        response = self.client.post(
            self.create_url(), self.data(action="preview", title="預覽專用消息")
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "預覽專用消息")
        self.assertEqual(BilingualNews.objects.count(), before)

    def test_summary_over_limit_is_rejected_before_creation(self):
        before = BilingualNews.objects.count()
        response = self.client.post(
            self.create_url(), self.data(summary="中" * 1001, action="publish")
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(BilingualNews.objects.count(), before)
        self.assertContains(response, "1000")

    def preview_item(self, title, *, kind="news", language="zh-hant", site=None):
        item = MessageTranslation(
            message=self.make_news(kind=kind, site=site or self.site),
            language=language,
            title=title,
            summary="預覽測試摘要",
            date=date(2026, 12, 1),
        )
        item.save()
        item.save_revision().publish()
        item.refresh_from_db()
        return item

    def test_preview_replaces_current_publication_and_excludes_other_drafts(self):
        current = self.preview_item("原本發布標題")
        current.title = "這筆正在預覽的草稿"
        current.save_revision()
        another = self.preview_item("同類別已發布內容")
        another.title = "其他消息未發布修改"
        another.save_revision()
        self.preview_item("其他類別", kind="announcement")
        self.preview_item("其他語系", language="en")
        self.preview_item("其他網站", site=self.other_site)
        revisions = current.revisions.count()
        response = self.client.get(
            reverse("message_management_edit", args=[current.message_id, "zh-hant"]),
            {"preview": "1"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "這筆正在預覽的草稿")
        self.assertContains(response, "同類別已發布內容")
        for title in (
            "原本發布標題",
            "其他消息未發布修改",
            "其他類別",
            "其他語系",
            "其他網站",
        ):
            self.assertNotContains(response, title)
        self.assertEqual(len(response.context["preview_items"]), 2)
        self.assertEqual(
            sum(item["is_current"] for item in response.context["preview_items"]), 1
        )
        current.refresh_from_db()
        self.assertEqual(current.title, "原本發布標題")
        self.assertEqual(current.revisions.count(), revisions)
        self.assertIn("private", response.headers["Cache-Control"])
        self.assertIn("no-store", response.headers["Cache-Control"])

    def test_new_english_preview_keeps_full_summary_and_frontend_order(self):
        self.preview_item("Later published English item", language="en")
        summary = "<script>alert(1)</script>\n" + "中" * 950
        count = MessageTranslation.objects.count()
        response = self.client.post(
            self.create_url(language="en"),
            self.data(
                action="preview",
                title="English draft",
                summary=summary,
                date="2026-01-01",
            ),
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Latest News")
        self.assertContains(response, "&lt;script&gt;alert(1)&lt;/script&gt;")
        self.assertNotContains(response, "<script>alert(1)</script>")
        self.assertEqual(
            [item["title"] for item in response.context["preview_items"]],
            ["Later published English item", "English draft"],
        )
        self.assertEqual(response.context["preview_items"][-1]["summary"], summary)
        self.assertEqual(MessageTranslation.objects.count(), count)

    def test_view_only_user_sees_data_but_cannot_mutate(self):
        self.client.post(self.create_url(), self.data())
        item = MessageTranslation.objects.get(title="中文管理消息")
        viewer = get_user_model().objects.create_user(
            "message-viewer", "message-viewer@example.com", "ExamplePassword123"
        )
        sync_password_change(viewer, must_change_password=False)
        viewer.user_permissions.add(
            *Permission.objects.filter(
                codename__in=["view_bilingualnews", "access_admin"]
            )
        )
        self.client.force_login(viewer)
        url = reverse("message_management_edit", args=[item.message_id, "zh-hant"])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "中文管理消息")
        self.assertContains(response, "查看最新消息")
        self.assertContains(response, f'href="{url}?preview=1"')
        self.assertNotContains(response, 'value="publish"')
        before_revision = item.latest_revision_id
        preview = self.client.get(url, {"preview": "1"})
        self.assertContains(preview, "樣式預覽")
        self.assertContains(preview, "中文管理消息")
        self.assertNotContains(preview, "data-message-editor")
        item.refresh_from_db()
        self.assertEqual(item.latest_revision_id, before_revision)
        self.assertFalse(item.live)
        self.assertEqual(self.client.head(url, {"preview": "1"}).status_code, 200)
        for action in ("draft", "publish", "unpublish", "preview"):
            response = self.client.post(url, self.data(action=action))
            self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.get(self.create_url()).status_code, 403)
        viewer.user_permissions.remove(
            Permission.objects.get(
                content_type__app_label="base", codename="view_bilingualnews"
            )
        )
        self.assertEqual(self.client.get(url, {"preview": "1"}).status_code, 403)

    def test_stale_editor_does_not_overwrite_a_newer_revision(self):
        self.client.post(self.create_url(), self.data())
        item = MessageTranslation.objects.get(title="中文管理消息")
        stale = f"{item.latest_revision_id}:0:0"
        item.title = "另一位編輯的新草稿"
        item.save_revision()
        response = self.client.post(
            reverse("message_management_edit", args=[item.message_id, "zh-hant"]),
            self.data(revision_token=stale),
        )
        self.assertEqual(response.status_code, 409)
        item.refresh_from_db()
        self.assertEqual(
            item.get_latest_revision_as_object().title, "另一位編輯的新草稿"
        )
