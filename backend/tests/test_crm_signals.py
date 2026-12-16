"""L3-004: إنشاء Lead وبريد «استلمنا طلبك» عند الخروج من المسودة فقط."""

import pytest
from django.core import mail

from apps.crm.enums import RequestStatus
from apps.crm.models import Lead, ProjectRequest
from apps.notifications.models import Notification

pytestmark = pytest.mark.django_db


def _confirmations(email: str) -> int:
    return sum(1 for message in mail.outbox if email in message.to)


def _new_request(**fields) -> ProjectRequest:
    data = {
        "project_type": "system",
        "description": "نظام إدارة مدرسة",
        "name": "عميل",
        "email": "client@example.com",
        **fields,
    }
    return ProjectRequest.objects.create(**data)


# ------------------------------------------------ سلوك قائم يبقى كما هو


def test_draft_does_not_create_lead_or_email():
    request = _new_request(status=RequestStatus.DRAFT)
    request.description = "تعديل على المسودة"
    request.save()

    assert Lead.objects.count() == 0
    assert _confirmations("client@example.com") == 0


def test_created_non_draft_creates_lead_once():
    request = _new_request(status=RequestStatus.NEW)

    request.refresh_from_db()
    assert request.lead_id is not None
    assert Lead.objects.count() == 1
    assert _confirmations("client@example.com") == 1
    assert Notification.objects.filter(type="project_request").count() == 1


def test_draft_to_new_creates_lead_once():
    request = _new_request(status=RequestStatus.DRAFT)
    request.status = RequestStatus.NEW
    request.save()

    assert Lead.objects.count() == 1
    assert _confirmations("client@example.com") == 1


def test_later_edits_with_lead_do_not_repeat():
    request = _new_request(status=RequestStatus.NEW)
    request.refresh_from_db()
    request.status = RequestStatus.REVIEWED
    request.save()

    assert Lead.objects.count() == 1
    assert _confirmations("client@example.com") == 1


# ------------------------------------------------ L3-004


def test_deleting_lead_then_editing_request_does_not_recreate_or_resend():
    request = _new_request(status=RequestStatus.NEW)
    request.refresh_from_db()
    request.lead.delete()
    request.refresh_from_db()
    assert request.lead_id is None

    request.status = RequestStatus.REVIEWED
    request.save()

    assert Lead.objects.count() == 0
    assert _confirmations("client@example.com") == 1
    assert Notification.objects.filter(type="project_request").count() == 1
