from datetime import UTC, datetime

from bs4 import BeautifulSoup
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from wagtail.users.models import UserProfile

from bakerydemo.account_security.services import sync_password_change


class AdminLoginTimeZoneTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.viewer = get_user_model().objects.create_superuser(
            username="timezone-viewer",
            email="timezone-viewer@example.com",
            password="TimezoneViewer123",
        )
        sync_password_change(cls.viewer, must_change_password=False)
        cls.target = get_user_model().objects.create_user(
            username="timezone-target",
            email="timezone-target@example.com",
            last_login=datetime(2026, 12, 24, 6, 45, tzinfo=UTC),
        )
        cls.profile = UserProfile.get_for_user(cls.viewer)
        cls.profile.preferred_language = "zh-hant"
        cls.profile.current_time_zone = ""
        cls.profile.save(update_fields=["preferred_language", "current_time_zone"])

    def setUp(self):
        self.client.force_login(self.viewer)

    def login_time(self):
        response = self.client.get(
            reverse("wagtailusers_users:index"), {"q": self.target.username}
        )
        self.assertEqual(response.status_code, 200)
        cell = BeautifulSoup(response.content, "html.parser").select_one(
            "td.last-login .w-human-readable-date"
        )
        self.assertIsNotNone(cell)
        return cell

    def test_default_last_login_is_displayed_in_taiwan_time_without_rewriting_it(self):
        cell = self.login_time()

        self.assertEqual(cell["data-w-tooltip-content-value"], "2026年12月24日 14:45")
        self.assertEqual(
            cell.select_one("time")["datetime"], "2026-12-24T14:45:00+08:00"
        )
        self.target.refresh_from_db()
        self.assertEqual(
            self.target.last_login, datetime(2026, 12, 24, 6, 45, tzinfo=UTC)
        )
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.current_time_zone, "")

    def test_default_last_login_rolls_over_at_taiwan_midnight(self):
        get_user_model().objects.filter(pk=self.target.pk).update(
            last_login=datetime(2026, 12, 24, 16, 30, tzinfo=UTC)
        )

        cell = self.login_time()

        self.assertEqual(cell["data-w-tooltip-content-value"], "2026年12月25日 00:30")
        self.assertEqual(
            cell.select_one("time")["datetime"], "2026-12-25T00:30:00+08:00"
        )

    def test_explicit_personal_time_zone_remains_respected(self):
        self.profile.current_time_zone = "UTC"
        self.profile.save(update_fields=["current_time_zone"])

        cell = self.login_time()

        self.assertEqual(cell["data-w-tooltip-content-value"], "2026年12月24日 06:45")
        self.assertEqual(
            cell.select_one("time")["datetime"], "2026-12-24T06:45:00+00:00"
        )
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.current_time_zone, "UTC")
