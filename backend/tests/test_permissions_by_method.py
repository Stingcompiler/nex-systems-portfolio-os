"""L2-005: صلاحيات لوحة التحكم تفرّق بين أفعال HTTP.

قبل الإصلاح كانت كل ViewSet تشترط قائمة واحدة لكل الأفعال (أو `crm.view_lead`
وحدها لكل CRM)، فمن يملك العرض وحده كان يكتب ويحذف. هذه الاختبارات تثبت:

1. لا دور من `ROLE_PERMISSIONS` الحالية يخسر أي وصول كان له (ولا يكسب وصولًا جديدًا).
2. دور افتراضي بصلاحيات view_* وحدها يقرأ ويُرفض (403) في الكتابة والحذف.
"""

import pytest
from django.contrib.auth.models import Group, Permission
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.roles import ROLE_PERMISSIONS, Role
from apps.core.permissions import HasDashboardPermission
from apps.crm.permissions import IsCrmStaff
from apps.comments.views import CommentModerationViewSet, CommentReportModerationViewSet
from apps.crm.views import (
    ClientViewSet,
    ContactMessageViewSet,
    CrmAttachmentViewSet,
    CrmNoteViewSet,
    FollowUpViewSet,
    InteractionViewSet,
    LeadViewSet,
    ProjectRequestViewSet,
)
from apps.newsletter.views import (
    CampaignViewSet,
    EmailTemplateViewSet,
    InterestAdminViewSet,
    SubscriberViewSet,
)

pytestmark = pytest.mark.django_db

API = "/api/v1/"
MISSING_PK = 999999  # الصلاحية تُفحص قبل get_object، فـ 404 يعني أن البوابة مرّت

#: (المسار، الـ ViewSet، الصلاحيات التي كانت تُشترط لكل الأفعال قبل L2-005)
GUARDED = [
    ("subscribers/", SubscriberViewSet, ["newsletter.view_subscriber"]),
    ("interests/manage/", InterestAdminViewSet, ["newsletter.change_interest"]),
    ("email-templates/", EmailTemplateViewSet, ["newsletter.view_emailtemplate"]),
    ("campaigns/", CampaignViewSet, ["newsletter.view_campaign"]),
    ("comments/moderation/", CommentModerationViewSet, ["comments.approve_comment"]),
    ("comment-reports/", CommentReportModerationViewSet, ["comments.change_commentreport"]),
    ("leads/", LeadViewSet, ["crm.view_lead"]),
    ("clients/", ClientViewSet, ["crm.view_lead"]),
    ("project-requests/", ProjectRequestViewSet, ["crm.view_lead"]),
    ("contact-messages/", ContactMessageViewSet, ["crm.view_lead"]),
    ("crm/notes/", CrmNoteViewSet, ["crm.view_lead"]),
    ("crm/interactions/", InteractionViewSet, ["crm.view_lead"]),
    ("crm/follow-ups/", FollowUpViewSet, ["crm.view_lead"]),
    ("crm/attachments/", CrmAttachmentViewSet, ["crm.view_lead"]),
]

SAFE = {"GET"}


def _requests_for(prefix, viewset):
    """كل (فعل، مسار، اسم الإجراء) يقبله الـ ViewSet، بما فيها الإجراءات المخصصة."""
    allowed = {m.upper() for m in viewset.http_method_names} - {"HEAD", "OPTIONS"}
    base = API + prefix
    detail = f"{base}{MISSING_PK}/"
    out = []
    # المسارات التي يعرّفها الـ ViewSet فعلًا (فعل بلا معالج يُرد 405 لا يعني وصولًا)
    for method, url, name in (("GET", base, "list"), ("POST", base, "create"),
                              ("GET", detail, "retrieve"), ("PUT", detail, "update"),
                              ("PATCH", detail, "partial_update"),
                              ("DELETE", detail, "destroy")):
        if method in allowed and hasattr(viewset, name):
            out.append((method, url, name))
    for extra in viewset.get_extra_actions():
        url = (detail if extra.detail else base) + extra.url_path + "/"
        for method in extra.mapping:
            if method.upper() in allowed:
                out.append((method.upper(), url, extra.__name__))
    return out


ALL_REQUESTS = [
    (prefix, viewset, old, method, url, name)
    for prefix, viewset, old in GUARDED
    for method, url, name in _requests_for(prefix, viewset)
]


def _call(client, method, url):
    return getattr(client, method.lower())(url, {}, format="json")


def _old_rule_allows(user, old_required) -> bool:
    """القاعدة قبل L2-005: عضو لوحة + القائمة الثابتة لكل الأفعال."""
    if user.is_superuser:
        return True
    if not user.is_dashboard_user:
        return False
    return all(user.has_perm(p) for p in old_required)


@pytest.fixture
def role_users(make_user):
    call_command("seed_groups", verbosity=0)
    return {
        role: make_user(email=f"{role}@example.com", role=role)
        for role in ROLE_PERMISSIONS
    }


def test_route_table_covers_every_custom_action():
    # حماية من مسار مكتوب خطأ: كل إجراء مخصص يظهر في الجدول
    names = {name for *_, name in ALL_REQUESTS}
    for _, viewset, _ in GUARDED:
        for extra in viewset.get_extra_actions():
            assert extra.__name__ in names


@pytest.mark.parametrize("role", list(ROLE_PERMISSIONS))
def test_no_current_role_loses_or_gains_access(role, role_users):
    user = role_users[role]
    client = APIClient()
    client.force_authenticate(user)

    lost, gained, checked = [], [], 0
    for _prefix, _viewset, old, method, url, name in ALL_REQUESTS:
        response = _call(client, method, url)
        had_access = _old_rule_allows(user, old)
        if had_access:
            checked += 1
            if response.status_code == 403:
                lost.append((method, url, name, response.data))
        elif response.status_code not in (401, 403):
            gained.append((method, url, name, response.status_code))

    assert not lost, f"{role} خسر وصولًا: {lost}"
    assert not gained, f"{role} كسب وصولًا: {gained}"
    if role in (Role.SUPER_ADMIN, Role.CRM_MANAGER, Role.MARKETING_MANAGER,
                Role.CONTENT_MANAGER):
        # تأكيد أن الاختبار فحص فعلًا طلبات مسموحة لهذه الأدوار
        assert checked > 0


# ---------------------------------------------------------- دور بالعرض وحده


def _view_only_user(make_user):
    models = set()
    for _, viewset, _ in GUARDED:
        models.add(viewset.queryset.model)
    perms = [
        Permission.objects.get(
            content_type__app_label=m._meta.app_label, codename=f"view_{m._meta.model_name}"
        )
        for m in models
    ]
    group = Group.objects.create(name="عارض فقط")
    group.permissions.set(perms)
    # دور من أدوار اللوحة دون seed_groups، فلا يملك إلا صلاحيات المجموعة أعلاه
    user = make_user(email="viewer@example.com", role=Role.EDITOR)
    user.groups.set([group])
    return user


#: رسائل رفض بوابة الصلاحيات نفسها (لا الفحوص الداخلية كصلاحية التصدير)
GATE_MESSAGES = {HasDashboardPermission.message, IsCrmStaff.message}

#: إجراءات مخصصة تُقبل بـ POST لكنها قراءة بأثرها
READ_ONLY_POST_ACTIONS = {"preview_audience"}


@pytest.mark.parametrize(
    "prefix,method,url,name",
    [(p, m, u, n) for p, _v, _o, m, u, n in ALL_REQUESTS],
    ids=[f"{m} {u}" for _p, _v, _o, m, u, _n in ALL_REQUESTS],
)
def test_view_only_role_reads_but_cannot_write(make_user, prefix, method, url, name):
    user = _view_only_user(make_user)
    client = APIClient()
    client.force_authenticate(user)

    response = _call(client, method, url)
    denied_at_gate = response.status_code == 403 and (
        str(response.data.get("detail")) in GATE_MESSAGES
    )
    if method in SAFE or name in READ_ONLY_POST_ACTIONS:
        # التصدير يفحص export_* داخله بعد البوابة — ذلك الرفض ليس من هذا الإصلاح
        assert not denied_at_gate, response.data
    else:
        assert denied_at_gate, (name, response.status_code)


def test_view_only_crm_user_cannot_delete_a_real_lead(make_user):
    from apps.crm.models import Lead

    lead = Lead.objects.create(name="عميل", email="lead@example.com")
    user = _view_only_user(make_user)
    client = APIClient()
    client.force_authenticate(user)

    assert client.get(f"{API}leads/{lead.pk}/").status_code == 200
    assert client.delete(f"{API}leads/{lead.pk}/").status_code == 403
    assert client.patch(f"{API}leads/{lead.pk}/", {"name": "x"}, format="json").status_code == 403
    assert Lead.objects.filter(pk=lead.pk, name="عميل").exists()


def test_change_only_crm_user_can_edit_but_not_delete(make_user):
    from apps.crm.models import Lead

    lead = Lead.objects.create(name="عميل", email="lead2@example.com")
    group = Group.objects.create(name="محرر عملاء")
    group.permissions.set(Permission.objects.filter(
        content_type__app_label="crm", codename__in=["view_lead", "change_lead"]
    ))
    user = make_user(email="leadeditor@example.com", role=Role.EDITOR)
    user.groups.set([group])
    client = APIClient()
    client.force_authenticate(user)

    assert client.patch(f"{API}leads/{lead.pk}/", {"notes": "x"}, format="json").status_code != 403
    assert client.delete(f"{API}leads/{lead.pk}/").status_code == 403
    assert client.post(f"{API}leads/", {}, format="json").status_code == 403
