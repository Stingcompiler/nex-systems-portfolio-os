"""الموقع يُقدَّم على stingdev.pro وstingsystems.sd معًا بلا تحويل.

الدخول يجب أن يعمل على النطاقين: كوكي نطاقها `.stingdev.pro` يرفضها
المتصفح على stingsystems.sd، فلا تُرسل COOKIE_DOMAIN إلا لنطاق داخلها.
"""

import pytest
from django.conf import settings

from apps.accounts.cookies import auth_cookie_domain, visitor_host
from apps.analytics.utils import referrer_domain

pytestmark = pytest.mark.django_db

LOGIN_URL = "/api/v1/auth/login/"
LOGOUT_URL = "/api/v1/auth/logout/"
HOSTS = ["stingdev.pro", "www.stingdev.pro", "stingsystems.sd", "www.stingsystems.sd", "testserver"]
ORIGINS = [
    "https://stingdev.pro",
    "https://www.stingdev.pro",
    "https://stingsystems.sd",
    "https://www.stingsystems.sd",
]


@pytest.fixture
def two_domains(settings):
    settings.ALLOWED_HOSTS = HOSTS
    settings.CSRF_TRUSTED_ORIGINS = ORIGINS
    settings.AUTH_COOKIE_DOMAIN = ".stingdev.pro"
    settings.FRONTEND_URL = "https://stingdev.pro"
    return settings


def _login(client, member, host):
    # Next يمرّر /api إلى Django بعنوانه الداخلي ونطاقُ الزائر في X-Forwarded-Host
    return client.post(
        LOGIN_URL,
        {"email": member.email, "password": member.raw_password},
        format="json",
        HTTP_X_FORWARDED_HOST=host,
    )


@pytest.mark.parametrize(
    ("host", "expected"),
    [
        ("stingdev.pro", ".stingdev.pro"),
        ("www.stingdev.pro", ".stingdev.pro"),
        ("stingsystems.sd", ""),
        ("www.stingsystems.sd", ""),
    ],
)
def test_login_cookie_domain_follows_the_visitors_domain(
    two_domains, api_client, member, host, expected
):
    response = _login(api_client, member, host)

    assert response.status_code == 200, response.data
    for name in (settings.AUTH_COOKIE_ACCESS, settings.AUTH_COOKIE_REFRESH):
        assert response.cookies[name]["domain"] == expected


def test_logout_clears_cookies_on_the_same_domain_they_were_set(two_domains, api_client, member):
    _login(api_client, member, "stingsystems.sd")

    response = api_client.post(LOGOUT_URL, HTTP_X_FORWARDED_HOST="stingsystems.sd")

    assert response.status_code in (200, 204)
    cleared = response.cookies[settings.AUTH_COOKIE_ACCESS]
    assert cleared.value == ""
    assert cleared["domain"] == ""


@pytest.mark.parametrize(
    ("meta", "expected"),
    [
        ({"HTTP_X_FORWARDED_HOST": "StingSystems.sd:443"}, "stingsystems.sd"),
        ({"HTTP_X_FORWARDED_HOST": "stingsystems.sd, 127.0.0.1"}, "stingsystems.sd"),
        ({"HTTP_HOST": "127.0.0.1:8000"}, "127.0.0.1"),
        ({}, ""),
    ],
)
def test_visitor_host_prefers_the_forwarded_domain(rf, meta, expected):
    request = rf.get("/")
    request.META.pop("HTTP_HOST", None)
    request.META.update(meta)
    assert visitor_host(request) == expected


def test_internal_host_keeps_the_configured_cookie_domain(two_domains, rf):
    # بلا نطاق زائر معروف لا نغيّر السلوك القائم
    request = rf.get("/", HTTP_HOST="127.0.0.1:8000")
    assert auth_cookie_domain(request) == ".stingdev.pro"


def test_no_cookie_domain_configured_stays_host_only(settings, rf):
    settings.AUTH_COOKIE_DOMAIN = None
    assert auth_cookie_domain(rf.get("/", HTTP_X_FORWARDED_HOST="stingdev.pro")) is None


@pytest.mark.parametrize(
    ("origin", "expected"),
    [
        ("https://stingsystems.sd", 200),
        ("https://www.stingsystems.sd", 200),
        ("https://stingdev.pro", 200),
        ("https://evil.example", 403),
    ],
)
def test_csrf_trusts_both_site_domains_only(two_domains, csrf_client, member, origin, expected):
    # المتصفح يرسل Origin مختلفًا عن Host الداخلي، فالثقة تأتي من القائمة وحدها
    login = _login(csrf_client, member, "stingsystems.sd")
    assert login.status_code == 200, login.data
    token = csrf_client.cookies["csrftoken"].value

    response = csrf_client.post(
        "/api/v1/auth/logout-all/",
        {},
        format="json",
        HTTP_ORIGIN=origin,
        HTTP_REFERER=f"{origin}/ar/dashboard",
        HTTP_X_CSRFTOKEN=token,
        secure=True,
    )

    assert response.status_code == expected, (origin, getattr(response, "data", None))


@pytest.mark.parametrize(
    "referrer",
    [
        "https://stingsystems.sd/ar/projects",
        "https://www.stingsystems.sd/en",
        "https://stingdev.pro/ar",
        "https://www.stingdev.pro/ar",
    ],
)
def test_navigation_between_site_domains_is_not_an_external_referrer(two_domains, referrer):
    assert referrer_domain(referrer) == ""


def test_external_referrer_still_counts_with_two_domains(two_domains):
    assert referrer_domain("https://www.google.com/search?q=x") == "google.com"
    assert referrer_domain("https://evilstingsystems.sd/") == "evilstingsystems.sd"


def test_dotted_allowed_host_matches_subdomains(settings):
    settings.ALLOWED_HOSTS = [".stingsystems.sd"]
    settings.FRONTEND_URL = "https://stingdev.pro"
    assert referrer_domain("https://app.stingsystems.sd/x") == ""
    assert referrer_domain("https://stingsystems.sd/x") == ""
