"""إعدادات الإنتاج."""

from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import BASE_DIR, LOGGING, MIDDLEWARE, env  # noqa: F401

DEBUG = False

# أسرار إلزامية في الإنتاج (L1-009، L2-012): القيم الافتراضية في base.py علنية
# في المستودع، فالإقلاع بها يعني توقيع الجلسات وJWT بمفتاح معروف، أو سرّ إبطال
# يختلف بين app وworker فيُرفض كل إبطال بـ401. الرفض عند الإقلاع أوضح من ذلك.
_PUBLIC_DEFAULTS = {
    "SECRET_KEY": {"", "insecure-dev-key-do-not-use-in-production",
                   "dev-only-insecure-key-replace-before-any-deployment-0123456789"},
    "REVALIDATE_SECRET": {"", "change-me"},
}
for _name, _bad in _PUBLIC_DEFAULTS.items():
    if globals()[_name] in _bad:
        raise ImproperlyConfigured(
            f"{_name} must be set to a private value in production (.env)."
        )
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS")

# النقل الآمن
SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=False)
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# الكوكيز
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
AUTH_COOKIE_SECURE = True

# التخزين المؤقت مشترك بين عمّال Gunicorn (L1-007): مع LocMemCache كان لكل
# عامل عدّاده، فحدود المعدّل فعليًا ثلاثة أضعاف وتُصفَّر مع كل تدوير للعامل.
# الجدول يُنشأ في start.sh بـ createcachetable (متكرر التنفيذ، لا يمس غيره).
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
        # الافتراضي 300 مفتاح؛ كل IP يحمل عدّادًا لكل نطاق، فالقليل يطرد العدّادات
        "OPTIONS": {"MAX_ENTRIES": 20000, "CULL_FREQUENCY": 4},
    }
}

# توثيق الـAPI (Swagger والمخطط) مغلق في الإنتاج — L1-014
API_DOCS_PUBLIC = env.bool("API_DOCS_PUBLIC", default=False)

# البريد عبر SMTP حقيقي
EMAIL_BACKEND = env(
    "EMAIL_BACKEND", default="django.core.mail.backends.smtp.EmailBackend"
)

# الملفات الثابتة
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"
    },
}
# مباشرة بعد SecurityMiddleware كما توصي WhiteNoise (ليست أول القائمة بعد الآن)
MIDDLEWARE.insert(
    MIDDLEWARE.index("django.middleware.security.SecurityMiddleware") + 1,
    "whitenoise.middleware.WhiteNoiseMiddleware",
)

# السجلات — ملف دوّار إن وُجد المجلد، وإلا وحدة التحكم فقط
_log_dir = Path(BASE_DIR / "logs")
if _log_dir.exists() or _log_dir.parent.exists():
    _log_dir.mkdir(exist_ok=True)
    LOGGING["handlers"]["file"] = {
        "class": "logging.handlers.RotatingFileHandler",
        "filename": str(_log_dir / "app.log"),
        "maxBytes": 10 * 1024 * 1024,
        "backupCount": 5,
        "formatter": "verbose",
    }
    LOGGING["root"]["handlers"] = ["console", "file"]
