import re

from django.db import migrations

LEAD = re.compile(r"^/dashboard/crm/leads/(\d+)/?$")
CLIENT = re.compile(r"^/dashboard/crm/clients/\d+/?$")


def fix_links(apps, schema_editor):
    """تذكيرات المتابعة القديمة كانت تشير إلى صفحات تفاصيل غير موجودة (404)."""
    Notification = apps.get_model("notifications", "Notification")
    stale = Notification.objects.filter(link__regex=r"^/dashboard/crm/(leads|clients)/\d+")
    for notification in stale.only("pk", "link"):
        lead = LEAD.match(notification.link)
        if lead:
            notification.link = f"/dashboard/crm/leads?open={lead.group(1)}"
        elif CLIENT.match(notification.link):
            notification.link = "/dashboard/crm/clients"
        else:
            continue
        notification.save(update_fields=["link"])


class Migration(migrations.Migration):

    dependencies = [
        ("notifications", "0002_web_push"),
    ]

    operations = [
        migrations.RunPython(fix_links, migrations.RunPython.noop),
    ]
