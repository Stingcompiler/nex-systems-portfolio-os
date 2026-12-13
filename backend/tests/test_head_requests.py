"""ردود HEAD بلا جسم على مستوى WSGI، كما يراها gunicorn.

عميل اختبار Django يحذف جسم HEAD بنفسه (conditional_content_removal)، فلا
يكشف الخلل. هنا نستدعي تطبيق WSGI مباشرة كما يفعل gunicorn: لو بقي الجسم
لردّ Next بـ 500 على كل HEAD لمسارات /api و/media.
"""

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.handlers.wsgi import WSGIHandler
from django.test import RequestFactory

pytestmark = pytest.mark.django_db


def _wsgi(method: str, path: str):
    environ = RequestFactory()._base_environ(REQUEST_METHOD=method, PATH_INFO=path)
    captured = {}

    def start_response(status, headers, exc_info=None):
        captured["status"] = status
        captured["headers"] = dict(headers)

    result = WSGIHandler()(environ, start_response)
    try:
        body = b"".join(result)
    finally:
        if hasattr(result, "close"):
            result.close()
    return captured["status"], captured["headers"], body


def test_head_on_api_sends_headers_without_body():
    get_status, get_headers, get_body = _wsgi("GET", "/api/v1/health/")
    status, headers, body = _wsgi("HEAD", "/api/v1/health/")

    assert get_body, "GET يجب أن يعيد جسمًا"
    assert status == get_status
    assert body == b""
    # الترويسات تصف ما كان GET سيرسله (RFC 9110)
    assert headers["Content-Type"] == get_headers["Content-Type"]
    assert headers["Content-Length"] == str(len(get_body))


def test_head_on_media_file_sends_no_body(settings, monkeypatch):
    # مسار /media يلتقط MEDIA_ROOT عند تحميل urls؛ نوجّهه إلى مجلد الاختبار المعزول
    from config import urls

    media = next(p for p in urls.urlpatterns if "media" in str(p.pattern))
    monkeypatch.setitem(media.default_args, "document_root", settings.MEDIA_ROOT)
    name = default_storage.save("library/webp/head-check.webp", ContentFile(b"RIFF0000WEBPVP8 data"))

    get_status, _, get_body = _wsgi("GET", f"/media/{name}")
    status, headers, body = _wsgi("HEAD", f"/media/{name}")

    assert get_status.startswith("200") and get_body
    assert status.startswith("200")
    assert body == b""
    assert headers["Content-Length"] == str(len(get_body))


def test_get_keeps_its_body():
    status, _, body = _wsgi("GET", "/api/v1/health/")

    assert status.startswith("200")
    assert b'"status"' in body
