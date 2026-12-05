"""نسخ احتياطي واستعادة من لوحة التحكم — صيغة محمولة بين الخوادم.

الملف ZIP واحد:

    manifest.json   وصف النسخة: الإصدار، التاريخ، الترحيلات، عدد السجلات
    data.json       البيانات كلها بصيغة تثبيتات Django (dumpdata)
    media/...       الملفات المرفوعة كما هي

الصيغة مستقلة عن محرّك قاعدة البيانات: نسخة من PostgreSQL تُستعاد في
SQLite والعكس. لذلك تصلح للنقل إلى خادم آخر: ثبّت الموقع فارغًا هناك، ادخل
بحساب المدير، ثم ارفع النسخة واستعدها.

ما لا يدخل النسخة:
- أنواع المحتوى والصلاحيات: تبنيها الترحيلات في كل خادم، والإشارة إليها
  بمفاتيح طبيعية (app_label/model) لا بأرقام تختلف بين الخوادم.
- الجلسات ورموز الدخول وسجل Django الإداري: مرتبطة بالخادم القديم.
  تُفرَّغ عند الاستعادة فيخرج الجميع ويدخلون من جديد.
- جداول django-q (المهام والجدولة): يعيد seed_groups بناءها في كل إقلاع.
"""

from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
import secrets
import shutil
import tempfile
import time
import zipfile
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path, PurePosixPath

from django.apps import apps
from django.conf import settings
from django.core import serializers
from django.core.management import call_command
from django.core.management.color import no_style
from django.db import connection, transaction
from django.db.migrations.recorder import MigrationRecorder
from django.db.models import signals as model_signals
from django.utils import timezone

FORMAT = "stingdev-backup"
FORMAT_VERSION = 1

#: تطبيقات لا تُنسخ ولا تُمس عند الاستعادة
UNTOUCHED_APPS = frozenset({"contenttypes", "django_q"})
UNTOUCHED_MODELS = frozenset({"auth.permission"})
#: تُفرَّغ عند الاستعادة ولا تُنسخ — بيانات خاصة بالخادم وجلساته
FLUSH_ONLY_APPS = frozenset({"sessions", "admin", "token_blacklist"})

NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}\.zip$")
UPLOAD_ID_RE = re.compile(r"^[a-f0-9]{32}$")

KIND_PREFIXES = {
    "backup": "backup-",
    "uploaded": "uploaded-",
    "pre-restore": "pre-restore-",
}


class BackupError(Exception):
    """خطأ يُعرض للمستخدم كما هو."""


class BackupBusy(BackupError):
    pass


# ---------------------------------------------------------------- المواضع


def backup_dir() -> Path:
    path = Path(settings.BACKUP_DIR)
    path.mkdir(parents=True, exist_ok=True)
    return path


def uploads_dir() -> Path:
    path = backup_dir() / ".uploads"
    path.mkdir(exist_ok=True)
    return path


def resolve(name: str) -> Path:
    """مسار نسخة محفوظة بالاسم — يرفض أي اسم قد يخرج من المجلد."""
    if not NAME_RE.match(name or ""):
        raise BackupError("اسم النسخة غير صالح")
    path = backup_dir() / name
    if not path.is_file():
        raise FileNotFoundError(name)
    return path


def _stamp() -> str:
    return timezone.localtime().strftime("%Y%m%d-%H%M%S")


def _unique(prefix: str) -> Path:
    base = backup_dir()
    path = base / f"{prefix}{_stamp()}.zip"
    counter = 2
    while path.exists():
        path = base / f"{prefix}{_stamp()}-{counter}.zip"
        counter += 1
    return path


@contextlib.contextmanager
def exclusive_lock():
    """قفل على مستوى الخادم: نسخة أو استعادة واحدة في وقت واحد.

    عمّال Gunicorn عمليات منفصلة، فالقفل ملف لا متغير في الذاكرة.
    """
    handle = open(backup_dir() / ".lock", "w")  # noqa: SIM115
    try:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise BackupBusy("عملية نسخ أو استعادة أخرى جارية الآن، أعد المحاولة بعد قليل") from exc
        yield
    finally:
        fcntl.flock(handle, fcntl.LOCK_UN)
        handle.close()


# ---------------------------------------------------------------- النماذج


def _label(model) -> str:
    return model._meta.label_lower


def _is_untouched(model) -> bool:
    return model._meta.app_label in UNTOUCHED_APPS or _label(model) in UNTOUCHED_MODELS


def dump_models() -> list:
    """النماذج التي تدخل النسخة، مرتبة بحيث تسبق المراجَعَةُ المراجِعة."""
    by_app: dict = {}
    for model in apps.get_models():
        meta = model._meta
        if meta.proxy or not meta.managed or _is_untouched(model):
            continue
        if meta.app_label in FLUSH_ONLY_APPS:
            continue
        by_app.setdefault(apps.get_app_config(meta.app_label), []).append(model)
    return serializers.sort_dependencies(by_app.items(), allow_cycles=True)


def flush_tables() -> list[str]:
    """الجداول التي تُفرَّغ قبل التحميل: نماذج النسخة وجداول الجلسات."""
    tables: set[str] = set()
    for model in apps.get_models(include_auto_created=True):
        meta = model._meta
        if meta.proxy or not meta.managed or _is_untouched(model):
            continue
        tables.add(meta.db_table)
    existing = set(connection.introspection.table_names())
    return sorted(tables & existing)


def applied_migrations() -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for app_label, name in MigrationRecorder(connection).applied_migrations():
        result.setdefault(app_label, []).append(name)
    return {app: sorted(names) for app, names in sorted(result.items())}


# ---------------------------------------------------------------- الإنشاء


def _media_files():
    root = Path(settings.MEDIA_ROOT)
    if not root.is_dir():
        return
    for path in sorted(root.rglob("*")):
        if path.is_file() and not path.is_symlink():
            yield path, path.relative_to(root).as_posix()


def create_backup(*, user=None, prefix: str = KIND_PREFIXES["backup"]) -> Path:
    """ينشئ نسخة كاملة في مجلد النسخ ويعيد مسارها.

    البيانات تُقرأ داخل معاملة واحدة كي تكون لقطة متسقة. الملف يُكتب باسم
    مؤقت ثم يُعاد تسميته، فلا تظهر في القائمة نسخة نصف مكتوبة.
    """
    target = _unique(prefix)
    partial = target.with_suffix(".zip.partial")
    counts: dict[str, int] = {}

    def objects():
        for model in dump_models():
            queryset = model._default_manager.order_by(model._meta.pk.name)
            count = 0
            for obj in queryset.iterator(chunk_size=500):
                count += 1
                yield obj
            if count:
                counts[_label(model)] = count

    try:
        with tempfile.TemporaryDirectory(dir=backup_dir()) as tmp:
            data_path = Path(tmp) / "data.json"
            with transaction.atomic(), open(data_path, "w", encoding="utf-8") as stream:
                serializers.serialize(
                    "json",
                    objects(),
                    stream=stream,
                    use_natural_foreign_keys=True,
                    use_natural_primary_keys=False,
                )
                migrations = applied_migrations()

            media_count = 0
            media_bytes = 0
            with zipfile.ZipFile(partial, "w", allowZip64=True) as archive:
                archive.write(data_path, "data.json", compress_type=zipfile.ZIP_DEFLATED)
                for path, relative in _media_files():
                    # الصور مضغوطة أصلًا: التخزين بلا ضغط أسرع بكثير وبالحجم نفسه
                    archive.write(path, f"media/{relative}", compress_type=zipfile.ZIP_STORED)
                    media_count += 1
                    media_bytes += path.stat().st_size

                manifest = {
                    "format": FORMAT,
                    "version": FORMAT_VERSION,
                    "created_at": timezone.now().isoformat(),
                    "created_by": getattr(user, "email", "") or "",
                    "site_url": settings.FRONTEND_URL,
                    "db_vendor": connection.vendor,
                    "migrations": migrations,
                    "counts": counts,
                    "records": sum(counts.values()),
                    "media_files": media_count,
                    "media_bytes": media_bytes,
                }
                archive.writestr(
                    "manifest.json",
                    json.dumps(manifest, ensure_ascii=False, indent=2),
                    compress_type=zipfile.ZIP_DEFLATED,
                )
        partial.rename(target)
    finally:
        partial.unlink(missing_ok=True)
    return target


# ---------------------------------------------------------------- القراءة والتحقق


@dataclass
class Inspected:
    manifest: dict
    warnings: list[str]


def _safe_member(name: str) -> bool:
    path = PurePosixPath(name)
    return not (
        name.startswith("/")
        or "\\" in name
        or ".." in path.parts
        or (path.parts and ":" in path.parts[0])
    )


def read_manifest(path: Path) -> dict:
    try:
        with zipfile.ZipFile(path) as archive:
            raw = archive.read("manifest.json")
    except (zipfile.BadZipFile, KeyError, OSError) as exc:
        raise BackupError("الملف ليس نسخة احتياطية من هذا الموقع") from exc
    try:
        manifest = json.loads(raw)
    except ValueError as exc:
        raise BackupError("وصف النسخة تالف") from exc
    if not isinstance(manifest, dict) or manifest.get("format") != FORMAT:
        raise BackupError("الملف ليس نسخة احتياطية من هذا الموقع")
    return manifest


def inspect(path: Path) -> Inspected:
    """يتحقق من سلامة الملف وتوافقه قبل لمس أي بيانات."""
    manifest = read_manifest(path)
    if int(manifest.get("version", 0)) > FORMAT_VERSION:
        raise BackupError("النسخة من إصدار أحدث من هذا الموقع — حدّث الموقع أولًا ثم أعد المحاولة")

    limit = settings.BACKUP_MAX_SIZE_MB * 1024 * 1024 * 4
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if "data.json" not in names:
            raise BackupError("النسخة ناقصة: لا تحوي ملف البيانات")
        total = 0
        for info in archive.infolist():
            if not _safe_member(info.filename):
                raise BackupError("النسخة تحوي مسارًا غير آمن")
            if info.filename not in {"manifest.json", "data.json"} and not info.filename.startswith(
                "media/"
            ):
                raise BackupError(f"النسخة تحوي ملفًا غير متوقع: {info.filename}")
            total += info.file_size
        # حماية من ملف مضغوط ينتفخ عند فكّه أضعاف حجمه
        if total > limit:
            raise BackupError("حجم النسخة بعد فكّها أكبر من المسموح")
        bad = archive.testzip()
        if bad:
            raise BackupError(f"النسخة تالفة عند الملف: {bad}")

    warnings: list[str] = []
    current = applied_migrations()
    backup_migrations = manifest.get("migrations") or {}
    # جداول لا تحملها النسخة لا يهم فرق ترحيلاتها
    installed = {config.label for config in apps.get_app_configs()} - UNTOUCHED_APPS - FLUSH_ONLY_APPS
    newer = []
    for app_label, names in backup_migrations.items():
        missing = set(names) - set(current.get(app_label, []))
        if missing and app_label in installed:
            newer.append(app_label)
    if newer:
        raise BackupError(
            "النسخة من إصدار أحدث من الموقع الحالي (" + "، ".join(sorted(newer)) + "). "
            "حدّث الموقع إلى آخر إصدار ثم أعد الاستعادة."
        )
    older = [
        app_label
        for app_label, names in current.items()
        if set(names) - set(backup_migrations.get(app_label, []))
        and app_label in backup_migrations
        and app_label in installed
    ]
    if older:
        warnings.append("النسخة من إصدار أقدم: الحقول الجديدة ستأخذ قيمها الافتراضية.")
    return Inspected(manifest=manifest, warnings=warnings)


def describe(path: Path) -> dict:
    """بيانات نسخة محفوظة للعرض في القائمة."""
    stat = path.stat()
    kind = next(
        (kind for kind, prefix in KIND_PREFIXES.items() if path.name.startswith(prefix)),
        "backup",
    )
    info = {
        "name": path.name,
        "kind": kind,
        "size": stat.st_size,
        "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.get_current_timezone()).isoformat(),
        "valid": True,
        "created_at": None,
        "created_by": "",
        "site_url": "",
        "records": None,
        "media_files": None,
    }
    try:
        manifest = read_manifest(path)
    except BackupError:
        info["valid"] = False
        return info
    info.update(
        created_at=manifest.get("created_at"),
        created_by=manifest.get("created_by", ""),
        site_url=manifest.get("site_url", ""),
        records=manifest.get("records"),
        media_files=manifest.get("media_files"),
    )
    return info


def list_backups() -> list[dict]:
    paths = [p for p in backup_dir().glob("*.zip") if p.is_file() and NAME_RE.match(p.name)]
    paths.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return [describe(p) for p in paths]


# ---------------------------------------------------------------- الرفع على أجزاء


def cleanup_stale_uploads(max_age_hours: int = 24) -> None:
    cutoff = time.time() - max_age_hours * 3600
    for part in uploads_dir().glob("*.part"):
        with contextlib.suppress(OSError):
            if part.stat().st_mtime < cutoff:
                part.unlink()


def receive_chunk(*, upload_id: str | None, offset: int, chunk, final: bool) -> dict:
    """يُلحق جزءًا بملف مرفوع ويعيد حالته.

    الرفع على أجزاء صغيرة لأن ملف نسخة كاملًا قد يتجاوز مهلة الخادم على
    اتصال بطيء. `offset` يمنع تكرار جزء أو تخطيه: إن لم يطابق حجم ما وصل
    يُرد الحجم الحالي فتستأنف الواجهة منه.
    """
    if upload_id is None:
        cleanup_stale_uploads()
        upload_id = secrets.token_hex(16)
        if offset != 0:
            raise BackupError("بداية الرفع يجب أن تكون من أول الملف")
    elif not UPLOAD_ID_RE.match(upload_id):
        raise BackupError("معرّف الرفع غير صالح")

    part = uploads_dir() / f"{upload_id}.part"
    current = part.stat().st_size if part.exists() else 0
    if offset != current:
        return {"upload_id": upload_id, "received": current, "mismatch": True}

    limit = settings.BACKUP_MAX_SIZE_MB * 1024 * 1024
    if current + chunk.size > limit:
        part.unlink(missing_ok=True)
        raise BackupError(f"الملف أكبر من الحد المسموح ({settings.BACKUP_MAX_SIZE_MB} ميغابايت)")

    with open(part, "ab") as handle:
        for piece in chunk.chunks():
            handle.write(piece)
    received = part.stat().st_size

    if not final:
        return {"upload_id": upload_id, "received": received}

    try:
        read_manifest(part)
    except BackupError:
        part.unlink(missing_ok=True)
        raise
    target = _unique(KIND_PREFIXES["uploaded"])
    os.replace(part, target)
    return {"upload_id": upload_id, "received": received, "backup": describe(target)}


# ---------------------------------------------------------------- الاستعادة


@contextlib.contextmanager
def muted_model_signals():
    """يوقف إشارات الحفظ والحذف أثناء التحميل.

    بدون ذلك يعامل كل سجل مستعاد كأنه جديد: بريد «طلب مشروع جديد» لكل طلب
    قديم، وملف عضو مكرر لكل مستخدم. التحميل يعيد البيانات كما كانت، فلا شيء
    يستحق إشارة.
    """
    signals = (
        model_signals.pre_save,
        model_signals.post_save,
        model_signals.pre_delete,
        model_signals.post_delete,
        model_signals.m2m_changed,
    )
    saved = []
    for signal in signals:
        with signal.lock:
            saved.append(signal.receivers)
            signal.receivers = []
            signal.sender_receivers_cache.clear()
    try:
        yield
    finally:
        for signal, receivers in zip(signals, saved, strict=True):
            with signal.lock:
                signal.receivers = receivers
                signal.sender_receivers_cache.clear()


def _flush_database() -> None:
    tables = flush_tables()
    statements = connection.ops.sql_flush(
        no_style(), tables, reset_sequences=False, allow_cascade=False
    )
    connection.ops.execute_sql_flush(statements)


def _restore_media(archive: zipfile.ZipFile) -> int:
    root = Path(settings.MEDIA_ROOT)
    root.mkdir(parents=True, exist_ok=True)
    resolved_root = root.resolve()
    restored = 0
    for info in archive.infolist():
        if info.is_dir() or not info.filename.startswith("media/"):
            continue
        relative = info.filename[len("media/") :]
        if not relative:
            continue
        destination = (root / relative).resolve()
        if resolved_root not in destination.parents:
            continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_name(destination.name + ".restoring")
        with archive.open(info) as source, open(temporary, "wb") as target:
            shutil.copyfileobj(source, target, length=1024 * 1024)
        os.replace(temporary, destination)
        restored += 1
    return restored


def restore_backup(path: Path, *, user=None, safety_backup: bool = True) -> dict:
    """يستبدل البيانات الحالية بمحتوى النسخة.

    الترتيب:
    1. فحص الملف وتوافقه — لا شيء يُمس إن فشل.
    2. نسخة أمان من الوضع الحالي (pre-restore-…) للتراجع.
    3. تفريغ الجداول وتحميل البيانات في معاملة واحدة: الفشل يرجع كل شيء.
    4. الملفات بعد نجاح البيانات فقط، وتُكتب فوق الموجود ولا يُحذف شيء.
    """
    inspected = inspect(path)
    safety = create_backup(user=user, prefix=KIND_PREFIXES["pre-restore"]) if safety_backup else None

    with tempfile.TemporaryDirectory(dir=backup_dir()) as tmp:
        data_path = Path(tmp) / "data.json"
        with zipfile.ZipFile(path) as archive:
            with archive.open("data.json") as source, open(data_path, "wb") as target:
                shutil.copyfileobj(source, target, length=1024 * 1024)

            try:
                with muted_model_signals(), transaction.atomic():
                    _flush_database()
                    call_command(
                        "loaddata",
                        str(data_path),
                        ignorenonexistent=True,
                        verbosity=0,
                    )
            except Exception as exc:  # noqa: BLE001 — يُعرض للمستخدم ويُرجع كل شيء
                raise BackupError(
                    "فشل تحميل البيانات، ولم يتغير شيء في الموقع. التفاصيل: " + str(exc)[:300]
                ) from exc

            media = _restore_media(archive)

    return {
        "records": inspected.manifest.get("records"),
        "media_files": media,
        "warnings": inspected.warnings,
        "safety_backup": describe(safety) if safety else None,
        "source_created_at": inspected.manifest.get("created_at"),
    }


__all__ = [
    "BackupBusy",
    "BackupError",
    "create_backup",
    "exclusive_lock",
    "list_backups",
    "receive_chunk",
    "resolve",
    "restore_backup",
    "describe",
]
