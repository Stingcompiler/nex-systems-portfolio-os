"""اختبارات الـ API العام للمحتوى: الخدمات والمشاريع والإعدادات."""

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.core.models.content import PageSection
from apps.core.models.settings import SiteSettings
from apps.portfolio.enums import (
    PROJECT_TYPE_LABELS_EN,
    SECTOR_LABELS_EN,
    ProjectType,
    Sector,
)
from apps.portfolio.models import Project, Service, Technology

pytestmark = pytest.mark.django_db

SERVICES_URL = "/api/v1/services/"
SOLUTIONS_URL = "/api/v1/solutions/"
PROJECTS_URL = "/api/v1/projects/"
SETTINGS_URL = "/api/v1/settings/"
SECTIONS_URL = "/api/v1/sections/"
TECHNOLOGIES_URL = "/api/v1/technologies/"

AR = {"HTTP_ACCEPT_LANGUAGE": "ar"}
EN = {"HTTP_ACCEPT_LANGUAGE": "en"}


@pytest.fixture
def content(db):
    call_command("seed_groups", verbosity=0)
    call_command("seed_content", verbosity=0)


@pytest.fixture
def content_manager(content, make_user):
    return make_user(email="content@example.com", role="content_manager")


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


# --------------------------------------------------------------- القراءة العامة


def test_services_are_readable_without_authentication(api_client, content):
    response = api_client.get(SERVICES_URL, **AR)

    assert response.status_code == 200
    assert response.data["count"] >= 4
    assert all(item["kind"] == "service" for item in response.data["results"])


def test_solutions_endpoint_only_returns_solutions(api_client, content):
    response = api_client.get(SOLUTIONS_URL, **AR)

    assert response.status_code == 200
    assert response.data["count"] >= 2
    assert all(item["kind"] == "solution" for item in response.data["results"])


def test_drafts_never_appear_in_public_listings(api_client, content):
    draft_count = Service.objects.filter(is_published=False).count()
    assert draft_count > 0, "التهيئة يجب أن تُنشئ مسودات"

    slugs = set()
    for url in (SERVICES_URL, SOLUTIONS_URL):
        response = api_client.get(url, {"page_size": 100}, **AR)
        slugs |= {item["slug"] for item in response.data["results"]}

    draft_slugs = set(
        Service.objects.filter(is_published=False).values_list("slug", flat=True)
    )
    assert slugs & draft_slugs == set()


def test_draft_detail_returns_404_for_anonymous_visitors(api_client, content):
    draft = Service.objects.filter(is_published=False).first()

    assert api_client.get(f"{SERVICES_URL}{draft.slug}/").status_code == 404


def test_content_manager_can_see_drafts(api_client, content_manager):
    draft = Service.objects.filter(is_published=False, kind="service").first()
    _login(api_client, content_manager)

    response = api_client.get(f"{SERVICES_URL}{draft.slug}/")
    assert response.status_code == 200


def test_scheduled_content_stays_hidden_until_its_time(api_client, content):
    service = Service.objects.filter(is_published=True, kind="service").first()
    service.published_at = timezone.now() + timezone.timedelta(days=3)
    service.save(update_fields=["published_at"])

    assert api_client.get(f"{SERVICES_URL}{service.slug}/").status_code == 404


# --------------------------------------------------------------- الترجمة


def test_fields_follow_the_accept_language_header(api_client, content):
    arabic = api_client.get(f"{SERVICES_URL}web-development/", **AR)
    english = api_client.get(f"{SERVICES_URL}web-development/", **EN)

    assert arabic.data["title"] == "تطوير المواقع وتطبيقات الويب"
    assert english.data["title"] == "Web & Web Application Development"
    assert arabic.data["title"] != english.data["title"]


def test_missing_translation_falls_back_to_arabic(api_client, content):
    service = Service.objects.get(slug="web-development")
    service.title_en = ""
    service.save(update_fields=["title_en"])

    response = api_client.get(f"{SERVICES_URL}web-development/", **EN)
    assert response.data["title"] == "تطوير المواقع وتطبيقات الويب"


def test_json_lists_are_localized_too(api_client, content):
    arabic = api_client.get(f"{SERVICES_URL}web-development/", **AR)
    english = api_client.get(f"{SERVICES_URL}web-development/", **EN)

    ar_feature = arabic.data["features"][0]
    en_feature = english.data["features"][0]

    assert "title" in ar_feature and "title_ar" not in ar_feature
    assert ar_feature["title"] != en_feature["title"]
    # المخرجات مخزّنة بصيغة {"ar": ..., "en": ...} وتُختصر إلى نص
    assert isinstance(arabic.data["deliverables"][0], str)


def test_service_decision_fields_are_localized(api_client, content):
    from apps.portfolio.models import Service

    Service.objects.filter(slug="web-development").update(
        problem_ar="موقع قديم بطيء", problem_en="A slow legacy site",
        audience=[{"ar": "المدارس", "en": "Schools"}],
        client_inputs=[{"ar": "الشعار", "en": "Your logo"}],
        pricing_approach_ar="بحسب عدد الشاشات", pricing_approach_en="By screen count",
    )
    arabic = api_client.get(f"{SERVICES_URL}web-development/", **AR).data
    english = api_client.get(f"{SERVICES_URL}web-development/", **EN).data

    assert arabic["problem"] == "موقع قديم بطيء"
    assert english["audience"] == ["Schools"]
    assert english["client_inputs"] == ["Your logo"]
    assert english["pricing_approach"] == "By screen count"


def test_service_decision_fields_are_empty_by_default(api_client, content):
    data = api_client.get(f"{SERVICES_URL}mobile-app-development/", **AR).data
    assert data["problem"] == "" and data["audience"] == [] and data["client_inputs"] == []


def test_choice_labels_follow_the_request_language(api_client, content):
    project = Project.objects.get(slug="number-one-schools")

    arabic = api_client.get(PROJECTS_URL, {"search": project.title_ar}, **AR)
    english = api_client.get(PROJECTS_URL, {"page_size": 100}, **EN)

    ar_item = next(i for i in arabic.data["results"] if i["slug"] == project.slug)
    en_item = next(i for i in english.data["results"] if i["slug"] == project.slug)
    assert ar_item["sector_display"] == project.get_sector_display()
    assert en_item["sector_display"] == SECTOR_LABELS_EN[project.sector]
    assert en_item["project_type_display"] == PROJECT_TYPE_LABELS_EN[project.project_type]

    services = api_client.get(SERVICES_URL, {"page_size": 100}, **EN).data["results"]
    assert all(
        s["sector_display"] == SECTOR_LABELS_EN[s["sector"]] for s in services if s["sector"]
    )


def test_every_choice_has_an_english_label():
    assert set(SECTOR_LABELS_EN) == set(Sector.values)
    assert set(PROJECT_TYPE_LABELS_EN) == set(ProjectType.values)


def test_response_declares_its_content_language(api_client, content):
    response = api_client.get(SERVICES_URL, **EN)
    assert response["Content-Language"] == "en"


# --------------------------------------------------------------- البحث


def test_search_ignores_hamza_and_diacritics(api_client, content):
    """المطلب الأساسي: البحث بلا همزات يجد المحتوى المكتوب بها."""
    response = api_client.get(PROJECTS_URL, {"search": "الامارات"}, **AR)

    assert response.status_code == 200
    assert response.data["count"] == 1
    assert response.data["results"][0]["slug"] == "eust-academic-platform"


def test_search_matches_ta_marbuta_variants(api_client, content):
    with_ta = api_client.get(SOLUTIONS_URL, {"search": "مدرسة"}, **AR)
    with_ha = api_client.get(SOLUTIONS_URL, {"search": "مدرسه"}, **AR)

    assert with_ta.data["count"] == with_ha.data["count"] >= 1


def test_search_narrows_results_with_every_word(api_client, content):
    broad = api_client.get(SERVICES_URL, {"search": "تطوير"}, **AR)
    narrow = api_client.get(SERVICES_URL, {"search": "تطوير الموبايل"}, **AR)

    assert narrow.data["count"] <= broad.data["count"]


def test_empty_search_returns_everything(api_client, content):
    all_items = api_client.get(SERVICES_URL, **AR)
    empty_search = api_client.get(SERVICES_URL, {"search": "  "}, **AR)

    assert all_items.data["count"] == empty_search.data["count"]


# --------------------------------------------------------------- الفلترة


def test_projects_filter_by_sector_and_technology(api_client, content):
    by_sector = api_client.get(PROJECTS_URL, {"sector": "education"}, **AR)
    by_technology = api_client.get(PROJECTS_URL, {"technology": "django"}, **AR)

    assert by_sector.data["count"] == 2
    assert by_technology.data["count"] == 2


def test_featured_projects_endpoint(api_client, content):
    response = api_client.get(f"{PROJECTS_URL}featured/", **AR)

    assert response.status_code == 200
    assert len(response.data) == 2


def test_technologies_filter_by_category(api_client, content):
    response = api_client.get(TECHNOLOGIES_URL, {"category": "backend"}, **AR)

    assert response.status_code == 200
    assert response.data["count"] >= 3
    assert all(item["category"] == "backend" for item in response.data["results"])


# --------------------------------------------------------------- التفاصيل و SEO


def test_service_detail_includes_technologies_projects_and_seo(api_client, content):
    response = api_client.get(f"{SOLUTIONS_URL}school-management-system/", **AR)

    assert response.status_code == 200
    assert len(response.data["technologies"]) > 0
    assert len(response.data["related_projects"]) > 0
    assert response.data["seo"]["title"]
    assert response.data["seo"]["description"]


def test_project_detail_hides_client_name_without_permission(api_client, content):
    project = Project.objects.get(slug="number-one-schools")
    project.client_permission = False
    project.save()

    response = api_client.get(f"{PROJECTS_URL}number-one-schools/", **AR)

    assert response.status_code == 200
    assert response.data["client_name"] == ""


def test_project_detail_shows_client_name_with_permission(api_client, content):
    response = api_client.get(f"{PROJECTS_URL}number-one-schools/", **AR)
    assert response.data["client_name"] == "مدارس ومعاهد نمبر ون"


# --------------------------------------------------------------- الإعدادات


def test_public_settings_never_leak_internal_fields(api_client, content):
    response = api_client.get(SETTINGS_URL, **AR)

    assert response.status_code == 200
    assert response.data["site_name"] == "ستينج سيستم"
    for hidden in ("email_from_address", "email_from_name", "id"):
        assert hidden not in response.data


def test_settings_are_not_editable_by_anonymous_visitors(api_client, content):
    response = api_client.patch(SETTINGS_URL, {"site_name_ar": "مخترق"}, format="json")

    assert response.status_code in (401, 403)
    assert SiteSettings.load().site_name_ar == "ستينج سيستم"


def test_superuser_sees_the_full_settings_record_on_request(api_client, content, make_user):
    admin = make_user(email="root@example.com", role="super_admin", is_superuser=True)
    _login(api_client, admin)

    response = api_client.get(SETTINGS_URL, {"full": "true"})
    assert "email_from_address" in response.data
    assert "no-store" in response["Cache-Control"]


def test_superuser_gets_the_public_shape_by_default(api_client, content, make_user):
    """الشريط الجانبي يقرأ الإعدادات بلا full: الشعار كائن بعنوان لا رقم."""
    from apps.media_library.models import MediaFile

    logo = MediaFile.objects.create(title_ar="شعار", file="library/image/logo.svg")
    SiteSettings.objects.filter(pk=SiteSettings.load().pk).update(logo_light=logo)
    admin = make_user(email="root@example.com", role="super_admin", is_superuser=True)
    _login(api_client, admin)

    data = api_client.get(SETTINGS_URL).data
    assert "email_from_address" not in data
    assert data["logo_light"]["url"].endswith("logo.svg")


# --------------------------------------------------------------- الأقسام


def test_home_sections_are_ordered(api_client, content):
    """قوائم الإعدادات تُعاد بلا ترقيم صفحات — القائمة نفسها هي الاستجابة."""
    response = api_client.get(SECTIONS_URL, {"page": "home"}, **AR)

    assert response.status_code == 200
    assert isinstance(response.data, list)
    orders = [item["display_order"] for item in response.data]
    assert orders == sorted(orders)
    assert response.data[0]["key"] == "hero"


def test_sections_can_be_filtered_by_page_without_clashing_with_pagination(
    api_client, content
):
    """`page` هنا اسم حقل لا رقم صفحة — سبب إلغاء الترقيم على هذا المورد."""
    response = api_client.get(SECTIONS_URL, {"page": "home"}, **AR)

    assert response.status_code == 200
    assert {item["page"] for item in response.data} == {"home"}


def test_section_reorder_requires_permission(api_client, content):
    ids = list(PageSection.objects.values_list("id", flat=True))

    response = api_client.post(f"{SECTIONS_URL}reorder/", {"order": ids}, format="json")
    assert response.status_code in (401, 403)


def test_section_reorder_applies_the_new_order(api_client, content_manager):
    _login(api_client, content_manager)
    ids = list(
        PageSection.objects.filter(page="home").order_by("display_order").values_list("id", flat=True)
    )
    reversed_ids = list(reversed(ids))

    response = api_client.post(
        f"{SECTIONS_URL}reorder/", {"order": reversed_ids}, format="json"
    )

    assert response.status_code == 200
    stored = list(
        PageSection.objects.filter(page="home").order_by("display_order").values_list("id", flat=True)
    )
    assert stored == reversed_ids


def test_section_reorder_rejects_unknown_ids(api_client, content_manager):
    _login(api_client, content_manager)

    response = api_client.post(f"{SECTIONS_URL}reorder/", {"order": [999999]}, format="json")
    assert response.status_code == 400


# --------------------------------------------------------------- حماية النشر


def test_publishing_thin_content_is_now_allowed(api_client, content_manager):
    # النشر أصبح اختياريًا بلا حد أدنى للمحتوى — الصفحة الرقيقة تُنشر.
    draft = Service.objects.filter(is_published=False).first()
    _login(api_client, content_manager)

    response = api_client.post(f"{SERVICES_URL}{draft.slug}/publish/")

    assert response.status_code == 200
    draft.refresh_from_db()
    assert draft.is_published is True


def test_publishing_succeeds_once_content_is_sufficient(api_client, content_manager):
    draft = Service.objects.filter(is_published=False).first()
    draft.description_ar = " ".join(["كلمة"] * 150)
    draft.features = [{"title_ar": f"ميزة {i}"} for i in range(3)]
    draft.save()
    _login(api_client, content_manager)

    response = api_client.post(f"{SERVICES_URL}{draft.slug}/publish/")

    assert response.status_code == 200
    draft.refresh_from_db()
    assert draft.is_published is True
    assert draft.published_at is not None


def test_serializer_allows_publishing_thin_content_on_update(api_client, content_manager):
    # لم يعد المسلسل يمنع نشر محتوى رقيق عبر PATCH — النشر اختياري.
    draft = Service.objects.filter(is_published=False).first()
    _login(api_client, content_manager)

    response = api_client.patch(
        f"{SERVICES_URL}{draft.slug}/", {"is_published": True}, format="json"
    )

    assert response.status_code == 200
    draft.refresh_from_db()
    assert draft.is_published is True


def test_updating_service_with_technologies_succeeds(api_client, content, content_manager):
    # ربط تقنيات (حقل m2m) عبر PATCH كان يسبّب 500 في التحقق — يجب أن ينجح.
    from apps.portfolio.models import Technology

    service = Service.objects.first()
    tech_ids = list(Technology.objects.values_list("id", flat=True)[:2])
    _login(api_client, content_manager)

    response = api_client.patch(
        f"{SERVICES_URL}{service.slug}/",
        {"technologies": tech_ids, "related_projects": []},
        format="json",
    )

    assert response.status_code == 200, response.data
    service.refresh_from_db()
    assert set(service.technologies.values_list("id", flat=True)) == set(tech_ids)


# --------------------------------------------------------------- الصلاحيات


def test_anonymous_visitors_cannot_create_content(api_client, content):
    response = api_client.post(
        SERVICES_URL, {"title_ar": "خدمة", "short_description_ar": "وصف"}, format="json"
    )
    assert response.status_code in (401, 403)


def test_plain_members_cannot_create_content(api_client, content, make_user):
    member = make_user(email="plain-member@example.com", role="member")
    _login(api_client, member)

    response = api_client.post(
        SERVICES_URL, {"title_ar": "خدمة", "short_description_ar": "وصف"}, format="json"
    )
    assert response.status_code == 403


def test_content_manager_can_create_a_draft_service(api_client, content_manager):
    _login(api_client, content_manager)

    response = api_client.post(
        SERVICES_URL,
        {
            "title_ar": "خدمة جديدة",
            "title_en": "New Service",
            "short_description_ar": "وصف مختصر للخدمة الجديدة",
            "kind": "service",
        },
        format="json",
    )

    assert response.status_code == 201, response.data
    created = Service.objects.get(title_ar="خدمة جديدة")
    assert created.slug == "new-service"
    assert created.is_published is False
    assert created.created_by == content_manager


def test_slug_is_generated_from_arabic_when_english_is_missing(api_client, content_manager):
    _login(api_client, content_manager)

    response = api_client.post(
        SERVICES_URL,
        {"title_ar": "نظام إدارة المخازن", "short_description_ar": "وصف", "kind": "service"},
        format="json",
    )

    assert response.status_code == 201
    slug = Service.objects.get(title_ar="نظام إدارة المخازن").slug
    assert slug and all(character.isascii() for character in slug)


# --------------------------------------------------------------- الأداء


def test_service_listing_does_not_scale_queries_with_row_count(
    api_client, content, django_assert_max_num_queries
):
    """حارس ضد استعلامات N+1 عند إضافة خدمات جديدة."""
    with django_assert_max_num_queries(8):
        response = api_client.get(SERVICES_URL, {"page_size": 50}, **AR)
    assert response.status_code == 200


def test_project_listing_prefetches_technologies(
    api_client, content, django_assert_max_num_queries
):
    with django_assert_max_num_queries(8):
        response = api_client.get(PROJECTS_URL, {"page_size": 50}, **AR)
    assert response.status_code == 200


# --------------------------------------------------------------- التهيئة


def test_seeding_twice_does_not_duplicate_records(content):
    before = (Service.objects.count(), Project.objects.count(), Technology.objects.count())
    call_command("seed_content", verbosity=0)
    after = (Service.objects.count(), Project.objects.count(), Technology.objects.count())

    assert before == after


def test_every_seeded_published_service_meets_the_content_bar(content):
    for service in Service.objects.filter(is_published=True):
        assert service.publication_blockers() == [], service.slug


# --------------------------------------------------------------- العرض الإداري والتخزين


def test_admin_view_with_expired_cookie_asks_for_refresh(api_client, content):
    # اللوحة تجدد الجلسة عند 401؛ البيانات العامة الصامتة كانت تُعرض كأنها كاملة
    api_client.cookies["access_token"] = "expired-or-invalid"
    response = api_client.get(f"{SERVICES_URL}?full=true")
    assert response.status_code == 401


def test_public_read_with_expired_cookie_still_works(api_client, content):
    api_client.cookies["access_token"] = "expired-or-invalid"
    response = api_client.get(SERVICES_URL)
    assert response.status_code == 200
    assert "is_published" not in response.data["results"][0]


def test_admin_view_is_never_cached(api_client, content_manager):
    _login(api_client, content_manager)
    admin = api_client.get(f"{SERVICES_URL}?full=true")
    assert admin.status_code == 200
    assert "is_published" in admin.data["results"][0]
    assert admin["Cache-Control"] == "private, no-store"


def test_anonymous_public_read_is_cacheable(api_client, content):
    response = api_client.get(SERVICES_URL)
    assert response["Cache-Control"].startswith("public, max-age=")


# --------------------------------------------------------------- اسم العميل والمنتجات


def _project(**fields):
    defaults = {
        "title_ar": "مشروع",
        "summary_ar": "ملخص",
        "client_name": "عميل",
        "is_published": True,
        "published_at": timezone.now(),
    }
    return Project.objects.create(**{**defaults, **fields})


def test_client_name_stays_hidden_without_permission(db):
    project = _project(client_permission=False)
    assert project.is_anonymized is True
    assert project.public_client_name == ""


def test_granting_permission_later_reveals_the_client_name(db):
    # التجهيل كان أثرًا آليًا لغياب الإذن: منحه لاحقًا يُظهر الاسم دون خطوة أخرى
    project = _project(client_permission=False)
    project.client_permission = True
    project.save()
    project.refresh_from_db()
    assert project.is_anonymized is False
    assert project.public_client_name == "عميل"


def test_explicit_anonymity_survives_while_permission_stands(db):
    project = _project(client_permission=True)
    project.is_anonymized = True
    project.save()
    project.refresh_from_db()
    assert project.public_client_name == ""


def test_products_filter_returns_only_our_products(api_client, db):
    _project(slug="client-work", title_ar="عمل لعميل")
    _project(slug="our-product", title_ar="منتجنا", offering="product")
    response = api_client.get("/api/v1/projects/?is_product=true", **AR)
    assert response.status_code == 200
    results = response.data["results"]
    assert [item["slug"] for item in results] == ["our-product"]
    assert results[0]["is_product"] is True


# --------------------------------------------------------------- الحفظ من اللوحة يعود كما حُفظ (ST-01)


def test_resource_saved_from_dashboard_reads_back_in_full(api_client, content, make_user):
    from apps.media_library.models import MediaFile

    admin = make_user(email="admin@example.com", role="super_admin", is_superuser=True, is_staff=True)
    _login(api_client, admin)
    pdf = MediaFile.objects.create(file="library/docs/guide.pdf", file_type="document", original_name="guide.pdf")
    payload = {
        "title_ar": "دليل اختيار النظام", "title_en": "System buying guide",
        "description_ar": "وصف عربي", "description_en": "English description",
        "kind": "pdf", "file": pdf.pk, "display_order": 3, "is_published": True,
    }
    created = api_client.post("/api/v1/resources/?full=true", payload, format="json")
    assert created.status_code == 201, created.data
    slug = created.data["slug"]

    read = api_client.get(f"/api/v1/resources/{slug}/?full=true")
    for key in ("title_ar", "title_en", "description_ar", "description_en", "display_order", "is_published"):
        assert read.data[key] == payload[key], key
    assert read.data["file"] == pdf.pk

    updated = api_client.patch(f"/api/v1/resources/{slug}/?full=true", {"title_ar": "دليل محدّث"}, format="json")
    assert updated.status_code == 200
    assert api_client.get(f"/api/v1/resources/{slug}/?full=true").data["title_ar"] == "دليل محدّث"


def test_experience_saved_from_dashboard_keeps_its_texts(api_client, content, make_user):
    admin = make_user(email="admin2@example.com", role="super_admin", is_superuser=True, is_staff=True)
    _login(api_client, admin)
    response = api_client.post("/api/v1/experiences/?full=true", {
        "title_ar": "مطوّر", "title_en": "Developer",
        "organization_ar": "ستينج سيستم", "organization_en": "StingSystem",
        "start_date": "2024-01-01", "is_current": True,
    }, format="json")
    assert response.status_code == 201, response.data
    assert response.data["title_ar"] == "مطوّر"
    assert response.data["organization_en"] == "StingSystem"


# --------------------------------------------------------------- المنتج المملوك (ST-05)


def test_owned_product_shows_its_brand_without_client_permission(db):
    product = _project(slug="own", offering="product", client_name="فيزانو", client_permission=False)
    product.refresh_from_db()
    assert product.is_anonymized is False
    assert product.public_client_name == "فيزانو"


def test_client_project_without_permission_stays_hidden_next_to_products(db):
    _project(slug="own2", offering="product", client_name="فيزانو")
    client_work = _project(slug="client", client_name="عميل خاص", client_permission=False)
    assert client_work.public_client_name == ""


# --------------------------------------------------------------- مشروع عميل نقدّمه منتجًا


def test_client_product_is_listed_as_product_but_keeps_client_privacy(api_client, db):
    _project(slug="client-only", title_ar="عمل لعميل")
    _project(slug="ours", title_ar="منتجنا", offering="product")
    hidden = _project(slug="eust", offering="client_product", client_name="الكلية", client_permission=False)
    # منتج من مشروع عميل: اسم العميل يبقى خاضعًا للإذن
    assert hidden.is_anonymized is True and hidden.public_client_name == ""

    products = api_client.get("/api/v1/projects/?is_product=true", **AR).data["results"]
    assert {item["slug"] for item in products} == {"ours", "eust"}
    assert {item["offering"] for item in products} == {"product", "client_product"}
    clients = api_client.get("/api/v1/projects/?is_product=false", **AR).data["results"]
    assert [item["slug"] for item in clients] == ["client-only"]


def test_product_page_lists_are_localized_and_validated(api_client, make_user, db):
    admin = make_user(email="pm@example.com", role="super_admin", is_superuser=True, is_staff=True)
    _login(api_client, admin)
    project = _project(slug="healthful", offering="product")
    url = f"/api/v1/projects/{project.slug}/?full=true"

    bad = api_client.patch(url, {"product_features": [{"title_ar": "x", "script": "y"}]}, format="json")
    assert bad.status_code == 400

    saved = api_client.patch(url, {
        "product_features": [
            {"title_ar": "الاستقبال", "title_en": "Reception", "body_ar": "ملفات المرضى", "body_en": "Patient files"},
            {"title_ar": "", "body_ar": "عنصر فارغ يُسقط"},
        ],
        "product_faqs": [{"question_ar": "هل يعمل بالعربية؟", "answer_ar": "نعم"}],
    }, format="json")
    assert saved.status_code == 200, saved.data
    assert len(saved.data["product_features"]) == 1

    public = api_client.get(f"/api/v1/projects/{project.slug}/", HTTP_ACCEPT_LANGUAGE="en").data
    assert public["product_features"] == [{"title": "Reception", "body": "Patient files"}]
    assert public["product_faqs"][0]["question"] == "هل يعمل بالعربية؟"
