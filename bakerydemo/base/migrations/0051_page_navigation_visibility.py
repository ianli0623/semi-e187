from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("base", "0050_optional_card_date"),
    ]

    operations = [
        migrations.AddField(
            model_name=page_model,
            name="hide_from_navigation",
            field=models.BooleanField(
                default=False,
                help_text="勾選後發布，將隱藏本語系頁面的前台導覽入口；頁面網址與內容仍可開啟。取消勾選並重新發布即可恢復顯示。",
                verbose_name="隱藏頁面",
            ),
        )
        for page_model in ["homepage", "standardpage"]
    ]
