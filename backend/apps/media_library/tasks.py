"""معالجة الصور في الخلفية: الأبعاد، المصغّرة، نسخة WebP، ونسخ بعرض محدود.

Next.js لا يحسّن الصور (sharp داخل Node كان يرفع الذاكرة فوق حدّ الحاوية)،
فالنسخ بعرض محدود تُولَّد هنا مرة واحدة عند الرفع وتُقدَّم ملفات ثابتة في
srcset: الجوال يأخذ ما يناسب عرضه بدل الملف الكامل.
"""

import logging
from io import BytesIO
from pathlib import Path

from django.core.files.base import ContentFile

logger = logging.getLogger(__name__)

THUMBNAIL_MAX = (480, 480)
WEBP_MAX_WIDTH = 1920
WEBP_QUALITY = 82

#: عروض srcset. 720 تقابل بطاقة بعرض الشاشة على جوال بكثافة 2x (≈356×2)،
#: و1080 معاينة الصفحة الرئيسية على سطح المكتب. لا تكبير: يُتخطّى كل عرض
#: لا يقلّ عن عرض الصورة، والنسخة الكاملة تبقى أكبر مرشّح.
VARIANT_WIDTHS = (480, 720, 1080, 1600)

#: الصيغ التي تستفيد من التحويل — SVG متجهية وGIF قد يكون متحركًا
_CONVERTIBLE = {".jpg", ".jpeg", ".png", ".webp", ".avif"}


def process_media_image(media_id: int) -> bool:
    """يملأ الأبعاد ويولّد المصغّرة ونسخة WebP. لا يرفع استثناء."""
    from apps.media_library.models import MediaFile

    media = MediaFile.objects.filter(pk=media_id).first()
    if media is None or not media.is_image or not media.file:
        return False

    extension = Path(media.file.name).suffix.lower()
    if extension == ".svg":
        return True  # المتجهات لا تحتاج معالجة

    try:
        from PIL import Image, ImageOps
    except ImportError:  # pragma: no cover
        logger.warning("Pillow غير مثبّت — تخطّي معالجة الصور")
        return False

    try:
        media.file.open("rb")
        with Image.open(media.file) as image:
            image = ImageOps.exif_transpose(image)
            media.width, media.height = image.size

            updates = ["width", "height", "updated_at"]

            if extension in _CONVERTIBLE:
                if _save_webp(media, image):
                    updates.append("webp_version")
                if _save_thumbnail(media, image):
                    updates.append("thumbnail")
                media.variants = _save_variants(media, image)
            else:
                media.variants = []
            updates.append("variants")

            media.save(update_fields=updates)
        return True
    except Exception:  # noqa: BLE001
        logger.exception("فشلت معالجة الصورة %s", media_id)
        return False
    finally:
        media.file.close()


def ensure_media_variants(media_id: int) -> bool:
    """يولّد نسخ العرض المحدود وحدها لصورة معالَجة سابقًا. لا يرفع استثناء.

    للملء اللاحق: لا يمسّ نسخة WebP ولا المصغّرة فلا تتغير روابطهما.
    """
    from apps.media_library.models import MediaFile

    media = MediaFile.objects.filter(pk=media_id).first()
    if media is None or not media.is_image or not media.file:
        return False

    extension = Path(media.file.name).suffix.lower()
    if extension not in _CONVERTIBLE or not media.webp_version:
        media.variants = []
        media.save(update_fields=["variants", "updated_at"])
        return True

    try:
        from PIL import Image, ImageOps

        media.file.open("rb")
        with Image.open(media.file) as image:
            image = ImageOps.exif_transpose(image)
            media.variants = _save_variants(media, image)
        media.save(update_fields=["variants", "updated_at"])
        return True
    except Exception:  # noqa: BLE001
        logger.exception("فشل توليد نسخ العرض للصورة %s", media_id)
        return False
    finally:
        media.file.close()


def _variant_name(media, width: int) -> str:
    """بجوار نسخة WebP: `…/<stem>-480w.webp`، فيُعرف أصلها من اسمها."""
    base = Path(media.webp_version.name) if media.webp_version else None
    folder = str(base.parent) if base else "library/webp"
    stem = base.stem if base else Path(media.file.name).stem
    return f"{folder}/{stem}-{width}w.webp"


def _save_variants(media, image) -> list[dict]:
    """يكتب نسخة لكل عرض أصغر من الصورة ويحذف نسخًا سابقة لم تعد مطلوبة."""
    from django.core.files.storage import default_storage

    storage = media.webp_version.storage if media.webp_version else default_storage
    previous = {item.get("name") for item in (media.variants or []) if item.get("name")}

    original_width, original_height = image.size
    widths = [w for w in VARIANT_WIDTHS if w < original_width and w < WEBP_MAX_WIDTH]

    # من الأكبر إلى الأصغر، كل نسخة من سابقتها: نسخة واحدة بحجم الأصل في
    # الذاكرة بدل نسخة لكل عرض. reducing_gap يصغّر بالتجميع أولًا ثم Lanczos،
    # أسرع وأخفّ على الذاكرة بفرق غير مرئي.
    current = _prepare(image)
    variants = []
    for width in reversed(widths):
        height = max(1, round(original_height * width / original_width))
        current = current.resize((width, height), _resample(), reducing_gap=3.0)
        buffer = BytesIO()
        current.save(buffer, format="WEBP", quality=WEBP_QUALITY, method=4)

        name = _variant_name(media, width)
        if storage.exists(name):
            storage.delete(name)  # اسم ثابت: إعادة المعالجة تستبدل ولا تراكم
        saved = storage.save(name, ContentFile(buffer.getvalue()))
        variants.insert(0, {"width": width, "name": saved})
    del current

    for stale in previous - {item["name"] for item in variants}:
        try:
            storage.delete(stale)
        except Exception:  # noqa: BLE001
            logger.warning("تعذّر حذف نسخة قديمة %s", stale)
    return variants


def _prepare(image):
    """يحوّل إلى RGB، أو RGBA عند وجود شفافية فعلية.

    WebP يدعم قناة ألفا؛ التسطيح على خلفية بيضاء كان يرسم مربعًا أبيض
    حول الشعارات الشفافة فوق خلفية الموقع غير البيضاء.
    """
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        return image.convert("RGBA")
    return image.convert("RGB")


def _save_webp(media, image) -> bool:
    prepared = _prepare(image.copy())
    if prepared.width > WEBP_MAX_WIDTH:
        ratio = WEBP_MAX_WIDTH / prepared.width
        prepared = prepared.resize(
            (WEBP_MAX_WIDTH, int(prepared.height * ratio)), _resample()
        )

    buffer = BytesIO()
    prepared.save(buffer, format="WEBP", quality=WEBP_QUALITY, method=4)
    stem = Path(media.file.name).stem
    media.webp_version.save(f"{stem}.webp", ContentFile(buffer.getvalue()), save=False)
    return True


def _save_thumbnail(media, image) -> bool:
    prepared = _prepare(image.copy())
    prepared.thumbnail(THUMBNAIL_MAX, _resample())

    buffer = BytesIO()
    prepared.save(buffer, format="WEBP", quality=75, method=4)
    stem = Path(media.file.name).stem
    media.thumbnail.save(f"{stem}-thumb.webp", ContentFile(buffer.getvalue()), save=False)
    return True


def _resample():
    from PIL import Image

    return getattr(Image, "Resampling", Image).LANCZOS
