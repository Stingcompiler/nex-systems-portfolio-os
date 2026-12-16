"""اختبارات مكتبة الوسائط: التحقق من الملفات والمعالجة والصلاحيات."""

from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command

from apps.media_library.models import MediaFile

pytestmark = pytest.mark.django_db

UPLOAD_URL = "/api/v1/media/upload/"
MEDIA_URL = "/api/v1/media/"


def make_png(size: tuple[int, int] = (64, 48)) -> bytes:
    from PIL import Image

    buffer = BytesIO()
    Image.new("RGB", size, (37, 99, 235)).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture
def manager(db, make_user):
    call_command("seed_groups", verbosity=0)
    return make_user(email="media@example.com", role="content_manager")


@pytest.fixture
def manager_client(api_client, manager):
    response = api_client.post(
        "/api/v1/auth/login/",
        {"email": manager.email, "password": manager.raw_password},
        format="json",
    )
    assert response.status_code == 200
    return api_client


# --------------------------------------------------------------- الرفع الصحيح


def test_uploading_a_valid_image_succeeds(manager_client):
    upload = SimpleUploadedFile("logo.png", make_png(), content_type="image/png")

    response = manager_client.post(
        UPLOAD_URL, {"file": upload, "alt_ar": "شعار", "alt_en": "Logo"}, format="multipart"
    )

    assert response.status_code == 201, response.data
    media = MediaFile.objects.get()
    assert media.file_type == "image"
    assert media.original_name == "logo.png"
    assert media.size > 0
    assert media.alt_ar == "شعار"


def test_stored_filename_is_generated_not_user_supplied(manager_client):
    upload = SimpleUploadedFile("../../evil name.png", make_png(), content_type="image/png")

    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    media = MediaFile.objects.get()
    assert "evil" not in media.file.name
    assert ".." not in media.file.name
    assert media.file.name.endswith(".png")


def test_image_processing_fills_dimensions_and_derivatives(manager_client):
    upload = SimpleUploadedFile("photo.png", make_png((200, 120)), content_type="image/png")

    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    media = MediaFile.objects.get()
    assert media.width == 200
    assert media.height == 120
    assert media.webp_version, "يجب توليد نسخة WebP"
    assert media.thumbnail, "يجب توليد مصغّرة"


def test_upload_response_already_points_at_the_webp_version(manager_client):
    """المعالجة داخل طلب الرفع: لا تعتمد على عامل خلفي قد لا يعمل في الإنتاج."""
    upload = SimpleUploadedFile("cover.png", make_png((300, 200)), content_type="image/png")

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 201, response.data
    assert response.data["url"].endswith(".webp")
    assert response.data["width"] == 300


def test_transparent_logo_keeps_its_alpha_in_webp(manager_client):
    from PIL import Image

    buffer = BytesIO()
    Image.new("RGBA", (80, 80), (30, 106, 79, 0)).save(buffer, format="PNG")
    upload = SimpleUploadedFile("logo.png", buffer.getvalue(), content_type="image/png")

    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    media = MediaFile.objects.get()
    with Image.open(media.webp_version) as webp:
        assert webp.mode == "RGBA"
        assert webp.getpixel((0, 0))[3] == 0, "الشفافية يجب ألا تُسطَّح على خلفية بيضاء"


def test_process_media_command_backfills_unprocessed_images(manager_client, settings, monkeypatch):
    from django.core.management import call_command

    # صورة رُفعت أيام العامل الغائب: لا معالجة مضمّنة ولا طابور يعمل
    settings.MEDIA_PROCESS_INLINE = False
    monkeypatch.setattr("apps.media_library.serializers.async_task", lambda *a, **k: None)
    upload = SimpleUploadedFile("old.png", make_png((120, 90)), content_type="image/png")
    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")
    media = MediaFile.objects.get()
    assert not media.webp_version

    call_command("process_media", verbosity=0)

    media.refresh_from_db()
    assert media.webp_version
    assert media.width == 120


# ------------------------------------------------------- نسخ العرض المحدود


def _upload_png(client, name, size):
    upload = SimpleUploadedFile(name, make_png(size), content_type="image/png")
    response = client.post(UPLOAD_URL, {"file": upload}, format="multipart")
    assert response.status_code == 201, response.data
    return response


def test_upload_generates_width_limited_variants_without_upscaling(manager_client):
    from PIL import Image

    response = _upload_png(manager_client, "wide.png", (1200, 750))

    media = MediaFile.objects.get()
    assert [item["width"] for item in media.variants] == [480, 720, 1080]
    for item in media.variants:
        assert item["name"].endswith(f"-{item['width']}w.webp")
        with Image.open(media.webp_version.storage.open(item["name"])) as variant:
            assert variant.format == "WEBP"
            assert variant.size == (item["width"], round(750 * item["width"] / 1200))

    # المسلسل: العروض تصاعديًا، والأخير نسخة WebP الكاملة نفسها
    srcset = response.data["srcset"]
    assert [entry["width"] for entry in srcset] == [480, 720, 1080, 1200]
    assert srcset[-1]["url"] == response.data["url"]
    assert all(entry["url"].endswith(".webp") for entry in srcset)


def test_small_image_gets_no_variants_and_an_empty_srcset(manager_client):
    response = _upload_png(manager_client, "small.png", (300, 200))

    assert MediaFile.objects.get().variants == []
    assert response.data["srcset"] == []


def test_svg_has_no_variants(manager_client):
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'
    upload = SimpleUploadedFile("icon.svg", svg, content_type="image/svg+xml")
    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 201, response.data
    assert response.data["srcset"] == []


def test_reprocessing_replaces_variants_instead_of_piling_them_up(manager_client):
    from apps.media_library.tasks import process_media_image

    _upload_png(manager_client, "cover.png", (1000, 600))
    media = MediaFile.objects.get()
    first = [item["name"] for item in media.variants]
    storage = media.webp_version.storage

    assert process_media_image(media.pk)

    media.refresh_from_db()
    current = [item["name"] for item in media.variants]
    assert [item["width"] for item in media.variants] == [480, 720]
    assert all(storage.exists(name) for name in current)
    assert all(storage.exists(name) is (name in current) for name in first), "نسخ قديمة يتيمة"


def test_process_media_backfills_only_missing_variants(manager_client):
    """صور عولجت قبل النسخ: تُضاف لها النسخ دون إعادة كتابة WebP أو المصغّرة."""
    _upload_png(manager_client, "legacy.png", (900, 500))
    _upload_png(manager_client, "done.png", (800, 400))
    legacy = MediaFile.objects.get(original_name="legacy.png")
    done = MediaFile.objects.get(original_name="done.png")
    storage = legacy.webp_version.storage
    for item in legacy.variants:
        storage.delete(item["name"])
    MediaFile.objects.filter(pk=legacy.pk).update(variants=None)
    webp_before, thumb_before = legacy.webp_version.name, legacy.thumbnail.name
    done_before = done.variants

    call_command("process_media", verbosity=0)

    legacy.refresh_from_db()
    done.refresh_from_db()
    assert [item["width"] for item in legacy.variants] == [480, 720]
    assert all(storage.exists(item["name"]) for item in legacy.variants)
    assert legacy.webp_version.name == webp_before
    assert legacy.thumbnail.name == thumb_before
    assert done.variants == done_before, "ما له نسخ لا يُمَسّ"

    # تكرار الأمر لا يفعل شيئًا
    updated = legacy.updated_at
    call_command("process_media", verbosity=0)
    legacy.refresh_from_db()
    assert legacy.updated_at == updated


def test_process_media_backfill_marks_small_images_as_done(manager_client):
    _upload_png(manager_client, "tiny.png", (200, 100))
    MediaFile.objects.update(variants=None)

    call_command("process_media", verbosity=0)

    assert MediaFile.objects.get().variants == []


def test_alt_text_follows_the_request_language(manager_client):
    upload = SimpleUploadedFile("x.png", make_png(), content_type="image/png")
    manager_client.post(
        UPLOAD_URL, {"file": upload, "alt_ar": "صورة", "alt_en": "Picture"}, format="multipart"
    )

    arabic = manager_client.get(MEDIA_URL, HTTP_ACCEPT_LANGUAGE="ar")
    english = manager_client.get(MEDIA_URL, HTTP_ACCEPT_LANGUAGE="en")

    assert arabic.data["results"][0]["alt"] == "صورة"
    assert english.data["results"][0]["alt"] == "Picture"


# --------------------------------------------------------------- الرفض الأمني


def test_extension_that_lies_about_content_is_rejected(manager_client):
    """ملف تنفيذي يتنكر بامتداد صورة."""
    upload = SimpleUploadedFile(
        "payload.png", b"MZ\x90\x00\x03\x00\x00\x00fake-exe", content_type="image/png"
    )

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 400
    assert MediaFile.objects.count() == 0


def test_disallowed_extension_is_rejected(manager_client):
    upload = SimpleUploadedFile("script.php", b"<?php echo 1; ?>", content_type="text/plain")

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 400
    assert "php" in str(response.data["errors"]) or "php" in response.data["detail"]


def test_svg_with_embedded_script_is_rejected(manager_client):
    malicious = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    upload = SimpleUploadedFile("icon.svg", malicious, content_type="image/svg+xml")

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 400
    assert MediaFile.objects.count() == 0


def test_svg_with_event_handler_is_rejected(manager_client):
    malicious = b'<svg xmlns="http://www.w3.org/2000/svg"><rect onload="alert(1)"/></svg>'
    upload = SimpleUploadedFile("icon.svg", malicious, content_type="image/svg+xml")

    assert manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart").status_code == 400


def test_clean_svg_is_accepted(manager_client):
    clean = b'<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'
    upload = SimpleUploadedFile("shape.svg", clean, content_type="image/svg+xml")

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 201
    assert MediaFile.objects.get().file_type == "image"


def test_oversized_file_is_rejected(manager_client, settings):
    settings.MAX_UPLOAD_SIZE_MB = 1
    big = SimpleUploadedFile("big.pdf", b"%PDF" + b"0" * (2 * 1024 * 1024), "application/pdf")

    response = manager_client.post(UPLOAD_URL, {"file": big}, format="multipart")

    assert response.status_code == 400
    assert "ميغابايت" in str(response.data)


# --------------------------------------------------------------- الصلاحيات


def test_anonymous_visitors_cannot_upload(api_client):
    upload = SimpleUploadedFile("logo.png", make_png(), content_type="image/png")

    response = api_client.post(UPLOAD_URL, {"file": upload}, format="multipart")
    assert response.status_code in (401, 403)


def test_plain_members_cannot_browse_the_library(api_client, make_user):
    member = make_user(email="member2@example.com", role="member")
    api_client.post(
        "/api/v1/auth/login/",
        {"email": member.email, "password": member.raw_password},
        format="json",
    )

    assert api_client.get(MEDIA_URL).status_code == 403


# --------------------------------------------------------------- الحذف


def test_deleting_a_file_in_use_requires_confirmation(manager_client):
    upload = SimpleUploadedFile("used.png", make_png(), content_type="image/png")
    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    media = MediaFile.objects.get()
    MediaFile.objects.filter(pk=media.pk).update(usage_count=3)

    blocked = manager_client.delete(f"{MEDIA_URL}{media.pk}/")
    assert blocked.status_code == 409
    assert MediaFile.objects.filter(pk=media.pk).exists()

    forced = manager_client.delete(f"{MEDIA_URL}{media.pk}/?force=true")
    assert forced.status_code == 204
    assert not MediaFile.objects.filter(pk=media.pk).exists()


def test_unused_file_deletes_directly(manager_client):
    upload = SimpleUploadedFile("unused.png", make_png(), content_type="image/png")
    manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")
    media = MediaFile.objects.get()

    assert manager_client.delete(f"{MEDIA_URL}{media.pk}/").status_code == 204


def test_plain_post_to_the_collection_is_not_allowed(manager_client):
    response = manager_client.post(MEDIA_URL, {}, format="multipart")
    assert response.status_code == 405


# --------------------------------------------------------------- التعديل والاستخدام والتصفية


def _upload(client, name="photo.png", **extra):
    upload = SimpleUploadedFile(name, make_png(), content_type="image/png")
    response = client.post(UPLOAD_URL, {"file": upload, **extra}, format="multipart")
    assert response.status_code == 201, response.data
    return MediaFile.objects.get(pk=response.data["id"])


def test_alt_and_title_editable_with_json_patch(manager_client):
    media = _upload(manager_client)
    response = manager_client.patch(
        f"{MEDIA_URL}{media.pk}/",
        {"alt_ar": "واجهة الاستقبال", "alt_en": "Reception screen", "title_ar": "الاستقبال"},
        format="json",
    )
    assert response.status_code == 200, response.data
    media.refresh_from_db()
    assert media.alt_ar == "واجهة الاستقبال"
    assert media.alt_en == "Reception screen"
    assert media.title_ar == "الاستقبال"


def test_missing_alt_filter_lists_images_without_arabic_alt(manager_client):
    _upload(manager_client, "with-alt.png", alt_ar="وصف")
    bare = _upload(manager_client, "bare.png")
    results = manager_client.get(MEDIA_URL, {"missing_alt": "true"}).data["results"]
    assert [item["id"] for item in results] == [bare.pk]


def test_usages_and_delete_guard_follow_real_relations(manager_client):
    from apps.portfolio.models import Project

    media = _upload(manager_client)
    Project.objects.create(title_ar="مشروع بغلاف", slug="with-cover", cover_image=media)

    usages = manager_client.get(f"{MEDIA_URL}{media.pk}/usages/").data
    assert usages["count"] == 1
    assert usages["results"][0]["title"] == "مشروع بغلاف"
    assert usages["results"][0]["href"] == "/dashboard/content/projects?edit=with-cover"

    # usage_count في القاعدة صفر، والحذف يُمنع رغم ذلك لأن الغلاف مستخدم فعلًا
    blocked = manager_client.delete(f"{MEDIA_URL}{media.pk}/")
    assert blocked.status_code == 409
    assert blocked.data["usage_count"] == 1


# --- L1-004: SVG بقائمة سماح ومحلّل XML آمن بدل التعبير النمطي ---

_SVG_NS = 'xmlns="http://www.w3.org/2000/svg"'
_XLINK = 'xmlns:xlink="http://www.w3.org/1999/xlink"'

_SVG_BYPASSES = {
    # بادئة غير `svg:` تخفي script عن التعبير النمطي القديم
    "prefixed_script": f'<svg {_SVG_NS}><x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script></svg>',
    "xhtml_script": f'<svg {_SVG_NS}><h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(1)</h:script></svg>',
    "entity_javascript_href": f'<svg {_SVG_NS} {_XLINK}><use xlink:href="javascript&#58;alert(1)"/></svg>',
    "entity_javascript_style": f'<svg {_SVG_NS}><rect style="fill:url(javascript&#58;alert(1))"/></svg>',
    "payload_after_512kb": f'<svg {_SVG_NS}><!--{"A" * (600 * 1024)}--><script>alert(1)</script></svg>',
    "prefixed_foreign_object": f'<svg {_SVG_NS}><s:foreignObject xmlns:s="http://www.w3.org/2000/svg"><p xmlns="http://www.w3.org/1999/xhtml">x</p></s:foreignObject></svg>',
    "doctype_entities": f'<!DOCTYPE svg [<!ENTITY a "b">]><svg {_SVG_NS}><text>&a;</text></svg>',
    "external_entity": f'<!DOCTYPE svg [<!ENTITY a SYSTEM "file:///etc/passwd">]><svg {_SVG_NS}><text>&a;</text></svg>',
    "stylesheet_pi": f'<?xml-stylesheet href="https://evil.example/x.css"?><svg {_SVG_NS}/>',
    "uppercase_handler": f'<svg {_SVG_NS} ONLOAD="alert(1)"/>',
    "external_href": f'<svg {_SVG_NS}><image href="https://evil.example/x.png"/></svg>',
    "svg_data_uri_in_use": f'<svg {_SVG_NS}><use href="data:image/svg+xml;base64,PHN2Zy8+#x"/></svg>',
    "external_css_url": f'<svg {_SVG_NS}><rect style="fill:url(https://evil.example/x)"/></svg>',
    "style_import": f'<svg {_SVG_NS}><style>@import url(https://evil.example/x.css);</style></svg>',
    "css_expression": f'<svg {_SVG_NS}><rect style="width:expression(alert(1))"/></svg>',
    "animate_href": f'<svg {_SVG_NS}><animate attributeName="href" to="javascript:alert(1)"/></svg>',
    "set_href": f'<svg {_SVG_NS}><set attributeName="href" to="javascript:alert(1)"/></svg>',
    "unknown_element": f'<svg {_SVG_NS}><iframe src="https://evil.example"/></svg>',
}

_SVG_CLEAN = {
    "icon_paths": f'<?xml version="1.0" encoding="UTF-8"?><svg {_SVG_NS} viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M0 0h24v24H0z" fill="none"/><path transform="rotate(45 12 12)" d="M12 2L2 22h20z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    "gradients_and_use": f'<svg {_SVG_NS} {_XLINK} viewBox="0 0 10 10"><defs><linearGradient id="g" x1="0" x2="1" gradientTransform="rotate(90)"><stop offset="0" stop-color="#fff"/><stop offset="1" style="stop-color:#000"/></linearGradient><radialGradient id="r"><stop offset="0"/></radialGradient><symbol id="s" viewBox="0 0 2 2"><circle r="1" cx="1" cy="1"/></symbol></defs><rect fill="url(#g)" style="fill: url(\'#r\')" width="10" height="10"/><use href="#s"/><use xlink:href="#s" x="2"/></svg>',
    "embedded_png": f'<svg {_SVG_NS} viewBox="0 0 1 1"><image href="data:image/png;base64,iVBORw0KGgo=" width="1" height="1"/></svg>',
    "inkscape_export": (
        f'<svg {_SVG_NS} xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" '
        'xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" '
        'xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" '
        'xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" '
        'inkscape:version="1.3" sodipodi:docname="logo.svg">'
        '<sodipodi:namedview inkscape:zoom="1"/><metadata><rdf:RDF><cc:Work rdf:about="">'
        '<dc:format>image/svg+xml</dc:format></cc:Work></rdf:RDF></metadata>'
        '<g inkscape:label="Layer 1" inkscape:groupmode="layer"><rect width="1" height="1"/></g></svg>'
    ),
    "illustrator_export": (
        '<?xml version="1.0" encoding="utf-8"?><!-- Generator: Adobe Illustrator -->'
        f'<svg version="1.1" id="Layer_1" {_SVG_NS} x="0px" y="0px" viewBox="0 0 10 10" '
        'style="enable-background:new 0 0 10 10;" xml:space="preserve">'
        '<style type="text/css">.st0{fill:#2563EB;}</style>'
        '<g data-name="Group"><path class="st0" d="M0 0h10v10z"/></g></svg>'
    ),
    "spinner": f'<svg {_SVG_NS} viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="#000"><animateTransform attributeName="transform" type="rotate" from="0 5 5" to="360 5 5" dur="1s" repeatCount="indefinite"/></circle></svg>',
    "text_and_clip": f'<svg {_SVG_NS} viewBox="0 0 50 10"><clipPath id="c"><rect width="50" height="10"/></clipPath><g clip-path="url(#c)"><text x="0" y="8" font-family="sans-serif" font-size="8" text-anchor="start">مرحبا</text></g></svg>',
}


@pytest.mark.parametrize("name", sorted(_SVG_BYPASSES))
def test_svg_bypass_is_rejected(manager_client, name):
    upload = SimpleUploadedFile(
        f"{name}.svg", _SVG_BYPASSES[name].encode("utf-8"), content_type="image/svg+xml"
    )

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 400, name
    assert "رُفض لأسباب أمنية" in str(response.data)
    assert MediaFile.objects.count() == 0


@pytest.mark.parametrize("name", sorted(_SVG_CLEAN))
def test_normal_svg_is_accepted(manager_client, name):
    upload = SimpleUploadedFile(
        f"{name}.svg", _SVG_CLEAN[name].encode("utf-8"), content_type="image/svg+xml"
    )

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 201, (name, response.data)


@pytest.mark.parametrize("content", [b"not xml at all", b"<svg><rect/></svg>", b"<html/>"])
def test_non_svg_content_is_rejected_as_invalid(manager_client, content):
    upload = SimpleUploadedFile("fake.svg", content, content_type="image/svg+xml")

    response = manager_client.post(UPLOAD_URL, {"file": upload}, format="multipart")

    assert response.status_code == 400
    assert "ليس SVG صالحًا" in str(response.data)
