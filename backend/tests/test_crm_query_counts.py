"""L5-002: قوائم CRM في اللوحة بعدد استعلامات ثابت لا يكبر مع عدد الصفوف."""

import pytest
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.crm.models import Client, Lead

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

