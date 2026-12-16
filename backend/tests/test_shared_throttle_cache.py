"""L1-007: حدود المعدّل في الإنتاج تُحفظ في DatabaseCache مشتركة بين العمّال."""

import pytest
from django.core.cache import caches
from django.core.management import call_command

from config import settings as settings_pkg

BEACON = "/api/v1/analytics/view/"
DB_CACHE = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
    }
}


def test_prod_uses_the_shared_database_cache():
    from pathlib import Path

    source = (Path(settings_pkg.__file__).parent / "prod.py").read_text(encoding="utf-8")
    assert "django.core.cache.backends.db.DatabaseCache" in source


def test_start_script_creates_the_cache_table():
    from pathlib import Path

    start = Path(settings_pkg.__file__).resolve().parents[3] / "start.sh"
    text = start.read_text(encoding="utf-8")
    assert text.index("createcachetable") > text.index("migrate --noinput")


@pytest.mark.django_db(transaction=True)
def test_throttle_counts_in_the_database_cache(api_client, settings):
    settings.CACHES = DB_CACHE
    call_command("createcachetable", verbosity=0)
    call_command("createcachetable", verbosity=0)  # متكرر التنفيذ
    caches["default"].clear()
    codes = [
        api_client.post(BEACON, {"path": f"/ar/p-{i}", "locale": "ar"}, format="json").status_code
        for i in range(21)
    ]
    assert codes[:20] == [202] * 20
    assert codes[20] == 429
    # العدّاد محفوظ في الجدول، فيراه أي عامل آخر يقرأ القاعدة نفسها
    from django.db import connection

    with connection.cursor() as cursor:
        cursor.execute("SELECT COUNT(*) FROM django_cache")
        assert cursor.fetchone()[0] >= 1
