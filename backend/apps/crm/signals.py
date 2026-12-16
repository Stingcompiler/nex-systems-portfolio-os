"""أتمتة إدارة العملاء: إنشاء Lead، الإشعارات، تحديث التواصل."""

from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from apps.crm.enums import RequestStatus
from apps.crm.models import ContactMessage, Interaction, ProjectRequest


@receiver(pre_save, sender=ProjectRequest)
def remember_request_status(sender, instance: ProjectRequest, **kwargs):
    """يحفظ الحالة المخزنة قبل الحفظ ليعرف `on_project_request` هل خرج الطلب من المسودة."""
    previous = None
    if instance.pk is not None:
        previous = (
            ProjectRequest.objects.filter(pk=instance.pk)
            .values_list("status", flat=True)
            .first()
        )
    instance._previous_status = previous


@receiver(post_save, sender=ProjectRequest)
def on_project_request(sender, instance: ProjectRequest, created: bool, **kwargs):
    """عند اكتمال طلب: إنشاء Lead + رسالة تأكيد + إشعار المدير.

    يعمل مرة واحدة: عند إنشاء الطلب بحالة غير المسودة، أو عند خروجه من
    المسودة (L3-004). كان يعمل عند كل حفظ لطلب بلا Lead، فحذف الـLead ثم
    تعديل الطلب يعيد إنشاءه ويعيد إرسال «استلمنا طلبك».
    """
    # الاستيراد داخل الدالة يمنع دورات الاستيراد مع services/emails
    from apps.crm import emails, services

    if instance.status == RequestStatus.DRAFT:
        return
    if instance.lead_id is not None:
        return
    previous = getattr(instance, "_previous_status", None)
    if not created and previous != RequestStatus.DRAFT:
        return

    services.create_lead_from_request(instance)
    services.notify_new_request(instance)
    emails.queue_request_confirmation(instance)


@receiver(post_save, sender=ContactMessage)
def on_contact_message(sender, instance: ContactMessage, created: bool, **kwargs):
    if not created:
        return

    from apps.crm import emails, services

    services.notify_new_contact(instance)
    emails.queue_contact_confirmation(instance)


@receiver(post_save, sender=Interaction)
def on_interaction(sender, instance: Interaction, created: bool, **kwargs):
    """تسجيل تواصل يحدّث تواريخ آخر تواصل على العميل المحتمل."""
    if created and instance.lead_id:
        instance.lead.touch_contact()
