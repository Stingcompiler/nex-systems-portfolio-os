"""تخزين مرفقات CRM خارج ما يُقدَّم على `/media/` (L1-002).

العقود وملفات العملاء كانت تُحفظ في `MEDIA_ROOT/crm/%Y/%m/<الاسم الأصلي>`
فيحمّلها من يخمّن الاسم والشهر. الآن تُحفظ بأسماء عشوائية في
`PRIVATE_MEDIA_ROOT`، ولا تُقرأ إلا عبر view تتحقق من صلاحية CRM.

الموضع الافتراضي `MEDIA_ROOT/private`: يقع على قرص الوسائط الدائم في
الإنتاج (deploy/vps/compose.yml) وتشمله النسخ الاحتياطية من اللوحة، و
`serve_media` يرفض تقديم أي مسار تحته.
"""

import os
import uuid
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage, default_storage
from django.utils import timezone
from django.utils.deconstruct import deconstructible

#: مجلد التخزين الخاص داخل MEDIA_ROOT حين لا يُضبط PRIVATE_MEDIA_ROOT
PRIVATE_SUBDIR = "private"
#: مسارات الرفع القديمة (العامة) لمرفقات CRM — `serve_media` يرفضها
LEGACY_PUBLIC_PREFIXES = ("crm/", "requests/")


def private_media_root() -> str:
    configured = getattr(settings, "PRIVATE_MEDIA_ROOT", "") or ""
    return str(configured) if configured else str(Path(settings.MEDIA_ROOT) / PRIVATE_SUBDIR)


@deconstructible(path="apps.crm.storage.PrivateMediaStorage")
class PrivateMediaStorage(FileSystemStorage):
    """FileSystemStorage بلا رابط عام، يقرأ موضعه من الإعدادات عند كل استخدام."""

    def __init__(self):
        super().__init__(base_url=None)

    @property
    def base_location(self):
        return private_media_root()

    @property
    def location(self):
        return os.path.abspath(self.base_location)

    @property
    def directory_permissions_mode(self):
        return 0o700

    @property
    def file_permissions_mode(self):
        return 0o600

    def url(self, name):
        raise ValueError("مرفقات CRM خاصة: استخدم رابط التنزيل المحمي")


private_storage = PrivateMediaStorage()


def _random_name(prefix: str, filename: str) -> str:
    extension = Path(filename or "").suffix.lower()[:10]
    stamp = timezone.now().strftime("%Y/%m")
    return f"{prefix}/{stamp}/{uuid.uuid4().hex}{extension}"


def crm_attachment_path(instance, filename: str) -> str:
    return _random_name("crm", filename)


def request_attachment_path(instance, filename: str) -> str:
    return _random_name("requests", filename)


def locate(name: str):
    """يعيد (التخزين، الاسم) حيث يوجد الملف فعلًا، أو None.

    الخاص أولًا، ثم المسار العام القديم للملفات التي لم يُنقل بعد
    (`move_crm_attachments`).
    """
    if not name:
        return None
    if private_storage.exists(name):
        return private_storage
    if name.startswith(LEGACY_PUBLIC_PREFIXES) and default_storage.exists(name):
        return default_storage
    return None
