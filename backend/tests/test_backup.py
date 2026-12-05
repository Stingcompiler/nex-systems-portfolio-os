"""النسخ الاحتياطي والاستعادة من لوحة التحكم."""

import io
import json
import zipfile
from pathlib import Path

import pytest
from django.core import mail
from django.core.management import call_command

from apps.accounts.models import MemberProfile, User
from apps.core import backup
from apps.core.models.content import FAQ
from apps.core.models.system import AuditLog
from apps.crm.models import ContactMessage

pytestmark = pytest.mark.django_db

LIST_URL = "/api/v1/backups/"
UPLOAD_URL = "/api/v1/backups/upload/"


@pytest.fixture(autouse=True)
def backup_dir(settings, tmp_path):
    settings.BACKUP_DIR = str(tmp_path / "backups")
    return Path(settings.BACKUP_DIR)


@pytest.fixture
def admin(db, make_user):
    call_command("seed_groups", verbosity=0)
    return make_user("admin@example.com", role="super_admin", full_name="المدير")


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


def _media(settings, relative: str, content: bytes):
    path = Path(settings.MEDIA_ROOT) / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


# ---------------------------------------------------------------- الصلاحيات


def test_backups_reject_anonymous(api_client):
    assert api_client.get(LIST_URL).status_code == 401


def test_backups_reject_non_super_admin(api_client, make_user):
    call_command("seed_groups", verbosity=0)
    editor = make_user("editor@example.com", role="content_manager")
    _login(api_client, editor)
    assert api_client.get(LIST_URL).status_code == 403
    assert api_client.post(LIST_URL).status_code == 403


# ---------------------------------------------------------------- الإنشاء والتنزيل


def test_create_list_and_download(api_client, admin, settings):
    FAQ.objects.create(question_ar="سؤال", answer_ar="جواب")
    _media(settings, "projects/cover.webp", b"image-bytes")
    _login(api_client, admin)

    created = api_client.post(LIST_URL)
    assert created.status_code == 201, created.data
    name = created.data["name"]
    assert name.startswith("backup-") and created.data["valid"]
    assert created.data["media_files"] == 1
    assert created.data["created_by"] == admin.email

    listed = api_client.get(LIST_URL).data["results"]
    assert [item["name"] for item in listed] == [name]

    download = api_client.get(f"{LIST_URL}{name}/download/")
    assert download.status_code == 200
    assert download["Cache-Control"] == "no-store"
    with zipfile.ZipFile(io.BytesIO(b"".join(download.streaming_content))) as archive:
        names = set(archive.namelist())
        manifest = json.loads(archive.read("manifest.json"))
        data = json.loads(archive.read("data.json"))
    assert {"manifest.json", "data.json", "media/projects/cover.webp"} <= names
    models = {row["model"] for row in data}
    assert "core.faq" in models and "accounts.user" in models
    # ما يخص الخادم لا يدخل النسخة
    assert not models & {"contenttypes.contenttype", "auth.permission", "sessions.session"}
    assert not any(model.startswith(("token_blacklist.", "django_q.")) for model in models)
    assert manifest["counts"]["core.faq"] == 1
    assert AuditLog.objects.filter(action=AuditLog.Action.BACKUP).exists()


def test_backup_dir_is_not_public_media(settings):
    assert not str(Path(settings.BACKUP_DIR).resolve()).startswith(str(Path(settings.MEDIA_ROOT).resolve()))


def test_download_rejects_path_tricks(api_client, admin):
    _login(api_client, admin)
    assert api_client.get(f"{LIST_URL}..%2Fdb.sqlite3/download/").status_code in (400, 404)
    assert api_client.get(f"{LIST_URL}missing.zip/download/").status_code == 404


# ---------------------------------------------------------------- الاستعادة


def test_restore_round_trip(api_client, admin, settings, backup_dir):
    FAQ.objects.create(question_ar="القديم", answer_ar="جواب")
    ContactMessage.objects.create(name="عميل", email="client@example.com", message="مرحبا")
    _media(settings, "projects/cover.webp", b"original")
    path = backup.create_backup(user=admin)
    profiles_before = MemberProfile.objects.count()

    # تغييرات بعد النسخة يجب أن تختفي بالاستعادة
    FAQ.objects.all().delete()
    FAQ.objects.create(question_ar="جديد بعد النسخة")
    _media(settings, "projects/cover.webp", b"changed")
    mail.outbox.clear()

    _login(api_client, admin)
    response = api_client.post(
        f"{LIST_URL}{path.name}/restore/",
        {"password": admin.raw_password, "confirm": "استعادة"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["logged_out"] is True
    assert response.cookies["access_token"].value == ""

    assert list(FAQ.objects.values_list("question_ar", flat=True)) == ["القديم"]
    assert ContactMessage.objects.count() == 1
    assert (Path(settings.MEDIA_ROOT) / "projects/cover.webp").read_bytes() == b"original"
    # الإشارات موقوفة أثناء التحميل: لا بريد عن رسائل قديمة ولا ملفات أعضاء مكررة
    assert mail.outbox == []
    assert MemberProfile.objects.count() == profiles_before
    assert User.objects.filter(email=admin.email).exists()

    # نسخة أمان من الوضع السابق للتراجع
    safety = response.data["safety_backup"]
    assert safety["name"].startswith("pre-restore-")
    assert (backup_dir / safety["name"]).exists()
    assert AuditLog.objects.filter(action=AuditLog.Action.RESTORE).exists()


def test_restore_requires_password_and_confirmation(api_client, admin):
    path = backup.create_backup(user=admin)
    _login(api_client, admin)
    url = f"{LIST_URL}{path.name}/restore/"

    wrong_password = api_client.post(url, {"password": "nope", "confirm": "استعادة"}, format="json")
    assert wrong_password.status_code == 400
    assert "password" in wrong_password.data["errors"]

    wrong_confirm = api_client.post(url, {"password": admin.raw_password, "confirm": "نعم"}, format="json")
    assert wrong_confirm.status_code == 400


def test_failed_load_changes_nothing(api_client, admin, backup_dir):
    FAQ.objects.create(question_ar="يبقى")
    broken = backup_dir / "uploaded-broken.zip"
    backup_dir.mkdir(parents=True, exist_ok=True)
    good = backup.create_backup(user=admin)
    with zipfile.ZipFile(good) as source, zipfile.ZipFile(broken, "w") as target:
        target.writestr("manifest.json", source.read("manifest.json"))
        target.writestr("data.json", '[{"model": "core.faq", "pk": 1, "fields": {"scope": "global", "service": ["no-such-slug"]}}]')

    _login(api_client, admin)
    response = api_client.post(
        f"{LIST_URL}{broken.name}/restore/",
        {"password": admin.raw_password, "confirm": "استعادة"},
        format="json",
    )
    assert response.status_code == 400
    assert "لم يتغير شيء" in response.data["detail"]
    assert list(FAQ.objects.values_list("question_ar", flat=True)) == ["يبقى"]


def test_inspect_rejects_unsafe_archives(admin, backup_dir):
    good = backup.create_backup(user=admin)
    manifest = zipfile.ZipFile(good).read("manifest.json")

    traversal = backup_dir / "uploaded-traversal.zip"
    with zipfile.ZipFile(traversal, "w") as archive:
        archive.writestr("manifest.json", manifest)
        archive.writestr("data.json", "[]")
        archive.writestr("media/../../evil.py", "x")
    with pytest.raises(backup.BackupError, match="غير آمن"):
        backup.inspect(traversal)

    unexpected = backup_dir / "uploaded-unexpected.zip"
    with zipfile.ZipFile(unexpected, "w") as archive:
        archive.writestr("manifest.json", manifest)
        archive.writestr("data.json", "[]")
        archive.writestr("start.sh", "x")
    with pytest.raises(backup.BackupError, match="غير متوقع"):
        backup.inspect(unexpected)


def test_inspect_rejects_backup_from_newer_version(admin, backup_dir):
    good = backup.create_backup(user=admin)
    manifest = json.loads(zipfile.ZipFile(good).read("manifest.json"))
    manifest["migrations"]["core"].append("9999_from_the_future")
    newer = backup_dir / "uploaded-newer.zip"
    with zipfile.ZipFile(newer, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
        archive.writestr("data.json", "[]")
    with pytest.raises(backup.BackupError, match="أحدث"):
        backup.inspect(newer)


# ---------------------------------------------------------------- الرفع على أجزاء


def _chunk(data: bytes, name: str = "part"):
    from django.core.files.uploadedfile import SimpleUploadedFile

    return SimpleUploadedFile(name, data, content_type="application/octet-stream")


def test_chunked_upload(api_client, admin, backup_dir):
    source = backup.create_backup(user=admin).read_bytes()
    first, second = source[: len(source) // 2], source[len(source) // 2 :]
    _login(api_client, admin)

    start = api_client.post(UPLOAD_URL, {"offset": 0, "chunk": _chunk(first)}, format="multipart")
    assert start.status_code == 200, start.data
    upload_id = start.data["upload_id"]
    assert start.data["received"] == len(first)

    # جزء مكرر أو قافز: يُرد الحجم الحالي ولا يُلحق شيء
    repeated = api_client.post(
        UPLOAD_URL,
        {"upload_id": upload_id, "offset": 0, "chunk": _chunk(first)},
        format="multipart",
    )
    assert repeated.status_code == 409
    assert repeated.data["received"] == len(first)

    done = api_client.post(
        UPLOAD_URL,
        {"upload_id": upload_id, "offset": len(first), "final": True, "chunk": _chunk(second)},
        format="multipart",
    )
    assert done.status_code == 200, done.data
    stored = done.data["backup"]
    assert stored["name"].startswith("uploaded-") and stored["valid"]
    assert (backup_dir / stored["name"]).read_bytes() == source


def test_upload_rejects_non_backup_file(api_client, admin, backup_dir):
    _login(api_client, admin)
    response = api_client.post(
        UPLOAD_URL,
        {"offset": 0, "final": True, "chunk": _chunk(b"not a zip")},
        format="multipart",
    )
    assert response.status_code == 400
    assert not list(backup_dir.glob("uploaded-*.zip"))


def test_upload_rejects_bad_upload_id(api_client, admin):
    _login(api_client, admin)
    response = api_client.post(
        UPLOAD_URL,
        {"upload_id": "../../etc", "offset": 0, "chunk": _chunk(b"x")},
        format="multipart",
    )
    assert response.status_code == 400


# ---------------------------------------------------------------- الرموز


def test_token_revoked_when_password_hash_changes(api_client, admin):
    """رقم المستخدم بعد الاستعادة قد يعود لشخص آخر: الرمز القديم لا يفتح حسابه."""
    _login(api_client, admin)
    assert api_client.get(LIST_URL).status_code == 200
    admin.set_password("AnotherPass!2026")
    admin.save(update_fields=["password"])
    assert api_client.get(LIST_URL).status_code == 401
