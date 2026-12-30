from io import BytesIO
from tempfile import TemporaryDirectory

from django.core.cache import cache
from django.core.files.images import ImageFile
from django.test import TestCase, override_settings
from PIL import Image as PILImage
from wagtail.images import get_image_model
from wagtail.models import Page, Site

from bakerydemo.base.blocks import CaptionedImageBlock
from bakerydemo.base.models import StandardPage


class ContentImageTests(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.media = TemporaryDirectory()
        cls.addClassCleanup(cls.media.cleanup)
        cls.settings_override = override_settings(MEDIA_ROOT=cls.media.name)
        cls.settings_override.enable()
        cls.addClassCleanup(cls.settings_override.disable)

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def make_image(self, size, name="diagram.png"):
        pixels = PILImage.new("RGB", size, "white")
        width, height = size
        pixels.putpixel((0, 0), (255, 0, 0))
        pixels.putpixel((width - 1, 0), (0, 255, 0))
        pixels.putpixel((0, height - 1), (0, 0, 255))
        pixels.putpixel((width - 1, height - 1), (255, 0, 255))
        buffer = BytesIO()
        pixels.save(buffer, "PNG")
        return get_image_model().objects.create(
            title="完整制度流程圖",
            file=ImageFile(BytesIO(buffer.getvalue()), name=name),
        )

    def test_standard_page_api_keeps_all_diagram_edges_and_source_resolution(self):
        image = self.make_image((1752, 897))
        original_name = image.file.name
        page = Page.get_first_root_node().add_child(
            instance=StandardPage(
                title="驗證制度說明",
                slug="certification-scheme",
                body=[
                    ("image_block", {"image": image, "caption": "", "attribution": ""})
                ],
            )
        )
        page.save_revision().publish()
        Site.objects.all().delete()
        Site.objects.create(hostname="testserver", root_page=page, is_default_site=True)

        response = self.client.get(f"/api/v2/pages/{page.pk}/", {"fields": "body"})

        self.assertEqual(response.status_code, 200)
        image_data = response.json()["body"][0]["value"]["image"]
        rendition_data = image_data["meta"]["rendition"]
        self.assertEqual(
            (rendition_data["width"], rendition_data["height"]), (1752, 897)
        )
        rendition = image.renditions.get(
            width=rendition_data["width"], height=rendition_data["height"]
        )
        with rendition.file.open("rb") as file, PILImage.open(file) as pixels:
            self.assertEqual(pixels.getpixel((0, 0)), (255, 0, 0))
            self.assertEqual(pixels.getpixel((1751, 0)), (0, 255, 0))
            self.assertEqual(pixels.getpixel((0, 896)), (0, 0, 255))
            self.assertEqual(pixels.getpixel((1751, 896)), (255, 0, 255))
        image.refresh_from_db()
        self.assertEqual((image.width, image.height), (1752, 897))
        self.assertEqual(image.file.name, original_name)

    def test_api_scales_landscape_and_portrait_images_without_enlarging_small_images(
        self,
    ):
        block = CaptionedImageBlock()
        for index, (size, expected) in enumerate(
            [
                ((3840, 1920), (1920, 960)),
                ((1200, 3000), (768, 1920)),
                ((320, 240), (320, 240)),
            ]
        ):
            with self.subTest(size=size):
                image = self.make_image(size, f"diagram-{index}.png")
                value = block.normalize(
                    {"image": image, "caption": "", "attribution": ""}
                )

                rendition = block.get_api_representation(value)["image"]["meta"][
                    "rendition"
                ]

                self.assertEqual((rendition["width"], rendition["height"]), expected)

    def test_django_picture_sources_preserve_portrait_image_proportions(self):
        image = self.make_image((1200, 1800))
        block = CaptionedImageBlock()
        value = block.normalize(
            {"image": image, "caption": "流程圖", "attribution": ""}
        )

        block.render(value)

        renditions = list(image.renditions.all())
        self.assertTrue(renditions)
        for rendition in renditions:
            with self.subTest(filter=rendition.filter_spec):
                self.assertLessEqual(
                    abs(rendition.width * 1800 - rendition.height * 1200), 1800
                )
