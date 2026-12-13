"""إدارة كوكيز المصادقة.

الويب يستقبل الرموز في كوكيز HttpOnly، والموبايل يستقبلها في جسم الاستجابة.
التفريق بترويسة `X-Client`.
"""

import ipaddress

from django.conf import settings

from apps.core.middleware import get_current_request

MOBILE_CLIENT = "mobile"


def is_mobile_client(request) -> bool:
    """هل الطلب صادر من عميل لا يدعم الكوكيز (تطبيق موبايل)؟"""
    header = (request.headers.get("X-Client") or "").strip().lower()
    return header == MOBILE_CLIENT


def wants_cookie_auth(request) -> bool:
    return not is_mobile_client(request)


def visitor_host(request) -> str:
    """النطاق الذي فتحه الزائر، بلا منفذ.

    Next يمرّر طلبات /api إلى Django بعنوانه الداخلي ويضع النطاق الأصلي في
    `X-Forwarded-Host`، فهو المرجع حين يوجد.
    """
    if request is None:
        return ""
    raw = request.META.get("HTTP_X_FORWARDED_HOST") or request.META.get("HTTP_HOST") or ""
    host = raw.split(",")[0].strip().lower()
    if host.startswith("["):  # IPv6 بين أقواس
        return host.split("]")[0] + "]"
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def _is_internal(host: str) -> bool:
    if host in ("", "localhost", "testserver"):
        return True
    try:
        ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return False
    return True


def auth_cookie_domain(request=None) -> str | None:
    """نطاق كوكيز المصادقة لهذا الطلب.

    الموقع يُقدَّم على أكثر من نطاق (stingdev.pro وstingsystems.sd). المتصفح
    يرفض كوكي نطاقُها `.stingdev.pro` على stingsystems.sd فيفشل الدخول هناك،
    لذا يُطبَّق COOKIE_DOMAIN فقط حين يكون نطاق الزائر داخله، وإلا تبقى
    الكوكي مقيّدة بنطاق الزائر نفسه. عنوان داخلي (localhost أو IP) لا يُعرف
    منه نطاق الزائر، فيُبقي الإعداد كما هو.
    """
    configured = settings.AUTH_COOKIE_DOMAIN
    if not configured:
        return None
    host = visitor_host(request if request is not None else get_current_request())
    if _is_internal(host):
        return configured
    base = configured.lstrip(".").lower()
    if host == base or host.endswith("." + base):
        return configured
    return None


def set_auth_cookies(response, access_token: str | None, refresh_token: str | None = None):
    """يضبط كوكيز الوصول والتجديد بسمات آمنة."""
    common = {
        "httponly": True,
        "secure": settings.AUTH_COOKIE_SECURE,
        "samesite": settings.AUTH_COOKIE_SAMESITE,
        "domain": auth_cookie_domain(),
    }

    if access_token:
        response.set_cookie(
            settings.AUTH_COOKIE_ACCESS,
            access_token,
            max_age=int(settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"].total_seconds()),
            path="/",
            **common,
        )

    if refresh_token:
        # المسار مقيَّد بنقاط المصادقة وحدها، فلا يُرسل رمز التجديد مع كل طلب.
        response.set_cookie(
            settings.AUTH_COOKIE_REFRESH,
            refresh_token,
            max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
            path=settings.AUTH_COOKIE_REFRESH_PATH,
            **common,
        )

    return response


def clear_auth_cookies(response):
    domain = auth_cookie_domain()
    response.delete_cookie(
        settings.AUTH_COOKIE_ACCESS,
        path="/",
        domain=domain,
        samesite=settings.AUTH_COOKIE_SAMESITE,
    )
    response.delete_cookie(
        settings.AUTH_COOKIE_REFRESH,
        path=settings.AUTH_COOKIE_REFRESH_PATH,
        domain=domain,
        samesite=settings.AUTH_COOKIE_SAMESITE,
    )
    return response


def read_refresh_token(request) -> str | None:
    """رمز التجديد من الكوكي (ويب) أو من جسم الطلب (موبايل)."""
    from_body = None
    if isinstance(getattr(request, "data", None), dict):
        from_body = request.data.get("refresh")
    return from_body or request.COOKIES.get(settings.AUTH_COOKIE_REFRESH)
