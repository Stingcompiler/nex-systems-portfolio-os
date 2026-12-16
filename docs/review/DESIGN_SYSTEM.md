# نظام التصميم — تدقيق الواقع مقابل `docs/06-design-system.md`

> مسودة تدقيق للقراءة فقط، على commit `0f2f5ea`. المرجع الحاكم فعليًا منذ 2026-10-23 هو `docs/design/DESIGN.md` (Design Reference v2.2) مع `PROJECT_PROFILE.yaml` و`DECISIONS.md`، كما يقول `docs/ui-profile.md`. أما `06-design-system.md` فقد تأخّر عن الكود في عدة أقسام، وهي مبيّنة أدناه. مصدر الرموز الوحيد في الكود: `frontend/src/app/globals.css` (المتغيرات) و`frontend/tailwind.config.ts` (الربط).

---

## 1. الرموز المعرَّفة فعلًا

### 1.1 الألوان (`globals.css:5-118` للفاتح، `:120-178` للداكن)

كل لون متغيّر بصيغة `R G B`، ويُربط في `tailwind.config.ts:17-69` بالشكل `rgb(var(--x) / <alpha-value>)`، فتعمل الشفافية `/NN` على كل رمز.

| المجموعة | الرموز | ملاحظة مقابل المستند 06 |
|---|---|---|
| الأسطح | `background`, `surface`, `surface-hover`, `surface-subtle` | `surface-subtle` غير موثّق في 06 (أتى من v2.2) |
| النص | `foreground`, `muted` (= `--foreground-muted`), `text-secondary`, `text-disabled` | **`--foreground-muted` في الكود `#4C596A`** (6.7:1)، والمستند ما زال يقول `#5B6B7F` (5.1:1) |
| الحدود | `border`, `border-strong` | `border-strong` (3.3:1 لحدود الحقول، WCAG 1.4.11) غير موثّق في 06 |
| العلامة | `primary`, `primary-foreground`, `primary-soft`, `accent`, `accent-soft`, `brand-ink`, `bg-brand` (التدرّج) | مطابق، مع إضافة `brand-ink` و`--glow` |
| الدلالية | `success`, `warning`, `danger`, `info`, `pending` (+ `-soft`، و`pending-border`) | `info` و`pending` غير موثّقين في 06. **لا يوجد `*-foreground` للدلالية**، وهذا سبب الخلل H2 (نص أبيض على `danger`/`success` في الداكن: 2.77:1 و1.74:1) |
| التركيز | `ring` (تركوازي) و`focus` (أزرق `#2563EB` / `#60A5FA`) | المستند 06 §10 يقول `ring-[--ring]`، وv2.2 يقول تركيز أزرق مستقل. الكود يستخدم الاثنين: `:focus-visible` العام بـ`ring-focus`، والأزرار بـ`ring-ring` (9 مقابل 1، الخلل L11) |
| الرسوم | `chart-1..5` | غير موثّقة في 06 |

**القيم الخام في المكوّنات:** 21 قيمة hex في ملفات `.ts/.tsx`. أغلبها مبرَّر: `global-error.tsx` يعمل بلا CSS، و`manifest.ts` و`themeColor` في `[locale]/layout.tsx:114-115` يجب أن تكون حرفية. غير المبرَّر منها:
- `text-[#25D366]` لأيقونة واتساب، ×3 (`header.tsx:102`، `home.tsx:141`، `products/[slug]/page.tsx:137`). اللون لون علامة خارجية والأيقونة زخرفية بجانب نص، لكن من الأفضل جعله رمزًا `--whatsapp`.
- `success-burst.tsx:6`: ستة ألوان قصاصات، أربعة منها خارج اللوحة.
- `global-error.tsx:39,42`: قيمة `muted` القديمة.

ألوان Tailwind الخام: لا `gray-*` ولا `slate-*` ولا غيرها إطلاقًا. يوجد فقط `white`، في 26 موضعًا: لوحة الدعوة فوق التدرّج (`home.tsx:713-730`، و`newsletter-form.tsx` بنمط `onBrand`)، وهو استعمال صحيح لأن الخلفية التدرّجية ثابتة في الوضعين. ويوجد أيضًا `text-white` فوق `bg-danger`/`bg-success`، وهو خاطئ في الداكن (6 مواضع، H2).

### 1.2 الخطوط

| | المستند 06 §3 | الكود الفعلي (`[locale]/layout.tsx:1-63`، D-0011/D-0012) |
|---|---|---|
| جسم عربي | Tajawal | **IBM Plex Sans Arabic** 400/500/600 → `--font-arabic` |
| جسم إنجليزي | Inter | **IBM Plex Sans** 400/500/600 → `--font-latin` |
| عناوين | ترث الجسم | **Alexandria** (ar) / **Montserrat** (en) 600/700 → `--font-display` |
| أرقام | IBM Plex Mono | **لا خط mono**: `--font-mono` غير معرَّف فيرث `--font-ui`، والأرقام تُضبط بـ`tabular-nums` عبر `.num` (`globals.css:283-296`) |
| اللوحة | — | Plex Arabic وحده (`dashboard/layout.tsx`) |

النتيجة: **قسم الخطوط في 06 متقادم بالكامل**، وكذلك فقرة «الهوية الهندسية — خط المونو كعلامة» (§4). التشديد مقيَّد بـ600 (`globals.css:262-265`).

### 1.3 المقياس النصي (`tailwind.config.ts:85-110`)

| الرمز | المستند 06 | الكود |
|---|---|---|
| `display` | 28/36px | `clamp(30px → 44px)` |
| `section-title` | — | `clamp(24px → 32px)` (جديد، LANDING §7) |
| `lead` | — | `clamp(15px → 18px)` (جديد) |
| `h1` | 25/28px | 25→28px ✔ |
| `h2` | 16/17px | **22→24px** (مرفوع عمدًا) |
| `h3` | 14px | **18px** |
| `body-lg` | 16px | 16px ✔ |
| `card` | 13px | 13px، لكنه **مستعمل صفر مرة** |
| `label` | 12px | **13px** (مراجعة 2026-11) |
| `eyebrow` | 11px mono، تباعد 0.12em | **14px، بلا تباعد وبلا mono** |

الاستعمال الفعلي: `text-sm` ×520، و`text-xs` ×190، و`text-h2` ×54، و`text-h3` ×39، و`text-h1` ×25، و`text-base` ×20، و`text-lg` ×15، و`text-label` ×7، وبقية الرموز المسمّاة بين 1 و4. **المقياس المسمّى يُستعمل للعناوين فقط، والنص الجاري يعتمد على مقياس Tailwind الافتراضي** (`sm`/`xs`). قيم الحجم الاعتباطية `text-[…]`: قيمة واحدة فقط، `header.tsx:69` `sm:text-[1.375rem]` لاسم الموقع (22px، موثّق في 06 §4 «الشعار في الترويسة»).

ضبط العربية مطابق للمستند: `letter-spacing: 0` مربوط بـ`:lang(ar)`، و`line-height` نص 1.85 / عناوين 1.4 / display 1.3، والمائل يتحوّل إلى وزن 600، و`word-break: normal` (`globals.css:208-280`).

### 1.4 المسافات والعرض

مقياس Tailwind الافتراضي (4px)، و`maxWidth.content = 80rem` و`prose = 72ch`. لا توجد مسافات اعتباطية تُذكر: `py-[0.2em]` و`-my-[0.2em]` في `home.tsx:101` لقناع حركة العنوان فقط.

### 1.5 نصف القطر (`tailwind.config.ts:116-121`)

| | المستند 06 §4 | المستند 06 §5 | الكود |
|---|---|---|---|
| sm | — | 6px | 6px |
| DEFAULT | 10px | — | 10px |
| md | — | 10px | (افتراضي Tailwind: 6px) |
| lg | 10px | 14px | **10px** |
| xl | 18px | 20px | **18px** |

**المستند يناقض نفسه** بين §4 و§5، والكود يتبع §4. الاستعمال: `rounded` ×204، و`rounded-lg` ×145 (القيمة نفسها باسمين)، و`rounded-full` ×87، و`rounded-xl` ×66. خارج المقياس: `rounded-2xl` ×3 و`rounded-md` ×2 (L5).

### 1.6 الظلال (`globals.css:52-60`، `tailwind.config.ts:122-130`)

`shadow-subtle` / `shadow-card` / `shadow-elevated` + `shadow-brand` / `shadow-brand-lg`، وفي الداكن تتحوّل إلى حلقة بيضاء خافتة وظل أعمق. هذا مطابق لمبدأ 06 §5.
الاستعمال: subtle ×20، وcard ×7، وelevated ×5، وbrand ×5، وbrand-lg ×3. **التجاوزات 11 موضعًا:** `shadow-[…]` اعتباطية ×9 (منها ×4 مكرّرة بين `header.tsx:54-55` و`topbar.tsx:289-290`، و×2 ظل علامة يدوي في `dashboard/login/page.tsx`، والباقي مؤشر الصف المحدد في `resource-page.tsx:627`)، و`shadow-lg` الافتراضية من Tailwind ×2 في `home.tsx:177,722`، وهي لا تتكيّف مع الداكن.

### 1.7 الحركة

- المتغيرات `--duration-fast/normal/slow` = 150/300/400ms، وتُصفَّر مركزيًا تحت `prefers-reduced-motion` (`globals.css:470-483`). هذا مطابق حرفيًا لـ06 §9.
- الاستعمال: `duration-fast` ×24، و`slow` ×7، و`normal` ×4، والقيم الرقمية `duration-200/300` ×4 (`header.tsx:53`، `topbar.tsx:288`، `indicator-track.tsx:107,109`).
- `keyframes` في `tailwind.config.ts:131-200`: 19 حركة. **`float` و`float-reverse` غير مستعملتين**، وهما من نوع الحركة المستمرة الممنوعة في `lint:ui`.
- الانحرافات عن 06 §9: `page-in` مدتها 380ms (المستند 200ms)، والدرج 260/200ms (المستند 250ms)، و`pop` بمنحنى ارتداد (المستند «لا ارتداد»)، و`menu-in` فيها تكبير 0.98.
- ظهور الأقسام بـ`animation-timeline: view()` في CSS بلا JS (`globals.css:432-452`)، أي إن **`framer-motion` غير مستعمل إطلاقًا**، مع أنه في `package.json` وفي 06 §9 و§11 (L1).

### 1.8 الزجاج (غير موثّق في 06؛ مصدره تدقيق 2026-12-15)

خمسة أدوار فقط في `globals.css:343-410`: `.glass-bar` (عتامة `--glass-rest` 0.75 فوق البطل و`--glass-solid` 0.9 فوق المحتوى)، و`.glass-scrim`، و`.glass-card`، و`.glass-chip`، و`.glass-strip`، إضافةً إلى `.edge-light` للوحات العائمة المعتمة. لكل دور بديل صلب في ثلاث حالات: `@supports not (backdrop-filter)`، و`prefers-reduced-transparency`/`prefers-contrast: more`، والهاتف واللمس بالنسبة لـ`.glass-chip`.
الاستعمال: `glass-chip` ×14، و`edge-light` ×12، و`glass-bar` ×4، و`glass-scrim` ×2، و`glass-card` ×1، و`glass-strip` ×1. لم أجد أي استعمال خارج الأدوار الموثّقة في التعليقات. **يُقترح نقل هذا القسم إلى 06** (أو الإحالة إليه).

---

## 2. جرد المكوّنات

### المشتركة في `components/ui/`
`Button` + `buttonClass` (`button.tsx`، `button-styles.ts`: primary/secondary/outline/ghost/danger × sm/md/lg/icon، والحد الأدنى 44px لكل الأحجام) · `fieldClass` (`field.ts`) · `PasswordInput` · `Card`، `Badge` وغيرهما في `misc.tsx` · `Section` / `SectionHeader` / `Eyebrow` (`section.tsx`) · `Container` · `CardGrid` · `EmptyState` / `ErrorState` / `Skeleton` / `CardSkeletonGrid` (`states.tsx`، والأخير غير مستعمل) · `CountUp` · `InView` · `IndicatorTrack` · `IntentLink` · `SuccessBurst` · `WhatsAppIcon`.

### المحتوى والأقسام
`components/content/`: `cards.tsx` (ServiceCard، ProjectCard، CaseStudyCard…)، و`media.tsx` (صورة مع `srcset` WebP)، و`faq-list`، و`page-cta`، و`products`، و`product-filter`، و`screen-tour`. `components/sections/home.tsx` يضم أقسام الرئيسية (Hero، Services، Sectors، Products، Projects، Process، Technologies، Testimonials، Posts، Newsletter، Faq، Cta)، إضافةً إلى ثلاثة أقسام لا تُرسم: Intro وStats وCaseStudies.

### اللوحة في `features/dashboard/`
`Drawer` (حصر تركيز كامل) · `ListSkeleton` · `Pagination` · `resource/*` (CRUD عام مبني على الإعداد: `resource-page` و`resource-form` و`fields` و`configs`؛ يغطي 21 صفحة محتوى) · `media-picker` · `shell/sidebar`، `topbar`، `offline-bar` · `crm/lead-detail` · `marketing/campaign-editor`.

### الموجود مقابل قائمة 06 §8
- **موجود:** Button، Input وTextarea عبر `fieldClass`، Select (أصلي)، Checkbox، Switch، Badge، Skeleton، Card، Drawer، Toast (`ToastContext`)، Pagination، EmptyState، ErrorState، MediaPicker، حقول ثنائية اللغة (`bilingual-text`/`bilingual-textarea` في `fields.tsx`)، PostCard، NewsletterForm.
- **غير موجود كمكوّن مستقل:** Modal (الحوارات تُكتب يدويًا: `resource-form.tsx` و`media-picker.tsx` بلا حصر تركيز، M6)، Tabs، Accordion (FAQ بـ`<details>`)، Tooltip (يُستعمل `title`)، Avatar، Breadcrumbs كمكوّن، RichTextEditor، KanbanBoard (لوحة العملاء المحتملين جدول/أعمدة يدوية)، DataTable عام (الجداول تُكتب في كل صفحة).
- **أزرار يدوية خارج `Button`/`buttonClass`:** شائعة في صفحات اللوحة، مثل `resource-form.tsx:375-398` و`subscribers/page.tsx:308` و`media/page.tsx:733`. وهي سبب تكرار `text-white` وأهداف اللمس الصغيرة.

---

## 3. ما يتبعه الكود من المستند وما يخالفه

### يتبعه ✔
- الألوان الخام لا تُستعمل مباشرة. كل شيء يمر برمز دلالي، وتبديل الوضع الداكن بلا وميض (`ThemeScript` في `<head>`).
- درجات `-soft` معتمة صريحة بدل الشفافية (§1).
- قواعد ضبط العربية كلها (§3).
- الخصائص المنطقية: صنفان فيزيائيان فقط في كل الكود، وكلاهما مقصود (`password-input.tsx:41,52` يتبع `dir` الحقل، و`indicator-track.tsx:107` إزاحة بـtransform). في المقابل: `text-start` ×63، و`ps-`/`pe-` ×34، و`ms-`/`me-` ×24، و`start-`/`end-` ×34، و`border-s`/`border-e` ×11.
- `.flip-rtl` على الأسهم الاتجاهية (34 موضعًا)، والشعارات واللقطات لا تُعكس.
- `prefers-reduced-motion` مركزي (§9).
- رابط «تخطي إلى المحتوى» أول عنصر (`(site)/layout.tsx:41`)، و`lang`/`dir` على `<html>`، و`alt` من قاعدة البيانات.
- Server Components افتراضيًا للموقع العام، و`revalidate` مع وسوم وإبطال من Django (§11).
- لا فيديو في البطل.

### يخالفه أو تجاوزه ✘
1. **الخطوط** (§3): العائلات كلها مختلفة، ولا خط mono (D-0011/D-0012). المستند متقادم.
2. **المقياس النصي** (§4): h2 وh3 وlabel وeyebrow كلها تغيّرت (الجدول 1.3)، و`card` غير مستعمل.
3. **نصف القطر** (§4 مقابل §5): المستند متناقض، والكود يتبع §4، مع خمس قيم خارج المقياس.
4. **الظلال** (§5 «ثلاث درجات فقط»): 11 موضعًا خارج الرموز.
5. **لون التركيز** (§10): المستند تركوازي، وv2.2 أزرق، والكود مختلط (L11).
6. **framer-motion** (§9، §11): غير مستعمل، والحزمة باقية.
7. **الحالات الإلزامية** (§8 loading/error/empty): نحو 14 شاشة بلا فرع `error` (M1)، و4 شاشات تستعمل دوّارة بدل الهيكل (L7).
8. **حجم الهدف 44px** (§10): 50 موضعًا بين `min-h-8` و`min-h-10`، منها 44 في اللوحة و6 في الموقع (L6).
9. **حصر التركيز في النوافذ** (§10): غائب في `resource-form` و`media-picker` (M6).
10. **«JS الأولي < 100KB»** (§11): كتالوج الترجمة كاملًا (42KB خام) و`SiteSettings` يُرسلان إلى العميل في كل صفحة، وaxios وreact-query في الحزمة المشتركة (M3–M5). لم يُقَس بالبناء لأن عملية أخرى كانت تبني.
11. **مدد الحركة** (§9): `page-in` و`drawer` و`pop` (L12).

---

## 4. حالة RTL والعربية

- **ممتازة.** `dir` من `getDirection(locale)` على `<html>`، واللوحة `rtl` ثابتة. لا يوجد `ml-`/`mr-`/`pl-`/`pr-`/`left-`/`right-`/`text-left`/`text-right` غير مقصود.
- الحركات الأفقية تُقلب صراحةً: `rtl:origin-right`/`ltr:origin-left` ×4، و`drawer-in-left/right` حسب الاتجاه، وتوهّج البطل يُعكس في `[dir='rtl'] .hero-surface::before`.
- الأرقام: `.num` (127 استعمالًا) تعزل الأرقام LTR بـ`tabular-nums`، وكل منسّقات `Intl` تمرّر `numberingSystem: 'latn'`، **عدا** `notifications/page.tsx:38` (L3).
- الترجمة: `ar.json` و`en.json` متطابقان في المفاتيح (671/671). لا نصوص عربية مضمّنة في مكوّنات الموقع العام **عدا** رسائل الخطأ الاحتياطية في `lib/api/client.ts:119,130`، فهي تظهر بالعربية للزائر الإنجليزي (M2). اللوحة عربية فقط بنصوص مضمّنة، وهذا بالتصميم وليس خللًا.
- `lang` على النص بلغة مختلفة: موجود في `locale-switcher.tsx`، لكنه موضوع على الزر كله لا على الاسم وحده (L8). وموجود في `global-error.tsx`.

## 5. حالة الوصولية

| المتطلب (06 §10) | الحالة |
|---|---|
| مؤشر التركيز | ✔ عام عبر `:focus-visible` (2px بإزاحة 2px). ⚠ لونان مختلفان (L11) |
| تسميات النماذج | ✔ في الغالب (`htmlFor` أو `sr-only` أو `aria-label`). ✘ صندوق الرد في `comment-form` بـplaceholder فقط (M7) |
| `aria-invalid` + `aria-describedby` | ✔ في `contact-form` و`request-form` و`dashboard/login`. ✘ غائبة في `comment-form` و`newsletter-form` وأغلب حقول اللوحة |
| حجم الهدف | ⚠ الأزرار المشتركة 44px، و50 موضعًا يدويًا أصغر (L6) |
| النوافذ | ✔ في `Drawer` و`mobile-nav` و`sectors-menu`. ✘ في `resource-form` و`media-picker` (M6) |
| الحالة الحية | ✔ `role="alert"` ×22، و`aria-live` ×6، و`role="status"` على مؤشرات التحميل |
| التباين | ✔ الرموز مقيسة (`npm run check:contrast`). ✘ `text-white` على `danger`/`success` في الداكن 2.77:1 و1.74:1 (H2) |
| اللون وحده | ✔ الحالات تحمل نصًا أو أيقونة. شارات حالة التعليقات في `member/comments/page.tsx:20-25` تحمل نصًا |
| تقليل الحركة والشفافية | ✔ مركزي، ويشمل `prefers-reduced-transparency` و`prefers-contrast` |

---

## 6. توصيات لتحديث المستند (بلا إعادة تصميم)
1. استبدال §3 بجدول الخطوط الفعلي، والإحالة إلى D-0011/D-0012.
2. تحديث جدول §4 بالمقياس الفعلي، وحذف `card` من الرموز أو استعماله.
3. توحيد نصف القطر في جدول واحد (sm 6 · DEFAULT 10 · xl 18)، وإزالة التناقض بين §4 و§5.
4. إضافة الرموز الناقصة: `border-strong` و`surface-subtle` و`text-secondary` و`text-disabled` و`focus` و`info` و`pending` و`chart-*` و`brand-ink`، وتصحيح `--foreground-muted` إلى `#4C596A`.
5. إضافة قسم «الزجاج» (الأدوار الخمسة والبدائل الصلبة).
6. حذف `framer-motion` من §9 و§11، وتوثيق الحركة كـCSS فقط.
7. إضافة رمزي `--danger-foreground` و`--success-foreground` إلى الجدول عند إصلاح H2.
