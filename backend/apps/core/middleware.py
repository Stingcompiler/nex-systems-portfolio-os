"""وسائط برمجية مشتركة."""

from contextvars import ContextVar

from django.utils import translation

from apps.core.i18n import normalize_language, parse_accept_language, set_current_language

_current_request: ContextVar = ContextVar("stingdev_current_request", default=None)


def get_current_request():
    """الطلب الحالي — يُستخدم في سجل التدقيق دون تمريره عبر كل الطبقات."""
    return _current_request.get()


class LanguageMiddleware:
    """يحدد لغة الطلب ويجعلها متاحة للنماذج والمسلسلات.

    الأولوية: معامل `?lang=` ← ترويسة `Accept-Language` ← الافتراضي (العربية).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        explicit = request.GET.get("lang")
        if explicit:
            language = normalize_language(explicit)
        else:
            language = parse_accept_language(request.META.get("HTTP_ACCEPT_LANGUAGE"))

        set_current_language(language)
        translation.activate(language)
        request.language = language

        response = self.get_response(request)
        response.setdefault("Content-Language", language)
        response.setdefault("Vary", "Accept-Language")
        return response


class RequestContextMiddleware:
    """يحفظ الطلب الحالي في السياق ثم ينظّفه بعد الاستجابة."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = _current_request.set(request)
        try:
            return self.get_response(request)
        finally:
            _current_request.reset(token)


class HeadBodyRemovalMiddleware:
    """يحذف جسم الاستجابة لطلبات HEAD ويُبقي ترويساتها كما هي.

    HTTP يمنع إرسال جسم مع ردّ HEAD (RFC 9110 §9.3.2). خادم Django التطويري
    وعميل الاختبار يحذفانه تلقائيًا، أما gunicorn فيكتبه كما تعيده Django.
    محلّل HTTP في Node — الذي يمرّر به Next طلبات /api و/media — يعدّ تلك
    البايتات بعد ترويسات `Connection: close` خطأ بروتوكول، فيردّ Next بـ 500
    على كل HEAD لهذه المسارات (فاحصو الروابط ومعاينات الشبكات الاجتماعية).

    يوضع أولًا في MIDDLEWARE كي يعمل آخرًا على الاستجابة، بعد أن ضبطت
    CommonMiddleware ترويسة Content-Length بطول جسم GET نفسه كما يجب.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.method == "HEAD":
            if response.streaming:
                # الملف الأصلي (FileResponse) يبقى مسجّلًا للإغلاق مع الاستجابة
                response.streaming_content = []
            else:
                response.content = b""
        return response
