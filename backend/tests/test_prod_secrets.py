"""L1-009 وL2-012: إعدادات الإنتاج ترفض الإقلاع بأسرار علنية أو فارغة."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
GOOD = {"SECRET_KEY": "a-private-test-key-" + "x" * 40, "REVALIDATE_SECRET": "private-revalidate"}


def _load_prod(**overrides):
    env = {k: v for k, v in os.environ.items() if k not in ("SECRET_KEY", "REVALIDATE_SECRET")}
    env.update(DJANGO_SETTINGS_MODULE="config.settings.prod", ALLOWED_HOSTS="localhost",
               DB_ENGINE="sqlite")
    env.update({k: v for k, v in {**GOOD, **overrides}.items() if v is not None})
    code = "import django; django.setup(); from django.conf import settings; print(settings.DEBUG)"
    return subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env,
                          capture_output=True, text=True)


def test_prod_boots_with_private_secrets():
    result = _load_prod()
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "False"


@pytest.mark.parametrize("name,value", [
    ("SECRET_KEY", None),
    ("SECRET_KEY", "insecure-dev-key-do-not-use-in-production"),
    ("SECRET_KEY", "dev-only-insecure-key-replace-before-any-deployment-0123456789"),
    ("REVALIDATE_SECRET", None),
    ("REVALIDATE_SECRET", "change-me"),
    ("REVALIDATE_SECRET", ""),
])
def test_prod_refuses_public_or_missing_secrets(name, value):
    result = _load_prod(**{name: value})
    assert result.returncode != 0
    assert f"{name} must be set" in result.stderr
