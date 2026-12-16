from rest_framework import permissions

from apps.core.permissions import model_permission, permissions_for_method

#: الإجراءات المخصصة في ViewSets إدارة العملاء ← الصلاحيات المطابقة لأثرها.
#  ما لم يُذكر هنا يتبع فعل HTTP على نموذج الـ ViewSet (GET ← view_*، POST ← add_*، …):
#  kanban وassignees وexport قراءة (view_lead)، والتصدير يفحص crm.export_leads داخله.
CRM_ACTION_PERMISSIONS = {
    # تحويل طلب مشروع إلى عميل محتمل: يعدّل الطلب وينشئ عميلًا محتملًا
    "convert_to_lead": ["crm.change_projectrequest", "crm.add_lead"],
    # تحويل عميل محتمل إلى عميل: يعدّل العميل المحتمل وينشئ عميلًا
    "convert": ["crm.change_lead", "crm.add_client"],
}

#: الرد على العميل يضيف ردًا إلى السجل ويغيّر حالته ← change على نموذج الـ ViewSet
CRM_CHANGE_ACTIONS = frozenset({"replies"})


def crm_required_permissions(view, method: str) -> list[str]:
    action = getattr(view, "action", None)
    if action in CRM_ACTION_PERMISSIONS:
        return list(CRM_ACTION_PERMISSIONS[action])
    if action in CRM_CHANGE_ACTIONS:
        model = getattr(getattr(view, "queryset", None), "model", None)
        return [model_permission(model, "change")] if model is not None else []
    return permissions_for_method(view, method)


class IsCrmStaff(permissions.BasePermission):
    """الوصول إلى CRM يتطلب صلاحية نموذج الـ ViewSet المقابلة لفعل الطلب.

    كانت `crm.view_lead` وحدها بوابة القسم كله، فمن يملك العرض وحده يكتب ويحذف
    (L2-005). الآن: القراءة ← view_*، الإضافة ← add_*، التعديل ← change_*،
    الحذف ← delete_*، والإجراءات المخصصة بحسب `CRM_ACTION_PERMISSIONS`.
    """

    message = "لا تملك صلاحية الوصول إلى إدارة العملاء"

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if user.is_superuser:
            return True
        if not getattr(user, "is_dashboard_user", False):
            return False
        required = crm_required_permissions(view, request.method)
        if not required:
            return False
        return all(user.has_perm(permission) for permission in required)
