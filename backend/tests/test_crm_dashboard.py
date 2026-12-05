"""واجهات CRM التي تخدم لوحة التحكم: Kanban، الدرج، المتابعات، البحث."""

from datetime import timedelta

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.crm.enums import LeadStatus, RequestStatus
from apps.crm.models import ContactMessage, FollowUp, Lead, ProjectRequest

pytestmark = pytest.mark.django_db

LEADS_URL = "/api/v1/leads/"


@pytest.fixture
def crm_manager(db, make_user):
    call_command("seed_groups", verbosity=0)
    return make_user(email="crm@example.com", role="crm_manager")


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


def test_kanban_can_include_closed_columns(api_client, crm_manager):
    Lead.objects.create(name="مرفوض", status=LeadStatus.REJECTED)
    _login(api_client, crm_manager)
    columns = {
        column["status"]: column
        for column in api_client.get(f"{LEADS_URL}kanban/?include_closed=1").data
    }
    assert columns["rejected"]["count"] == 1 and columns["rejected"]["closed"] is True
    assert columns["new"]["closed"] is False
    # بلا المعامل تبقى المنتهية مخفية
    default = {column["status"] for column in api_client.get(f"{LEADS_URL}kanban/").data}
    assert "rejected" not in default


def test_kanban_column_is_capped_but_counts_all(api_client, crm_manager):
    from apps.crm.views import KANBAN_COLUMN_LIMIT

    Lead.objects.bulk_create(
        [Lead(name=f"عميل {index}") for index in range(KANBAN_COLUMN_LIMIT + 3)]
    )
    _login(api_client, crm_manager)
    columns = {column["status"]: column for column in api_client.get(f"{LEADS_URL}kanban/").data}
    assert columns["new"]["count"] == KANBAN_COLUMN_LIMIT + 3
    assert len(columns["new"]["leads"]) == KANBAN_COLUMN_LIMIT


def test_lead_detail_links_its_origin_and_client(api_client, crm_manager):
    lead = Lead.objects.create(name="عميل", email="c@example.com")
    request = ProjectRequest.objects.create(
        name="عميل", email="c@example.com", lead=lead, status=RequestStatus.NEW
    )
    message = ContactMessage.objects.create(name="عميل", subject="سؤال", message="نص", lead=lead)
    _login(api_client, crm_manager)

    data = api_client.get(f"{LEADS_URL}{lead.id}/").data
    assert [item["id"] for item in data["requests"]] == [request.id]
    assert [item["id"] for item in data["messages"]] == [message.id]
    assert data["client_id"] is None

    client_id = api_client.post(f"{LEADS_URL}{lead.id}/convert/").data["id"]
    assert api_client.get(f"{LEADS_URL}{lead.id}/").data["client_id"] == client_id


def test_lead_assignees_lists_crm_staff_only(api_client, crm_manager, make_user):
    make_user(email="member@example.com", role="member")
    make_user(email="editor@example.com", role="editor")
    _login(api_client, crm_manager)
    ids = {item["id"] for item in api_client.get(f"{LEADS_URL}assignees/").data}
    assert ids == {crm_manager.id}


def test_follow_up_can_be_snoozed_with_partial_update(api_client, crm_manager):
    lead = Lead.objects.create(name="عميل")
    follow_up = FollowUp.objects.create(lead=lead, title="اتصال", due_at=timezone.now())
    _login(api_client, crm_manager)
    later = timezone.now() + timedelta(days=7)
    response = api_client.patch(
        f"/api/v1/crm/follow-ups/{follow_up.id}/", {"due_at": later.isoformat()}, format="json"
    )
    assert response.status_code == 200, response.data
    follow_up.refresh_from_db()
    assert follow_up.due_at.date() == later.date()


def test_follow_up_still_requires_a_target_on_create(api_client, crm_manager):
    _login(api_client, crm_manager)
    response = api_client.post(
        "/api/v1/crm/follow-ups/", {"title": "بلا هدف"}, format="json"
    )
    assert response.status_code == 400


def test_contact_messages_search_phone_and_body(api_client, crm_manager):
    ContactMessage.objects.create(name="أ", phone="0912345678", message="أريد نظام صيدلية")
    ContactMessage.objects.create(name="ب", phone="0999999999", message="سؤال عام")
    _login(api_client, crm_manager)
    assert api_client.get("/api/v1/contact-messages/?search=صيدلية").data["count"] == 1
    assert api_client.get("/api/v1/contact-messages/?search=0912345678").data["count"] == 1
