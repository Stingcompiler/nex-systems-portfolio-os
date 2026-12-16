"""L1-006: الإشعار العام يراه من يملك صلاحية قسمه، ويحذفه المدير العام فقط."""

import pytest
from django.core.management import call_command

from apps.notifications.models import SHARED_TYPE_PERMISSIONS, Notification

pytestmark = pytest.mark.django_db

URL = "/api/v1/notifications/"

#: ما يراه كل دور من الإشعارات العامة
EXPECTED = {
    "super_admin": set(Notification.Type.values),
    "crm_manager": {
        "project_request", "contact_message", "follow_up_due", "new_member", "system",
    },
    "marketing_manager": {"new_subscriber", "email_failed", "new_member", "system"},
    "content_manager": {"new_comment", "comment_reply", "comment_report", "post_in_review", "system"},
    "editor": {"system"},
    "member": set(),
    "client": set(),
}


@pytest.fixture
def seeded(db):
    call_command("seed_groups", verbosity=0)


@pytest.fixture
def shared(seeded):
    """إشعار عام واحد من كل نوع."""
    return {
        value: Notification.objects.create(type=value, title_ar=value)
        for value in Notification.Type.values
    }


def _login(client, user):
    response = client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": user.raw_password},
        format="json",
    )
    assert response.status_code == 200, response.data
    return client


def _user(make_user, role):
    extra = {"is_superuser": True} if role == "super_admin" else {}
    return make_user(email=f"{role}@example.com", role=role, **extra)


def test_every_type_has_an_owner_entry():
    assert set(SHARED_TYPE_PERMISSIONS) == set(Notification.Type.values)


@pytest.mark.parametrize("role", sorted(EXPECTED))
def test_shared_notifications_follow_the_role(api_client, make_user, shared, role):
    user = _user(make_user, role)
    mine = Notification.objects.create(type="system", title_ar="personal", recipient=user)
    _login(api_client, user)

    titles = {item["title"] for item in api_client.get(URL).data["results"]}
    # الإشعار الشخصي يبقى ظاهرًا لصاحبه مهما كان دوره
    assert titles == EXPECTED[role] | {mine.title_ar}

    unread = api_client.get(f"{URL}unread-count/").data["unread"]
    assert unread == len(EXPECTED[role]) + 1


@pytest.mark.parametrize("role", ["super_admin", "crm_manager", "editor"])
def test_dashboard_summary_unread_count_uses_the_same_filter(make_user, shared, role):
    from apps.core.dashboard import build_system

    user = _user(make_user, role)
    assert build_system(user)["unread_notifications"] == len(EXPECTED[role])


def test_role_cannot_open_or_mark_a_shared_notification_outside_its_area(
    api_client, make_user, shared
):
    _login(api_client, _user(make_user, "editor"))
    request = shared["project_request"]
    assert api_client.get(f"{URL}{request.pk}/").status_code == 404
    assert api_client.post(f"{URL}{request.pk}/read/").status_code == 404

    api_client.post(f"{URL}read-all/")
    request.refresh_from_db()
    assert request.is_read is False  # «تعليم الكل» لا يمس ما لا يراه


def test_staff_cannot_delete_a_shared_notification(api_client, make_user, shared):
    _login(api_client, _user(make_user, "crm_manager"))
    request = shared["project_request"]

    response = api_client.delete(f"{URL}{request.pk}/")
    assert response.status_code == 403
    assert Notification.objects.filter(pk=request.pk).exists()

    listed = {item["id"]: item for item in api_client.get(URL).data["results"]}
    assert listed[request.pk]["can_delete"] is False


def test_staff_can_still_mark_a_shared_notification_read(api_client, make_user, shared):
    _login(api_client, _user(make_user, "crm_manager"))
    request = shared["project_request"]
    assert api_client.post(f"{URL}{request.pk}/read/").status_code == 200


@pytest.mark.parametrize("superuser", [True, False])
def test_general_manager_can_delete_a_shared_notification(
    api_client, make_user, shared, superuser
):
    extra = {"is_superuser": True} if superuser else {}
    manager = make_user(email="gm@example.com", role="super_admin", **extra)
    _login(api_client, manager)
    request = shared["project_request"]

    listed = {item["id"]: item for item in api_client.get(URL).data["results"]}
    assert listed[request.pk]["can_delete"] is True

    assert api_client.delete(f"{URL}{request.pk}/").status_code == 204
    assert not Notification.objects.filter(pk=request.pk).exists()


@pytest.mark.parametrize("role", ["editor", "crm_manager", "member"])
def test_personal_notification_can_be_deleted_by_its_owner(api_client, make_user, seeded, role):
    user = _user(make_user, role)
    mine = Notification.objects.create(type="comment_reply", title_ar="mine", recipient=user)
    _login(api_client, user)

    listed = api_client.get(URL).data["results"]
    assert listed[0]["can_delete"] is True
    assert api_client.delete(f"{URL}{mine.pk}/").status_code == 204


def test_other_users_personal_notification_stays_hidden(api_client, make_user, seeded):
    owner = _user(make_user, "crm_manager")
    other = make_user(email="other@example.com", role="member")
    theirs = Notification.objects.create(type="system", title_ar="x", recipient=other)
    _login(api_client, owner)
    assert api_client.delete(f"{URL}{theirs.pk}/").status_code == 404
