"""البحث الشامل في لوحة التحكم: كل مجموعة خلف صلاحيتها."""

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.blog.models import Post
from apps.crm.models import ContactMessage, Lead, ProjectRequest
from apps.portfolio.models import Project

pytestmark = pytest.mark.django_db

URL = "/api/v1/dashboard/search/"


@pytest.fixture(autouse=True)
def seeded(db):
    call_command("seed_groups", verbosity=0)


@pytest.fixture
def data(db):
    Lead.objects.create(name="سامي النيل", email="sami@example.com")
    ProjectRequest.objects.create(name="شركة النيل", status="new", reference_code="48213")
    ProjectRequest.objects.create(name="مسودة النيل", status="draft", reference_code="11111")
    ContactMessage.objects.create(name="زائر", subject="سؤال عن النيل", message="..")
    Project.objects.create(title_ar="منصة النيل", is_published=True, published_at=timezone.now())
    Post.objects.create(title_ar="مقال عن النيل")


def _login(api_client, user):
    response = api_client.post(
        "/api/v1/auth/login/", {"email": user.email, "password": user.raw_password}, format="json"
    )
    assert response.status_code == 200


def _search(api_client, make_user, role, q):
    _login(api_client, make_user(email=f"{role}@example.com", role=role))
    response = api_client.get(URL, {"q": q})
    assert response.status_code == 200, response.data
    return {group["key"]: group["results"] for group in response.data["groups"]}


def test_search_rejects_anonymous_and_members(api_client, make_user):
    assert api_client.get(URL, {"q": "النيل"}).status_code == 401
    _login(api_client, make_user(email="m@example.com", role="member"))
    assert api_client.get(URL, {"q": "النيل"}).status_code == 403


def test_crm_manager_sees_crm_not_content(api_client, make_user, data):
    groups = _search(api_client, make_user, "crm_manager", "النيل")
    assert {"leads", "requests", "messages"} <= set(groups)
    assert "posts" not in groups and "projects" not in groups
    # الطلب غير المكتمل (مسودة) لا يظهر
    assert [item["title"] for item in groups["requests"]] == ["شركة النيل"]
    assert groups["leads"][0]["href"].startswith("/dashboard/crm/leads?open=")


def test_editor_sees_content_not_crm(api_client, make_user, data):
    groups = _search(api_client, make_user, "content_manager", "النيل")
    assert {"posts", "projects"} <= set(groups)
    assert not {"leads", "requests", "messages", "clients"} & set(groups)
    assert groups["projects"][0]["href"].startswith("/dashboard/content/projects?edit=")


def test_request_found_by_reference_code(api_client, make_user, data):
    groups = _search(api_client, make_user, "crm_manager", "48213")
    assert groups["requests"][0]["href"].startswith("/dashboard/crm/requests/")


def test_short_query_returns_nothing(api_client, make_user, data):
    assert _search(api_client, make_user, "super_admin", "ن") == {}
