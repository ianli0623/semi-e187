"""Keep old bookmarks usable without maintaining a second editing source."""

from django.http import HttpResponseForbidden
from django.shortcuts import redirect
from wagtail.snippets.views.snippets import CreateView, EditView, IndexView, InspectView


class LegacyMessageIndexView(IndexView):
    def get(self, request, *args, **kwargs):
        return redirect("message_management_index")


class LegacyMessageCreateView(CreateView):
    def get(self, request, *args, **kwargs):
        return redirect("message_management_create", kind="news", language="zh-hant")

    def post(self, request, *args, **kwargs):
        return HttpResponseForbidden("請使用消息與公告管理的新編輯畫面。")


class LegacyMessageEditView(EditView):
    def get(self, request, *args, **kwargs):
        return redirect("message_management_edit", pk=kwargs["pk"], language="zh-hant")

    def post(self, request, *args, **kwargs):
        return HttpResponseForbidden("請使用消息與公告管理的新編輯畫面。")


class LegacyMessageInspectView(InspectView):
    def get(self, request, *args, **kwargs):
        return redirect("message_management_edit", pk=kwargs["pk"], language="zh-hant")
