from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from wagtail.documents import get_document_model
from wagtail.models import Revision

from bakerydemo.account_security.services import sync_password_change
from bakerydemo.base.models import BilingualNews, MessageTranslation
from bakerydemo.base.tests.test_bilingual_news import NewsFixtureMixin


class MessageDeleteTests(NewsFixtureMixin, TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_superuser(
            "delete-admin", "delete-admin@example.invalid", "ExamplePassword123"
        )
        sync_password_change(self.admin, must_change_password=False)
        self.client.force_login(self.admin)
        self.news_settings.message_management_enabled = True
        self.news_settings.save()

    def item(self, *, kind="news", language="zh-hant", message=None, live=False):
        item = MessageTranslation.objects.create(
            message=message or self.make_news(kind=kind),
            language=language,
            title=f"{kind}-{language}標題",
            summary="內容摘要",
        )
        revision = item.save_revision()
        if live:
            revision.publish()
        item.refresh_from_db()
        return item

    def url(self, item):
        return f"/admin/messages/{item.message_id}/delete/"

    def confirmation(self, item, client=None):
        response = (client or self.client).get(self.url(item))
        self.assertEqual(response.status_code, 200)
        return response

    def confirm(self, item, **values):
        response = self.confirmation(item)
        return self.client.post(
            self.url(item),
            {
                "confirm": "yes",
                "deletion_token": response.context["deletion_token"],
                **values,
            },
        )

    def grant(self, *actions):
        user = get_user_model().objects.create_user(
            f"delete-user-{get_user_model().objects.count()}",
            password="ExamplePassword123",
        )
        sync_password_change(user, must_change_password=False)
        user.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="wagtailadmin", codename="access_admin"
            ),
            *Permission.objects.filter(
                content_type__app_label="base",
                codename__in=[f"{action}_bilingualnews" for action in actions],
            ),
        )
        self.client.force_login(user)
        return user

    def public(self, language, kind):
        response = self.client.get("/api/v2/news/", {"locale": language, "kind": kind})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_both_tabs_offer_delete_beside_edit(self):
        for kind in ("news", "announcement"):
            with self.subTest(kind=kind):
                item = self.item(kind=kind)
                response = self.client.get(
                    reverse("message_management_index"), {"kind": kind}
                )
                self.assertContains(response, self.url(item))
                self.assertContains(response, "刪除")
                self.assertContains(
                    response,
                    reverse(
                        "message_management_edit", args=[item.message_id, item.language]
                    ),
                )

    def test_confirmation_lists_both_languages_and_states_without_changing_data(self):
        for kind, label in (("news", "最新消息"), ("announcement", "公告資訊")):
            with self.subTest(kind=kind):
                item = self.item(kind=kind)
                other = self.item(language="en", message=item.message, live=True)
                before = item.serializable_data(), other.serializable_data()
                response = self.confirmation(item)
                self.assertContains(response, f"確認刪除{label}")
                self.assertContains(response, item.title)
                self.assertContains(response, other.title)
                self.assertContains(response, "已發布")
                self.assertContains(response, "草稿")
                self.assertContains(response, 'name="csrfmiddlewaretoken"')
                self.assertEqual(self.client.head(self.url(item)).status_code, 200)
                item.refresh_from_db()
                other.refresh_from_db()
                self.assertEqual(
                    (item.serializable_data(), other.serializable_data()), before
                )

    def test_confirmed_deletion_removes_the_whole_draft_message_or_announcement(self):
        for kind in ("news", "announcement"):
            with self.subTest(kind=kind):
                item = self.item(kind=kind)
                other = self.item(language="en", message=item.message)
                revisions = list(item.revisions.values_list("pk", flat=True)) + list(
                    other.revisions.values_list("pk", flat=True)
                )
                response = self.confirm(item)
                self.assertEqual(response.status_code, 302)
                self.assertIn(f"kind={kind}", response.url)
                self.assertIn(f"site={self.site.pk}", response.url)
                self.assertFalse(
                    BilingualNews.objects.filter(pk=item.message_id).exists()
                )
                self.assertFalse(
                    MessageTranslation.objects.filter(
                        pk__in=[item.pk, other.pk]
                    ).exists()
                )
                self.assertFalse(Revision.objects.filter(pk__in=revisions).exists())
                self.assertNotContains(self.client.get(response.url), item.title)

    def test_published_message_deletion_removes_both_public_editions(self):
        for kind in ("news", "announcement"):
            with self.subTest(kind=kind):
                item = self.item(kind=kind, live=True)
                other = self.item(language="en", message=item.message, live=True)
                item.title = "另有未發布修改"
                item.save_revision()
                self.assertEqual(self.public("zh-hant", kind)["total_count"], 1)
                self.assertEqual(self.public("en", kind)["total_count"], 1)
                response = self.confirm(item)
                self.assertEqual(response.status_code, 302)
                self.assertEqual(self.public("zh-hant", kind)["items"], [])
                self.assertEqual(self.public("en", kind)["items"], [])
                self.assertFalse(
                    MessageTranslation.objects.filter(pk=other.pk).exists()
                )

    def test_deleting_one_row_preserves_other_rows_and_the_other_tab(self):
        target = self.item(live=True)
        same_tab = self.item(live=True)
        announcement = self.item(kind="announcement", live=True)
        before = same_tab.serializable_data(), announcement.serializable_data()
        self.assertEqual(self.confirm(target).status_code, 302)
        same_tab.refresh_from_db()
        announcement.refresh_from_db()
        self.assertEqual(
            (same_tab.serializable_data(), announcement.serializable_data()), before
        )
        self.assertEqual(
            [entry["id"] for entry in self.public("zh-hant", "news")["items"]],
            [same_tab.pk],
        )
        self.assertEqual(
            [entry["id"] for entry in self.public("zh-hant", "announcement")["items"]],
            [announcement.pk],
        )

    def test_an_english_only_record_can_be_deleted(self):
        item = self.item(language="en")
        response = self.confirmation(item)
        self.assertContains(response, "尚未建立")
        self.assertContains(response, item.title)
        self.assertEqual(self.confirm(item).status_code, 302)
        self.assertFalse(BilingualNews.objects.filter(pk=item.message_id).exists())

    def test_view_add_change_and_publish_permissions_do_not_grant_deletion(self):
        item = self.item()
        for permission in ("view", "add", "change", "publish"):
            with self.subTest(permission=permission):
                self.grant(permission)
                self.assertNotContains(
                    self.client.get(reverse("message_management_index")), self.url(item)
                )
                self.assertEqual(self.client.get(self.url(item)).status_code, 403)
                self.assertEqual(
                    self.client.post(self.url(item), {"confirm": "yes"}).status_code,
                    403,
                )
        self.assertTrue(BilingualNews.objects.filter(pk=item.message_id).exists())

    def test_delete_permission_alone_allows_the_list_and_confirmed_deletion(self):
        item = self.item(live=True)
        self.grant("delete")
        self.assertContains(
            self.client.get(reverse("message_management_index")), self.url(item)
        )
        self.assertEqual(self.confirm(item).status_code, 302)

    def test_missing_confirmation_does_not_delete_anything(self):
        item = self.item()
        page = self.confirmation(item)
        response = self.client.post(
            self.url(item), {"deletion_token": page.context["deletion_token"]}
        )
        self.assertEqual(response.status_code, 400)
        self.assertTrue(BilingualNews.objects.filter(pk=item.message_id).exists())

    def test_new_drafts_in_either_language_invalidate_an_open_confirmation(self):
        for language in ("zh-hant", "en"):
            with self.subTest(language=language):
                item = self.item()
                other = self.item(language="en", message=item.message)
                token = self.confirmation(item).context["deletion_token"]
                changed = item if language == "zh-hant" else other
                changed.title = "另一位編輯剛儲存的內容"
                revision = changed.save_revision()
                response = self.client.post(
                    self.url(item), {"confirm": "yes", "deletion_token": token}
                )
                self.assertEqual(response.status_code, 409)
                changed.refresh_from_db()
                self.assertEqual(changed.latest_revision_id, revision.pk)
                self.assertTrue(
                    BilingualNews.objects.filter(pk=item.message_id).exists()
                )

    def test_adding_the_other_language_invalidates_an_open_confirmation(self):
        item = self.item()
        token = self.confirmation(item).context["deletion_token"]
        self.item(language="en", message=item.message)
        response = self.client.post(
            self.url(item), {"confirm": "yes", "deletion_token": token}
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(item.message.translations.count(), 2)

    def test_a_confirmation_for_another_message_cannot_delete_this_one(self):
        item = self.item()
        other = self.item()
        token = self.confirmation(other).context["deletion_token"]
        response = self.client.post(
            self.url(item), {"confirm": "yes", "deletion_token": token}
        )
        self.assertEqual(response.status_code, 409)
        self.assertTrue(BilingualNews.objects.filter(pk=item.message_id).exists())

    def test_csrf_is_required_and_valid_csrf_confirmation_succeeds(self):
        item = self.item()
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.admin)
        page = self.confirmation(item, client)
        data = {"confirm": "yes", "deletion_token": page.context["deletion_token"]}
        self.assertEqual(client.post(self.url(item), data).status_code, 403)
        data["csrfmiddlewaretoken"] = str(page.context["csrf_token"])
        self.assertEqual(client.post(self.url(item), data).status_code, 302)

    def test_deleted_message_or_non_form_http_method_does_not_mutate_other_records(
        self,
    ):
        item = self.item()
        self.assertEqual(self.client.delete(self.url(item)).status_code, 405)
        self.assertEqual(
            self.client.get("/admin/messages/999999/delete/").status_code, 404
        )
        self.assertTrue(BilingualNews.objects.filter(pk=item.message_id).exists())

    def test_linked_documents_are_retained_when_a_message_is_deleted(self):
        with TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            document = get_document_model().objects.create(
                title="保留文件", file=SimpleUploadedFile("retained.pdf", b"%PDF-1.4\n")
            )
            item = self.item()
            item.document = document
            item.link_type = "document"
            item.save_revision().publish()
            self.assertEqual(self.confirm(item).status_code, 302)
            self.assertTrue(
                get_document_model().objects.filter(pk=document.pk).exists()
            )
            self.assertTrue(document.file.storage.exists(document.file.name))

    def test_old_draft_actions_are_not_available_in_the_editor_or_routes(self):
        item = self.item(live=True)
        item.title = "尚未發布的修改"
        item.save_revision()
        edit = reverse("message_management_edit", args=[item.message_id, item.language])
        response = self.client.get(edit)
        self.assertNotContains(response, "delete-draft/")
        self.assertNotContains(response, "discard-draft/")
        self.assertEqual(self.client.get(edit + "delete-draft/").status_code, 404)
        self.assertEqual(self.client.get(edit + "discard-draft/").status_code, 404)
