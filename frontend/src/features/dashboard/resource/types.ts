/** تعريفات محرك الموارد: كل شاشة إدارية هي إعداد لا واجهة مكتوبة يدويًا. */

export type FieldType =
  | 'text'
  | 'textarea'
  | 'bilingual-text'
  | 'bilingual-textarea'
  | 'number'
  | 'decimal'
  | 'switch'
  | 'select'
  | 'date'
  /** تاريخ ووقت بتوقيت المتصفح؛ يُرسل ISO بتوقيت UTC */
  | 'datetime'
  | 'url'
  | 'email'
  | 'password'
  | 'media'
  | 'media-list'
  | 'relation'
  | 'json-list'
  | 'readonly';

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface SubField {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'bilingual-text' | 'bilingual-textarea';
}

export interface FieldConfig {
  name: string;
  label: string;
  type: FieldType;
  help?: string;
  required?: boolean;
  placeholder?: string;
  options?: SelectOption[];
  /** لحقول العلاقة: نقطة النهاية وحقل العرض */
  endpoint?: string;
  labelKey?: string;
  multiple?: boolean;
  /** لحقول json-list: بنية العنصر الواحد */
  subFields?: SubField[];
  /** التبويب الذي يظهر فيه الحقل */
  tab?: string;
  /** عرض الحقل في الشبكة */
  full?: boolean;
  min?: number;
  max?: number;
  /**
   * عدّاد حي تحت الحقل: كلمات (للمحتوى العربي وحد النشر) أو أحرف (لعنوان
   * ووصف SEO). `min` حد أدنى يُطلب، `max` حد يُنصح بعدم تجاوزه.
   * للحقول الثنائية يُحسب على اللغة المعروضة.
   */
  counter?: FieldCounter;
}

export interface FieldCounter {
  unit: 'words' | 'chars';
  min?: number;
  max?: number;
  /** يُحسب على العربية وحدها (قاعدة النشر تخص المحتوى العربي) */
  arabicOnly?: boolean;
}

export type BadgeTone = 'default' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

export interface ColumnConfig {
  name: string;
  label: string;
  type?:
    | 'text'
    | 'badge'
    | 'boolean'
    | 'date'
    | 'image'
    | 'number'
    | 'choice'
    | 'status'
    /** ما ينقص العنصر: شارة «مكتمل» أو «ينقصه N» مع القائمة عند المرور */
    | 'issues';
  /** خريطة القيم إلى تسميات للأعمدة من نوع choice/status */
  map?: Record<string, string>;
  /** لأعمدة status: خريطة القيمة إلى نبرة لونية للشارة */
  tones?: Record<string, BadgeTone>;
  /** العمود قابل للفرز — فقط حين يقبله الخادم في ordering_fields */
  sortable?: boolean;
  /** حقل في الصف يحمل رابط صورة مصغّرة تُعرض قبل النص (عادةً cover_thumb) */
  thumb?: string;
  /** سطر ثانٍ خافت تحت النص: القطاع، العميل… يغني عن أعمدة كاملة */
  sub?: (row: Record<string, unknown>) => string | null;
  /** لأعمدة issues: ما ينقص الصف بلغة يفهمها المحرر */
  issues?: (row: Record<string, unknown>) => string[];
}

export interface FilterConfig {
  name: string;
  label: string;
  options: SelectOption[];
}

export interface ResourceConfig {
  /** مفتاح التخزين المؤقت */
  key: string;
  /** المسار تحت /api/v1/ — مع شرطة في النهاية */
  endpoint: string;
  title: string;
  /** اسم العنصر المفرد معرّفًا — لتسمية الأزرار بالمهمة: «حفظ المشروع» (§15.4) */
  itemLabel?: string;
  description?: string;
  /** الصلاحية اللازمة للكتابة */
  permission?: string;
  /** الحقل المستخدم في مسار التفاصيل */
  identifier?: 'id' | 'slug';
  columns: ColumnConfig[];
  filters?: FilterConfig[];
  fields: FieldConfig[];
  /** ترتيب التبويبات في النموذج */
  tabs?: { key: string; label: string }[];
  /** قيم تُرسل دائمًا مع الإنشاء (مثل kind للحلول) */
  createDefaults?: Record<string, unknown>;
  searchable?: boolean;
  /** بعض نقاط النهاية تعيد قائمة مباشرة بلا ترقيم صفحات */
  paginated?: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  /** إجراءات إضافية على السطر */
  publishAction?: boolean;
  emptyHint?: string;
  /**
   * مسار العنصر في الموقع العام (بلا بادئة اللغة) أو null حين لا يُرى
   * للزائر بعد (غير منشور). يظهر رابط «عرضه في الموقع» في الصف وفي النموذج.
   */
  publicPath?: (row: Record<string, unknown>) => string | null;
}
