import re
from datetime import datetime, time, timedelta

from django.core.cache import cache
from django.db.models import Count, Sum
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.analytics.models import DailyStat, PageView
from apps.analytics.tasks import PAGE_VIEW_RETENTION_DAYS
from apps.analytics.utils import (
    anonymous_session_hash,
    classify_path,
    device_from_user_agent,
    referrer_domain,
)
from apps.core.audit import get_client_ip, get_user_agent
from apps.core.permissions import HasDashboardPermission
from apps.core.throttling import BeaconThrottle


def _day_start(day):
    """بداية اليوم المحلي — اليوم نفسه الذي يجمّعه `aggregate_daily_stats`."""
    return timezone.make_aware(datetime.combine(day, time.min))


def page_view_totals(since, until, now) -> dict:
    """المشاهدات والزوار في [since, until) مع أن PageView يُقلَّم (L2-009).

    PageView كامل لكل ما بعد ``now - PAGE_VIEW_RETENTION_DAYS`` (التقليم
    يحذف ما قبل حدٍّ حُسب في وقت أسبق). ما قبل ذلك يُقرأ من DailyStat
    بأيام محلية كاملة. ``since=None`` = منذ البداية، و``until=None`` = الآن.

    - الفترة كلها داخل الاحتفاظ ← PageView وحده (كما كان).
    - الفترة كلها قبله ← DailyStat للأيام [يوم since، يوم until).
    - فترة تعبر الحد ← DailyStat حتى يوم الحد نفسه (مشمولًا، لأن PageView
      قد قُلّم جزئيًا فيه)، وPageView من منتصف الليلة التالية. لا يُعدّ يوم
      مرتين ولا تسقط ساعات بين المصدرين.
    """
    edge = now - timedelta(days=PAGE_VIEW_RETENTION_DAYS)

    def from_page_views(start, end):
        views = PageView.objects.all()
        if start is not None:
            views = views.filter(created_at__gte=start)
        if end is not None:
            views = views.filter(created_at__lt=end)
        return {
            "page_views": views.count(),
            "unique_visitors": views.values("session_hash").distinct().count(),
        }

    def from_daily_stats(first_day, end_day):
        rows = DailyStat.objects.filter(
            metric__in=("page_views", "unique_visitors"), dimension="", date__lt=end_day
        )
        if first_day is not None:
            rows = rows.filter(date__gte=first_day)
        sums = dict(rows.order_by().values_list("metric").annotate(total=Sum("value")))
        return {
            "page_views": sums.get("page_views", 0),
            "unique_visitors": sums.get("unique_visitors", 0),
        }

    def local_day(moment):
        return None if moment is None else timezone.localdate(moment)

    if since is not None and since >= edge:
        return from_page_views(since, until)
    if until is not None and until <= edge:
        return from_daily_stats(local_day(since), local_day(until))

    boundary_day = timezone.localdate(edge) + timedelta(days=1)
    old = from_daily_stats(local_day(since), boundary_day)
    recent = from_page_views(_day_start(boundary_day), until)
    return {key: old[key] + recent[key] for key in old}


class PageViewBeaconSerializer(serializers.Serializer):
    path = serializers.CharField(max_length=300)
    locale = serializers.CharField(max_length=5, required=False, allow_blank=True)
    referrer = serializers.CharField(required=False, allow_blank=True)


class PageViewBeaconView(APIView):
    """يستقبل إشارة مشاهدة صفحة من العميل.

    العدّ من الخادم مستحيل مع الصفحات المولّدة ثابتًا. كل الاشتقاقات
    (الجهاز، المصدر، البصمة) تتم هنا من ترويسات الطلب، فلا يرسل العميل
    أي بيانات حساسة، ولا يُخزَّن IP خام.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [BeaconThrottle]
    serializer_class = PageViewBeaconSerializer

    @extend_schema(summary="تسجيل مشاهدة صفحة", request=PageViewBeaconSerializer,
                   responses={202: None})
    def post(self, request):
        serializer = PageViewBeaconSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        path = data["path"][:300]
        user_agent = get_user_agent(request)
        device = device_from_user_agent(user_agent)

        # لا نسجّل الزواحف — تشوّه الأرقام
        if device == "bot":
            return Response(status=status.HTTP_202_ACCEPTED)

        content_type, object_slug = classify_path(path)
        ip = get_client_ip(request)

        PageView.objects.create(
            path=path,
            locale=data.get("locale", "")[:5],
            content_type=content_type,
            object_slug=object_slug,
            referrer_domain=referrer_domain(data.get("referrer", "")),
            device_type=device,
            session_hash=anonymous_session_hash(ip, user_agent),
        )
        return Response(status=status.HTTP_202_ACCEPTED)


class PublicStatsView(APIView):
    """أرقام الزيارة المعروضة للزائر.

    مجاميع فقط: لا مسارات ولا مصادر ولا دول — تلك بيانات تشغيلية تبقى
    خلف صلاحية اللوحة. النتيجة مخزَّنة مؤقتًا لأن كل صفحة عامة تطلبها.
    """

    permission_classes = [AllowAny]
    authentication_classes: list = []

    CACHE_KEY = "analytics:public-stats"
    CACHE_SECONDS = 300

    @extend_schema(summary="أرقام الزيارة العامة", responses={200: OpenApiTypes.OBJECT})
    def get(self, _request):
        cached = cache.get(self.CACHE_KEY)
        if cached is not None:
            return Response(cached)

        # منذ البداية: الأيام المقلَّمة من DailyStat والباقي من PageView (L2-009)
        totals = page_view_totals(None, None, timezone.now())
        payload = {
            "total_views": totals["page_views"],
            "unique_visitors": (
                PageView.objects.exclude(session_hash="")
                .values("session_hash")
                .distinct()
                .count()
            ),
        }
        cache.set(self.CACHE_KEY, payload, self.CACHE_SECONDS)
        return Response(payload)


class AnalyticsView(APIView):
    """بيانات لوحة التحليلات — للمصرّح لهم فقط."""

    permission_classes = [HasDashboardPermission]
    required_permissions = ["core.view_analytics"]

    def _range_days(self, request) -> int:
        mapping = {"7d": 7, "30d": 30, "90d": 90}
        return mapping.get(request.query_params.get("range", "30d"), 30)

    def _range_start(self, request):
        days = self._range_days(request)
        return timezone.now() - timedelta(days=days), days


class OverviewView(AnalyticsView):
    @extend_schema(summary="ملخص التحليلات", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        from apps.accounts.models import User
        from apps.blog.models import Post
        from apps.crm.models import Lead, ProjectRequest

        now = timezone.now()
        days = self._range_days(request)
        start = now - timedelta(days=days)
        # الفترة السابقة بالطول نفسه: «1,200 مشاهدة» بلا مقارنة لا تقول هل هذا جيد
        previous_start = start - timedelta(days=days)

        def window(since, until=None):
            leads = Lead.objects.filter(created_at__gte=since)
            requests = ProjectRequest.objects.filter(created_at__gte=since).exclude(
                status="draft"
            )
            if until is not None:
                leads = leads.filter(created_at__lt=until)
                requests = requests.filter(created_at__lt=until)
            # المشاهدات الأقدم من مدة الاحتفاظ محذوفة من PageView: تُقرأ من
            # DailyStat، وإلا قارنت فترة التسعين يومًا بصفر (نمو وهمي) — L2-009
            return {
                **page_view_totals(since, until, now),
                "leads": leads.count(),
                "requests": requests.count(),
            }

        return Response({
            "range_days": days,
            **window(start),
            "previous": window(previous_start, start),
            "members": User.objects.filter(role="member").count(),
            "published_posts": Post.objects.filter(status="published").count(),
        })


class TrafficView(AnalyticsView):
    @extend_schema(summary="الزيارات عبر الزمن", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        from django.db.models.functions import TruncDate

        start, _ = self._range_start(request)
        rows = (
            PageView.objects.filter(created_at__gte=start)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(
                views=Count("id"),
                visitors=Count("session_hash", distinct=True),
            )
            .order_by("day")
        )
        return Response([
            {"date": row["day"].isoformat(), "views": row["views"],
             "visitors": row["visitors"]}
            for row in rows
        ])


class TopContentView(AnalyticsView):
    @extend_schema(summary="المحتوى الأكثر مشاهدة", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        start, _ = self._range_start(request)
        content_type = request.query_params.get("type")

        queryset = PageView.objects.filter(created_at__gte=start).exclude(object_slug="")
        if content_type:
            queryset = queryset.filter(content_type=content_type)

        rows = (
            queryset.values("content_type", "object_slug")
            .annotate(views=Count("id"))
            .order_by("-views")[:10]
        )
        return Response(list(rows))


class SourcesView(AnalyticsView):
    @extend_schema(summary="مصادر الزيارات", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        start, _ = self._range_start(request)
        views = PageView.objects.filter(created_at__gte=start)

        direct = views.filter(referrer_domain="").count()
        rows = (
            views.exclude(referrer_domain="")
            .values("referrer_domain")
            .annotate(views=Count("id"))
            .order_by("-views")[:10]
        )
        result = [{"source": "مباشر", "views": direct}] if direct else []
        result += [{"source": row["referrer_domain"], "views": row["views"]} for row in rows]
        return Response(result)


class DevicesView(AnalyticsView):
    @extend_schema(summary="توزيع الأجهزة", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        start, _ = self._range_start(request)
        rows = (
            PageView.objects.filter(created_at__gte=start)
            .values("device_type")
            .annotate(views=Count("id"))
            .order_by("-views")
        )
        return Response(list(rows))


class RequestsByStatusView(AnalyticsView):
    @extend_schema(summary="طلبات المشاريع حسب الحالة", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        from apps.crm.models import ProjectRequest

        rows = (
            ProjectRequest.objects.exclude(status="draft")
            .values("status")
            .annotate(count=Count("id"))
            .order_by("-count")
        )
        return Response(list(rows))


class FunnelView(AnalyticsView):
    """مسار الطلبات في المدة: طلب ← عميل محتمل ← عميل.

    مجموعة واحدة تُتابَع (الطلبات المُرسلة في المدة) لا أعداد منفصلة لكل
    مرحلة — العميل المحتمل الذي جاء من رسالة تواصل لا يُحسب «تحويلًا» لطلب.
    """

    @extend_schema(summary="مسار التحويل", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        from apps.crm.models import ProjectRequest

        start, days = self._range_start(request)
        cohort = ProjectRequest.objects.filter(created_at__gte=start).exclude(status="draft")
        with_lead = cohort.filter(lead__isnull=False)
        return Response({
            "range_days": days,
            "requests": cohort.count(),
            "leads": with_lead.values("lead").distinct().count(),
            "clients": with_lead.filter(lead__client__isnull=False)
            .values("lead")
            .distinct()
            .count(),
        })


class ProductsView(AnalyticsView):
    """أداء كل منتج في المدة: زيارات صفحته وطلبات العرض التجريبي منها.

    الزيارات بمسار الصفحة لا بنوع المحتوى: صفحات المنتجات أحدث من تصنيف
    المسارات، فالزيارات الأولى سُجّلت بلا نوع. طلب العرض رسالة تواصل
    موضوعها «طلب عرض تجريبي — اسم المنتج» (بالعربية أو الإنجليزية)، وهو
    ما يكتبه نموذج صفحة المنتج.
    """

    @extend_schema(summary="أداء المنتجات", responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        from django.db.models import Q

        from apps.crm.models import ContactMessage
        from apps.portfolio.models import Project

        start, days = self._range_start(request)
        products = (
            Project.objects.exclude(offering=Project.Offering.CLIENT)
            .only("slug", "title_ar", "title_en", "is_published")
            .order_by("display_order", "-created_at")
        )
        views = PageView.objects.filter(created_at__gte=start)
        messages = ContactMessage.objects.filter(created_at__gte=start)

        rows = []
        for product in products:
            page = views.filter(path__regex=rf"^/(ar|en)/products/{re.escape(product.slug)}/?$")
            subjects = Q()
            for title in {product.title_ar, product.title_en} - {""}:
                subjects |= Q(subject__endswith=f"— {title}")
            totals = page.aggregate(
                views=Count("id"), visitors=Count("session_hash", distinct=True)
            )
            rows.append({
                "slug": product.slug,
                "title": product.title_ar,
                "is_published": product.is_published,
                "views": totals["views"],
                "visitors": totals["visitors"],
                "demo_requests": messages.filter(subjects).count() if subjects else 0,
            })
        rows.sort(key=lambda row: (row["demo_requests"], row["views"]), reverse=True)
        return Response({"range_days": days, "results": rows})
