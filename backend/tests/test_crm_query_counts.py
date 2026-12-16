"""L5-002 وL5-003: قوائم CRM في اللوحة بعدد استعلامات ثابت لا يكبر مع عدد الصفوف."""

import pytest
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.crm.models import Client, ClientReply, ContactMessage, Lead, ProjectRequest

pytestmark = pytest.mark.django_db


@pytest.fixture
def crm_client(api_client, make_user):
    call_command("seed_groups", verbosity=0)
    manager = make_user(email="crm@example.com", role="crm_manager")
    response = api_client.post(
        "/api/v1/auth/login/",
        {"email": manager.email, "password": manager.raw_password},
        format="json",
    )
    assert response.status_code == 200
    return api_client, manager


def _count(client, url):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(url)
    assert response.status_code == 200, response.data
    return len(ctx.captured_queries), response


def _leads(n):
    for i in range(n):
        lead = Lead.objects.create(name=f"عميل {i}", email=f"l{i}@example.com")
        if i % 2 == 0:
            Client.objects.create(name=f"عميل {i}", lead=lead)


def test_lead_list_query_count_does_not_grow_with_rows(crm_client):
    client, _ = crm_client
    _leads(2)
    small, _ = _count(client, "/api/v1/leads/")
    _leads(10)
    large, response = _count(client, "/api/v1/leads/")
    assert large == small
    has_client = {row["email"]: row["has_client"] for row in response.data["results"]}
    assert has_client["l0@example.com"] is True and has_client["l1@example.com"] is False


def _requests_with_replies(n, author):
    for i in range(n):
        req = ProjectRequest.objects.create(
            name=f"طالب {i}", email=f"r{i}@example.com", status="new",
            description="وصف", project_type="website",
        )
        ClientReply.objects.create(request=req, author=author, body="رد")
        msg = ContactMessage.objects.create(name=f"مرسل {i}", email=f"m{i}@example.com",
                                            message="رسالة")
        ClientReply.objects.create(message=msg, author=author, body="رد")


@pytest.mark.parametrize("url", ["/api/v1/project-requests/", "/api/v1/contact-messages/"])
def test_request_and_message_lists_query_count_does_not_grow(crm_client, url):
    client, manager = crm_client
    _requests_with_replies(2, manager)
    small, _ = _count(client, url)
    _requests_with_replies(8, manager)
    large, response = _count(client, url)
    assert large == small
    assert all(len(row["replies"]) == 1 for row in response.data["results"])
