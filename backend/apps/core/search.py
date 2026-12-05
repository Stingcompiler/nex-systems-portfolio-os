"""بحث لوحة التحكم الشامل: المحتوى والعملاء في مربع واحد (⌘K).

كل مجموعة خلف صلاحية العرض الخاصة بنموذجها: محرر المحتوى لا يرى أسماء
العملاء ورسائلهم، ومدير العملاء لا يرى مسودات المقالات. النتائج روابط إلى
الشاشة التي تُعدَّل فيها لا إلى الموقع العام.
"""

from __future__ import annotations

from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.blog.models import Post
from apps.core.permissions import HasDashboardPermission
from apps.crm.enums import RequestStatus
from apps.crm.models import Client, ContactMessage, Lead, ProjectRequest
from apps.portfolio.models import Project, Service

PER_GROUP = 5
MIN_LENGTH = 2
MAX_LENGTH = 100


def _text_query(term: str, fields: tuple[str, ...]) -> Q:
    query = Q()
    for field in fields:
        query |= Q(**{f"{field}__icontains": term})
    return query


def _can(user, *permissions: str) -> bool:
    return user.is_superuser or any(user.has_perm(permission) for permission in permissions)


def _posts(term):
    rows = Post.objects.filter(_text_query(term, ("title_ar", "title_en", "slug")))
    return [
        {
            "title": post.title_ar or post.title_en or post.slug,
            "subtitle": post.get_status_display(),
            "href": f"/dashboard/blog/posts?edit={post.slug}",
        }
        for post in rows.order_by("-updated_at")[:PER_GROUP]
    ]


def _projects(term):
    rows = Project.objects.filter(
        _text_query(term, ("title_ar", "title_en", "slug", "client_name"))
    )
    return [
        {
            "title": project.title_ar or project.title_en or project.slug,
            "subtitle": project.get_sector_display(),
            "href": f"/dashboard/content/projects?edit={project.slug}",
        }
        for project in rows.order_by("-updated_at")[:PER_GROUP]
    ]


def _services(term):
    rows = Service.objects.filter(_text_query(term, ("title_ar", "title_en", "slug")))
    return [
        {
            "title": service.title_ar or service.title_en or service.slug,
            "subtitle": service.get_kind_display(),
            "href": (
                f"/dashboard/content/{'solutions' if service.kind == 'solution' else 'services'}"
                f"?edit={service.slug}"
            ),
        }
        for service in rows.order_by("-updated_at")[:PER_GROUP]
    ]


def _leads(term):
    rows = Lead.objects.filter(_text_query(term, ("name", "company", "email", "phone")))
    return [
        {
            "title": lead.name or lead.email or lead.phone or f"#{lead.pk}",
            "subtitle": lead.company or lead.get_status_display(),
            "href": f"/dashboard/crm/leads?open={lead.pk}",
        }
        for lead in rows.order_by("-updated_at")[:PER_GROUP]
    ]


def _clients(term):
    rows = Client.objects.filter(_text_query(term, ("name", "company", "email", "phone")))
    return [
        {
            "title": client.name or client.email or f"#{client.pk}",
            "subtitle": client.company,
            # لا صفحة تفاصيل للعميل بعد: القائمة مع البحث نفسه
            "href": "/dashboard/crm/clients",
        }
        for client in rows.order_by("-updated_at")[:PER_GROUP]
    ]


def _requests(term):
    # الرقم المرجعي يُطابَق كاملًا (يُقال بالهاتف)، والباقي نصًا
    match = _text_query(term, ("name", "company", "email", "phone"))
    match |= Q(reference_code__iexact=term) | Q(legacy_reference__iexact=term)
    rows = ProjectRequest.objects.exclude(status=RequestStatus.DRAFT).filter(match)
    return [
        {
            "title": request_.name or request_.company or request_.reference_code,
            "subtitle": f"{request_.reference_code} · {request_.get_status_display()}",
            "href": f"/dashboard/crm/requests/{request_.pk}",
        }
        for request_ in rows.order_by("-created_at")[:PER_GROUP]
    ]


def _messages(term):
    match = _text_query(term, ("name", "email", "phone", "subject"))
    match |= Q(reference_code__iexact=term) | Q(legacy_reference__iexact=term)
    rows = ContactMessage.objects.filter(match)
    return [
        {
            "title": message.subject or message.name or message.reference_code or "",
            "subtitle": message.name if message.subject else message.email,
            "href": f"/dashboard/crm/messages/{message.pk}",
        }
        for message in rows.order_by("-created_at")[:PER_GROUP]
    ]


#: (المفتاح، العنوان، الصلاحيات — تكفي واحدة، الباحث)
GROUPS = (
    ("requests", "طلبات المشاريع", ("crm.view_projectrequest",), _requests),
    ("leads", "العملاء المحتملون", ("crm.view_lead",), _leads),
    ("clients", "العملاء", ("crm.view_client",), _clients),
    ("messages", "رسائل التواصل", ("crm.view_contactmessage",), _messages),
    ("projects", "المشاريع", ("portfolio.change_project",), _projects),
    ("services", "الخدمات والحلول", ("portfolio.change_service",), _services),
    ("posts", "المقالات", ("blog.change_post",), _posts),
)


class DashboardSearchView(APIView):
    permission_classes = [HasDashboardPermission]
    required_permissions: list[str] = []

    @extend_schema(summary="بحث شامل في لوحة التحكم")
    def get(self, request):
        term = " ".join((request.query_params.get("q") or "").split())[:MAX_LENGTH]
        if len(term) < MIN_LENGTH:
            return Response({"query": term, "groups": []})

        groups = []
        for key, label, permissions, search in GROUPS:
            if not _can(request.user, *permissions):
                continue
            results = search(term)
            if results:
                groups.append({"key": key, "label": label, "results": results})
        return Response({"query": term, "groups": groups})
