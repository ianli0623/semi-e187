import json

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from wagtail.models import Site

from bakerydemo.base.message_import import import_existing_messages


class Command(BaseCommand):
    help = (
        "沿用既有消息及首頁卡片；預設僅預檢，加 --apply 才會匯入並切換本網站資料來源。"
    )

    def add_arguments(self, parser):
        parser.add_argument("--site-id", type=int, required=True)
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        try:
            site = Site.objects.get(pk=options["site_id"])
            result = import_existing_messages(site, apply=options["apply"])
        except (Site.DoesNotExist, ValidationError) as error:
            raise CommandError(str(error)) from error
        self.stdout.write(json.dumps(result, ensure_ascii=False))
