"""إعادة معالجة صور المكتبة التي لم تُعالَج.

الإنتاج عمل مدة بلا عامل خلفي، فتراكمت صور خام. يُشغَّل مرة بعد النشر:

    python manage.py process_media            # الناقص فقط، ويمكن تكراره بأمان
    python manage.py process_media --all      # كل الصور من جديد

الوضع الافتراضي على مرحلتين: الصور بلا أبعاد أو بلا WebP تُعالَج كاملة، ثم
المعالَجة سابقًا بلا نسخ عرض محدود (variants فارغة القيمة) تُولَّد لها النسخ
وحدها — دون إعادة كتابة WebP أو المصغّرة فلا تتغير روابطهما.
"""

from django.core.management.base import BaseCommand
from django.db.models import Q

from apps.media_library.models import MediaFile
from apps.media_library.tasks import ensure_media_variants, process_media_image


class Command(BaseCommand):
    help = "يولّد الأبعاد والمصغّرة ونسخة WebP ونسخ العرض المحدود لصور المكتبة"

    def add_arguments(self, parser):
        parser.add_argument("--all", action="store_true", help="أعد معالجة كل الصور لا الناقصة فقط")

    def handle(self, *args, **options):
        queryset = MediaFile.objects.filter(file_type=MediaFile.FileType.IMAGE).exclude(
            file__iendswith=".svg"
        )
        missing_variants = None
        if not options["all"]:
            unprocessed = Q(webp_version="") | Q(webp_version__isnull=True) | Q(width__isnull=True)
            missing_variants = queryset.exclude(unprocessed).filter(variants__isnull=True)
            queryset = queryset.filter(unprocessed)

        total = queryset.count()
        done = 0
        for media in queryset.iterator():
            before = media.size
            if process_media_image(media.pk):
                media.refresh_from_db()
                after = media.webp_version.size if media.webp_version else before
                done += 1
                self.stdout.write(
                    f"  ✓ {media.original_name or media.file.name}: "
                    f"{before // 1024}KB → {after // 1024}KB"
                )
            else:
                self.stdout.write(self.style.WARNING(f"  ✗ {media.original_name or media.file.name}"))

        self.stdout.write(self.style.SUCCESS(f"عولجت {done} من {total} صورة."))

        if missing_variants is None:
            return
        # تُقيَّم بعد المرحلة الأولى؛ ما عولج فيها صارت له variants
        total = missing_variants.count()
        done = 0
        for media in missing_variants.iterator():
            if ensure_media_variants(media.pk):
                media.refresh_from_db()
                done += 1
                widths = ", ".join(str(item["width"]) for item in media.variants or []) or "—"
                self.stdout.write(f"  ✓ {media.original_name or media.file.name}: {widths}")
            else:
                self.stdout.write(self.style.WARNING(f"  ✗ {media.original_name or media.file.name}"))
        self.stdout.write(self.style.SUCCESS(f"وُلّدت نسخ العرض لـ {done} من {total} صورة."))
