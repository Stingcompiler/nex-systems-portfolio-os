from rest_framework import serializers

from apps.core.fields import TranslatedField
from apps.core.permissions import IsSuperAdmin
from apps.notifications.models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    title = TranslatedField()
    message = TranslatedField()
    type_display = serializers.CharField(source="get_type_display", read_only=True)
    #: الإشعار العام يحذفه المدير العام فقط؛ الشخصي يحذفه صاحبه
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "type",
            "type_display",
            "title",
            "message",
            "link",
            "model_name",
            "object_id",
            "is_read",
            "read_at",
            "created_at",
            "can_delete",
        ]
        read_only_fields = fields

    def get_can_delete(self, obj) -> bool:
        if obj.recipient_id is not None:
            return True
        request = self.context.get("request")
        return bool(request) and IsSuperAdmin().has_permission(request, None)


class UnreadCountSerializer(serializers.Serializer):
    unread = serializers.IntegerField(read_only=True)


class MarkedSerializer(serializers.Serializer):
    detail = serializers.CharField(read_only=True)
    marked = serializers.IntegerField(read_only=True)
