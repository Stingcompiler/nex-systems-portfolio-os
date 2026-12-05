"""نقل is_product إلى offering — هجرة مستقلة عن حذف العمود.

في PostgreSQL تحديث صفوف جدول له قيود مفاتيح مؤجّلة ثم تعديل بنيته في
المعاملة نفسها يُرفض: «cannot ALTER TABLE because it has pending trigger
events». كانت الثلاث خطوات في هجرة واحدة فسقط الإقلاع في الإنتاج؛ كل
هجرة معاملة مستقلة، فالتحديث يُلتزم قبل حذف العمود.
"""

from django.db import migrations

#: مشروعان نُفّذا لعملاء وكانا معلَّمين «منتج نملكه»: قرار المالك (ديسمبر 2026)
#  أن يبقيا مشروعَي عميل ويُعرضا في قسم المنتجات معًا.
CLIENT_PRODUCTS = ("eust-academic-platform", "management-system-for-high-school")


def copy_is_product(apps, schema_editor):
    Project = apps.get_model("portfolio", "Project")
    Project.objects.filter(is_product=True).update(offering="product")
    Project.objects.filter(slug__in=CLIENT_PRODUCTS).update(offering="client_product")


def restore_is_product(apps, schema_editor):
    Project = apps.get_model("portfolio", "Project")
    Project.objects.exclude(offering="client").update(is_product=True)


class Migration(migrations.Migration):

    dependencies = [
        ("portfolio", "0007_project_offering"),
    ]

    operations = [
        migrations.RunPython(copy_is_product, restore_is_product),
    ]
