from django import forms
from wagtail.admin.widgets import AdminPageChooser
from wagtail.documents.widgets import AdminDocumentChooser
from wagtail.models import Site

from .message_models import MessageTranslation


class MessageEditorForm(forms.ModelForm):
    site = forms.ModelChoiceField(label="所屬網站", queryset=Site.objects.all())
    revision_token = forms.CharField(widget=forms.HiddenInput)

    def __init__(self, *args, readonly=False, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["site"].initial = self.instance.message.site_id
        self.fields["site"].disabled = bool(self.instance.message_id) or readonly
        for field in self.fields.values():
            field.disabled = field.disabled or readonly
        self.fields["revision_token"].initial = revision_token(self.instance)
        self.fields["summary"].widget.attrs.update(
            {"data-summary-counter": True, "rows": 6}
        )
        self.fields["summary"].widget.attrs.pop("maxlength", None)

    def clean(self):
        data = super().clean()
        selected = data.get("link_type")
        for field, kind in (
            ("internal_page", "internal"),
            ("external_url", "external"),
            ("document", "document"),
            ("fragment", "internal"),
        ):
            if selected != kind:
                data[field] = None if field in {"internal_page", "document"} else ""
        if data.get("site") and not self.instance.message_id:
            self.instance.message.site = data["site"]
        return data

    class Meta:
        model = MessageTranslation
        fields = [
            "site",
            "date",
            "reference_number",
            "title",
            "summary",
            "link_type",
            "internal_page",
            "fragment",
            "external_url",
            "document",
            "revision_token",
        ]
        widgets = {
            "date": forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"),
            "internal_page": AdminPageChooser(
                target_models=["base.HomePage", "base.StandardPage"]
            ),
            "document": AdminDocumentChooser(),
        }


def revision_token(item):
    return (
        f"{item.latest_revision_id or 0}:{item.live_revision_id or 0}:{int(item.live)}"
    )


class MessageFilterForm(forms.Form):
    q = forms.CharField(label="搜尋標題、摘要或編號", required=False)
    status = forms.ChoiceField(
        label="發布狀態",
        required=False,
        choices=[
            ("", "全部狀態"),
            ("live", "已發布"),
            ("draft", "草稿"),
            ("inactive", "已取消發布"),
        ],
    )
    language = forms.ChoiceField(
        label="語系進度",
        required=False,
        choices=[
            ("", "全部語系"),
            ("english_missing", "英文尚未發布"),
            ("bilingual", "雙語已發布"),
        ],
    )
    date_from = forms.DateField(
        label="日期起日", required=False, widget=forms.DateInput(attrs={"type": "date"})
    )
    date_to = forms.DateField(
        label="日期迄日", required=False, widget=forms.DateInput(attrs={"type": "date"})
    )

    def clean(self):
        values = super().clean()
        start, end = values.get("date_from"), values.get("date_to")
        if start and end and start > end:
            self.add_error("date_to", "日期迄日不能早於起日。")
        return values
