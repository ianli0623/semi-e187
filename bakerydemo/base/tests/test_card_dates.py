import copy
import json
from datetime import date

from django.core.serializers.json import DjangoJSONEncoder
from django.test import SimpleTestCase
from wagtail.admin.widgets import AdminDateInput

from bakerydemo.base.blocks import CardBlock, CardGridBlock


class CardDateTests(SimpleTestCase):
    def card(self, **changes):
        return {
            "number": "NEWS-001",
            "title": "公告標題",
            "summary": "公告摘要",
            **changes,
        }

    def test_date_uses_an_optional_calendar_and_number_is_optional(self):
        fields = CardBlock().child_blocks
        self.assertEqual(fields["number"].label, "編號")
        self.assertFalse(fields["number"].required)
        self.assertFalse(fields["date"].required)
        self.assertIsInstance(fields["date"].field.widget, AdminDateInput)

    def test_legacy_dates_are_split_for_single_and_bulk_reads_without_mutating_input(
        self,
    ):
        block = CardBlock()
        for old_number in ("2026-03-23", "2026/03/23", "20260323"):
            with self.subTest(old_number=old_number):
                raw = self.card(number=old_number)
                before = copy.deepcopy(raw)
                single = block.to_python(raw)
                bulk = block.bulk_to_python([raw])[0]
                normalized = block.normalize(raw)
                for value in (single, bulk, normalized):
                    self.assertEqual(value["date"], date(2026, 3, 23))
                    self.assertEqual(value["number"], "")
                self.assertEqual(raw, before)

    def test_explicit_date_keeps_an_independent_number_even_when_it_looks_like_a_date(
        self,
    ):
        block = CardBlock()
        raw = self.card(number="20260323", date="2026-12-14")
        for value in (block.to_python(raw), block.normalize(raw)):
            cleaned = block.clean(value)
            self.assertEqual(cleaned["number"], "20260323")
            self.assertEqual(cleaned["date"], date(2026, 12, 14))

    def test_cleared_date_can_be_saved_without_recovering_from_number(self):
        block = CardBlock()
        for raw_date in (None, ""):
            with self.subTest(raw_date=raw_date):
                value = block.to_python(self.card(number="2026-03-23", date=raw_date))
                cleaned = block.clean(value)
                self.assertIsNone(cleaned["date"])
                self.assertEqual(cleaned["number"], "2026-03-23")

    def test_date_can_be_blank_when_saving_a_draft(self):
        block = CardBlock()
        value = block.to_python(self.card(date=None))
        block.clean_deferred(value)
        self.assertIsNone(value["date"])

    def test_identifiers_and_impossible_dates_do_not_become_dates(self):
        block = CardBlock()
        for number in ("01", "NEWS-001", "2026-02-30"):
            with self.subTest(number=number):
                value = block.to_python(self.card(number=number))
                self.assertEqual(value["number"], number)
                self.assertIsNone(value["date"])

    def test_card_grid_api_serializes_the_new_date_and_keeps_number_separate(self):
        block = CardGridBlock()
        value = block.to_python(
            {"heading": "公告資訊", "cards": [self.card(date="2026-12-14")]}
        )
        payload = json.loads(
            json.dumps(block.get_api_representation(value), cls=DjangoJSONEncoder)
        )
        self.assertEqual(payload["cards"][0]["date"], "2026-12-14")
        self.assertEqual(payload["cards"][0]["number"], "NEWS-001")
