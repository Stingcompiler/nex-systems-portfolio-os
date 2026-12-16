"""L1-003: ملفات /media/ القابلة لتنفيذ سكربت لا تُنفَّذ على أصل الموقع."""

from pathlib import Path

import pytest


@pytest.fixture
def media_files(isolated_media_root):
    root = Path(isolated_media_root)
    root.mkdir(parents=True, exist_ok=True)
    (root / "page.html").write_text("<script>alert(1)</script>")
    (root / "logo.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"/>')
    (root / "photo.webp").write_bytes(b"RIFF\x00\x00\x00\x00WEBPVP8 ")
    (root / "contract.pdf").write_bytes(b"%PDF-1.4\n")
    return root


def test_html_is_downloaded_and_sandboxed(client, media_files):
    response = client.get("/media/page.html")
    assert response.status_code == 200
    assert response["Content-Disposition"] == "attachment"
    assert response["Content-Security-Policy"].startswith("sandbox")
    assert response["X-Content-Type-Options"] == "nosniff"


def test_svg_still_renders_but_cannot_run_scripts(client, media_files):
    response = client.get("/media/logo.svg")
    assert response.status_code == 200
    assert response["Content-Type"].startswith("image/svg+xml")
    assert not response.get("Content-Disposition", "").startswith("attachment")
    assert response["Content-Security-Policy"].startswith("sandbox")


@pytest.mark.parametrize("name", ["photo.webp", "contract.pdf"])
def test_images_and_documents_are_served_as_before(client, media_files, name):
    response = client.get(f"/media/{name}")
    assert response.status_code == 200
    assert not response.get("Content-Disposition", "").startswith("attachment")
    assert "Content-Security-Policy" not in response


def test_missing_file_is_404(client, media_files):
    assert client.get("/media/nope.png").status_code == 404


def test_traversal_is_still_refused(client, media_files):
    assert client.get("/media/../settings.py").status_code in (400, 404)
