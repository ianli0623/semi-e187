from tempfile import TemporaryDirectory

from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from wagtail.blocks import StructBlockValidationError
from wagtail.documents import get_document_model
from wagtail.documents.blocks import DocumentChooserBlock
from wagtail.models import Site

from bakerydemo.base.blocks import (
    ContentLinkBlock,
    DocumentRowBlock,
    DocumentTableBlock,
)
from bakerydemo.base.models import StandardPage


class DocumentRowFileTests(TestCase):
    @classmethod
    def setUpClass(cls):
        media = TemporaryDirectory()
        cls.addClassCleanup(media.cleanup)
        cls.enterClassContext(override_settings(MEDIA_ROOT=media.name))
        super().setUpClass()

    @classmethod
    def setUpTestData(cls):
        cls.document = get_document_model().objects.create(
            title="制度規範 PDF",
            file=ContentFile(
                b"%PDF-1.4\\nDocument chooser test\\n%%EOF", name="standard.pdf"
            ),
        )
        cls.site = Site.objects.get(is_default_site=True)
        # Other test classes replace site roots inside rolled-back transactions.
        # Wagtail's shared path cache must reflect this class's actual site.
        Site.clear_site_root_paths_cache()
        cls.page = cls.site.root_page.add_child(
            instance=StandardPage(
                title="文件選擇測試",
                slug="document-chooser-test",
                locale=cls.site.root_page.locale,
            )
        )
        cls.page.save_revision().publish()

    def link_block(self):
        return DocumentRowBlock().child_blocks["link"]

    def file_value(self, **overrides):
        return self.link_block().to_python(
            {"label": "查看文件", "document": self.document.pk, **overrides}
        )

    def test_only_document_rows_offer_a_document_chooser(self):
        block = self.link_block()
        self.assertIsInstance(block.child_blocks["document"], DocumentChooserBlock)
        self.assertEqual(list(block.child_blocks)[:2], ["label", "document"])
        self.assertNotIn("document", ContentLinkBlock().child_blocks)

    def test_selected_document_uses_the_protected_document_serve_url(self):
        block = self.link_block()
        value = block.clean(self.file_value())
        self.assertEqual(
            block.get_api_representation(value),
            {
                "label": "查看文件",
                "kind": "document",
                "href": self.document.url,
                "new_tab": True,
            },
        )
        response = self.client.get(self.document.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        response.close()

    def test_document_requires_link_text(self):
        with self.assertRaises(StructBlockValidationError) as raised:
            self.link_block().clean(self.file_value(label=""))
        self.assertIn("label", raised.exception.block_errors)

    def test_document_cannot_be_combined_with_another_destination(self):
        for other in [
            {"internal_page": self.page.pk},
            {"external_url": "https://example.com/standard.pdf"},
        ]:
            with self.subTest(other=other):
                with self.assertRaises(StructBlockValidationError) as raised:
                    self.link_block().clean(self.file_value(**other))
                self.assertIn("document", raised.exception.block_errors)
                for name in other:
                    self.assertIn(name, raised.exception.block_errors)

    def test_existing_links_are_preserved_without_document_ids_becoming_page_ids(self):
        block = self.link_block()
        for source, expected in [
            ({}, None),
            (
                {"label": "已公告"},
                {"label": "已公告", "kind": "disabled", "href": None, "new_tab": False},
            ),
            (
                {
                    "label": "舊頁面",
                    "internal_page": self.page.pk,
                    "fragment": "documents-table",
                },
                {
                    "label": "舊頁面",
                    "kind": "internal",
                    "href": self.page.url + "#documents-table",
                    "new_tab": False,
                },
            ),
            (
                {"label": "舊網址", "external_url": "https://example.com/standard.pdf"},
                {
                    "label": "舊網址",
                    "kind": "external",
                    "href": "https://example.com/standard.pdf",
                    "new_tab": True,
                },
            ),
        ]:
            with self.subTest(source=source):
                self.assertEqual(
                    block.get_api_representation(block.clean(block.to_python(source))),
                    expected,
                )

    def test_deleted_document_does_not_produce_a_broken_link(self):
        document_id = self.document.pk
        self.document.delete()
        block = self.link_block()
        value = block.to_python({"label": "查看文件", "document": document_id})
        self.assertEqual(block.get_api_representation(value)["kind"], "disabled")

    def test_document_table_api_and_fallback_keep_status_summary_and_file_separate(
        self,
    ):
        raw = {
            "heading": "制度規範文件",
            "caption": "文件清單",
            "anchor_id": "documents-table",
            "rows": [
                {
                    "number": "02",
                    "title": "測試查核規範",
                    "summary": "測試方法、查核項目、判定原則",
                    "status": "已公告",
                    "link": {"label": "查看文件", "document": self.document.pk},
                }
            ],
        }
        self.page.body = [("document_table", DocumentTableBlock().to_python(raw))]
        self.page.save_revision().publish()
        response = self.client.get(f"/api/v2/pages/{self.page.pk}/", {"fields": "body"})
        self.assertEqual(response.status_code, 200)
        row = response.json()["body"][0]["value"]["rows"][0]
        self.assertEqual(row["status"], "已公告")
        self.assertEqual(row["summary"], raw["rows"][0]["summary"])
        self.assertEqual(row["link"]["kind"], "document")
        self.assertEqual(row["link"]["href"], self.document.url)
        block = DocumentTableBlock()
        html = block.render(block.to_python(raw))
        self.assertIn("規範重點", html)
        self.assertIn("已公告", html)
        self.assertIn(f'href="{self.document.url}"', html)
        self.assertIn('target="_blank"', html)
