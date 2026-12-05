/** قائمة لوحة التحكم — مصدر واحد للشريط الجانبي وفتات الخبز. */

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: string;
  /** الصلاحية اللازمة لرؤية العنصر — فارغ يعني متاح لكل مستخدمي اللوحة */
  permission?: string;
  /** للمدير العام وحده (الدور أو حساب superuser) — لا صلاحية Django تقابله */
  superAdmin?: boolean;
}

export interface DashboardNavGroup {
  label: string;
  /** مجموعة قليلة الاستعمال: تبدأ مطويّة ما لم يفتحها المستخدم أو يكن فيها */
  collapsedByDefault?: boolean;
  items: DashboardNavItem[];
}

export const DASHBOARD_NAV: DashboardNavGroup[] = [
  {
    label: '',
    items: [{ href: '/dashboard', label: 'اليوم', icon: 'LayoutDashboard' }],
  },
  {
    label: 'العملاء',
    items: [
      {
        href: '/dashboard/crm/requests',
        label: 'طلبات المشاريع',
        icon: 'Inbox',
        permission: 'crm.view_projectrequest',
      },
      {
        href: '/dashboard/crm/messages',
        label: 'رسائل التواصل',
        icon: 'Mail',
        permission: 'crm.view_contactmessage',
      },
      {
        href: '/dashboard/crm/follow-ups',
        label: 'المتابعات',
        icon: 'CalendarClock',
        permission: 'crm.view_followup',
      },
      {
        href: '/dashboard/crm/leads',
        label: 'العملاء المحتملون',
        icon: 'UserPlus',
        permission: 'crm.view_lead',
      },
      {
        href: '/dashboard/crm/clients',
        label: 'العملاء',
        icon: 'Users',
        permission: 'crm.view_client',
      },
    ],
  },
  {
    label: 'الموقع',
    items: [
      {
        href: '/dashboard/content/projects',
        label: 'المشاريع',
        icon: 'FolderKanban',
        permission: 'portfolio.change_project',
      },
      {
        href: '/dashboard/content/services',
        label: 'الخدمات',
        icon: 'Wrench',
        permission: 'portfolio.change_service',
      },
      {
        href: '/dashboard/content/solutions',
        label: 'الحلول',
        icon: 'Boxes',
        permission: 'portfolio.change_service',
      },
      {
        href: '/dashboard/content/home',
        label: 'الصفحة الرئيسية',
        icon: 'Home',
        permission: 'core.change_pagesection',
      },
      {
        href: '/dashboard/blog/posts',
        label: 'المقالات',
        icon: 'PenLine',
        permission: 'blog.change_post',
      },
      {
        href: '/dashboard/media',
        label: 'مكتبة الوسائط',
        icon: 'Image',
        permission: 'core.manage_media',
      },
    ],
  },
  {
    label: 'محتوى إضافي',
    collapsedByDefault: true,
    items: [
      {
        href: '/dashboard/content/case-studies',
        label: 'دراسات الحالة',
        icon: 'FileText',
        permission: 'portfolio.change_casestudy',
      },
      {
        href: '/dashboard/content/testimonials',
        label: 'شهادات العملاء',
        icon: 'Quote',
        permission: 'portfolio.change_testimonial',
      },
      {
        href: '/dashboard/content/technologies',
        label: 'التقنيات',
        icon: 'Cpu',
        permission: 'portfolio.change_technology',
      },
      {
        href: '/dashboard/content/process',
        label: 'طريقة العمل',
        icon: 'ListChecks',
        permission: 'core.change_processstep',
      },
      {
        href: '/dashboard/content/faq',
        label: 'الأسئلة الشائعة',
        icon: 'CircleHelp',
        permission: 'core.change_faq',
      },
      {
        href: '/dashboard/content/stats',
        label: 'الإحصائيات',
        icon: 'ChartNoAxesColumn',
        permission: 'core.change_stat',
      },
      {
        href: '/dashboard/content/resources',
        label: 'الموارد',
        icon: 'Download',
        permission: 'portfolio.change_resource',
      },
      {
        href: '/dashboard/content/about',
        label: 'الخبرات والمؤهلات',
        icon: 'GraduationCap',
        permission: 'portfolio.change_experience',
      },
      {
        href: '/dashboard/blog/taxonomy',
        label: 'التصنيفات والوسوم',
        icon: 'Tags',
        permission: 'blog.change_category',
      },
    ],
  },
  {
    label: 'المجتمع والتسويق',
    collapsedByDefault: true,
    items: [
      {
        href: '/dashboard/community/comments',
        label: 'التعليقات',
        icon: 'MessageSquare',
        permission: 'comments.approve_comment',
      },
      {
        href: '/dashboard/community/reports',
        label: 'البلاغات',
        icon: 'Flag',
        permission: 'comments.change_commentreport',
      },
      {
        href: '/dashboard/community/blocked-emails',
        label: 'البريد المحظور',
        icon: 'Ban',
        permission: 'comments.change_comment',
      },
      {
        href: '/dashboard/marketing/subscribers',
        label: 'المشتركون',
        icon: 'MailOpen',
        permission: 'newsletter.view_subscriber',
      },
      {
        href: '/dashboard/marketing/campaigns',
        label: 'الحملات',
        icon: 'Megaphone',
        permission: 'newsletter.view_campaign',
      },
      {
        href: '/dashboard/marketing/templates',
        label: 'قوالب البريد',
        icon: 'LayoutTemplate',
        permission: 'newsletter.view_emailtemplate',
      },
      {
        href: '/dashboard/marketing/interests',
        label: 'الاهتمامات',
        icon: 'Sparkles',
        permission: 'newsletter.change_interest',
      },
    ],
  },
  {
    label: 'النظام',
    items: [
      {
        href: '/dashboard/analytics',
        label: 'التحليلات',
        icon: 'ChartNoAxesColumn',
        permission: 'core.view_analytics',
      },
      { href: '/dashboard/notifications', label: 'الإشعارات', icon: 'Bell' },
      {
        href: '/dashboard/settings',
        label: 'إعدادات الموقع',
        icon: 'Settings',
        permission: 'core.manage_settings',
      },
      {
        href: '/dashboard/users',
        label: 'المستخدمون',
        icon: 'Users',
        permission: 'core.manage_users',
      },
      {
        href: '/dashboard/audit-logs',
        label: 'سجل التدقيق',
        icon: 'History',
        permission: 'core.view_auditlog_full',
      },
      {
        href: '/dashboard/backups',
        label: 'النسخ الاحتياطي',
        icon: 'DatabaseBackup',
        superAdmin: true,
      },
    ],
  },
];
