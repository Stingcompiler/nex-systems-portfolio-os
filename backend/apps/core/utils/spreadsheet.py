"""أدوات تصدير CSV للوحة التحكم."""

import re

#: قيمة رقمية أو رقم هاتف (+249 912 …، -5) لا تُعامل صيغة
_PLAIN_NUMBER = re.compile(r"^[+-]?[\d\s().-]+$")


def csv_safe(value):
    """يمنع تنفيذ قيمة من نموذج عام كصيغة عند فتح التصدير في Excel (L1-011).

    خلية تبدأ بـ = أو @ أو tab أو CR — أو بـ + و- ولا تكون رقمًا أو هاتفًا —
    تُسبق بفاصلة عليا فتُعرض نصًا كما هي.
    """
    if not isinstance(value, str) or not value:
        return value
    if value[0] in "=@\t\r" or (value[0] in "+-" and not _PLAIN_NUMBER.match(value)):
        return "'" + value
    return value
