"""واجهة النسخ الاحتياطي والاستعادة في لوحة التحكم — للمدير العام وحده."""

from django.contrib.auth import get_user_model
from django.http import FileResponse, Http404
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.cookies import clear_auth_cookies
from apps.core import backup
from apps.core.audit import get_client_ip, get_user_agent, log_action
from apps.core.models.system import AuditLog
from apps.core.permissions import IsSuperAdmin
from apps.core.revalidate import revalidate

#: كلمة يكتبها المدير بيده قبل الاستعادة — زر واحد لا يكفي لعملية تستبدل كل شيء
RESTORE_CONFIRMATION = "استعادة"

ALL_TAGS = [
    "settings",
    "sections",
    "services",
    "projects",
    "case-studies",
    "technologies",
    "testimonials",
    "resume",
    "posts",
]


def _error(exc: backup.BackupError) -> Response:
    code = status.HTTP_409_CONFLICT if isinstance(exc, backup.BackupBusy) else status.HTTP_400_BAD_REQUEST
    return Response({"detail": str(exc)}, status=code)


def _get(name: str):
    try:
        return backup.resolve(name)
    except FileNotFoundError as exc:
        raise Http404("النسخة غير موجودة") from exc


class BackupBaseView(APIView):
    permission_classes = [IsAuthenticated, IsSuperAdmin]


class BackupListView(BackupBaseView):
    """GET: النسخ المحفوظة على الخادم. POST: إنشاء نسخة جديدة الآن."""

    def get(self, request):
        return Response(
            {
                "results": backup.list_backups(),
                "max_size_mb": backup.settings.BACKUP_MAX_SIZE_MB,
            }
        )

    def post(self, request):
        try:
            with backup.exclusive_lock():
                path = backup.create_backup(user=request.user)
        except backup.BackupError as exc:
            return _error(exc)
        info = backup.describe(path)
        log_action(
            AuditLog.Action.BACKUP,
            model_name="Backup",
            object_id=path.name,
            object_repr=path.name,
            request=request,
        )
        return Response(info, status=status.HTTP_201_CREATED)


class BackupDetailView(BackupBaseView):
    def delete(self, request, name: str):
        path = _get(name)
        path.unlink(missing_ok=True)
        log_action(
            AuditLog.Action.DELETE,
            model_name="Backup",
            object_id=name,
            object_repr=name,
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class BackupDownloadView(BackupBaseView):
    def get(self, request, name: str):
        path = _get(name)
        log_action(
            AuditLog.Action.EXPORT,
            model_name="Backup",
            object_id=name,
            object_repr=name,
            request=request,
        )
        response = FileResponse(open(path, "rb"), as_attachment=True, filename=path.name)  # noqa: SIM115
        response["Content-Type"] = "application/zip"
        response["Cache-Control"] = "no-store"
        return response


class ChunkSerializer(serializers.Serializer):
    upload_id = serializers.CharField(required=False, allow_blank=True)
    offset = serializers.IntegerField(min_value=0)
    final = serializers.BooleanField(default=False)
    chunk = serializers.FileField()


class BackupUploadView(BackupBaseView):
    """رفع نسخة من جهاز المدير على أجزاء (8MB لكل طلب من الواجهة)."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        serializer = ChunkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            result = backup.receive_chunk(
                upload_id=data.get("upload_id") or None,
                offset=data["offset"],
                chunk=data["chunk"],
                final=data["final"],
            )
        except backup.BackupError as exc:
            return _error(exc)
        if result.get("mismatch"):
            return Response(result, status=status.HTTP_409_CONFLICT)
        if "backup" in result:
            log_action(
                AuditLog.Action.CREATE,
                model_name="Backup",
                object_id=result["backup"]["name"],
                object_repr=f"رفع نسخة: {result['backup']['name']}",
                request=request,
            )
        return Response(result)


class RestoreSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)
    confirm = serializers.CharField()

    def validate_confirm(self, value):
        if value.strip() != RESTORE_CONFIRMATION:
            raise serializers.ValidationError(f"اكتب «{RESTORE_CONFIRMATION}» للتأكيد")
        return value

    def validate_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("كلمة المرور غير صحيحة")
        return value


class BackupRestoreView(BackupBaseView):
    parser_classes = [JSONParser]

    def post(self, request, name: str):
        path = _get(name)
        serializer = RestoreSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        actor = request.user.email
        try:
            with backup.exclusive_lock():
                summary = backup.restore_backup(path, user=request.user)
        except backup.BackupError as exc:
            return _error(exc)

        # رقم المستخدم الحالي قد يكون لشخص آخر في النسخة المستعادة أو غير
        # موجود: يُنسب السجل بالبريد إلى حسابه في النسخة إن وُجد
        AuditLog.objects.create(
            user=get_user_model().objects.filter(email__iexact=actor).first(),
            action=AuditLog.Action.RESTORE,
            model_name="Backup",
            object_id=name[:64],
            object_repr=f"استعادة {name} بواسطة {actor}"[:255],
            ip_address=get_client_ip(request),
            user_agent=get_user_agent(request),
        )
        revalidate(ALL_TAGS, paths=["/", "/ar", "/en"])

        # الجلسات فُرّغت مع الاستعادة: يدخل المدير من جديد بحسابه في النسخة
        response = Response({**summary, "logged_out": True})
        return clear_auth_cookies(response)


class BackupInspectView(BackupBaseView):
    """فحص نسخة محفوظة قبل استعادتها: ما فيها، وهل تتوافق مع الموقع."""

    def get(self, request, name: str):
        path = _get(name)
        try:
            inspected = backup.inspect(path)
        except backup.BackupError as exc:
            return _error(exc)
        manifest = inspected.manifest
        return Response(
            {
                **backup.describe(path),
                "counts": manifest.get("counts", {}),
                "db_vendor": manifest.get("db_vendor", ""),
                "media_bytes": manifest.get("media_bytes"),
                "warnings": inspected.warnings,
            }
        )
