"""أين يُستخدم ملف الوسائط؟

عمود `usage_count` لا يحدّثه شيء (يبقى صفرًا)، فكان تحذير «الملف مستخدم»
عند الحذف لا يظهر أبدًا ويُحذف شعار الموقع أو غلاف مشروع بلا تنبيه. الحقيقة
في العلاقات نفسها: كل حقل يشير إلى MediaFile من أي نموذج (بما فيها
العلاقات المخفية `related_name="+"`) يُسأل مباشرة.
"""

from __future__ import annotations

from django.db.models import Model

from apps.media_library.models import MediaFile

#: وجهة كل نموذج في لوحة التحكم — ما ليس هنا يظهر بلا رابط
DASHBOARD_PATHS: dict[str, str] = {
    "core.pagesection": "/dashboard/content/home",
    "core.sitesettings": "/dashboard/settings",
    "core.seosettings": "/dashboard/settings",
    "portfolio.project": "/dashboard/content/projects",
    "portfolio.casestudy": "/dashboard/content/case-studies",
    "portfolio.testimonial": "/dashboard/content/testimonials",
    "portfolio.certification": "/dashboard/content/about",
    "portfolio.resource": "/dashboard/content/resources",
    "portfolio.technology": "/dashboard/content/technologies",
    "blog.post": "/dashboard/blog/posts",
    "newsletter.campaign": "/dashboard/marketing/campaigns",
}

#: حد العناصر المُعادة لكل علاقة — الصفحة تعرض قائمة لا تقريرًا
PER_RELATION_LIMIT = 20


def _reverse_relations():
    return [
        field
        for field in MediaFile._meta.get_fields(include_hidden=True)
        if field.auto_created and not field.concrete and field.is_relation
    ]


def _owner(obj: Model) -> Model:
    """صورة المعرض تُنسب إلى مشروعها: هو ما يُفتح ويُعدَّل."""
    if obj._meta.label_lower == "portfolio.projectimage":
        return obj.project
    return obj


def _href(obj: Model) -> str:
    label = obj._meta.label_lower
    if label == "portfolio.service":
        base = "/dashboard/content/solutions" if obj.kind == "solution" else "/dashboard/content/services"
    else:
        base = DASHBOARD_PATHS.get(label, "")
    slug = getattr(obj, "slug", "")
    # ?edit=<slug> يفتح المحرر مباشرة في القوائم التي تدعمه
    return f"{base}?edit={slug}" if base and slug else base


def find_usages(media: MediaFile) -> list[dict]:
    usages: list[dict] = []
    seen: set[tuple[str, int]] = set()
    for relation in _reverse_relations():
        model = relation.related_model
        lookup = {relation.field.name: media}
        queryset = model._default_manager.filter(**lookup)
        if model._meta.label_lower == "portfolio.projectimage":
            queryset = queryset.select_related("project")
        for obj in queryset[:PER_RELATION_LIMIT]:
            owner = _owner(obj)
            key = (owner._meta.label_lower, owner.pk)
            if key in seen:
                continue
            seen.add(key)
            usages.append(
                {
                    "model": str(owner._meta.verbose_name),
                    "field": str(relation.field.verbose_name),
                    "title": str(owner)[:200],
                    "href": _href(owner),
                }
            )
    return usages


def usage_total(media: MediaFile) -> int:
    """عدد العناصر المستخدِمة — للتحقق قبل الحذف دون بناء القائمة."""
    return sum(
        relation.related_model._default_manager.filter(**{relation.field.name: media}).count()
        for relation in _reverse_relations()
    )
