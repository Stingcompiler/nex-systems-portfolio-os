# جرد قواعد الأعمال — StingSystem

> **النطاق:** الفرع `review/auto-2026-12-16` (آخر التزام `0f2f5ea`). كل المسارات نسبية إلى جذر المستودع، والمسار `backend/apps/` مختصر إلى `apps/`.
> **المصدر:** الكود هو المرجع. الوثائق في `docs/` استُخدمت دليلًا فقط، وحيث تعارضت مع الكود اعتُمد الكود (انظر الملاحظات في آخر الملف).
> **عمود الاختبار:** اسم ملف الاختبار والدالة في `backend/tests/`، أو `frontend/tests/ui-fixes.test.mjs`، أو «لا اختبار». كلمة «جزئي» تعني أن الاختبار يمر بالقاعدة ولا يتحقق من كل فروعها.
> **القارئ المستهدف:** مبرمج متوسط الخبرة يريد أن يعرف أين تعيش كل قاعدة وهل هي محمية باختبار.

---

## 0. ملخص سريع

| الوحدة | عدد القواعد | لها اختبار | بلا اختبار |
|---|---|---|---|
| accounts (الحسابات والمصادقة) | 27 | 24 | 3 |
| roles / permissions (الأدوار والصلاحيات) | 10 | 8 | 2 |
| core (المحتوى المشترك واللوحة والنسخ الاحتياطي) | 25 | 20 | 5 |
| crm (الطلبات والعملاء والمتابعة) | 36 | 31 | 5 |
| blog (المدونة) | 15 | 14 | 1 |
| comments (التعليقات) | 15 | 14 | 1 |
| newsletter (النشرة البريدية) | 28 | 23 | 5 |
| notifications (الإشعارات وWeb Push) | 9 | 8 | 1 |
| analytics (التحليلات) | 13 | 9 | 4 |
| media_library (الوسائط) | 11 | 11 | 0 |
| portfolio (الخدمات والمشاريع) | 8 | 8 | 0 |
| **المجموع** | **197** | **170** | **27** |

القواعد غير المغطاة مجمّعة في القسم 13.

---

## 1. الحسابات والمصادقة — `apps/accounts`

### 1.1 نموذج المستخدم

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-001 | البريد يُخزَّن بحروف صغيرة وبلا فراغات عند كل حفظ، وهو معرّف الدخول (`USERNAME_FIELD = "email"`) وفريد. | `apps/accounts/models.py:20,40,52-53` | `test_auth_flow.py::test_register_normalizes_email_and_rejects_duplicates` |
| BL-002 | `is_staff` تُشتق من الدور: أي دور من `STAFF_ROLES` يجعلها True، وغيره يجعلها False ما لم يكن المستخدم superuser. | `apps/accounts/models.py:54-58`، `apps/accounts/roles.py:21-29` | `test_roles.py::test_staff_roles_gain_dashboard_access` |
| BL-003 | «مستخدم لوحة» (`is_dashboard_user`) هو superuser أو صاحب دور إداري. هذه الخاصية هي البوابة الأولى لكل صلاحيات اللوحة. | `apps/accounts/models.py:67-69` | `test_dashboard_api.py::test_dashboard_summary_rejects_plain_member` |
| BL-004 | يُنشأ `MemberProfile` آليًا مع كل مستخدم جديد. | `apps/accounts/signals.py:13-16` | `test_auth_flow.py::test_register_creates_user_profile_and_verification_email` |

### 1.2 التسجيل والتحقق من البريد

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-005 | التسجيل يرفض بريدًا مسجّلًا من قبل (المقارنة لا تفرّق بين الحروف الكبيرة والصغيرة)، والاسم اختياري وتُطبَّع فراغاته. | `apps/accounts/serializers.py:111-119` | `test_auth_flow.py::test_register_normalizes_email_and_rejects_duplicates` |
| BL-006 | كلمة المرور: ثمانية أحرف على الأقل، ولا تشبه بيانات المستخدم، وليست شائعة ولا أرقامًا فقط، ويجب أن يطابقها حقل التأكيد. | `config/settings/base.py:139-147`، `apps/accounts/serializers.py:84-98` | `test_auth_flow.py::test_register_rejects_weak_password`، `::test_register_rejects_mismatched_passwords` |
| BL-007 | التسجيل يُصدر رمز تحقق صالحًا 24 ساعة (`EMAIL_VERIFICATION_HOURS`)، ويجدول بريد التحقق، ويفتح جلسة فورًا قبل التحقق. | `apps/accounts/views.py:104-117`، `config/settings/base.py:196` | `test_auth_flow.py::test_register_creates_user_profile_and_verification_email` |
| BL-008 | إصدار رمز جديد (تحقق أو استعادة) يُبطل كل الرموز السابقة غير المستخدمة لنفس المستخدم. | `apps/accounts/models.py:141-152` | جزئي: `test_auth_flow.py::test_email_verification_rejects_reused_token` |
| BL-009 | الرمز صالح إن لم يُستخدم ولم تنتهِ مدته، ويُستهلك مرة واحدة. | `apps/accounts/models.py:129-139` | `test_auth_flow.py::test_email_verification_rejects_reused_token` |
| BL-010 | تأكيد البريد يضبط `is_email_verified`، ويرسل رسالة الترحيب **مرة واحدة فقط** عند أول تأكيد. | `apps/accounts/views.py:329-359` | `test_auth_flow.py::test_email_verification_marks_user_and_consumes_token`، `::test_verification_sends_one_welcome_email_in_user_language` |
| BL-011 | إعادة إرسال رابط التحقق: للمستخدم المسجّل دخوله فقط، ومرة كل 10 دقائق، ولا تُرسل إن كان البريد مؤكَّدًا. | `apps/accounts/views.py:362-380`، `config/settings/base.py:224` | **لا اختبار** |
| BL-012 | مهمة يومية تحذف رموز التحقق والاستعادة المنتهية. | `apps/accounts/tasks.py:176-188` | **لا اختبار** |

### 1.3 الدخول والقفل

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-013 | رسالة فشل الدخول واحدة سواء كان البريد مسجّلًا أم لا (لا تكشف وجود الحساب). | `apps/accounts/views.py:58-59,154-162` | `test_auth_flow.py::test_login_unknown_email_gives_same_generic_error`، `::test_login_with_wrong_password_gives_generic_error` |
| BL-014 | قفل مؤقت: 10 محاولات فاشلة خلال 15 دقيقة لنفس (البريد + IP) تمنع الدخول (HTTP 429). الدخول الناجح يمسح سجل الإخفاقات. | `apps/accounts/models.py:13-16,213-237`، `apps/accounts/views.py:147-150,164-165` | `test_auth_flow.py::test_login_is_locked_after_repeated_failures` |
| BL-015 | معدّل الدخول: 5 طلبات كل 15 دقيقة لكل (IP + بريد). المعدّل محفوظ في ذاكرة العملية (انظر L2-006 في وثيقة التصميم). | `apps/core/throttling.py:49-66`، `config/settings/base.py:221` | `test_auth_flow.py::test_login_throttle_blocks_burst` |
| BL-016 | الدخول الناجح يسجّل `last_login_ip` وحدثًا في سجل التدقيق، والفاشل يُسجَّل بلا مستخدم. | `apps/accounts/views.py:155-170` | `test_security.py::test_successful_login_is_recorded_in_the_audit_log`، `::test_failed_login_is_recorded_without_a_user` |

### 1.4 الرموز والكوكيز والجلسات

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-017 | الويب يتلقى الرموز في كوكيز HttpOnly، والموبايل (`X-Client: mobile`) يتلقاها في جسم الاستجابة ولا تُضبط له كوكيز. | `apps/accounts/cookies.py:16-23`، `apps/accounts/views.py:71-86` | `test_auth_flow.py::test_login_sets_httponly_cookies_and_hides_tokens`، `::test_login_mobile_returns_tokens_in_body_without_cookies` |
| BL-018 | رمز الوصول صالح 15 دقيقة، ورمز التجديد 7 أيام. التجديد يدوّر الرمز ويضع القديم في القائمة السوداء. كوكي التجديد محصورة في المسار `/api/v1/auth/`. | `config/settings/base.py:233-256`، `apps/accounts/views.py:188-218` | `test_auth_flow.py::test_refresh_rotates_token_and_blacklists_the_old_one`، `::test_refresh_via_cookie_sets_new_cookies` |
| BL-019 | أي طلب غير آمن (POST/PATCH/DELETE…) مصادَق بالكوكي يجب أن يحمل `X-CSRFToken` المطابق لكوكي `csrftoken`، وكذلك التجديد عبر الكوكي. ترويسة Bearer معفاة. | `apps/accounts/authentication.py:16-29,61-63`، `apps/accounts/views.py:193-195` | `test_security.py::test_cookie_auth_rejects_unsafe_request_without_csrf_header`، `::test_cookie_refresh_requires_csrf_header`، `::test_bearer_requests_are_exempt_from_csrf`، `::test_mobile_refresh_does_not_require_csrf` |
| BL-020 | كوكي وصول منتهية أو لمستخدم محذوف تُعامَل كزائر مجهول (فلا تُحجب النماذج العامة)، أما رمز Bearer غير الصالح فيُرفض بـ 401. | `apps/accounts/authentication.py:48-59` | `test_auth_flow.py::test_stale_access_cookie_does_not_block_public_forms`، `::test_stale_access_cookie_still_401s_protected_endpoints`، `::test_invalid_bearer_header_is_still_rejected` |
| BL-021 | الرمز يحمل بصمة كلمة المرور (`CHECK_REVOKE_TOKEN`)، فيبطل بتغييرها أو حين يصبح رقم المستخدم لشخص آخر بعد استعادة نسخة احتياطية. | `config/settings/base.py:247-249` | `test_backup.py::test_token_revoked_when_password_hash_changes` |
| BL-022 | نطاق الكوكي: يُطبَّق `COOKIE_DOMAIN` فقط إن كان نطاق الزائر (من `X-Forwarded-Host`) داخله، وإلا تبقى الكوكي مقيّدة بنطاق الزائر نفسه (الموقع يعمل على نطاقين). | `apps/accounts/cookies.py:26-69` | `test_multi_domain.py::test_login_cookie_domain_follows_the_visitors_domain`، `::test_visitor_host_prefers_the_forwarded_domain`، `::test_internal_host_keeps_the_configured_cookie_domain`، `::test_no_cookie_domain_configured_stays_host_only` |
| BL-023 | الخروج يضع رمز التجديد في القائمة السوداء ويمسح الكوكيز، ولا يفشل إن كان الرمز منتهيًا. «الخروج من كل الأجهزة» يُبطل كل رموز التجديد القائمة للمستخدم. | `apps/accounts/views.py:62-68,230-265` | `test_auth_flow.py::test_logout_clears_cookies_and_blacklists_refresh`، `::test_logout_all_revokes_every_session`، `test_multi_domain.py::test_logout_clears_cookies_on_the_same_domain_they_were_set` |

### 1.5 كلمة المرور والحساب

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-024 | طلب الاستعادة يرد بالرسالة نفسها سواء وُجد البريد أم لا، ولا يُصدر رمزًا لحساب غير نشط. الرمز صالح ساعتين. الحد 3 طلبات في الساعة. | `apps/accounts/views.py:393-410`، `config/settings/base.py:197,223` | `test_auth_flow.py::test_password_forgot_never_reveals_whether_email_exists` |
| BL-025 | تعيين كلمة مرور جديدة يستهلك الرمز، ويُبطل كل الجلسات، ويرسل بريد «تم تغيير كلمة المرور»، ويمسح الكوكيز. | `apps/accounts/views.py:421-452` | `test_auth_flow.py::test_password_reset_sets_new_password_and_revokes_sessions` |
| BL-026 | تغيير كلمة المرور يشترط صحة الحالية، ويرفض أن تساوي الجديدةُ الحالية، ويُبطل كل الجلسات ثم يفتح جلسة جديدة للجهاز الحالي. | `apps/accounts/serializers.py:206-218`، `apps/accounts/views.py:464-482` | `test_auth_flow.py::test_password_change_requires_correct_current_password`، `::test_password_change_issues_a_fresh_session` |
| BL-027 | حذف الحساب ذاتيًا يشترط كلمة المرور و`confirm=true`، ويُبطل الرموز، ويسجّل الحدث في التدقيق، ويحذف المستخدم حذفًا نهائيًا. | `apps/accounts/serializers.py:221-234`، `apps/accounts/views.py:294-315` | `test_auth_flow.py::test_account_deletion_requires_password_confirmation`، `::test_account_deletion_removes_user_and_clears_cookies` |

---

## 2. الأدوار والصلاحيات (عابرة للوحدات)

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-028 | سبعة أدوار: `super_admin`، `content_manager`، `editor`، `crm_manager`، `marketing_manager`، `member`، `client`. الخمسة الأولى أدوار إدارية. | `apps/accounts/roles.py:10-29` | `test_roles.py::test_seed_groups_creates_every_role_group` |
| BL-029 | مصدر الحقيقة للصلاحيات هو مجموعات Django. `seed_groups` يبني المجموعات من `ROLE_PERMISSIONS`، وتشغيله أكثر من مرة لا يغيّر النتيجة (إضافة فقط، أو `--prune` للمطابقة التامة). | `apps/accounts/roles.py:47-114`، `apps/core/management/commands/seed_groups.py:37-79` | `test_roles.py::test_seed_groups_is_idempotent`، `::test_super_admin_group_receives_all_permissions`، `::test_member_group_has_no_permissions` |
| BL-030 | تغيير الدور ينقل المستخدم إلى مجموعة دوره ويزيل مجموعات الأدوار الأخرى، ويُبقي أي مجموعة مخصصة أُضيفت يدويًا. | `apps/accounts/signals.py:19-36` | `test_roles.py::test_user_is_placed_in_the_group_matching_their_role`، `::test_changing_role_moves_the_user_between_groups`، `::test_custom_groups_survive_a_role_change` |
| BL-031 | مصفوفة الأدوار: Content Manager يملك `portfolio.*` و`blog.*` و`media_library.*` وصلاحيات محتوى في core، ويعتمد التعليقات. Editor ينشئ المقالات ويعدّلها **ولا ينشر**. CRM Manager يملك `crm.*`. Marketing Manager يملك `newsletter.*` و`core.view_analytics`. Member وClient بلا صلاحيات. | `apps/accounts/roles.py:47-114` | `test_roles.py::test_crm_manager_cannot_touch_content`، `test_blog.py::test_editor_can_create_but_not_publish`، `test_analytics.py::test_marketing_manager_can_view_analytics` |
| BL-032 | `HasDashboardPermission`: يتطلب مستخدم لوحة، ثم كل الصلاحيات في `required_permissions`. القائمة الفارغة لا تمرّر عضوًا عاديًا. **ملاحظة:** الصلاحية لا تتغير حسب طريقة HTTP، فـ`view_*` تفتح الكتابة أيضًا (L2-005). | `apps/core/permissions.py:32-54` | `test_dashboard_api.py::test_dashboard_summary_rejects_plain_member` |
| BL-033 | `PublicReadWriteProtected`: القراءة للجميع، والكتابة تتطلب `add_`/`change_`/`delete_` للنموذج حسب طريقة HTTP، أو `required_permissions` إن أُعلنت. | `apps/core/permissions.py:62-100` | `test_content_api.py::test_anonymous_visitors_cannot_create_content`، `::test_plain_members_cannot_create_content`، `::test_content_manager_can_create_a_draft_service` |
| BL-034 | `IsSuperAdmin`: superuser أو `role == "super_admin"`. يحمي إدارة المستخدمين والأدوار وسجل التدقيق والنسخ الاحتياطي. | `apps/core/permissions.py:12-21` | `test_dashboard_api.py::test_only_super_admin_manages_users`، `::test_audit_log_is_super_admin_only`، `test_backup.py::test_backups_reject_non_super_admin` |
| BL-035 | إدارة المستخدمين: لا يحذف المدير نفسه، ولا يُحذف آخر superuser، ولا يغيّر المدير دوره بنفسه. كلمة المرور التي يضعها المدير **لا تمر بمدققات القوة**. | `apps/accounts/admin_api.py:45-56,89-114` | `test_dashboard_api.py::test_cannot_delete_last_super_admin`، `::test_admin_cannot_change_own_role`، `::test_set_role_syncs_group`، `::test_creating_user_via_admin_sets_password` |
| BL-036 | `/roles/` يعرض كل دور ومجموعته وعدد صلاحياتها. | `apps/accounts/admin_api.py:117-138` | `test_dashboard_api.py::test_roles_endpoint_reports_permission_counts` |
| BL-037 | الصلاحيات المخصصة غير المرتبطة بنموذج (`manage_settings`، `manage_seo`، `view_analytics`، `manage_users`، `manage_media`…) تُسجَّل عبر نموذج بلا جدول. `manage_settings` لا يملكها إلا Super Admin، و`manage_media` لا يملكها Editor (L2-021). | `apps/core/models/system.py:82-101` | جزئي: `test_roles.py::test_crm_manager_cannot_touch_content` (يتحقق من غياب `manage_settings`) |

---

## 3. core — المحتوى المشترك، اللوحة، النسخ الاحتياطي

### 3.1 النشر والقراءة العامة

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-038 | المحتوى المنشور فعليًا هو `is_published=True` مع `published_at` فارغ أو ماضٍ (المحتوى المجدول للمستقبل يبقى مخفيًا). لا يرى المسودات إلا من يملك `change_<model>`. | `apps/core/viewsets.py:53-77`، `apps/core/models/base.py:66-91` | `test_content_api.py::test_drafts_never_appear_in_public_listings`، `::test_draft_detail_returns_404_for_anonymous_visitors`، `::test_scheduled_content_stays_hidden_until_its_time`، `::test_content_manager_can_see_drafts` |
| BL-039 | `publish()` تضبط `published_at` إن كان فارغًا، و`unpublish()` تُبقيه. | `apps/core/models/base.py:73-84` | `test_content_api.py::test_publishing_succeeds_once_content_is_sufficient` |
| BL-040 | عرض إداري مزدوج: المسلسل الإداري (كل الحقول بلغتيها) يُعاد فقط عند `?full=true` لمستخدم لوحة. إن طُلب `full=true` بكوكي منتهية يُرد 401 كي تجدد الواجهة الجلسة. | `apps/core/mixins.py:12-59` | `test_content_api.py::test_admin_view_with_expired_cookie_asks_for_refresh`، `::test_superuser_gets_the_public_shape_by_default` |
| BL-041 | تخزين HTTP: القراءة العامة للزائر المجهول تأخذ `Cache-Control: public, max-age=300, stale-while-revalidate=300`، والعرض الإداري `private, no-store`. | `apps/core/viewsets.py:15,32-51` | `test_content_api.py::test_admin_view_is_never_cached`، `::test_anonymous_public_read_is_cacheable`، `test_urls_and_admin.py::test_public_read_sends_cache_control`، `::test_authenticated_read_is_not_cached` |
| BL-042 | الترجمة: الحقل `x` يُقرأ من `x_<lang>`، ويرجع إلى العربية إن غابت الترجمة. اللغة من `?lang=` ثم `Accept-Language` ثم العربية، وتُعلن في `Content-Language`. | `apps/core/models/base.py:168-195`، `apps/core/middleware.py:17-40` | `test_core_utils.py::test_translatable_resolves_by_current_language`، `::test_translatable_falls_back_to_arabic_when_translation_is_missing`، `test_content_api.py::test_response_declares_its_content_language` |
| BL-043 | البحث العربي: `search_text` يُبنى عند كل حفظ بعد تطبيع الهمزات والتشكيل والتاء المربوطة، وكل كلمة في الاستعلام تضيّق النتائج. | `apps/core/models/base.py:142-165`، `apps/core/utils/text.py` | `test_core_utils.py::test_normalize_arabic_unifies_spelling_variants`، `test_content_api.py::test_search_ignores_hamza_and_diacritics`، `::test_search_narrows_results_with_every_word` |
| BL-044 | slug يُولَّد من العنوان الإنجليزي، وإلا بالنقل الحرفي من العربي، ويكون فريدًا. | `apps/core/utils/text.py:101-120` | `test_core_utils.py::test_slugify_produces_latin_slug_for_arabic_titles`، `test_content_api.py::test_slug_is_generated_from_arabic_when_english_is_missing` |
| BL-045 | وقت القراءة = عدد الكلمات ÷ 200 مقرّبًا. | `apps/core/utils/text.py:122-132` | `test_core_utils.py::test_reading_time_rounds_sensibly` |

### 3.2 الإعدادات والأقسام

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-046 | الإعدادات (`SiteSettings`، `SEOSettings`) سجل وحيد `pk=1` لا يُحذف. تعديلها يتطلب `core.manage_settings` و`core.manage_seo` على الترتيب، والقراءة عامة بصيغة مختصرة. | `apps/core/models/base.py:101-119`، `apps/core/views.py:66-125` | `test_content_api.py::test_settings_are_not_editable_by_anonymous_visitors`، `::test_public_settings_never_leak_internal_fields`، `::test_superuser_sees_the_full_settings_record_on_request` |
| BL-047 | إعادة ترتيب أقسام الصفحة: قائمة معرّفات تصبح `display_order` بالترتيب نفسه في معاملة واحدة، ويُرفض أي معرّف مجهول. تتطلب `core.change_pagesection`. | `apps/core/views.py:157-195` | `test_content_api.py::test_section_reorder_requires_permission`، `::test_section_reorder_applies_the_new_order`، `::test_section_reorder_rejects_unknown_ids` |
| BL-048 | إبطال صفحات Next: كل كتابة عبر `AuditLogMixin` على نموذج في `MODEL_TAGS` تجدول إبطال وسوم Next المقابلة في الخلفية. `Post` ليس ضمنها، وأفعال publish/unpublish لا تمر بها (L2-019). | `apps/core/revalidate.py:19-86`، `apps/core/mixins.py:67-104` | **لا اختبار** |

### 3.3 سجل التدقيق والأخطاء

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-049 | كل إنشاء أو تعديل أو حذف عبر `AuditLogMixin` يُسجَّل مع فرق الحقول. الحقول التي يحوي اسمها password أو token أو secret لا تُسجَّل. فشل التسجيل لا يُسقط العملية. | `apps/core/mixins.py:62-121`، `apps/core/audit.py:26-76` | جزئي: `test_security.py::test_successful_login_is_recorded_in_the_audit_log` |
| BL-050 | سجل التدقيق للقراءة فقط وللمدير العام وحده. | `apps/core/dashboard.py:409-418` | `test_dashboard_api.py::test_audit_log_is_super_admin_only`، `::test_audit_log_is_read_only` |
| BL-051 | شكل خطأ موحّد `{detail, code, errors}` بأكواد ثابتة لكل حالة، و`Retry-After` مع 429، و500 عام بلا تفاصيل. | `apps/core/exceptions.py:34-98` | `test_security.py::test_error_responses_share_one_shape` |
| BL-052 | الترقيم: 12 عنصرًا افتراضيًا وحد أقصى 100، وللقوائم الإدارية الكبيرة 50 وحد أقصى 200. يرجع `count` و`total_pages` و`current_page`. | `apps/core/pagination.py:7-30` | جزئي (ضمنيًا في اختبارات القوائم) |

### 3.4 ملخص اللوحة (تقارير)

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-053 | أقسام الملخص تظهر حسب الصلاحية: `crm` بـ`crm.view_projectrequest`، و`my_posts` بـ`blog.change_post`، و`community` بـ`comments.view_comment`، و`marketing` بـ`newsletter.view_subscriber`، و`analytics` بـ`core.view_analytics`، و`site` بـ`core.change_sitesettings`، و`system` للمدير العام. | `apps/core/dashboard.py:321-353` | `test_dashboard_api.py::test_summary_sections_follow_role`، `::test_super_admin_sees_every_section`، `::test_editor_no_longer_sees_client_data` |
| BL-054 | مؤشرات CRM: طلبات آخر 30 يومًا مقابل الثلاثين السابقة بنسبة تغيّر `round((cur-prev)*100/prev)`، وتكون 100 إن كانت الفترة السابقة صفرًا وفي الحالية طلبات. يشمل العدّ المسودات (L2-017). | `apps/core/dashboard.py:152-160` | جزئي: `test_dashboard_api.py::test_crm_block_shape` |
| BL-055 | مؤشرات CRM الأخرى: الطلبات بحالة `new`، والعملاء النشطون، والجدد خلال 30 يومًا، والرسائل غير المجاب عنها وعمر أقدمها بالأيام، وسلسلة سبعة أيام، والمتابعات المستحقة اليوم والمتأخرة (أول 6 فقط مع العدد الكامل)، ومسار العملاء المحتملين حسب المراحل المفتوحة. | `apps/core/dashboard.py:162-236` | `test_dashboard_api.py::test_crm_block_shape`، `::test_crm_lead_pipeline_counts_open_stages_only`، `::test_follow_ups_include_overdue_with_full_counts` |
| BL-056 | «مقالاتي»: عدد المقالات حسب الحالة لكاتبها، وآخر خمس غير مؤرشفة، وعدد المنشور في الموقع كله. | `apps/core/dashboard.py:248-274` | `test_dashboard_api.py::test_my_posts_counts_only_own_posts` |
| BL-057 | مؤشرات التسويق: المشتركون النشطون والمعلّقون والجدد في 30 يومًا، والملغون في 30 يومًا (مقيسون بـ`updated_at`)، والحملات المسودة والمجدولة، وآخر حملة أُرسلت مع عدّاداتها. | `apps/core/dashboard.py:277-301` | **لا اختبار** للأرقام |
| BL-058 | مؤشرات التحليلات في اللوحة: مشاهدات 30 يومًا والزوار الفريدون ونسبة التغيّر (صفر إن كانت الفترة السابقة صفرًا). | `apps/core/dashboard.py:304-318` | **لا اختبار** |
| BL-059 | جاهزية الموقع: قائمة تحقق ونسبة الإنجاز `round(done*100/len)`، وأعداد الخدمات والمشاريع المنشورة. | `apps/core/dashboard.py:71-143,356-376` | `test_dashboard_api.py::test_dashboard_summary_checklist_reflects_data` |
| BL-060 | بحث اللوحة: حدّه الأدنى حرفان، ونتائج كل مجموعة (مقالات، مشاريع، خدمات، عملاء محتملون، عملاء، طلبات، رسائل) تظهر فقط لمن يملك صلاحيتها. | `apps/core/search.py:22,33-35,144-161` | `test_dashboard_search.py::test_crm_manager_sees_crm_not_content`، `::test_editor_sees_content_not_crm`، `::test_short_query_returns_nothing`، `::test_request_found_by_reference_code` |

### 3.5 النسخ الاحتياطي والاستعادة من اللوحة

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-061 | النسخ والاستعادة للمدير العام فقط. تجري نسخة أو استعادة واحدة في وقت واحد عبر قفل ملف (`fcntl`)، والطلب المتزامن يُرد بـ«مشغول». | `apps/core/backup_views.py:46-47`، `apps/core/backup.py:113-131` | `test_backup.py::test_backups_reject_anonymous`، `::test_backups_reject_non_super_admin` |
| BL-062 | محتوى النسخة ملف ZIP واحد: `manifest.json` و`data.json` (بصيغة dumpdata) و`media/`. لا تشمل contenttypes ولا الصلاحيات ولا جداول django_q، والجلسات والقائمة السوداء وسجل الإدارة تُفرَّغ ولا تُنسخ. | `apps/core/backup.py:1-19,50-54,142-255` | `test_backup.py::test_create_list_and_download`، `::test_restore_round_trip` |
| BL-063 | اسم النسخة يجب أن يطابق `^[a-z0-9][a-z0-9-]{0,80}\.zip$` (يمنع الخروج من المجلد). مجلد النسخ خارج `MEDIA_ROOT`. | `apps/core/backup.py:56,89-96`، `config/settings/base.py:179` | `test_backup.py::test_download_rejects_path_tricks`، `::test_backup_dir_is_not_public_media` |
| BL-064 | فحص قبل الاستعادة: ملفات متوقعة فقط، ومسارات آمنة، وحجم بعد الفك ≤ 4 × `BACKUP_MAX_SIZE_MB`، وسلامة ZIP، ورفض نسخة ترحيلاتها أحدث من الموقع، وتحذير إن كانت أقدم. | `apps/core/backup.py:287-338` | `test_backup.py::test_inspect_rejects_unsafe_archives`، `::test_inspect_rejects_backup_from_newer_version` |
| BL-065 | الاستعادة تتطلب كلمة مرور المدير وعبارة تأكيد. تأخذ نسخة أمان `pre-restore-…` أولًا، ثم تفرّغ الجداول وتحمّل البيانات في معاملة واحدة (الفشل يرجع كل شيء)، ثم تكتب الوسائط فوق الموجود دون حذف، ثم تُبطل كل صفحات Next وتمسح كوكيز المدير. | `apps/core/backup.py:499-539`، `apps/core/backup_views.py:146-193` | `test_backup.py::test_restore_requires_password_and_confirmation`، `::test_restore_round_trip`، `::test_failed_load_changes_nothing` |
| BL-066 | رفع نسخة على أجزاء: معرّف رفع من 32 حرفًا ست عشريًا، والملفات المؤقتة الأقدم من 24 ساعة تُحذف. | `apps/core/backup.py:57,384-436` | `test_backup.py::test_chunked_upload`، `::test_upload_rejects_bad_upload_id`، `::test_upload_rejects_non_backup_file` |

### 3.6 بنية تحتية ذات أثر على السلوك

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-067 | فحص الصحة يرد 200 إن نجح `SELECT 1` على قاعدة البيانات، وإلا 503 بحالة `degraded`. | `apps/core/views.py:39-63` | `test_urls_and_admin.py::test_health_endpoint_lives_under_api` |
| BL-068 | ردود HEAD تُرسل بلا جسم (لأن gunicorn كان يكتبه فيكسر وكيل Next). | `apps/core/middleware.py:57-81` | `test_head_requests.py::test_head_on_api_sends_headers_without_body`، `::test_head_on_media_file_sends_no_body`، `::test_get_keeps_its_body` |

---

## 4. CRM — الطلبات والرسائل والعملاء — `apps/crm`

### 4.1 الحالات (state machines)

| الحقل | القيم | الانتقالات المسموحة | أين تُفرض |
|---|---|---|---|
| `ProjectRequest.status` | `draft`، `new`، `reviewed`، `contacted`، `meeting_scheduled`، `proposal_sent`، `accepted`، `in_progress`، `completed`، `rejected` | آليًا: `draft → new` عند الإرسال. يدويًا: **أي قيمة إلى أي قيمة** عبر PATCH، ومنها العودة إلى `draft` (L2-016). | `apps/crm/views.py:98-101,153-156`، `apps/crm/serializers.py:178-206` |
| `Lead.status` | `new`، `contacted`، `waiting`، `negotiating`، `proposal_sent`، `accepted`، `in_progress`، `completed`، `long_term`، `rejected`، `archived` | آليًا: يصبح `accepted` عند التحويل إلى عميل. يدويًا: أي قيمة. الحالات المغلقة (`completed`، `long_term`، `rejected`، `archived`) تُستبعد من Kanban الافتراضي. | `apps/crm/enums.py:6-23`، `apps/crm/services.py:84-85`، `apps/crm/serializers.py:376-383` |
| `ContactMessage.status` | `new`، `read`، `replied`، `archived` | آليًا: يصبح `replied` عند أول رد من الفريق. يدويًا: أي قيمة. | `apps/crm/enums.py:67-71`، `apps/crm/views.py:342-345` |
| `FollowUp.status` | `pending`، `done`، `missed` | آليًا: `pending → missed` يوميًا إن مر الموعد. يدويًا: أي قيمة. | `apps/crm/enums.py:87-90`، `apps/crm/tasks.py:133-141` |
| `Client.is_active` | True / False | يدويًا. | `apps/crm/models.py:337` |

### 4.2 الاستقبال (intake)

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-069 | رسالة التواصل: حقل خادع `website` يجب أن يبقى فارغًا، والنص مطلوب، ويلزم بريد **أو** هاتف. البريد يُطبَّع بحروف صغيرة. الحد 20 إرسالًا في الساعة لكل IP. | `apps/crm/serializers.py:24-56`، `apps/crm/views.py:59-80`، `config/settings/base.py:225` | `test_crm.py::test_contact_honeypot_blocks_spam`، `::test_contact_accepts_short_message_with_one_channel`، `::test_contact_rejects_unanswerable_message`، `::test_contact_message_creates_and_notifies` |
| BL-070 | مسودة الطلب: بعد الخطوة الأولى يُحفظ الطلب بحالة `draft` مربوطًا بمفتاح جلسة Django (تُنشأ إن لم توجد). | `apps/crm/views.py:83-105`، `apps/crm/serializers.py:59-65` | `test_crm.py::test_draft_then_submit_completes_same_record` |
| BL-071 | الإرسال النهائي يستكمل المسودة **فقط** إن كانت لنفس الجلسة وما زالت `draft`، وإلا يُنشئ طلبًا جديدًا. | `apps/crm/views.py:140-156` | `test_crm.py::test_draft_then_submit_completes_same_record` |
| BL-072 | منع التكرار (idempotency): `submission_id` يولّده المتصفح، وإعادة الإرسال به تعيد الطلب نفسه (200) بدل إنشاء طلب ثانٍ وعميل محتمل مكرر. | `apps/crm/views.py:121-138`، `apps/crm/models.py:155-159` | `test_crm.py::test_request_retry_with_same_submission_id_is_not_duplicated` |
| BL-073 | تحقق الإرسال: الوصف مطلوب وطوله 10 أحرف على الأقل بعد القص، والهاتف إن وُجد فيه 7 أرقام على الأقل، ويلزم بريد أو هاتف، والحقل الخادع فارغ، والخدمة (إن أُرسلت) slug لخدمة منشورة. | `apps/crm/serializers.py:19,68-131` | `test_crm.py::test_request_requires_a_description`، `::test_request_requires_a_contact_channel`، `::test_request_accepts_phone_only_without_name`، `::test_request_rejects_empty_submission`، `::test_request_honeypot_blocks_spam`، `::test_request_rejects_unknown_service`، `::test_request_carries_service_context` |
| BL-074 | الرقم المرجعي: خمسة أرقام عشوائية (10000–99999) فريدة بين الطلبات والرسائل معًا، وبعد 50 محاولة متصادمة يصير ستة أرقام. رمز المتابعة 128 بت (`token_urlsafe(16)`). كلاهما يُضبط عند أول حفظ. | `apps/crm/models.py:23-50,90-95,179-184` | `test_crm.py::test_reference_codes_are_short_and_unique`، `test_tracking.py::test_references_are_unique_across_requests_and_messages` |
| BL-075 | السجلات لا تُنشأ من اللوحة: POST على قوائم الطلبات والرسائل يُرد 405، ولا يُقبل إلا الرد على سجل قائم. | `apps/crm/views.py:256-263` | `test_tracking.py::test_staff_still_cannot_create_records_directly` |

### 4.3 من الطلب إلى العميل المحتمل ثم العميل

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-076 | عند حفظ طلب ليس `draft` وليس له Lead: يُنشأ أو يُربط Lead، ويُرسل إشعار للفريق، ويُجدول بريد تأكيد. التعديلات اللاحقة لا تكرر شيئًا لأن `lead_id` صار موجودًا. | `apps/crm/signals.py:10-27` | `test_crm.py::test_project_request_submit_creates_lead_and_notifies` |
| BL-077 | منع تكرار العملاء المحتملين: إن وُجد Lead بالبريد نفسه (دون تمييز الحروف) وليس `rejected` أو `archived`، يُربط به الطلب وتُضاف إلى ملاحظاته سطر `[طلب جديد <ref>]`، وتُملأ الميزانية إن كانت فارغة. وإلا يُنشأ Lead جديد بمصدر `website_form` واسم احتياطي. | `apps/crm/services.py:15-56` | `test_crm.py::test_duplicate_email_links_to_existing_lead` |
| BL-078 | رسالة التواصل لا تُنشئ Lead آليًا: تُنشئ إشعارًا وبريد تأكيد فقط. | `apps/crm/signals.py:30-38` | `test_crm.py::test_contact_message_creates_and_notifies` |
| BL-079 | تحويل يدوي لطلب إلى Lead: يُرفض إن كان الطلب مربوطًا بـLead من قبل. | `apps/crm/views.py:318-331` | **لا اختبار** |
| BL-080 | تحويل Lead إلى Client: إن كان له عميل يُعاد العميل نفسه (العملية آمنة للتكرار). وإلا يُنسخ إلى Client، وتُنقل الملاحظات والتفاعلات والمتابعات والمرفقات، ويصبح الـLead `accepted`، ويُسجَّل في التدقيق. | `apps/crm/services.py:59-86`، `apps/crm/views.py:439-449` | `test_crm.py::test_convert_lead_to_client_preserves_history`، `::test_convert_is_idempotent` |
| BL-081 | تسجيل تفاعل جديد على Lead يحدّث `first_contact_at` (إن كان فارغًا) و`last_contact_at`. | `apps/crm/signals.py:41-45`، `apps/crm/models.py:304-310` | `test_crm.py::test_interaction_updates_lead_contact_dates` |
| BL-082 | الملاحظة والتفاعل والمتابعة يجب أن تُربط بـLead أو Client. الشرط في المسلسل وفي قيود قاعدة البيانات معًا. التعديل الجزئي للمتابعة يأخذ الهدف من السجل القائم. الرد على العميل يُربط بطلب **أو** رسالة، لا بكليهما. | `apps/crm/serializers.py:411-414,431-434,455-462`، `apps/crm/models.py:216-224,367-372,403-408,440-445` | `test_crm.py::test_note_requires_a_target`، `test_crm_dashboard.py::test_follow_up_still_requires_a_target_on_create`، `::test_follow_up_can_be_snoozed_with_partial_update` |

### 4.4 المتابعات

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-083 | المتابعة متأخرة إن كانت `pending` وموعدها مضى. فلاتر القائمة: `due=today` و`overdue` و`week` (الأيام السبعة القادمة). | `apps/crm/models.py:451-457`، `apps/crm/views.py:527-539` | `test_crm.py::test_follow_up_records_and_filters_overdue` |
| BL-084 | تذكير المتابعة: مهمة ساعية (`H`) تُشعر المسؤول بكل متابعة `pending` موعدها خلال 24 ساعة ولم يُرسل تذكيرها، ثم تضبط `reminder_sent=True` فلا يتكرر. الرابط يفتح درج الـLead. | `apps/crm/tasks.py:92-130`، `apps/core/management/commands/seed_groups.py:15` | `test_dashboard_api.py::test_follow_up_reminder_links_to_an_existing_page` |
| BL-085 | تعليم الفائتة: مهمة يومية تحوّل كل `pending` موعدها مضى إلى `missed`. | `apps/crm/tasks.py:133-141` | **لا اختبار** |

### 4.5 لوحة CRM

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-086 | الوصول إلى CRM: مستخدم لوحة يملك `crm.view_lead` (أو superuser). هذه الصلاحية الواحدة تفتح كل الطرق بما فيها الكتابة والحذف؛ القاموس `CRM_PERMISSIONS` معرّف ولا يُستخدم (L2-005). | `apps/crm/permissions.py:3-26` | `test_crm.py::test_leads_require_crm_permission`، `::test_content_manager_cannot_access_leads`، `::test_crm_manager_lists_leads` |
| BL-087 | Kanban: عمود لكل حالة، والمغلقة مستبعدة إلا مع `include_closed=1`. كل عمود يعرض أحدث 50 ويحمل العدد الكامل. | `apps/crm/views.py:355-415` | `test_crm.py::test_kanban_groups_by_status_and_excludes_closed`، `test_crm_dashboard.py::test_kanban_can_include_closed_columns`، `::test_kanban_column_is_capped_but_counts_all` |
| BL-088 | المسؤولون الممكن إسناد Lead إليهم: مستخدمو اللوحة النشطون الذين يملكون `crm.view_lead`. | `apps/crm/views.py:417-437` | `test_crm_dashboard.py::test_lead_assignees_lists_crm_staff_only` |
| BL-089 | تصدير الـLeads بصيغة CSV مع BOM لـExcel: يتطلب `crm.export_leads`، ويُسجَّل في التدقيق بعدد السجلات. لا حماية من حقن الصيغ في الخلايا (L2-020). | `apps/crm/views.py:451-483` | `test_crm.py::test_export_requires_permission` |
| BL-090 | قائمة الطلبات في اللوحة تستبعد المسودات إلا مع `include_drafts=true`. | `apps/crm/views.py:311-316` | **لا اختبار** |
| BL-091 | تفاصيل الـLead تعرض آخر 10 طلبات (غير مسودة) وآخر 10 رسائل ومعرّف العميل إن وُجد. | `apps/crm/serializers.py:347-373` | `test_crm_dashboard.py::test_lead_detail_links_its_origin_and_client` |
| BL-092 | بحث الرسائل يشمل الرقم المرجعي والقديم والاسم والبريد والهاتف والموضوع والنص. | `apps/crm/views.py:348-350` | `test_crm_dashboard.py::test_contact_messages_search_phone_and_body` |

### 4.6 الرد على العميل والمتابعة العامة (tracking)

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-093 | رد الفريق: نص لا يقل عن حرفين، يُحفظ باسم كاتبه، ويُرسل إلى بريد صاحب السجل مع رابط المتابعة، ويُسجَّل في التدقيق. الرد على رسالة يحوّلها إلى `replied`. | `apps/crm/views.py:256-284,342-345`، `apps/crm/serializers.py:243-247`، `apps/crm/tasks.py:19-48` | `test_tracking.py::test_staff_reply_reaches_the_tracking_page_and_email`، `::test_replying_to_a_message_marks_it_replied`، `::test_empty_reply_is_rejected`، `::test_visitors_cannot_post_replies` |
| BL-094 | بريد التأكيد (للطلب أو الرسالة) يُرسل فقط إن وُجد بريد، بلغة صاحب السجل، ومعه رابط `/<lang>/track/<token>`. | `apps/crm/tasks.py:13-16,51-89`، `apps/crm/emails.py:10-25` | `test_tracking.py::test_confirmation_email_links_to_the_tracking_page`، `::test_submissions_return_a_tracking_token` |
| BL-095 | تصنيف مفتاح البحث: رقم من 5–6 خانات (يقبل `#` والأرقام العربية)، أو الرقم القديم `REQ/MSG-YYYY-N`، أو بريد (فيه `@`)، أو هاتف (7 أرقام على الأقل ويُقارن بآخر 9)، أو اسم (حرفان على الأقل وبلا أرقام). | `apps/crm/tracking.py:22-49` | `test_tracking.py::test_keys_are_classified` |
| BL-096 | تطبيع الاسم للمطابقة: حذف التشكيل والتطويل، وتوحيد الألف والياء والتاء المربوطة والهمزات. يكفي أن تكون كلمات الاسم المدخل جزءًا من الاسم المسجّل. | `apps/crm/tracking.py:52-66` | `test_tracking.py::test_two_matching_keys_find_the_request`، `::test_wrong_name_reveals_nothing` |
| BL-097 | البحث يحتاج مفتاحين **من نوعين مختلفين**. المصدر هو أضيق المفتاحين بالترتيب رقم ← بريد ← هاتف، والاسم لا يكون مصدرًا أبدًا بل مرشّحًا. المسودات مستبعدة. الحد 10 عمليات بحث كل 10 دقائق. الفشل برسالة موحّدة لا تكشف أي المفتاحين صحيح. | `apps/crm/tracking.py:88-134`، `apps/crm/views.py:197-233`، `config/settings/base.py:226` | `test_tracking.py::test_bad_key_pairs_are_rejected`، `::test_a_wrong_second_key_reveals_nothing`، `::test_email_and_phone_list_every_matching_item`، `::test_contact_messages_are_found_too`، `::test_drafts_cannot_be_tracked`، `::test_lookup_is_rate_limited`، `::test_old_reference_still_works` |
| BL-098 | صفحة المتابعة برمزها: تعرض الحالة والاسم الأول والوصف وردود الفريق (بلا اسم الموظف)، ولا تعرض بريدًا ولا هاتفًا ولا ملاحظات داخلية، وترد `Cache-Control: private, no-store`. الرمز الأطول من 32 حرفًا أو المسودة → 404. | `apps/crm/tracking.py:137-147`، `apps/crm/views.py:236-253`، `apps/crm/serializers.py:272-322` | `test_tracking.py::test_tracking_page_shows_status_without_contact_details`، `::test_unknown_token_is_404` |
| BL-099 | «طلباتي» في منطقة العضو: الطلبات المرتبطة بعميل مربوط بحسابه، أو التي بريدها يساوي بريد الحساب **المؤكَّد** فقط. | `apps/crm/views.py:169-194` | `test_crm.py::test_my_requests_requires_login`، `::test_client_sees_own_requests_by_verified_email`، `::test_unverified_email_does_not_reveal_requests`، `::test_client_linked_by_crm_sees_requests_with_other_email` |

### 4.7 مسودة الطلب في الواجهة

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-100 | مسودة نموذج الطلب في المتصفح تُنظَّف عند القراءة (مفاتيح مجهولة وأنواع خاطئة تُحذف)، وتُمسح بعد الإرسال، ولا تعود لعضو غير صاحبها، ولا تُحفظ إن لم يكتب الزائر شيئًا. | `frontend/src/features/…` (منطق المسودة) | `frontend/tests/ui-fixes.test.mjs` (اختبارات «المسودة تُنظَّف…»، «مسودة عضو لا تعود لغيره…»، «نموذج لم يكتب فيه…») |

---

## 5. المدونة — `apps/blog`

**حالات `Post.status`:** `draft`، `in_review`، `scheduled`، `published`، `archived`. المنشور فعليًا = `published` مع `published_at <= now`.
**الانتقالات:** أي قيمة عبر المسلسل الإداري إلا أن `published` تتطلب `blog.publish_post`. `scheduled → published` آليًا كل 5 دقائق. **لا يوجد ما يمنع من لا يملك صلاحية النشر من ضبط `scheduled` بتاريخ ماضٍ** فيُنشر آليًا (L2-004). لا شيء يُطلق عند `in_review` (نوع الإشعار `POST_IN_REVIEW` معرّف ولا يُستخدم).

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-101 | عند الحفظ: slug من العنوان إن غاب، ووقت قراءة لكل لغة، و`published_at = now` إن كانت الحالة `published` والتاريخ فارغًا. | `apps/blog/models.py:137-145` | `test_blog.py::test_reading_time_is_computed` |
| BL-102 | الزائر يرى فقط `published` مع `published_at <= now`. من يملك `blog.change_post` يرى الكل. | `apps/blog/views.py:51-63` | `test_blog.py::test_draft_hidden_from_public`، `::test_scheduled_post_hidden_until_due`، `::test_content_manager_sees_drafts` |
| BL-103 | النشر يحتاج `blog.publish_post`، في فعل `publish` وفي المسلسل حين تُضبط الحالة `published`. | `apps/blog/views.py:85-102`، `apps/blog/serializers.py:127-138` | `test_blog.py::test_editor_can_create_but_not_publish`، `::test_editor_cannot_publish_via_serializer`، `::test_content_manager_can_publish` |
| BL-104 | `publication_blockers` (أقل من 100 كلمة عربية أو غياب الملخص العربي) تلميحات فقط ولا تمنع النشر. | `apps/blog/serializers.py:9,141-148` | `test_blog.py::test_publishing_thin_content_is_now_allowed` |
| BL-105 | النشر المجدول: كل 5 دقائق تتحول المقالات `scheduled` التي حان موعدها إلى `published`، ثم تُبطَل وسوم `posts` و`sections`. | `apps/blog/tasks.py:8-28`، `apps/core/management/commands/seed_groups.py:17` | `test_blog.py::test_scheduled_task_publishes_due_posts` |
| BL-106 | عدّاد الوسم (`usage_count`) يُعاد حسابه عند كل تغيير في وسوم مقال. | `apps/blog/signals.py:10-21` | `test_blog.py::test_tags_track_usage_count` |
| BL-107 | التصنيفات العامة: النشطة فقط، ومعها عدد مقالاتها المنشورة (`live_post_count`). | `apps/blog/views.py:141-152` | `test_blog.py::test_categories_expose_live_post_count` |
| BL-108 | إشارة المشاهدة: بلا مصادقة، تزيد `view_count` للمقال المنشور فقط، بحدود الكتابة المجهولة (20/ساعة). | `apps/blog/views.py:170-193` | `test_blog.py::test_view_beacon_increments_count`، `::test_view_beacon_ignores_unpublished` |
| BL-109 | «الأكثر قراءة» يرتّب بالمشاهدات ثم تاريخ النشر (أعلى 6)، و«الأحدث» بتاريخ النشر (أعلى 6). | `apps/blog/views.py:69-83` | `test_blog.py::test_popular_orders_by_views` |
| BL-110 | المقالات ذات الصلة: المحددة يدويًا (المنشورة)، وإلا ثلاث من التصنيف نفسه. | `apps/blog/serializers.py:83-90` | `test_blog.py::test_post_detail_includes_content_and_related` |
| BL-111 | حفظ مقال للعضو بنقرة تبديل (حفظ أو إلغاء)، وفريد لكل (عضو، مقال). | `apps/blog/views.py:104-129`، `apps/blog/models.py:167-173` | `test_blog.py::test_member_saves_and_unsaves_post`، `::test_saved_list_returns_member_posts`، `::test_anonymous_cannot_save`، `::test_is_saved_flag_reflects_member_state` |
| BL-112 | فلاتر القائمة بالتصنيف والوسم والحالة، والبحث العربي المطبَّع. | `apps/blog/filters.py`، `apps/blog/views.py:46` | `test_blog.py::test_filter_by_category`، `::test_filter_by_tag`، `::test_dashboard_filters_posts_by_status`، `::test_search_ignores_hamza` |
| BL-113 | الإنشاء ممنوع على الزائر. | `apps/core/permissions.py:62-83` | `test_blog.py::test_anonymous_cannot_create` |
| BL-114 | تعديل أو نشر مقال لا يُبطل صفحات Next فورًا (Post ليس في `MODEL_TAGS`)، فيظهر بعد انتهاء مهلة الصفحة (300 ثانية). | `apps/core/revalidate.py:47-64` | **لا اختبار** |
| BL-115 | زرع المقالات (`seed_blog`) آمن للتكرار. | `apps/blog/management/commands/seed_blog.py` | `test_blog.py::test_seeding_twice_does_not_duplicate` |

---

## 6. التعليقات — `apps/comments`

**حالات `Comment.status`:** `pending` (افتراضي)، `approved`، `rejected`، `spam`. **الانتقالات:** عند الإنشاء `pending` أو `spam` (من مرشّح المحتوى)، وبعدها بأفعال المشرف `approve`/`reject`/`spam` دون قيود على الحالة السابقة.
**حالات `CommentReport.status`:** `open` ← `resolved` أو `dismissed` (PATCH من المشرف).

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-116 | لا يظهر تعليق قبل الاعتماد. القائمة العامة: المعتمدة على المقال وردودها المعتمدة فقط، وبلا بريد إطلاقًا. | `apps/comments/views.py:37-57` | `test_comments.py::test_guest_comment_starts_pending_and_hidden`، `::test_approved_comment_appears_publicly`، `::test_guest_email_never_appears_publicly` |
| BL-117 | مكافحة السبام — الحقل الخادع: إن امتلأ يُرفض التعليق رفضًا صامتًا (201 كاذب). | `apps/comments/antispam.py:39-42`، `apps/comments/views.py:79-84` | `test_comments.py::test_honeypot_rejects_silently` |
| BL-118 | مكافحة السبام — التوقيت: إرسال أسرع من 3 ثوانٍ (`elapsed_seconds` يرسله العميل) يُرفض صامتًا. | `apps/comments/antispam.py:15,45-48` | `test_comments.py::test_too_fast_submission_rejected` |
| BL-119 | مكافحة السبام — البريد المحظور: بريد كامل أو نطاق `@domain` يُرفض صامتًا. | `apps/comments/models.py:143-151`، `apps/comments/antispam.py:72-75` | `test_comments.py::test_blocked_email_rejected`، `::test_blocked_domain_rejected` |
| BL-120 | مكافحة السبام — المعدّل: 3 تعليقات في الساعة لكل IP و5 لكل بريد (في الذاكرة المؤقتة)، وتجاوزه يُرد 429. يُفحص بعد الطبقات المجانية. | `apps/comments/antispam.py:16-18,51-69,103-107` | `test_comments.py::test_rate_limit_blocks_burst` |
| BL-121 | مكافحة السبام — المحتوى: أكثر من رابطين أو كلمة من قائمة محظورة يجعل الحالة `spam` (يُحفظ ولا يُشعَر به)، وإلا `pending`. | `apps/comments/antispam.py:20-26,78-87` | `test_comments.py::test_excess_links_marked_spam`، `::test_clean_comment_needs_manual_approval` |
| BL-122 | تعليق العضو يأخذ هويته من الحساب، ويُتجاهل اسم الزائر وبريده. | `apps/comments/views.py:65-95` | `test_comments.py::test_member_comment_uses_account_identity` |
| BL-123 | مستويان فقط: لا رد على رد، والرد في نفس مقال الأصل. لا تعليق على مقال أُغلقت تعليقاته. النص يُقبل فارغًا. | `apps/comments/serializers.py:56-77` | `test_comments.py::test_reply_to_reply_is_rejected`، `::test_reply_nests_under_parent`، `::test_comments_closed_when_post_disallows` |
| BL-124 | إشعار المشرفين بكل تعليق جديد ليس `spam`. | `apps/comments/signals.py:9-24` | `test_comments.py::test_new_comment_notifies_managers` |
| BL-125 | إشعار صاحب التعليق الأصلي حين يصبح رد عليه `approved` (إن كان عضوًا وفعّل الإشعار ولم يكن الرد منه). يُطلق مع **كل حفظ** لرد معتمد، لا مرة واحدة. | `apps/comments/signals.py:27-54` | `test_comments.py::test_reply_approval_notifies_original_member` |
| BL-126 | الإشراف يتطلب `comments.approve_comment`. الاعتماد يسجّل `approved_by` و`approved_at`. فعل `spam` يحظر البريد اختياريًا (`block_email`). | `apps/comments/views.py:150-193`، `apps/comments/models.py:76-80` | `test_comments.py::test_moderation_requires_permission`، `::test_manager_approves_comment`، `::test_manager_sees_email_in_moderation`، `::test_spam_action_can_block_email` |
| BL-127 | أي زائر يبلّغ عن تعليق، ويُشعَر المشرفون. لا حد لمعدّل البلاغات (L2-018). | `apps/comments/views.py:113-130`، `apps/comments/signals.py:57-71` | `test_comments.py::test_anyone_can_report_a_comment` |
| BL-128 | البلاغات تُدار بـ`comments.change_commentreport`، والبريد المحظور بـ`comments.change_comment`. | `apps/comments/views.py:200-235` | `test_comments.py::test_reports_visible_to_managers` |
| BL-129 | «تعليقاتي» تعرض تعليقات العضو بكل حالاتها. | `apps/comments/views.py:133-144` | `test_comments.py::test_member_sees_own_comments_all_statuses` |
| BL-130 | نقطة إنشاء التعليق ونقطة البلاغ بلا محدِّد معدّل DRF (التعليق يكتفي بطبقة المعدّل في antispam). | `apps/comments/views.py:26-30,113-115` | **لا اختبار** |

---

## 7. النشرة البريدية — `apps/newsletter`

### 7.1 الحالات

| الحقل | القيم | الانتقالات | أين تُفرض |
|---|---|---|---|
| `Subscriber.status` | `pending`، `active`، `unsubscribed`، `bounced`، `complained` | جديد → `pending`؛ `pending → active` بالتأكيد؛ أي حالة → `unsubscribed` بالإلغاء؛ `unsubscribed`/`bounced`/`complained` → `pending` بإعادة الاشتراك؛ العضو المؤكَّد → `active` مباشرة؛ المدير: الإضافة اليدوية `active`، والتعديل إلى `active`/`unsubscribed`/`bounced`/`complained` فقط (لا `pending`). | `apps/newsletter/services.py:45-120,128-140,151-158,364-402`، `apps/newsletter/views.py:320-330`، `apps/newsletter/serializers.py:89-97` |
| `Campaign.status` | `draft`، `scheduled`، `sending`، `sent`، `failed`، `cancelled` | `draft`/`scheduled` → `scheduled` (موعد مستقبلي)؛ `draft`/`scheduled` → `sending` (إرسال)؛ `sending` → `sent`، أو `failed` إن لم تنجح أي رسالة؛ `draft`/`scheduled`/`sending` → `cancelled`. التعديل مسموح في `draft`/`scheduled` فقط، والحذف ممنوع في `sending`. الحالة للقراءة فقط في المسلسل. | `apps/newsletter/services.py:224-279`، `apps/newsletter/tasks.py:229-237`، `apps/newsletter/serializers.py:141-152`، `apps/newsletter/views.py:449-452` |
| `CampaignRecipient.status` | `pending`، `sent`، `failed`، `bounced` | `pending → sent/failed` فور المحاولة. `bounced` لا يضبطه شيء في الكود. | `apps/newsletter/tasks.py:200-219` |

### 7.2 القواعد

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-131 | الاشتراك بتأكيد مزدوج: بريد جديد → `pending` مع رمز تأكيد وبريد. الرد العام موحّد (202) مهما كانت حالة البريد. | `apps/newsletter/services.py:45-120`، `apps/newsletter/views.py:73-103` | `test_newsletter.py::test_subscribe_creates_pending_and_sends_confirmation`، `::test_subscribe_response_is_neutral_for_existing_active` |
| BL-132 | الحقل الخادع أو إرسال أسرع من الحد → رد نجاح صامت بلا أثر. | `apps/newsletter/views.py:88-91` | `test_newsletter.py::test_honeypot_and_fast_submit_are_silently_dropped` |
| BL-133 | المشترك النشط: لا بريد، وتُحدَّث اهتماماته فقط إن أُرسلت. | `apps/newsletter/services.py:77-84` | `test_newsletter.py::test_subscribe_response_is_neutral_for_existing_active` |
| BL-134 | المعلّق: رسالة تأكيد واحدة كل 10 دقائق على الأكثر. | `apps/newsletter/services.py:21,86-102` | `test_newsletter.py::test_pending_resend_is_throttled_to_once_per_ten_minutes` |
| BL-135 | الملغي أو المرتد أو المشتكي يعود `pending` برمز جديد. | `apps/newsletter/services.py:104-117` | `test_newsletter.py::test_unsubscribed_email_is_reactivated_with_new_confirmation` |
| BL-136 | التأكيد: الرمز صالح 48 ساعة من آخر إرسال. التفعيل يسجّل `confirmed_at` و`consent_at` و`consent_ip` ويمسح الرمز. | `apps/newsletter/models.py:130-148`، `apps/newsletter/services.py:128-140` | `test_newsletter.py::test_confirm_activates_and_records_consent`، `::test_expired_confirm_token_rejected` |
| BL-137 | الإلغاء بنقرة واحدة بلا دخول برمز دائم فريد لكل مشترك. إن جاء من حملة (`?c=<recipient token>`) يزيد `unsubscribe_count` للحملة. | `apps/newsletter/services.py:143-170` | `test_newsletter.py::test_one_click_unsubscribe_without_login` |
| BL-138 | التفضيلات (الاسم واللغة والاهتمامات) تُعدَّل برابط الإلغاء نفسه. | `apps/newsletter/services.py:173-187`، `apps/newsletter/views.py:144-185` | `test_newsletter.py::test_preferences_via_signed_link` |
| BL-139 | حذف المعلّقين الأقدم من 7 أيام يوميًا. المقياس هو `created_at`، فيُحذف أيضًا مشترك قديم أعاد الاشتراك للتو (L2-008). | `apps/newsletter/services.py:23,190-195` | جزئي: `test_newsletter.py::test_stale_pending_are_purged` |
| BL-140 | مواءمة العضو: `newsletter_opt_in` في ملفه + بريد مؤكَّد → مشترك `active` فورًا بكل الاهتمامات وبلا رسالة تأكيد. غير المؤكَّد ينتظر حتى يؤكّد بريده. إلغاء الخيار يلغي الاشتراك إن كان مربوطًا بالعضو. | `apps/newsletter/services.py:364-402`، `apps/newsletter/signals.py:38-64` | `test_newsletter.py::test_verified_member_opt_in_activates_without_second_confirmation`، `::test_unverified_member_opt_in_waits_for_email_verification`، `::test_member_subscription_endpoint` |
| BL-141 | إشعار الفريق عند **تفعيل** المشترك (الانتقال إلى `active`) لا عند الطلب. | `apps/newsletter/signals.py:9-35` | `test_newsletter.py::test_subscribe_creates_pending_and_sends_confirmation` (يتحقق من الغياب)، `::test_confirm_activates_and_records_consent` (يتحقق من الوجود) |
| BL-142 | الاهتمامات الافتراضية الخمسة تُزرع بترحيل. | `apps/newsletter/models.py:49-60`، `apps/newsletter/migrations/0002_default_interests.py` | `test_newsletter.py::test_default_interests_seeded` |
| BL-143 | الجمهور: النشطون فقط، مفلترين باللغة إن لم تكن `all`، وبأي اهتمام مستهدف إن وُجد (الفارغ = الكل). | `apps/newsletter/services.py:201-218` | `test_newsletter.py::test_audience_preview_respects_language_and_interests` |
| BL-144 | شرط الإرسال: الحملة قابلة للتعديل (`draft`/`scheduled`) ولها موضوع ومحتوى بلغة واحدة على الأقل. | `apps/newsletter/services.py:224-232` | جزئي: `test_newsletter.py::test_send_creates_recipients_and_delivers_with_unique_unsubscribe_links` |
| BL-145 | الإرسال والجدولة يتطلبان `newsletter.send_campaign`، والإلغاء لا يتطلبها. | `apps/newsletter/views.py:454-527` | `test_newsletter.py::test_send_requires_send_campaign_permission` |
| BL-146 | بدء الإرسال يُنشئ سجل مستلم لكل فرد في الجمهور (بلا تكرار، `ignore_conflicts`)، ويضبط `total_recipients` و`sending`، ثم يجدول المهمة. | `apps/newsletter/services.py:255-279` | `test_newsletter.py::test_send_creates_recipients_and_delivers_with_unique_unsubscribe_links` |
| BL-147 | الإرسال على دفعات من 50 عبر اتصال SMTP واحد مع توقف ثانيتين بين الدفعات. يُعاد فحص الحالة كل دفعة (فيُحترم الإلغاء). كل مستلم يُعلَّم فور محاولته، فالاستئناف لا يكرر. | `apps/newsletter/tasks.py:24-25,171-228` | `test_newsletter.py::test_send_is_resumable_without_duplicates` |
| BL-148 | من ألغى اشتراكه بعد إنشاء سجله يُتخطى ويُعدّ `failed` بسبب «لم يعد نشطًا». | `apps/newsletter/tasks.py:201-208` | `test_newsletter.py::test_sending_skips_subscriber_who_unsubscribed_after_queueing` |
| BL-149 | النهاية: `failed` إن لم تنجح أي رسالة وكان هناك مستلمون، وإلا `sent`. وجود إخفاقات يُطلق إشعار `email_failed`. | `apps/newsletter/tasks.py:229-251` | `test_newsletter.py::test_failed_delivery_is_recorded_and_notified` |
| BL-150 | الجدولة تشترط موعدًا مستقبليًا. مهمة كل 5 دقائق تبدأ المجدولة التي حان موعدها، وتستأنف كل حملة `sending` بلا نشاط منذ 10 دقائق. | `apps/newsletter/services.py:25,235-242,282-299`، `apps/newsletter/tasks.py:262-283` | `test_newsletter.py::test_schedule_then_periodic_task_sends`؛ استئناف المنقطعة **لا اختبار** |
| BL-151 | الإلغاء مسموح من `draft`/`scheduled`/`sending` فقط. | `apps/newsletter/services.py:245-252` | `test_newsletter.py::test_cancel_scheduled_campaign` |
| BL-152 | تعديل حملة بدأ إرسالها أو انتهى مرفوض، وحذف حملة `sending` مرفوض. | `apps/newsletter/serializers.py:148-152`، `apps/newsletter/views.py:449-452` | **لا اختبار** |
| BL-153 | محتوى الحملة نص عادي يُهرَّب ويتحوّل إلى فقرات (لا يُقبل HTML من المحرر). اللغة: لغة الحملة إن حُددت، وإلا لغة المشترك. لكل مستلم رابط إلغاء وتفضيلات وبكسل فتح ورابط نقر خاص به. | `apps/newsletter/tasks.py:92-155` | `test_newsletter.py::test_send_creates_recipients_and_delivers_with_unique_unsubscribe_links` |
| BL-154 | القالب المخصص يجب أن يحوي `{{ unsubscribe_url }}` و`{{ content }}` في كل لغة غير فارغة. | `apps/newsletter/serializers.py:105-116` | `test_newsletter.py::test_custom_template_must_keep_unsubscribe_link` |
| BL-155 | تتبع الفتح: أول فتح فقط يزيد `open_count`. تتبع النقر: أول نقرة تزيد `click_count`، والتحويل دائمًا إلى `cta_url` المخزّن (لا تحويل مفتوح). | `apps/newsletter/views.py:245-281` | `test_newsletter.py::test_open_and_click_tracking_and_stats` |
| BL-156 | الإرسال الاختباري إلى بريد المحدد (أو بريد الطالب) بمشترك وهمي غير محفوظ، ولا يُحسب في العدّادات. | `apps/newsletter/tasks.py:161-168`، `apps/newsletter/views.py:469-482` | `test_newsletter.py::test_test_send_goes_to_requester_and_is_not_counted` |
| BL-157 | مسودة حملة من محتوى (مقال أو مشروع أو خدمة): الموضوع من العنوان، والمحتوى من الملخص، والزر إلى الصفحة، والاهتمام المستهدف حسب النوع. | `apps/newsletter/services.py:305-358` | `test_newsletter.py::test_draft_from_published_post` |
| BL-158 | الإضافة اليدوية للمشترك من اللوحة تجعله `active` فورًا بمصدر `manual` وتُسجَّل في التدقيق. المدير لا يضبط `pending` يدويًا. | `apps/newsletter/views.py:320-330`، `apps/newsletter/serializers.py:89-97` | `test_newsletter.py::test_manual_subscriber_is_active_immediately`؛ قيد الحالة **لا اختبار** |

---

## 8. الإشعارات وWeb Push — `apps/notifications`

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-159 | إشعار بلا مستلم = لكل مستخدمي اللوحة **أيًّا كان دورهم**. الإشعار الموجّه لمستلمه فقط. العضو يرى الموجّه إليه فقط. | `apps/notifications/models.py:103-114` | `test_dashboard_api.py::test_notifications_are_scoped_to_the_user`، `::test_member_only_sees_own_notifications` |
| BL-160 | «مقروء» حالة على السجل نفسه، فالإشعار العام إذا قرأه موظف صار مقروءًا للجميع، وأي مستخدم لوحة يستطيع حذفه للجميع (L2-007). | `apps/notifications/models.py:51-71`، `apps/notifications/views.py:23-58` | جزئي: `test_dashboard_api.py::test_unread_count_and_mark_all` |
| BL-161 | أنواع الإشعارات التي تُطلق فعليًا: طلب مشروع، رسالة تواصل، تعليق جديد، بلاغ، رد على تعليق، مشترك جديد، فشل بريد، موعد متابعة. `new_member` و`post_in_review` و`system` معرّفة ولا يُطلقها شيء. | `apps/notifications/models.py:15-26` + المُطلِقات في كل وحدة | جزئي (كل مُطلِق مختبر في وحدته) |
| BL-162 | Web Push فقط لنوعَي `project_request` و`contact_message`. | `apps/notifications/push.py:19,98-101` | `test_push.py::test_new_request_is_pushed_to_the_crm_team_only`، `::test_contact_message_is_pushed_too` |
| BL-163 | مستلمو الدفع: المستلم المحدد، وإلا كل مستخدم لوحة نشط له جهاز مسجّل ويملك `crm.view_lead` (أو superuser). | `apps/notifications/push.py:23-34` | `test_push.py::test_new_request_is_pushed_to_the_crm_team_only`، `::test_site_admin_receives_new_request_push` |
| BL-164 | الإرسال بعد إتمام المعاملة في خيط خلفي داخل عملية الويب (لا عبر django-q). الفشل لا يكسر النموذج العام. ردّ 404/410 من خدمة الدفع يحذف الاشتراك. | `apps/notifications/push.py:46-85,98-122` | `test_push.py::test_push_failure_never_breaks_the_request_form`، `::test_expired_subscription_is_removed` |
| BL-165 | مفاتيح VAPID تُولَّد مرة واحدة وتُحفظ في قاعدة البيانات. | `apps/notifications/models.py:143-182` | `test_push.py::test_public_key_is_generated_once` |
| BL-166 | تسجيل جهاز: لمستخدمي اللوحة فقط، والعنوان يجب أن يبدأ بـ`https://` مع مفتاحَي `p256dh` و`auth`. الجهاز نفسه يُنسب لآخر حساب سجّل منه. | `apps/notifications/views.py:61-131` | `test_push.py::test_members_and_visitors_cannot_subscribe`، `::test_non_https_endpoint_is_rejected`، `::test_subscribe_is_idempotent_and_unsubscribe_removes` |
| BL-167 | إشعار تجريبي إلى أجهزة المستخدم نفسه. | `apps/notifications/views.py:134-150` | `test_push.py::test_test_push_goes_to_my_devices` |

---

## 9. التحليلات — `apps/analytics`

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-168 | إشارة المشاهدة بلا مصادقة: تُستبعد الزواحف (بنمط User-Agent)، ولا يُخزَّن IP خام. الحد 20/ساعة لكل IP. | `apps/analytics/views.py:32-72`، `apps/analytics/utils.py:10-26` | `test_analytics.py::test_beacon_records_a_view`، `::test_beacon_ignores_bots`، `::test_beacon_never_stores_raw_ip`، `::test_beacon_requires_no_auth` |
| BL-169 | الجهاز: bot ← tablet ← mobile ← desktop بأنماط User-Agent وبهذا الترتيب. | `apps/analytics/utils.py:18-26` | `test_analytics.py::test_device_detection` |
| BL-170 | المصدر: النطاق فقط بلا `www.`. نطاقات الموقع (FRONTEND_URL وALLOWED_HOSTS، والنطاق الذي يبدأ بنقطة يطابق فروعه) تُعدّ زيارة مباشرة. | `apps/analytics/utils.py:29-61` | `test_analytics.py::test_referrer_keeps_domain_only`، `::test_own_site_referrer_is_treated_as_direct`، `test_multi_domain.py::test_navigation_between_site_domains_is_not_an_external_referrer`، `::test_dotted_allowed_host_matches_subdomains` |
| BL-171 | بصمة الزائر: `sha256(SECRET_KEY:date:ip:ua)` بملح يتغير كل يوم، فالزائر الفريد يُعدّ يوميًا فقط. اليوم المستخدم هو `date.today()` بتوقيت النظام لا `TIME_ZONE`. | `apps/analytics/utils.py:64-72` | `test_analytics.py::test_session_hash_is_anonymous_and_rotates_daily` |
| BL-172 | تصنيف المسار: إزالة بادئة اللغة، ثم `blog`/`projects`/`products`/`services`/`solutions`/`case-studies` مع slug. | `apps/analytics/utils.py:75-90` | `test_analytics.py::test_path_classification` |
| BL-173 | الأرقام العامة: إجمالي المشاهدات والزوار الفريدين، مخزّنة 5 دقائق. تعتمد على `PageView` الخام الذي يُقلَّم بعد 90 يومًا، فهي ليست «منذ البداية» (L2-009). | `apps/analytics/views.py:75-104` | **لا اختبار** |
| BL-174 | لوحة التحليلات تتطلب `core.view_analytics`. المدى 7 أو 30 أو 90 يومًا (افتراضيًا 30). | `apps/analytics/views.py:107-116` | `test_analytics.py::test_analytics_requires_permission`، `::test_marketing_manager_can_view_analytics` |
| BL-175 | الملخص: مشاهدات وزوار وLeads وطلبات (بلا مسودات) في المدى وفي المدى السابق المساوي له، والأعضاء، والمقالات المنشورة. | `apps/analytics/views.py:119-153` | `test_analytics.py::test_overview_counts_views_and_unique_visitors`، `::test_overview_compares_with_previous_period` |
| BL-176 | المسار (funnel) لمجموعة واحدة: الطلبات المرسلة في المدى ← منها ما له Lead (مميَّز) ← منها ما صار Lead له Client. | `apps/analytics/views.py:242-264` | `test_analytics.py::test_funnel_follows_one_cohort_of_requests` |
| BL-177 | أداء المنتجات: زيارات صفحة `/ar|en/products/<slug>` وطلبات العرض التجريبي (رسائل تواصل موضوعها ينتهي بـ`— <عنوان المنتج>`)، مرتبة بطلبات العرض ثم بالزيارات. | `apps/analytics/views.py:267-310` | `test_analytics.py::test_products_counts_page_views_and_demo_requests`، `::test_products_requires_analytics_permission` |
| BL-178 | التوزيعات: الزيارات اليومية، وأعلى 10 محتوى، وأعلى 10 مصادر مع «مباشر»، والأجهزة، والطلبات حسب الحالة. | `apps/analytics/views.py:156-239` | `test_analytics.py::test_devices_breakdown`؛ البقية **لا اختبار** |
| BL-179 | التجميع اليومي لليوم السابق (بتوقيت الموقع) في `DailyStat`: المشاهدات، والفريدون، والأجهزة، وأول 20 مصدرًا (بلا ترتيب). لا يقرأ أي عرض من `DailyStat`. | `apps/analytics/tasks.py:8-48` | `test_analytics.py::test_daily_aggregation_task` |
| BL-180 | تقليم المشاهدات الأقدم من 90 يومًا يوميًا. | `apps/analytics/tasks.py:51-61` | **لا اختبار** |

---

## 10. مكتبة الوسائط — `apps/media_library`

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-181 | الامتدادات المسموحة: صور (jpg، png، webp، avif، gif، svg)، ومستندات (pdf، doc[x]، xls[x]، csv، txt)، وzip، وفيديو (mp4، webm). | `apps/media_library/validators.py:13-18` | `test_media_library.py::test_disallowed_extension_is_rejected` |
| BL-182 | حدود الحجم: الصورة 5MB، والمستند 10، والأرشيف 20، والفيديو 50، مع سقف عام `MAX_UPLOAD_SIZE_MB` لغير الفيديو. | `apps/media_library/validators.py:21-26,89-99` | `test_media_library.py::test_oversized_file_is_rejected` |
| BL-183 | توقيع البايتات الأولى يجب أن يطابق الامتداد. المستثنى: svg وcsv وtxt (بلا توقيع)، وwebp وavif (يُفحص الحاوي)، وmp4 وwebm. | `apps/media_library/validators.py:29-37,44,110-132` | `test_media_library.py::test_extension_that_lies_about_content_is_rejected` |
| BL-184 | SVG يُرفض إن حوى `<script` أو `on…=` أو `javascript:` أو `foreignObject` أو `iframe` (قائمة سوداء بتعبير نمطي؛ L2-015). | `apps/media_library/validators.py:39-41,135-146` | `test_media_library.py::test_svg_with_embedded_script_is_rejected`، `::test_svg_with_event_handler_is_rejected`، `::test_clean_svg_is_accepted` |
| BL-185 | اسم الملف المخزّن يولّده الخادم، لا يُستخدم اسم المستخدم. | `apps/media_library/models.py:11-20` | `test_media_library.py::test_stored_filename_is_generated_not_user_supplied` |
| BL-186 | معالجة الصورة داخل طلب الرفع (`MEDIA_PROCESS_INLINE=True` افتراضيًا) أو في الخلفية: الأبعاد، ونسخة WebP بعرض أقصى 1920 وجودة 82، ومصغّرة WebP بجودة 75، ونسخ srcset بعروض 480/720/1080/1600 الأصغر من الأصل فقط. الشفافية محفوظة. | `apps/media_library/tasks.py:17-23,29-188`، `apps/media_library/serializers.py:110-141` | `test_media_library.py::test_image_processing_fills_dimensions_and_derivatives`، `::test_upload_generates_width_limited_variants_without_upscaling`، `::test_small_image_gets_no_variants_and_an_empty_srcset`، `::test_transparent_logo_keeps_its_alpha_in_webp`، `::test_svg_has_no_variants`، `::test_reprocessing_replaces_variants_instead_of_piling_them_up` |
| BL-187 | الأمر `process_media` (يُشغَّل عند كل إقلاع) يملأ ما ينقص من النسخ فقط. | `apps/media_library/management/commands/process_media.py`، `start.sh:21` | `test_media_library.py::test_process_media_command_backfills_unprocessed_images`، `::test_process_media_backfills_only_missing_variants`، `::test_process_media_backfill_marks_small_images_as_done` |
| BL-188 | حذف ملف مستخدم (العدّ من العلاقات الفعلية) يُرد 409 ما لم يُرسل `force=true`. | `apps/media_library/views.py:114-135`، `apps/media_library/usage.py:86-91` | `test_media_library.py::test_deleting_a_file_in_use_requires_confirmation`، `::test_unused_file_deletes_directly`، `::test_usages_and_delete_guard_follow_real_relations` |
| BL-189 | المكتبة كلها تتطلب `core.manage_media`، والرفع عبر `/media/upload/` فقط (POST على القائمة يُرد 405). | `apps/media_library/views.py:24-28,51-56,93-112` | `test_media_library.py::test_anonymous_visitors_cannot_upload`، `::test_plain_members_cannot_browse_the_library`، `::test_plain_post_to_the_collection_is_not_allowed` |
| BL-190 | النص البديل يتبع لغة الطلب، وفلتر «صور بلا alt عربي». | `apps/media_library/serializers.py` | `test_media_library.py::test_alt_text_follows_the_request_language`، `::test_missing_alt_filter_lists_images_without_arabic_alt` |
| BL-191 | مرفقات CRM (`CrmAttachment`) ومرفقات الطلبات **لا تمر** بهذه المدققات، وتُخزَّن تحت `/media` العامة (L2-003). | `apps/crm/views.py:542-552`، `apps/crm/models.py:239,467` | **لا اختبار** |

---

## 11. الخدمات والمشاريع — `apps/portfolio`

| ID | القاعدة | الموضع | الاختبار |
|---|---|---|---|
| BL-192 | اسم العميل لا يظهر علنًا بلا إذن صريح: بلا `client_permission` يصبح `is_anonymized=True` آليًا، ومنح الإذن لاحقًا يرفع التجهيل الآلي، والتجهيل الصريح مع الإذن يبقى. «منتج نملكه» يُستثنى ويظهر اسمه. | `apps/portfolio/models/project.py:113-145` | `test_content_api.py::test_project_detail_hides_client_name_without_permission`، `::test_granting_permission_later_reveals_the_client_name`، `::test_explicit_anonymity_survives_while_permission_stands`، `::test_owned_product_shows_its_brand_without_client_permission` |
| BL-193 | نوع العرض: `client` و`product` و`client_product`. المنتجات هي غير `client`، و`client_product` يبقى خاضعًا لخصوصية العميل. | `apps/portfolio/models/project.py:84-95,133-140` | `test_content_api.py::test_products_filter_returns_only_our_products`، `::test_client_product_is_listed_as_product_but_keeps_client_privacy` |
| BL-194 | الخدمة نوعان: خدمة وحل. نقطة `solutions` تعيد الحلول فقط، والإنشاء من نقطة النوع يضبط النوع. | `apps/portfolio/views.py:95-104` | `test_content_api.py::test_solutions_endpoint_only_returns_solutions` |
| BL-195 | نشر الخدمة أو إلغاؤه بفعل مستقل يسجّل حدث PUBLISH/UNPUBLISH. `publication_blockers` (أقل من 100 كلمة، أو غياب الوصف المختصر، أو أقل من 3 مميزات) إرشادية فقط. | `apps/portfolio/views.py:106-127`، `apps/portfolio/models/service.py:125-145` | `test_content_api.py::test_publishing_thin_content_is_now_allowed`، `::test_serializer_allows_publishing_thin_content_on_update` |
| BL-196 | حقول JSON (المميزات وخطوات المنتج والأسئلة) تُترجم حسب اللغة ويُتحقق من شكلها. | `apps/portfolio/serializers.py` | `test_content_api.py::test_json_lists_are_localized_too`، `::test_product_page_lists_are_localized_and_validated` |
| BL-197 | أوسمة القطاع ونوع المشروع بالإنجليزية تُعرض في الصفحات الإنجليزية. | `apps/portfolio/enums.py:32-54` | `test_content_api.py::test_choice_labels_follow_the_request_language`، `::test_every_choice_has_an_english_label` |

---

## 12. المهام الدورية (جدول django-q)

تُسجَّل في جدول `Schedule` عبر `seed_groups` فقط (`apps/core/management/commands/seed_groups.py:13-22,81-92`). **إقلاع الصورة الإنتاجية (`start.sh`) لا يشغّل `seed_groups`** (انظر L2-001 في وثيقة التصميم).

| المهمة | التكرار | القاعدة |
|---|---|---|
| `accounts.tasks.cleanup_expired_tokens` | يومي | BL-012 |
| `crm.tasks.remind_due_follow_ups` | كل ساعة | BL-084 |
| `crm.tasks.mark_missed_follow_ups` | يومي | BL-085 |
| `blog.tasks.publish_scheduled_posts` | كل 5 دقائق | BL-105 |
| `analytics.tasks.aggregate_daily_stats` | يومي | BL-179 |
| `analytics.tasks.prune_old_page_views` | يومي | BL-180 |
| `newsletter.tasks.process_scheduled_campaigns` | كل 5 دقائق | BL-150 |
| `newsletter.tasks.purge_stale_pending_subscribers` | يومي | BL-139 |

المهام غير الدورية (تُجدول عند الحدث عبر `async_task`): رسائل الحسابات، وتأكيدات CRM وردوده، وتأكيد النشرة، وإرسال الحملة، وإبطال صفحات Next، ومعالجة الصور إن عُطّلت المعالجة الفورية.

---

## 13. قواعد بلا اختبار (للمتابعة)

BL-011 (إعادة إرسال التحقق)، BL-012 (تنظيف الرموز)، BL-048 (إبطال Next)، BL-057 وBL-058 (أرقام التسويق والتحليلات في اللوحة)، BL-079 (التحويل اليدوي إلى Lead)، BL-085 (تعليم المتابعات الفائتة)، BL-090 (إخفاء المسودات في اللوحة)، BL-114 (عدم إبطال المقالات)، BL-130 (غياب محدِّد معدّل للتعليقات والبلاغات)، BL-150 (استئناف الحملة المنقطعة فقط)، BL-152 (قفل التعديل والحذف للحملة)، BL-158 (قيد حالة المشترك اليدوية)، BL-173 وBL-178 وBL-180 (أجزاء التحليلات)، BL-191 (مرفقات CRM)، و**تعديل Editor لمقال إلى `scheduled`** (لا اختبار سلبي يمنعه).

إضافة إلى ذلك: **لا يوجد سير عمل CI يشغّل الاختبارات** (`.github/workflows/` فيه `image.yml` و`uptime.yml` فقط)، فكل ما سبق محمي محليًا فقط.

---

## 14. تعارضات بين الوثائق والكود (الكود هو المرجع)

- `docs/01-architecture.md:66,185,227` و`docs/09-deployment.md:3-10,92-107` تصف Nginx وsystemd وتقول «بلا Docker». النشر الفعلي: صورة Docker من GHCR، وcompose (app وworker وdb)، وCaddy على المضيف.
- `apps/core/backup.py:18` يقول إن `seed_groups` «يعيد بناء جداول django-q في كل إقلاع». هذا صحيح لـ`backend/start.sh` (Render القديم) فقط، لا لـ`start.sh` الجذري الذي تشغّله الصورة.
- `apps/core/models/system.py:60` يقول إن التحويلات «تُنشأ آليًا عند تغيير slug منشور»، ولا يوجد كود يُنشئها أو يقدّمها.
- `apps/analytics/tasks.py:11` يقول إن «الأرقام التاريخية تُقرأ من DailyStat»، ولا يقرأ أي عرض من `DailyStat`.
