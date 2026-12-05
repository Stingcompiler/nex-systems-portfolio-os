from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("portfolio", "0008_project_offering_data"),
    ]

    operations = [
        migrations.RemoveField(
            model_name="project",
            name="is_product",
        ),
    ]
