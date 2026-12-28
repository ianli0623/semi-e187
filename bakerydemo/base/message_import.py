"""One-time, idempotent cutover; original home content and revisions remain."""

import hashlib
import json
from collections import Counter, defaultdict
from datetime import date

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from .message_api import message_kind
from .message_models import MessageTranslation
from .models import BilingualNews, HomePage, SiteSettings


def source_cards(site, drafts=False):
    cards = []
    homes = HomePage.objects.filter(
        translation_key=site.root_page.translation_key
    ).select_related("locale", "live_revision", "latest_revision")
    if not drafts:
        homes = homes.filter(live=True)
    for current in homes:
        if drafts and not current.has_unpublished_changes:
            continue
        home = (
            current.get_latest_revision_as_object()
            if drafts
            else (
                current.live_revision.as_object()
                if current.live_revision_id
                else current
            )
        )
        language = home.locale.language_code
        if language not in {"zh-hant", "en"}:
            continue
        for block, raw_block in zip(home.body, home.body.raw_data, strict=True):
            if (
                block.block_type != "card_grid"
                or block.value.get("display_mode") != "news_list"
            ):
                continue
            kind = message_kind(block.value.get("heading"))
            if not kind:
                raise ValidationError(
                    "首頁含無法辨識類型的消息列表，請先確認區塊標題；尚未切換資料來源。"
                )
            occurrences = Counter()
            for card, raw in zip(
                block.value["cards"], raw_block["value"]["cards"], strict=True
            ):
                identity = raw.get("id") if raw.get("type") == "item" else None
                if not identity:
                    digest = hashlib.sha256(
                        json.dumps(raw, sort_keys=True, default=str).encode()
                    ).hexdigest()
                    occurrences[digest] += 1
                    identity = f"{digest}:{occurrences[digest]}"
                source_id = (
                    f"{home.pk}:{raw_block.get('id') or 'legacy-news-grid'}:{identity}"
                )
                link = card.get("link") or {}
                page = link.get("internal_page")
                document = link.get("document")
                url = (link.get("external_url") or "").strip()
                item_date = card.get("date")
                if "date" not in card and not item_date:
                    try:
                        item_date = date.fromisoformat(card.get("number", ""))
                    except ValueError:
                        pass
                values = {
                    "date": item_date,
                    "reference_number": card.get("number") or "",
                    "title": card["title"],
                    "summary": card.get("summary") or "",
                    "category": card.get("eyebrow") or "",
                    "link_type": "internal"
                    if page
                    else "document"
                    if document
                    else "external"
                    if url
                    else "none",
                    "internal_page_id": page.pk if page else None,
                    "document_id": document.pk if document else None,
                    "external_url": url,
                    "fragment": link.get("fragment") or "",
                }
                if len(values["summary"]) > 1000:
                    raise ValidationError(
                        "既有摘要超過 1,000 字；請先核對內容。尚未匯入或截斷資料。"
                    )
                destination = (
                    ("page", str(page.translation_key), values["fragment"])
                    if page
                    else ("document", document.pk)
                    if document
                    else ("url", url)
                    if url
                    else None
                )
                cards.append(
                    {
                        "source_id": source_id,
                        "language": language,
                        "kind": kind,
                        "values": values,
                        "pair_key": (kind, str(item_date), destination)
                        if item_date and destination
                        else None,
                    }
                )
    return cards


def _write_translation(message, language, published, live, draft=None):
    item = MessageTranslation.objects.filter(message=message, language=language).first()
    old_draft = None
    if item:
        previous = item.get_latest_revision_as_object()
        old_draft = {name: getattr(previous, name) for name in published}
        for name, value in published.items():
            setattr(item, name, value)
        item.save()
    else:
        item = MessageTranslation.objects.create(
            message=message, language=language, **published
        )
    revision = item.save_revision(clean=False)
    if live:
        now = timezone.now()
        MessageTranslation.objects.filter(pk=item.pk).update(
            live=True,
            live_revision=revision,
            has_unpublished_changes=False,
            first_published_at=now,
            last_published_at=now,
        )
        item.refresh_from_db()
    pending = draft or old_draft
    if pending and pending != published:
        for name, value in pending.items():
            setattr(item, name, value)
        item.save_revision(clean=False)
    return item


def _old_values(message, language):
    suffix = "en" if language == "en" else "zh"
    page_id = getattr(message, f"internal_page_{suffix}_id")
    url = getattr(message, f"external_url_{suffix}")
    return {
        "date": message.date,
        "reference_number": "",
        "title": getattr(message, f"title_{suffix}"),
        "summary": getattr(message, f"title_{suffix}"),
        "category": getattr(message, f"category_{suffix}"),
        "link_type": "internal" if page_id else "external" if url else "none",
        "internal_page_id": page_id,
        "document_id": None,
        "external_url": url,
        "fragment": getattr(message, f"fragment_{suffix}"),
    }


@transaction.atomic
def import_existing_messages(site, apply=False):
    # Serialize cutovers for the same site, without locking unrelated sites.
    type(site).objects.select_for_update().get(pk=site.pk)
    settings = SiteSettings.objects.filter(site=site).first() or SiteSettings(site=site)
    if settings.message_management_enabled:
        return {
            "already_enabled": True,
            "enabled": True,
            "created_records": 0,
            "imported_home_translations": 0,
        }
    cards = source_cards(site)
    draft_cards = source_cards(site, drafts=True)
    if not apply:
        return {
            "enabled": False,
            "home_translations": len(cards),
            "old_records": BilingualNews.objects.filter(site=site).count(),
            "home_draft_translations": len(draft_cards),
            "apply_required": True,
        }
    existing = list(
        BilingualNews.objects.filter(site=site).select_related("latest_revision")
    )
    sources = {
        source: message for message in existing for source in message.legacy_sources
    }
    for message in existing:
        draft = message.get_latest_revision_as_object()
        for language in ("zh-hant", "en"):
            published = _old_values(message, language)
            pending = _old_values(draft, language)
            if published["title"] or pending["title"]:
                _write_translation(
                    message,
                    language,
                    published,
                    bool(settings.unified_news_enabled and message.live),
                    pending,
                )
    # Pair only one-to-one matches with the same kind, date and destination.
    candidates = defaultdict(lambda: defaultdict(list))
    for card in cards:
        if card["pair_key"]:
            candidates[card["pair_key"]][card["language"]].append(card)
    created = 0
    for card in cards:
        source = card["source_id"]
        message = sources.get(source)
        if not message:
            matches = candidates.get(card["pair_key"], {})
            partner = next(
                (
                    item
                    for items in matches.values()
                    for item in items
                    if item["language"] != card["language"]
                ),
                None,
            )
            unique = len(matches.get("zh-hant", [])) == len(matches.get("en", [])) == 1
            if unique and partner:
                message = sources.get(partner["source_id"])
            if not message:
                message = BilingualNews.objects.create(
                    site=site,
                    kind=card["kind"],
                    legacy_key=hashlib.sha256(
                        f"managed:{site.pk}:{source}".encode()
                    ).hexdigest(),
                    legacy_sources=[source],
                )
                created += 1
            if source not in message.legacy_sources:
                message.legacy_sources.append(source)
            message.kind = card["kind"]
            message.save(update_fields=["legacy_sources", "kind"])
            sources[source] = message
        if not settings.unified_news_enabled:
            _write_translation(message, card["language"], card["values"], True)
    for card in draft_cards:
        source = card["source_id"]
        message = sources.get(source)
        if not message or message.kind != card["kind"]:
            message = BilingualNews.objects.create(
                site=site,
                kind=card["kind"],
                legacy_key=hashlib.sha256(
                    f"managed-draft:{site.pk}:{source}".encode()
                ).hexdigest(),
                legacy_sources=[source],
            )
            created += 1
        edition = MessageTranslation.objects.filter(
            message=message, language=card["language"]
        ).first()
        if not edition:
            _write_translation(message, card["language"], card["values"], False)
        else:
            pending = edition.get_latest_revision_as_object()
            if any(
                getattr(pending, key) != value for key, value in card["values"].items()
            ):
                for key, value in card["values"].items():
                    setattr(pending, key, value)
                pending.save_revision(clean=False)
    settings.message_management_enabled = True
    if settings.pk:
        settings.save(update_fields=["message_management_enabled"])
    else:
        settings.save()
    return {
        "enabled": True,
        "created_records": created,
        "imported_home_translations": len(cards),
        "old_records_retained": len(existing),
        "home_draft_translations_retained": len(draft_cards),
    }
