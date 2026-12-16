"""ينقل مرفقات CRM القديمة من `/media/` العام إلى التخزين الخاص (L1-002).

يُشغَّل يدويًا مرة واحدة بعد النشر:

    python manage.py move_crm_attachments --dry-run   # يعرض ما سيُنقل
    python manage.py move_crm_attachments

آمن للتكرار: المرفق الموجود في التخزين الخاص يُتخطى. لكل ملف: نسخ إلى
التخزين الخاص باسم عشوائي، ثم تحديث السجل، ثم حذف النسخة العامة. حتى
يُشغَّل، تبقى الملفات القديمة قابلة للتنزيل عبر الرابط المحمي.
"""

from pathlib import PurePosixPath

from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand

from apps.crm.models import CrmAttachment, RequestAttachment
from apps.crm.storage import (
    LEGACY_PUBLIC_PREFIXES,
    crm_attachment_path,
    private_storage,
    request_attachment_path,
)

#: (النموذج، الحقل الذي يحمل الاسم الأصلي، مولّد الاسم العشوائي)
TARGETS = (
    (CrmAttachment, "name", crm_attachment_path),
    (RequestAttachment, "original_name", request_attachment_path),
)


class Command(BaseCommand):
    help = "ينقل مرفقات CRM من MEDIA_ROOT العام إلى التخزين الخاص بأسماء عشوائية"

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run", action="store_true", help="يعرض ما سيُنقل دون تغيير شيء"
        )

    def handle(self, *args, dry_run: bool = False, **options):
        moved = skipped = missing = 0
        for model, name_field, upload_path in TARGETS:
            for attachment in model.objects.exclude(file="").order_by("pk").iterator():
                old_name = attachment.file.name
                if private_storage.exists(old_name):
                    skipped += 1
                    continue
                if not (
                    old_name.startswith(LEGACY_PUBLIC_PREFIXES)
                    and default_storage.exists(old_name)
                ):
                    missing += 1
                    self.stderr.write(
                        f"غير موجود: {model.__name__} #{attachment.pk} ({old_name})"
                    )
                    continue

                label = f"{model.__name__} #{attachment.pk}: {old_name}"
                if dry_run:
                    self.stdout.write(f"[تجربة] سيُنقل {label}")
                    moved += 1
                    continue

                original = PurePosixPath(old_name).name
                with default_storage.open(old_name, "rb") as source:
                    new_name = private_storage.save(upload_path(attachment, original), source)
                updates = {"file": new_name}
                if not (getattr(attachment, name_field) or "").strip():
                    # الاسم العشوائي يخفي الأصلي: يُحفظ للعرض واسم التنزيل
                    updates[name_field] = original[:255]
                # update() لا save(): لا إشارات ولا تغيير لتاريخ التعديل
                model.objects.filter(pk=attachment.pk).update(**updates)
                default_storage.delete(old_name)
                moved += 1
                self.stdout.write(f"نُقل {label} ← {new_name}")

        verb = "سيُنقل" if dry_run else "نُقل"
        self.stdout.write(
            self.style.SUCCESS(f"{verb}: {moved}، موجود مسبقًا: {skipped}، مفقود: {missing}")
        )
