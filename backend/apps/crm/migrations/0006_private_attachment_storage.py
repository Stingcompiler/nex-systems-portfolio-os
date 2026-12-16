# L1-002: مرفقات CRM إلى تخزين خاص بأسماء عشوائية.
# storage وupload_to لا يمسّان العمود، فالترحيل للحالة فقط (لا SQL).

import apps.crm.storage
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('crm', '0005_easy_reference_numbers'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.AlterField(
                    model_name='crmattachment',
                    name='file',
                    field=models.FileField(storage=apps.crm.storage.PrivateMediaStorage(), upload_to=apps.crm.storage.crm_attachment_path, verbose_name='الملف'),
                ),
                migrations.AlterField(
                    model_name='requestattachment',
                    name='file',
                    field=models.FileField(storage=apps.crm.storage.PrivateMediaStorage(), upload_to=apps.crm.storage.request_attachment_path, verbose_name='الملف'),
                ),
            ],
        ),
    ]
