"""L2-001: start.sh يشغّل seed_groups بعد migrate، بلا --prune."""

from pathlib import Path

import pytest
from django.contrib.auth.models import Group, Permission
from django.core.management import call_command

START = Path(__file__).resolve().parents[2] / "start.sh"


def test_start_script_seeds_groups_after_migrate_without_prune():
    lines = [l.strip() for l in START.read_text(encoding="utf-8").splitlines()
             if l.strip().startswith("python manage.py")]
    assert "python manage.py seed_groups" in lines
    assert lines.index("python manage.py seed_groups") > lines.index(
        "python manage.py migrate --noinput"
    )
    assert not any("--prune" in l for l in lines)


@pytest.mark.django_db
def test_seed_groups_keeps_manual_permissions_and_schedules():
    from django_q.models import Schedule

    call_command("seed_groups", verbosity=0)
    from django.db.models import Count

    group = Group.objects.annotate(n=Count("permissions")).order_by("n").first()
    extra = Permission.objects.exclude(group=group).first()
    assert extra is not None
    group.permissions.add(extra)
    schedule = Schedule.objects.first()
    Schedule.objects.filter(pk=schedule.pk).update(minutes=42)
    schedules_before = Schedule.objects.count()

    call_command("seed_groups", verbosity=0)  # ما يفعله كل إقلاع

    assert group.permissions.filter(pk=extra.pk).exists()
    assert Schedule.objects.get(pk=schedule.pk).minutes == 42
    assert Schedule.objects.count() == schedules_before
