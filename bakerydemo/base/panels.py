from wagtail.admin.panels import MultiFieldPanel


class EcosystemSubmenuPanel(MultiFieldPanel):
    """Only the ecosystem page has this submenu destination."""

    class BoundPanel(MultiFieldPanel.BoundPanel):
        def is_shown(self):
            return self.instance.slug == "ecosystem" and super().is_shown()
