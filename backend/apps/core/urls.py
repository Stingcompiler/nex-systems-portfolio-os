from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.core import backup_views, views
from apps.core.dashboard import AuditLogViewSet, DashboardSummaryView
from apps.core.search import DashboardSearchView

app_name = "core"

router = DefaultRouter()
router.register("audit-logs", AuditLogViewSet, basename="audit-log")
router.register("social-links", views.SocialLinkViewSet, basename="social-link")
router.register("sections", views.PageSectionViewSet, basename="page-section")
router.register("stats", views.StatViewSet, basename="stat")
router.register("faqs", views.FAQViewSet, basename="faq")
router.register("process-steps", views.ProcessStepViewSet, basename="process-step")

urlpatterns = [
    path("settings/", views.SiteSettingsView.as_view(), name="site-settings"),
    path("settings/seo/", views.SEOSettingsView.as_view(), name="seo-settings"),
    path("dashboard/summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("dashboard/search/", DashboardSearchView.as_view(), name="dashboard-search"),
    path("backups/", backup_views.BackupListView.as_view(), name="backup-list"),
    path("backups/upload/", backup_views.BackupUploadView.as_view(), name="backup-upload"),
    path("backups/<str:name>/", backup_views.BackupDetailView.as_view(), name="backup-detail"),
    path(
        "backups/<str:name>/download/",
        backup_views.BackupDownloadView.as_view(),
        name="backup-download",
    ),
    path(
        "backups/<str:name>/inspect/",
        backup_views.BackupInspectView.as_view(),
        name="backup-inspect",
    ),
    path(
        "backups/<str:name>/restore/",
        backup_views.BackupRestoreView.as_view(),
        name="backup-restore",
    ),
    path("", include(router.urls)),
]
