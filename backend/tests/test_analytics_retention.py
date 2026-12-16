"""L2-009: أرقام التحليلات لا تُقرأ من مشاهدات قُلّمت — ما قبل الاحتفاظ من DailyStat."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.analytics.models import DailyStat, PageView
from apps.analytics.tasks import aggregate_daily_stats, prune_old_page_views

pytestmark = pytest.mark.django_db

OVERVIEW = "/api/v1/analytics/overview/"
PUBLIC = "/api/v1/analytics/public-stats/"
LOCAL = ZoneInfo("Africa/Khartoum")  # TIME_ZONE
NOW = datetime(2026, 6, 15, 12, 0, tzinfo=LOCAL)


@pytest.fixture
def clock(monkeypatch):
    """وقت مجمَّد قابل للتحريك: timezone.now وlocaldate يقرآنه."""

    class Clock:
        now = NOW

    monkeypatch.setattr(timezone, "now", lambda: Clock.now)
    return Clock


def _view(at, session="s", **extra):
    view = PageView.objects.create(path="/ar", session_hash=session, device_type="desktop", **extra)
    PageView.objects.filter(pk=view.pk).update(created_at=at)
    return view


def _stat(day, views, visitors=0):
    DailyStat.objects.create(date=day, metric="page_views", value=views)
    DailyStat.objects.create(date=day, metric="unique_visitors", value=visitors)


@pytest.fixture
def analyst(api_client, db, make_user):
    call_command("seed_groups", verbosity=0)
    user = make_user(email="a@example.com", role="super_admin", is_superuser=True)
    response = api_client.post(
        "/api/v1/auth/login/", {"email": user.email, "password": user.raw_password}, format="json"
    )
    assert response.status_code == 200
    return api_client


def test_ninety_day_comparison_reads_pruned_days_from_daily_stats(analyst, clock):
    # الفترة السابقة [NOW-180d، NOW-90d) = الأيام المحلية 2025-12-17 … 2026-03-16
    _stat(date(2025, 12, 17), 5, 3)
    _stat(date(2026, 3, 16), 7, 4)
    _stat(date(2025, 12, 16), 100, 100)  # قبل الفترة
    _stat(date(2026, 3, 17), 1000, 1000)  # يوم الحد: يخص الفترة الحالية
    _stat(date(2026, 6, 14), 999, 999)  # الفترة الحالية تُقرأ من PageView لا من هنا
    # صف خام قديم لم يُقلَّم بعد: لا يُعدّ مع DailyStat مرتين
    _view(NOW - timedelta(days=100), "stale")

    _view(NOW - timedelta(days=1), "a")
    _view(NOW - timedelta(days=1), "a")
    _view(NOW - timedelta(days=89), "b")

    data = analyst.get(OVERVIEW, {"range": "90d"}).data
    assert data["range_days"] == 90
    assert (data["page_views"], data["unique_visitors"]) == (3, 2)
    assert data["previous"]["page_views"] == 12
    assert data["previous"]["unique_visitors"] == 7
    assert set(data["previous"]) == {"page_views", "unique_visitors", "leads", "requests"}


def test_shorter_ranges_still_read_page_views_only(analyst, clock):
    _stat(date(2026, 4, 30), 50, 50)  # داخل الثلاثين السابقة: لا يُقرأ، PageView كامل هنا
    _view(NOW - timedelta(days=45), "old")
    _view(NOW - timedelta(days=2), "new")

    data = analyst.get(OVERVIEW, {"range": "30d"}).data
    assert data["page_views"] == 1
    assert data["previous"]["page_views"] == 1


def test_public_total_views_adds_pruned_history_without_double_counting(api_client, db, clock):
    # حد الاحتفاظ NOW-90d = 2026-03-17 12:00 محليًا. DailyStat حتى ذلك اليوم مشمولًا،
    # وPageView من منتصف ليل 2026-03-18
    _stat(date(2026, 1, 1), 20, 15)
    _stat(date(2026, 3, 17), 10, 8)
    _stat(date(2026, 3, 18), 500, 500)  # مغطًى بـ PageView: لا يُجمع مرتين

    _view(datetime(2026, 3, 17, 23, 0, tzinfo=LOCAL), "partial-day")  # يوم الحد: من DailyStat
    _view(datetime(2026, 3, 18, 0, 0, tzinfo=LOCAL), "x")
    _view(NOW - timedelta(hours=1), "y")

    response = api_client.get(PUBLIC)
    assert response.status_code == 200
    assert set(response.data) == {"total_views", "unique_visitors"}
    assert response.data["total_views"] == 30 + 2


def test_total_views_survives_daily_aggregation_and_pruning(api_client, db, clock):
    """المسار الحقيقي: مشاهدة كل يوم، تجميع ليلي، تقليم — والإجمالي لا ينقص."""
    first = date(2026, 1, 1)
    days = (NOW.date() - first).days  # حتى الأمس
    for offset in range(days):
        day = first + timedelta(days=offset)
        _view(datetime.combine(day, datetime.min.time(), tzinfo=LOCAL) + timedelta(hours=23), f"d{offset}")
        clock.now = datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=LOCAL) + timedelta(hours=3)
        aggregate_daily_stats()
        prune_old_page_views()
    clock.now = NOW
    _view(NOW - timedelta(hours=1), "today")

    assert PageView.objects.count() < days  # التقليم حذف فعلًا
    assert api_client.get(PUBLIC).data["total_views"] == days + 1


def test_daily_sources_keep_the_top_twenty_by_count(db, clock):
    yesterday = NOW - timedelta(days=1)
    for rank in range(25):
        for _ in range(rank + 1):
            _view(yesterday, referrer_domain=f"site{rank:02d}.example")

    aggregate_daily_stats()

    kept = dict(
        DailyStat.objects.filter(metric="source").values_list("dimension", "value")
    )
    assert len(kept) == 20
    assert min(kept.values()) == 6  # الخمسة الأقل (1…5 مشاهدات) هي المستبعدة
    assert kept["site24.example"] == 25
