"""التحقق من الملفات المرفوعة.

القاعدة: لا نثق بالامتداد ولا بترويسة `Content-Type` — كلاهما يتحكم فيه
المُرسِل. نتحقق من البايتات الأولى للملف نفسه.
"""

import re
import xml.etree.ElementTree as ET

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import DefusedXMLParser
from django.conf import settings
from django.core.exceptions import ValidationError

#: الامتدادات المسموحة مصنّفة حسب النوع
ALLOWED_EXTENSIONS: dict[str, set[str]] = {
    "image": {"jpg", "jpeg", "png", "webp", "avif", "gif", "svg"},
    "document": {"pdf", "doc", "docx", "xls", "xlsx", "csv", "txt"},
    "archive": {"zip"},
    "video": {"mp4", "webm"},
}

#: الحد الأقصى للحجم بالميغابايت لكل نوع
MAX_SIZE_MB: dict[str, int] = {
    "image": 5,
    "document": 10,
    "archive": 20,
    "video": 50,
}

#: توقيعات البايتات الأولى (magic bytes)
_SIGNATURES: list[tuple[bytes, set[str]]] = [
    (b"\xff\xd8\xff", {"jpg", "jpeg"}),
    (b"\x89PNG\r\n\x1a\n", {"png"}),
    (b"GIF87a", {"gif"}),
    (b"GIF89a", {"gif"}),
    (b"%PDF", {"pdf"}),
    (b"PK\x03\x04", {"zip", "docx", "xlsx"}),
    (b"\xd0\xcf\x11\xe0", {"doc", "xls"}),
]

#: امتدادات لا يمكن التحقق منها بتوقيع ثابت
_SIGNATURE_EXEMPT = {"svg", "csv", "txt", "webp", "avif", "webm", "mp4"}


class UploadError(ValidationError):
    pass


def get_extension(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def get_file_type(extension: str) -> str | None:
    for file_type, extensions in ALLOWED_EXTENSIONS.items():
        if extension in extensions:
            return file_type
    return None


def validate_upload(uploaded_file) -> str:
    """يتحقق من الملف ويعيد نوعه (`image` / `document` / ...).

    يرفع `UploadError` عند أي مخالفة.
    """
    name = uploaded_file.name or ""
    extension = get_extension(name)

    if not extension:
        raise UploadError("الملف بلا امتداد معروف")

    file_type = get_file_type(extension)
    if file_type is None:
        allowed = ", ".join(sorted(e for group in ALLOWED_EXTENSIONS.values() for e in group))
        raise UploadError(f"نوع الملف «{extension}» غير مسموح. المسموح: {allowed}")

    _validate_size(uploaded_file, file_type)

    header = _read_header(uploaded_file)
    _validate_signature(extension, file_type, header)

    if extension == "svg":
        _validate_svg(uploaded_file)

    return file_type


def _validate_size(uploaded_file, file_type: str) -> None:
    limit_mb = min(
        MAX_SIZE_MB.get(file_type, 10),
        getattr(settings, "MAX_UPLOAD_SIZE_MB", 10) if file_type != "video" else MAX_SIZE_MB["video"],
    )
    limit_bytes = limit_mb * 1024 * 1024
    if uploaded_file.size > limit_bytes:
        actual = uploaded_file.size / (1024 * 1024)
        raise UploadError(
            f"حجم الملف {actual:.1f} ميغابايت يتجاوز الحد المسموح ({limit_mb} ميغابايت)"
        )


def _read_header(uploaded_file, length: int = 16) -> bytes:
    position = uploaded_file.tell()
    uploaded_file.seek(0)
    header = uploaded_file.read(length)
    uploaded_file.seek(position)
    return header or b""


def _validate_signature(extension: str, file_type: str, header: bytes) -> None:
    if extension in _SIGNATURE_EXEMPT:
        # هذه الصيغ تُتحقق بطرق أخرى (SVG بالمحتوى، الصور الحديثة بـ Pillow).
        if file_type == "image" and extension in {"webp", "avif"}:
            _validate_container(extension, header)
        return

    for signature, extensions in _SIGNATURES:
        if header.startswith(signature):
            if extension in extensions:
                return
            raise UploadError(
                f"محتوى الملف لا يطابق امتداده «{extension}» — رُفض لأسباب أمنية"
            )

    raise UploadError("تعذّر التعرّف على محتوى الملف — رُفض لأسباب أمنية")


def _validate_container(extension: str, header: bytes) -> None:
    if extension == "webp" and not (header.startswith(b"RIFF") and header[8:12] == b"WEBP"):
        raise UploadError("الملف ليس بصيغة WebP صالحة")
    if extension == "avif" and b"ftyp" not in header[:12]:
        raise UploadError("الملف ليس بصيغة AVIF صالحة")


# ------------------------------------------------------------------ SVG
#
# قائمة سماح لا قائمة سوداء (L1-004): التعبير النمطي القديم كان يُتجاوز
# بالبادئات (`<x:script xmlns:x=…>`) وبالكيانات (`javascript&#58;`) وبوضع
# الحمولة بعد أول 512KB. الآن يُحلَّل الملف كله بمحلّل XML آمن، وتُقارن
# العناصر والسمات بأسمائها الحقيقية (عنوان النطاق لا البادئة).

_SVG_NS = "http://www.w3.org/2000/svg"
_XLINK_NS = "http://www.w3.org/1999/xlink"
_XML_NS = "http://www.w3.org/XML/1998/namespace"

#: نطاقات محررات الرسم: بيانات وصفية لا يعرضها المتصفح ولا ينفّذها
_INERT_NS = {
    "http://www.inkscape.org/namespaces/inkscape",
    "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd",
    "http://inkscape.sourceforge.net/DTD/sodipodi-0.dtd",
    "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    "http://creativecommons.org/ns#",
    "http://web.resource.org/cc/",
    "http://purl.org/dc/elements/1.1/",
    "http://ns.adobe.com/AdobeIllustrator/10.0/",
    "http://ns.adobe.com/AdobeSVGViewerExtensions/3.0/",
    "http://ns.adobe.com/Extensibility/1.0/",
    "http://ns.adobe.com/Graphs/1.0/",
    "http://ns.adobe.com/SaveForWeb/1.0/",
    "http://ns.adobe.com/Variables/1.0/",
    "http://ns.adobe.com/ImageReplacement/1.0/",
    "http://www.bohemiancoding.com/sketch/ns",
}

_SVG_ELEMENTS = frozenset({
    "svg", "g", "defs", "symbol", "use", "title", "desc", "metadata", "switch",
    "view", "style",
    "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "textPath",
    "linearGradient", "radialGradient", "stop", "pattern",
    "clipPath", "mask", "marker", "image",
    "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite",
    "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDistantLight",
    "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR",
    "feGaussianBlur", "feImage", "feMerge", "feMergeNode", "feMorphology",
    "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile",
    "feTurbulence",
    # مؤشرات التحميل الدوّارة؛ `animate` و`set` مستبعدان لأنهما يغيّران `href`
    "animateTransform",
})

_SVG_ATTRIBUTES = frozenset({
    # عامة
    "id", "class", "style", "lang", "tabindex", "role", "focusable", "version",
    "baseProfile", "transform", "viewBox", "preserveAspectRatio", "zoomAndPan",
    "requiredFeatures", "requiredExtensions", "systemLanguage", "media", "type",
    "href",
    # الهندسة
    "x", "y", "width", "height", "x1", "y1", "x2", "y2", "cx", "cy", "r",
    "rx", "ry", "fx", "fy", "fr", "d", "points", "pathLength",
    # العرض
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width",
    "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray",
    "stroke-dashoffset", "stroke-opacity", "opacity", "color", "display",
    "visibility", "overflow", "clip", "clip-path", "clip-rule", "mask", "filter",
    "enable-background", "color-interpolation", "color-interpolation-filters",
    "color-rendering", "shape-rendering", "text-rendering", "image-rendering",
    "paint-order", "vector-effect", "mix-blend-mode", "isolation",
    "flood-color", "flood-opacity", "lighting-color", "stop-color", "stop-opacity",
    "marker-start", "marker-mid", "marker-end", "solid-color", "solid-opacity",
    # التدرجات والأنماط والأقنعة والعلامات
    "gradientUnits", "gradientTransform", "spreadMethod", "offset",
    "patternUnits", "patternContentUnits", "patternTransform",
    "clipPathUnits", "maskUnits", "maskContentUnits",
    "markerWidth", "markerHeight", "markerUnits", "refX", "refY", "orient",
    # النص
    "font-family", "font-size", "font-size-adjust", "font-weight", "font-style",
    "font-variant", "font-stretch", "text-anchor", "dominant-baseline",
    "alignment-baseline", "baseline-shift", "letter-spacing", "word-spacing",
    "text-decoration", "writing-mode", "direction", "unicode-bidi", "dx", "dy",
    "rotate", "lengthAdjust", "textLength", "startOffset", "method", "spacing",
    "side",
    # المرشحات
    "filterUnits", "primitiveUnits", "in", "in2", "result", "stdDeviation",
    "mode", "values", "tableValues", "slope", "intercept", "amplitude",
    "exponent", "k1", "k2", "k3", "k4", "operator", "radius", "scale",
    "xChannelSelector", "yChannelSelector", "baseFrequency", "numOctaves",
    "seed", "stitchTiles", "kernelMatrix", "order", "divisor", "bias",
    "targetX", "targetY", "edgeMode", "kernelUnitLength", "preserveAlpha",
    "surfaceScale", "diffuseConstant", "specularConstant", "specularExponent",
    "azimuth", "elevation", "z", "pointsAtX", "pointsAtY", "pointsAtZ",
    "limitingConeAngle",
    # animateTransform
    "attributeName", "attributeType", "from", "to", "by", "dur", "begin", "end",
    "repeatCount", "repeatDur", "calcMode", "keyTimes", "keySplines",
    "additive", "accumulate", "restart", "min", "max",
})

_ANIMATABLE_TRANSFORMS = {"transform", "gradientTransform", "patternTransform"}
_RASTER_DATA_URI = re.compile(r"^data:image/(png|jpe?g|gif|webp|avif);", re.IGNORECASE)
_CSS_URL = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)", re.IGNORECASE | re.DOTALL)
_INVISIBLE = re.compile(r"[\s\x00-\x1f\x7f]+")

_SVG_INVALID = "الملف ليس SVG صالحًا"
_SVG_DANGEROUS = "ملف SVG يحتوي على شيفرة قابلة للتنفيذ — رُفض لأسباب أمنية"


class _UnsafeSvg(Exception):
    def __init__(self, message: str = _SVG_DANGEROUS):
        super().__init__(message)
        self.message = message


class _SvgTreeBuilder(ET.TreeBuilder):
    """يرفض تعليمات المعالجة: `<?xml-stylesheet href=…?>` يحمّل CSS خارجيًا."""

    def pi(self, target, data=None):
        raise _UnsafeSvg()


def _split_name(name: str) -> tuple[str, str]:
    if name.startswith("{"):
        namespace, _, local = name[1:].partition("}")
        return namespace, local
    return "", name


def _is_unsafe_value(value: str) -> bool:
    """قيمة سمة أو CSS: لا روابط تنفيذ ولا `url()` إلا إلى معرّف داخلي."""
    compact = _INVISIBLE.sub("", value).lower()
    if any(token in compact for token in (
        "javascript:", "vbscript:", "expression(", "@import", "behavior:", "-moz-binding",
    )):
        return True
    return any(
        not _INVISIBLE.sub("", target).startswith("#")
        for _quote, target in _CSS_URL.findall(value)
    )


def _check_href(element_name: str, value: str) -> None:
    target = value.strip()
    if target.startswith("#"):
        return
    # صورة نقطية مضمّنة فقط، وفي عناصر الصور وحدها: SVG مضمّن في `use`
    # كان طريقًا معروفًا لتنفيذ شيفرة
    if element_name in {"image", "feImage"} and _RASTER_DATA_URI.match(target):
        return
    raise _UnsafeSvg()


def _check_svg_element(element) -> None:
    namespace, name = _split_name(element.tag)
    if namespace in _INERT_NS:
        pass
    elif namespace != _SVG_NS or name not in _SVG_ELEMENTS:
        if name.lower() in {"script", "foreignobject", "iframe", "object", "embed"}:
            raise _UnsafeSvg()
        raise _UnsafeSvg(f"ملف SVG يحتوي على عنصر غير مسموح «{name}» — رُفض لأسباب أمنية")

    for attribute, value in element.attrib.items():
        attr_ns, attr_name = _split_name(attribute)
        if attr_name.lower().startswith("on"):
            raise _UnsafeSvg()
        if attr_ns in _INERT_NS:
            continue
        if attr_name == "href" and attr_ns in {"", _XLINK_NS}:
            _check_href(name, value)
        elif attr_ns == _XLINK_NS and attr_name in {"title", "type", "show", "actuate", "role", "arcrole"}:
            pass
        elif attr_ns == _XML_NS and attr_name in {"space", "lang"}:
            pass
        elif attr_ns == "" and (
            attr_name in _SVG_ATTRIBUTES
            or attr_name.startswith(("data-", "aria-"))
        ):
            if attr_name == "attributeName" and value.strip() not in _ANIMATABLE_TRANSFORMS:
                raise _UnsafeSvg()
        else:
            raise _UnsafeSvg(
                f"ملف SVG يحتوي على سمة غير مسموحة «{attr_name}» — رُفض لأسباب أمنية"
            )
        if _is_unsafe_value(value):
            raise _UnsafeSvg()

    if namespace == _SVG_NS and name == "style" and _is_unsafe_value(element.text or ""):
        raise _UnsafeSvg()


def _validate_svg(uploaded_file) -> None:
    position = uploaded_file.tell()
    uploaded_file.seek(0)
    # الملف كله: حجمه محدود مسبقًا بـ `_validate_size`
    content = uploaded_file.read()
    uploaded_file.seek(position)

    parser = DefusedXMLParser(
        target=_SvgTreeBuilder(), forbid_dtd=True, forbid_entities=True,
        forbid_external=True,
    )
    try:
        parser.feed(content)
        root = parser.close()
    except _UnsafeSvg as error:
        raise UploadError(error.message) from None
    except DefusedXmlException:
        # DOCTYPE أو كيانات أو مراجع خارجية: لا حاجة لها في أي SVG سليم
        raise UploadError(_SVG_DANGEROUS) from None
    except (ET.ParseError, ValueError, UnicodeError):
        raise UploadError(_SVG_INVALID) from None

    if root is None or root.tag != f"{{{_SVG_NS}}}svg":
        raise UploadError(_SVG_INVALID)

    try:
        for element in root.iter():
            _check_svg_element(element)
    except _UnsafeSvg as error:
        raise UploadError(error.message) from None
