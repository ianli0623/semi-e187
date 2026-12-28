"""Public projections use published translation rows, never latest revisions."""

from django.db.models import F
from rest_framework import serializers
from wagtail.api.v2.serializers import StreamField as ApiStreamField
from wagtail.models import Site

from .link_validation import validate_external_url

NEWS_HEADINGS = {"最新消息", "latest news"}
ANNOUNCEMENT_HEADINGS = {
    "公告資訊",
    "公告信息",
    "public information",
    "announcements",
    "announcement information",
}


def message_kind(heading):
    heading = (heading or "").strip().casefold()
    if heading in NEWS_HEADINGS:
        return "news"
    if heading in ANNOUNCEMENT_HEADINGS:
        return "announcement"
    return None


def serialize_translation(item):
    from .news_content import public_page_link

    href = None
    if (
        item.link_type == "internal"
        and item.internal_page
        and item.internal_page.locale.language_code == item.language
    ):
        href = public_page_link(
            item.internal_page, item.message.site, item.language, item.fragment
        )
    elif item.link_type == "document" and item.document:
        href = item.document.url
    elif item.link_type == "external":
        try:
            candidate = validate_external_url(item.external_url)
            if candidate.lower().startswith(("http://", "https://")):
                href = candidate
        except ValueError:
            pass
    return {
        "id": item.pk,
        "date": item.date.isoformat() if item.date else "",
        "date_label": item.date.isoformat() if item.date else "",
        "title": item.title,
        "summary": item.summary,
        "category": item.category,
        "link": {
            "label": item.title,
            "kind": item.link_type if href else "disabled",
            "href": href,
            "new_tab": bool(href and item.link_type == "external"),
        },
    }


def published_translations(site, language, kind):
    from .message_models import MessageTranslation

    return (
        MessageTranslation.objects.filter(
            message__site=site, message__kind=kind, language=language, live=True
        )
        .select_related("message__site__root_page", "internal_page__locale", "document")
        .order_by(F("date").desc(nulls_last=True), "pk")
    )


def managed_sections(home, site):
    from .models import SiteSettings

    if (
        not site
        or not SiteSettings.objects.filter(
            site=site, message_management_enabled=True
        ).exists()
    ):
        return None
    english = home.locale.language_code == "en"
    metadata = {}
    for block in home.body:
        if (
            block.block_type == "card_grid"
            and block.value.get("display_mode") == "news_list"
        ):
            kind = message_kind(block.value.get("heading"))
            if kind:
                metadata.setdefault(
                    kind,
                    {
                        "id": str(block.id),
                        "heading": block.value["heading"],
                        "introduction": block.value.get("introduction", ""),
                    },
                )
    sections = []
    for kind, default_title in (
        ("news", "Latest News" if english else "最新消息"),
        ("announcement", "Public Information" if english else "公告資訊"),
    ):
        sections.append(
            {
                **metadata.get(
                    kind,
                    {
                        "id": f"managed-{kind}",
                        "heading": default_title,
                        "introduction": "",
                    },
                ),
                "items": [
                    serialize_translation(item)
                    for item in published_translations(
                        site, home.locale.language_code, kind
                    )
                ],
            }
        )
    return sections


class ManagedMessagesField(serializers.Field):
    def to_representation(self, home):
        request = self.context.get("request")
        site = Site.find_for_request(request) if request else home.get_site()
        return managed_sections(home, site)


class ManagedHomeBodyField(ApiStreamField):
    def to_representation(self, value):
        result = super().to_representation(value)
        request = self.context.get("request")
        if not request:
            return result
        from .models import SiteSettings

        site = Site.find_for_request(request)
        if (
            not site
            or not SiteSettings.objects.filter(
                site=site, message_management_enabled=True
            ).exists()
        ):
            return result
        return [
            {**block, "value": {**block["value"], "cards": []}}
            if block["type"] == "card_grid"
            and block["value"].get("display_mode") == "news_list"
            else block
            for block in result
        ]
