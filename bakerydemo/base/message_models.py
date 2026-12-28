"""Independent, revision-backed language editions of a managed message."""

import re

from django.contrib.contenttypes.fields import GenericRelation
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.validators import MaxLengthValidator
from django.db import models
from wagtail.models import DraftStateMixin, RevisionMixin

from .link_validation import validate_external_url


class MessageTranslation(DraftStateMixin, RevisionMixin, models.Model):
    live = models.BooleanField("已發布", default=False, editable=False)
    message = models.ForeignKey(
        "base.BilingualNews", related_name="translations", on_delete=models.CASCADE
    )
    language = models.CharField(
        "語系", max_length=10, choices=[("zh-hant", "中文"), ("en", "英文")]
    )
    date = models.DateField("日期", null=True, blank=True)
    reference_number = models.CharField("編號", max_length=100, blank=True)
    title = models.CharField("標題", max_length=500, blank=True)
    summary = models.TextField(
        "摘要",
        max_length=1000,
        validators=[MaxLengthValidator(1000)],
        blank=True,
        help_text="最多 1,000 字；儲存草稿不會更新前台。",
    )
    category = models.CharField("原分類", max_length=100, blank=True)
    link_type = models.CharField(
        "連結類型",
        max_length=12,
        default="none",
        choices=[
            ("internal", "站內頁面"),
            ("external", "外部網址"),
            ("document", "文件下載"),
            ("none", "暫不提供連結"),
        ],
    )
    internal_page = models.ForeignKey(
        "wagtailcore.Page",
        null=True,
        blank=True,
        related_name="+",
        on_delete=models.SET_NULL,
        verbose_name="站內頁面",
    )
    fragment = models.CharField(
        "頁面錨點",
        max_length=100,
        blank=True,
        help_text="選填，不需加 #；可指定頁面中的區塊。",
    )
    external_url = models.CharField("外部網址", max_length=2000, blank=True)
    document = models.ForeignKey(
        "wagtaildocs.Document",
        null=True,
        blank=True,
        related_name="+",
        on_delete=models.SET_NULL,
        verbose_name="文件",
    )
    revisions = GenericRelation(
        "wagtailcore.Revision",
        content_type_field="base_content_type",
        object_id_field="object_id",
        related_query_name="message_translations",
        for_concrete_model=False,
    )

    def __str__(self):
        return self.title or f"{self.get_language_display()}草稿"

    def clean(self):
        super().clean()
        errors = {}
        targets = {
            "internal": self.internal_page_id,
            "external": self.external_url.strip(),
            "document": self.document_id,
        }
        if any(value for kind, value in targets.items() if kind != self.link_type):
            errors["link_type"] = "站內頁面、外部網址與文件只能擇一設定。"
        if self.external_url:
            try:
                value = validate_external_url(self.external_url)
                if not value.lower().startswith(("http://", "https://")):
                    raise ValueError
            except ValueError:
                errors["external_url"] = "請輸入完整的 http:// 或 https:// 網址。"
        if self.fragment and (
            self.link_type != "internal"
            or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]*", self.fragment)
        ):
            errors["fragment"] = (
                "錨點僅適用於站內頁面，須以英文字母開頭，並只使用英文字母、數字、連字號或底線。"
            )
        if errors:
            raise ValidationError(errors)

    def validate_for_publication(self):
        self.full_clean(exclude=["message"] if not self.message_id else None)
        errors = {}
        if not self.title.strip():
            errors["title"] = "發布此語系前，請填寫標題。"
        if not self.summary.strip():
            errors["summary"] = "發布此語系前，請填寫摘要。"
        if self.link_type == "internal":
            from .news_content import public_page_link

            if (
                not self.internal_page
                or self.internal_page.locale.language_code != self.language
                or not public_page_link(
                    self.internal_page, self.message.site, self.language, self.fragment
                )
            ):
                errors["internal_page"] = "請選擇本網站、對應語系的已發布公開頁面。"
        elif self.link_type == "external" and not self.external_url.strip():
            errors["external_url"] = "請填寫外部網址。"
        elif self.link_type == "document" and not self.document_id:
            errors["document"] = "請選擇文件。"
        if errors:
            raise ValidationError(errors)

    def publish(self, revision, user=None, **kwargs):
        if user and not user.has_perm("base.publish_bilingualnews"):
            raise PermissionDenied
        revision.as_object().validate_for_publication()
        kwargs["skip_permission_checks"] = True
        return super().publish(revision, user=user, **kwargs)

    def unpublish(self, set_expired=False, commit=True, user=None, log_action=True):
        if user and not user.has_perm("base.publish_bilingualnews"):
            raise PermissionDenied
        from wagtail.actions.unpublish import UnpublishAction

        return UnpublishAction(
            self,
            set_expired=set_expired,
            commit=commit,
            user=user,
            log_action=log_action,
        ).execute(skip_permission_checks=True)

    class Meta:
        verbose_name = "消息語系版本"
        verbose_name_plural = "消息語系版本"
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(
                fields=["message", "language"], name="unique_message_language"
            )
        ]
