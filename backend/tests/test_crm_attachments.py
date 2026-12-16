"""L1-002: مرفقات CRM خاصة، تُنزَّل فقط عبر رابط محمي بصلاحية CRM."""

import re
from io import StringIO
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command

from apps.crm.models import CrmAttachment, Lead, ProjectRequest, RequestAttachment
from apps.crm.storage import private_media_root

pytestmark = pytest.mark.django_db

ATTACHMENTS_URL = "/api/v1/crm/attachments/"
PDF = b"%PDF-1.4\n% contract\n"


@pytest.fixture
def seeded(db):
    call_command("seed_groups", verbosity=0)


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


@pytest.fixture
def crm_client(api_client, seeded, make_user):
    return _login(api_client, make_user(email="crm@example.com", role="crm_manager"))


@pytest.fixture
def lead(db):
    return Lead.objects.create(name="عميل", email="lead@example.com")


def _upload(client, lead, name="عقد العميل.pdf", content=PDF):
    return client.post(
        ATTACHMENTS_URL,
        {"lead": lead.pk, "file": SimpleUploadedFile(name, content)},
        format="multipart",
    )


def _content(response) -> bytes:
    return b"".join(response.streaming_content)


def _legacy_file(relative: str, content: bytes = PDF) -> Path:
    from django.conf import settings

    path = Path(settings.MEDIA_ROOT) / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


# ------------------------------------------------ سلوك قائم يبقى كما هو


def test_crm_staff_uploads_and_lists_attachment(crm_client, lead):
    response = _upload(crm_client, lead)

    assert response.status_code == 201, response.data
    assert response.data["name"] == "عقد العميل.pdf"
    assert response.data["lead"] == lead.pk
    assert "file" not in response.data

    listing = crm_client.get(ATTACHMENTS_URL, {"lead": lead.pk})
    assert listing.status_code == 200
    assert [item["id"] for item in listing.data["results"]] == [response.data["id"]]
    assert set(listing.data["results"][0]) == {"id", "lead", "client", "file_url", "name", "created_at"}


def test_non_crm_roles_cannot_use_attachments(api_client, seeded, make_user, lead):
    _login(api_client, make_user(email="cm@example.com", role="content_manager"))
    assert _upload(api_client, lead).status_code == 403


# ------------------------------------------------ L1-002: التخزين الخاص


def test_upload_goes_to_private_storage_with_random_name(crm_client, lead, settings):
    response = _upload(crm_client, lead)
    attachment = CrmAttachment.objects.get(pk=response.data["id"])

    assert re.fullmatch(r"crm/\d{4}/\d{2}/[0-9a-f]{32}\.pdf", attachment.file.name)
    stored = Path(private_media_root()) / attachment.file.name
    assert stored.read_bytes() == PDF
    assert not (Path(settings.MEDIA_ROOT) / attachment.file.name).exists()
    assert response.data["file_url"] == f"/api/v1/crm/attachments/crm/{attachment.pk}/download/"


def test_crm_staff_downloads_with_original_name(crm_client, lead):
    attachment_id = _upload(crm_client, lead).data["id"]

    response = crm_client.get(f"/api/v1/crm/attachments/crm/{attachment_id}/download/")

    assert response.status_code == 200
    assert _content(response) == PDF
    assert response["Content-Disposition"].startswith("attachment")
    assert "filename*=utf-8''" in response["Content-Disposition"]
    assert response["X-Content-Type-Options"] == "nosniff"
    assert "no-store" in response["Cache-Control"]


def test_download_requires_crm_permission(api_client, crm_client, seeded, make_user, lead):
    attachment_id = _upload(crm_client, lead).data["id"]
    url = f"/api/v1/crm/attachments/crm/{attachment_id}/download/"
    crm_client.post("/api/v1/auth/logout/")
    api_client.cookies.clear()

    assert api_client.get(url).status_code in (401, 403)
    _login(api_client, make_user(email="editor@example.com", role="content_manager"))
    assert api_client.get(url).status_code == 403


def test_private_file_is_not_reachable_through_media(crm_client, lead, client, settings):
    attachment = CrmAttachment.objects.get(pk=_upload(crm_client, lead).data["id"])
    relative = Path(private_media_root()).relative_to(settings.MEDIA_ROOT).as_posix()

    assert client.get(f"/media/{relative}/{attachment.file.name}").status_code == 404


@pytest.mark.parametrize("path", ["crm/2025/05/contract.pdf", "./crm/2025/05/contract.pdf", "CRM/2025/05/contract.pdf", "requests/2025/05/contract.pdf"])
def test_legacy_public_paths_are_closed(client, path):
    _legacy_file("crm/2025/05/contract.pdf")
    _legacy_file("requests/2025/05/contract.pdf")

    assert client.get(f"/media/{path}").status_code == 404


def test_other_media_still_served(client):
    _legacy_file("library/document/2025/05/brochure.pdf")
    assert client.get("/media/library/document/2025/05/brochure.pdf").status_code == 200


def test_legacy_file_downloads_through_protected_view(crm_client, lead):
    _legacy_file("crm/2025/05/contract.pdf")
    attachment = CrmAttachment.objects.create(lead=lead, file="crm/2025/05/contract.pdf", name="contract.pdf")

    response = crm_client.get(f"/api/v1/crm/attachments/crm/{attachment.pk}/download/")

    assert response.status_code == 200
    assert _content(response) == PDF


def test_missing_file_and_unknown_kind_are_404(crm_client, lead):
    attachment = CrmAttachment.objects.create(lead=lead, file="crm/2025/05/gone.pdf", name="gone.pdf")

    assert crm_client.get(f"/api/v1/crm/attachments/crm/{attachment.pk}/download/").status_code == 404
    assert crm_client.get(f"/api/v1/crm/attachments/other/{attachment.pk}/download/").status_code in (403, 404)


def test_request_attachment_url_points_to_protected_download(crm_client):
    request = ProjectRequest.objects.create(
        project_type="system", description="نظام مدرسي", email="c@example.com", status="new"
    )
    _legacy_file("requests/2025/05/brief.pdf")
    attachment = RequestAttachment.objects.create(
        request=request, file="requests/2025/05/brief.pdf", original_name="brief.pdf", size=len(PDF)
    )

    detail = crm_client.get(f"/api/v1/project-requests/{request.pk}/")
    url = detail.data["attachments"][0]["file_url"]

    assert url == f"/api/v1/crm/attachments/request/{attachment.pk}/download/"
    response = crm_client.get(url)
    assert response.status_code == 200
    assert _content(response) == PDF


# ------------------------------------------------ L1-002: التحقق من الرفع


@pytest.mark.parametrize(
    ("name", "content"),
    [
        ("page.html", b"<script>alert(1)</script>"),
        ("fake.pdf", b"<html>not a pdf</html>"),
        ("tool.exe", b"MZ\x90\x00"),
    ],
)
def test_upload_type_is_validated(crm_client, lead, name, content):
    response = _upload(crm_client, lead, name=name, content=content)

    assert response.status_code == 400
    assert "file" in response.data["errors"]
    assert CrmAttachment.objects.count() == 0


def test_upload_size_is_validated(crm_client, lead, settings):
    settings.MAX_UPLOAD_SIZE_MB = 1
    response = _upload(crm_client, lead, content=PDF + b"0" * (1024 * 1024))

    assert response.status_code == 400


# ------------------------------------------------ L1-002: أمر النقل


def test_move_command_moves_legacy_files_and_is_idempotent(lead, settings):
    old_path = _legacy_file("crm/2025/05/contract.pdf")
    attachment = CrmAttachment.objects.create(lead=lead, file="crm/2025/05/contract.pdf", name="")
    request = ProjectRequest.objects.create(
        project_type="system", description="نظام مدرسي", email="c@example.com", status="new"
    )
    old_request_path = _legacy_file("requests/2025/05/brief.pdf")
    request_attachment = RequestAttachment.objects.create(
        request=request, file="requests/2025/05/brief.pdf", original_name="brief.pdf"
    )

    out = StringIO()
    call_command("move_crm_attachments", "--dry-run", stdout=out)
    attachment.refresh_from_db()
    assert attachment.file.name == "crm/2025/05/contract.pdf"
    assert old_path.exists()

    call_command("move_crm_attachments", stdout=StringIO())
    attachment.refresh_from_db()
    request_attachment.refresh_from_db()

    assert re.fullmatch(r"crm/\d{4}/\d{2}/[0-9a-f]{32}\.pdf", attachment.file.name)
    assert attachment.name == "contract.pdf"
    assert (Path(private_media_root()) / attachment.file.name).read_bytes() == PDF
    assert not old_path.exists()
    assert request_attachment.file.name.startswith("requests/")
    assert request_attachment.original_name == "brief.pdf"
    assert not old_request_path.exists()

    moved_name = attachment.file.name
    out = StringIO()
    call_command("move_crm_attachments", stdout=out)
    attachment.refresh_from_db()
    assert attachment.file.name == moved_name
    assert "0" in out.getvalue()
