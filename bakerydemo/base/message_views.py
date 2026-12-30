from django.contrib import messages
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Prefetch
from django.http import Http404, HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_http_methods
from wagtail.log_actions import log
from wagtail.models import Site

from .message_api import published_translations, serialize_translation
from .message_forms import MessageEditorForm, MessageFilterForm, revision_token
from .message_models import MessageTranslation
from .models import BilingualNews, SiteSettings

KINDS = {"news": "最新消息", "announcement": "公告資訊"}
LANGUAGES = {"zh-hant": "中文", "en": "英文"}


def can_manage(user, action=None):
    actions = [action] if action else ["view", "add", "change", "delete", "publish"]
    return (
        user.is_authenticated
        and user.is_active
        and any(user.has_perm(f"base.{item}_bilingualnews") for item in actions)
    )


def edition(message, language, translations):
    item = translations.get(language)
    draft = item.get_latest_revision_as_object() if item else None
    status = (
        "已發布（另有草稿）"
        if item and item.live and item.has_unpublished_changes
        else "已發布"
        if item and item.live
        else "已取消發布"
        if item and item.first_published_at
        else "草稿"
        if item
        else "尚未建立"
    )
    return {
        "item": item,
        "draft": draft,
        "label": LANGUAGES[language],
        "status": status,
        "live": bool(item and item.live),
        "url": reverse("message_management_edit", args=[message.pk, language]),
    }


def message_deletion_token(message, translations):
    return "|".join(
        [f"{message.pk}:{message.site_id}:{message.kind}:{revision_token(message)}"]
        + [
            f"{item.pk}:{item.language}:{revision_token(item)}"
            for item in sorted(translations, key=lambda item: item.language)
        ]
    )


@require_http_methods(["GET", "HEAD", "POST"])
def message_delete(request, pk):
    if not can_manage(request.user, "delete"):
        return HttpResponseForbidden("您沒有刪除消息或公告的權限。")
    with transaction.atomic():
        message = get_object_or_404(BilingualNews.objects.select_for_update(), pk=pk)
        translations = list(message.translations.select_for_update())
        token = message_deletion_token(message, translations)
        error, status = "", 200
        if request.method == "POST":
            if request.POST.get("confirm") != "yes":
                error, status = "請先確認要刪除的內容，再重新提交。", 400
            elif request.POST.get("deletion_token") != token:
                error = "這筆內容已被其他操作更新，請返回清單後重新確認。"
                status = 409
            else:
                kind, site_id = message.kind, message.site_id
                for item in translations or [message]:
                    log(
                        instance=item.get_latest_revision_as_object(),
                        action="wagtail.delete",
                        user=request.user,
                        data={"message_id": message.pk, "kind": kind},
                    )
                message.delete()
                messages.success(request, f"已刪除這筆{KINDS[kind]}及其各語系內容。")
                return redirect(
                    reverse("message_management_index") + f"?kind={kind}&site={site_id}"
                )
        editions = {item.language: item for item in translations}
        response = render(
            request,
            "base/messages/confirm_delete.html",
            {
                "page_title": f"確認刪除{KINDS[message.kind]}",
                "kind_label": KINDS[message.kind],
                "editions": [edition(message, code, editions) for code in LANGUAGES],
                "has_published_content": message.live
                or any(item.live for item in translations),
                "deletion_token": token,
                "error": error,
                "back_url": reverse("message_management_index")
                + f"?kind={message.kind}&site={message.site_id}",
            },
            status=status,
        )
        response["Cache-Control"] = "private, no-store"
        return response


def render_preview(request, item, language, kind):
    published = published_translations(item.message.site, language, kind)
    if item.message_id:
        published = published.exclude(message_id=item.message_id)
    items = [
        {**serialize_translation(other), "is_current": False} for other in published
    ]
    items.append({**serialize_translation(item), "is_current": True})
    items.sort(key=lambda row: (row["id"] is None, row["id"] or 0))
    items.sort(key=lambda row: row["date"], reverse=True)
    english = language == "en"
    response = render(
        request,
        "base/messages/preview.html",
        {
            "preview_items": items,
            "initial_view": "all" if item.pk else "home",
            "preview_language": language,
            "language_label": LANGUAGES[language],
            "kind_label": ("Latest News" if kind == "news" else "Public Information")
            if english
            else KINDS[kind],
            "english": english,
            "back_url": reverse("message_management_index")
            + f"?kind={kind}&site={item.message.site_id}",
        },
    )
    response["Cache-Control"] = "private, no-store"
    response["X-Robots-Tag"] = "noindex, nofollow"
    return response


@require_http_methods(["GET", "HEAD"])
def message_index(request):
    if not can_manage(request.user):
        return HttpResponseForbidden("您沒有瀏覽消息與公告管理的權限。")
    kind = request.GET.get("kind", "news")
    if kind not in KINDS:
        raise Http404
    site = (
        get_object_or_404(Site, pk=request.GET["site"])
        if request.GET.get("site", "").isdigit()
        else Site.find_for_request(request)
    )
    if not site:
        raise Http404
    form = MessageFilterForm(request.GET)
    valid = form.is_valid()
    filters = form.cleaned_data if valid else {}
    objects = BilingualNews.objects.filter(site=site, kind=kind).prefetch_related(
        Prefetch(
            "translations",
            queryset=MessageTranslation.objects.select_related("latest_revision"),
        )
    )
    rows = []
    for message in objects:
        translations = {item.language: item for item in message.translations.all()}
        zh, en = (
            edition(message, "zh-hant", translations),
            edition(message, "en", translations),
        )
        primary = zh if zh["draft"] else en
        main = primary["draft"]
        if not main:
            continue
        live = zh["live"] or en["live"]
        inactive = not live and any(
            item.first_published_at for item in translations.values()
        )
        searchable = " ".join(
            f"{item['draft'].title} {item['draft'].summary}"
            for item in (zh, en)
            if item["draft"]
        )
        value = filters.get("q", "").strip().casefold()
        if not valid or (value and value not in searchable.casefold()):
            continue
        state = filters.get("status")
        if (
            (state == "live" and not live)
            or (state == "draft" and (live or inactive))
            or (state == "inactive" and not inactive)
        ):
            continue
        language = filters.get("language")
        if (language == "english_missing" and en["live"]) or (
            language == "bilingual" and not (zh["live"] and en["live"])
        ):
            continue
        if any(
            filters.get(key)
            and (
                not main.date
                or (
                    main.date < filters[key]
                    if key == "date_from"
                    else main.date > filters[key]
                )
            )
            for key in ("date_from", "date_to")
        ):
            continue
        updated = max(
            (
                item.latest_revision.created_at
                for item in translations.values()
                if item.latest_revision_id
            ),
            default=None,
        )
        rows.append(
            {
                "message": message,
                "zh": zh,
                "en": en,
                "title": main.title or "未命名草稿",
                "detail_url": primary["url"],
                "delete_url": reverse("message_management_delete", args=[message.pk]),
                "summary": main.summary,
                "date": main.date,
                "updated": updated,
                "live": live,
            }
        )
    rows.sort(
        key=lambda row: (str(row["date"] or ""), row["message"].pk),
        reverse=request.GET.get("order") != "oldest",
    )
    rows.sort(key=lambda row: row["date"] is None)
    size = request.GET.get("page_size", "10")
    size = int(size) if size in {"10", "20", "50"} else 10
    page = Paginator(rows, size).get_page(request.GET.get("page", "1"))
    return render(
        request,
        "base/messages/index.html",
        {
            "page_title": "消息與公告管理",
            "header_icon": "doc-full",
            "kind": kind,
            "kind_label": KINDS[kind],
            "site": site,
            "items": page,
            "form": form,
            "can_add": can_manage(request.user, "add"),
            "can_edit": can_manage(request.user, "change"),
            "can_delete": can_manage(request.user, "delete"),
            "page_size": size,
            "management_enabled": SiteSettings.objects.filter(
                site=site, message_management_enabled=True
            ).exists(),
            "create_url": reverse("message_management_create", args=[kind, "zh-hant"])
            + f"?site={site.pk}",
            "published_count": sum(row["live"] for row in rows),
            "draft_count": sum(not row["live"] for row in rows),
            "english_missing_count": sum(not row["en"]["live"] for row in rows),
        },
    )


@require_http_methods(["GET", "HEAD", "POST"])
def message_edit(request, pk=None, kind="news", language="zh-hant"):
    if language not in LANGUAGES or kind not in KINDS:
        raise Http404
    if not can_manage(request.user):
        return HttpResponseForbidden("您沒有瀏覽消息與公告管理的權限。")
    if pk is None and not can_manage(request.user, "add"):
        return HttpResponseForbidden("您沒有新增消息或公告的權限。")
    with transaction.atomic():
        if pk:
            message = get_object_or_404(
                BilingualNews.objects.select_for_update().select_related("site"), pk=pk
            )
            kind = message.kind
        else:
            raw_site = request.GET.get("site")
            site = (
                get_object_or_404(Site, pk=raw_site)
                if raw_site and str(raw_site).isdigit()
                else Site.find_for_request(request)
            )
            if not site:
                raise Http404
            message = BilingualNews(site=site, kind=kind)
        current = (
            MessageTranslation.objects.select_for_update()
            .filter(message=message, language=language)
            .first()
            if pk
            else None
        )
        current = current or MessageTranslation(message=message, language=language)
        editable = can_manage(request.user, "change" if pk else "add")
        candidate = current.get_latest_revision_as_object()
        if (
            pk
            and request.method in {"GET", "HEAD"}
            and request.GET.get("preview") == "1"
        ):
            return render_preview(request, candidate, language, kind)
        form = MessageEditorForm(
            request.POST if request.method == "POST" else None,
            instance=candidate,
            readonly=not editable,
        )
        status = 200
        if request.method == "POST":
            if not editable:
                return HttpResponseForbidden("您只有瀏覽權限，無法修改資料。")
            action = request.POST.get("action", "draft")
            if action not in {"draft", "publish", "unpublish", "preview"}:
                raise Http404
            if action in {"publish", "unpublish"} and not can_manage(
                request.user, "publish"
            ):
                return HttpResponseForbidden("您沒有發布或取消發布的權限。")
            if request.POST.get("revision_token") != revision_token(current):
                form.is_valid()
                form.add_error(
                    None, "此語系已被其他操作更新，請重新載入後再編輯，避免覆蓋新版本。"
                )
                status = 409
            elif action == "unpublish":
                if current.pk:
                    current.unpublish(user=request.user)
                messages.success(
                    request, f"已取消發布{LANGUAGES[language]}版，其他語系不受影響。"
                )
                return redirect(
                    "message_management_edit", pk=message.pk, language=language
                )
            elif form.is_valid():
                candidate = form.save(commit=False)
                try:
                    if action == "publish":
                        candidate.validate_for_publication()
                except ValidationError as error:
                    form._update_errors(error)
                else:
                    if action == "preview":
                        return render_preview(request, candidate, language, kind)
                    if not message.pk:
                        message.save()
                        candidate.message = message
                    if not candidate.pk:
                        candidate.save()
                    revision = candidate.save_revision(
                        user=request.user, log_action=True
                    )
                    if action == "publish":
                        revision.publish(user=request.user)
                    messages.success(
                        request,
                        f"{LANGUAGES[language]}版已發布。"
                        if action == "publish"
                        else f"{LANGUAGES[language]}草稿已儲存，前台不受影響。",
                    )
                    return redirect(
                        "message_management_edit", pk=message.pk, language=language
                    )
    editions = (
        {item.language: item for item in message.translations.all()}
        if message.pk
        else {}
    )
    tabs = []
    for code, label in LANGUAGES.items():
        target = (
            reverse("message_management_edit", args=[message.pk, code])
            if message.pk
            else reverse("message_management_create", args=[kind, code])
            + f"?site={message.site_id}"
        )
        tabs.append(
            {
                "code": code,
                "label": label,
                "url": target,
                "live": bool(editions.get(code) and editions[code].live),
            }
        )
    return render(
        request,
        "base/messages/edit.html",
        {
            "page_title": ("查看" if not editable else "編輯" if pk else "新增")
            + KINDS[kind],
            "header_icon": "doc-full",
            "message": message,
            "form": form,
            "kind": kind,
            "kind_label": KINDS[kind],
            "language": language,
            "language_label": LANGUAGES[language],
            "tabs": tabs,
            "editable": editable,
            "can_publish": editable and can_manage(request.user, "publish"),
            "is_live": current.live,
            "preview_url": reverse(
                "message_management_edit", args=[message.pk, language]
            )
            + "?preview=1"
            if message.pk
            else None,
            "back_url": reverse("message_management_index")
            + f"?kind={kind}&site={message.site_id}",
        },
        status=status,
    )
