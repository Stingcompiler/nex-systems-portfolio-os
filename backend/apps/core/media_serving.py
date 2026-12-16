"""تقديم الملفات المرفوعة (`/media/`) بترويسات تمنع تنفيذ محتواها.

الحاوية واحدة بلا خادم ملفات أمامها، فـ Django يقدّم `/media/` على أصل
الموقع نفسه. ملف HTML مرفوع (مرفقات CRM لا تتحقق من النوع) أو SVG فيه
سكربت تجاوز الفلتر كان يُفتح كصفحة على `stingdev.pro` فينفّذ JavaScript
بكوكيز من يفتحه (L1-003). الصور داخل `<img>` لا تتأثر بهذه الترويسات.
"""

import posixpath

from django.conf import settings
from django.http import Http404
from django.views.static import serve

#: أنواع قادرة على تنفيذ سكربت إن فُتحت مباشرة في المتصفح
_SCRIPTABLE_TYPES = (
    "text/html",
    "application/xhtml+xml",
    "image/svg+xml",
    "text/xml",
    "application/xml",
    "text/javascript",
    "application/javascript",
)
#: من هذه، ما لا يُعرض بوصفه صورة يُنزَّل بدل أن يُفتح
_DOWNLOAD_TYPES = tuple(t for t in _SCRIPTABLE_TYPES if t != "image/svg+xml")

#: مرفقات CRM (L1-002): `private/` موضعها الجديد داخل MEDIA_ROOT، و`crm/`
#  و`requests/` موضعها القديم قبل `move_crm_attachments`. تُقرأ فقط عبر
#  رابط التنزيل المحمي في /api/v1/crm/attachments/.
_PRIVATE_PREFIXES = ("private/", "crm/", "requests/")


def _is_private(path: str) -> bool:
    # التطبيع نفسه الذي يجريه `serve` قبل فتح الملف، فلا يتجاوزه `./crm/` أو `//crm/`
    normalized = posixpath.normpath(path.replace("\\", "/")).lstrip("/").lower() + "/"
    return normalized.startswith(_PRIVATE_PREFIXES)


def serve_media(request, path, document_root=None):
    if _is_private(path):
        raise Http404("الملف غير موجود")
    response = serve(request, path, document_root=document_root or settings.MEDIA_ROOT)
    content_type = (response.get("Content-Type") or "").split(";")[0].strip().lower()
    response["X-Content-Type-Options"] = "nosniff"
    if content_type in _SCRIPTABLE_TYPES:
        # sandbox يعامل الملف كأصل مجهول بلا سكربتات حتى لو فُتح مباشرة
        response["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'"
    if content_type in _DOWNLOAD_TYPES:
        response["Content-Disposition"] = "attachment"
    return response
