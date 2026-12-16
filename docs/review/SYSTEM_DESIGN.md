# تصميم النظام كما هو الآن — StingSystem

> **النطاق:** الفرع `review/auto-2026-12-16` (آخر التزام `0f2f5ea`). المسار `backend/apps/` مختصر إلى `apps/`.
> **المصدر:** الكود والملفات التشغيلية هي المرجع. `docs/01-architecture.md` و`docs/09-deployment.md` قديمتان في جزء النشر (تصفان Nginx وsystemd «بلا Docker»؛ انظر L2-028).
> **قواعد الأعمال التفصيلية** موجودة في `BUSINESS_LOGIC.draft.md` (المعرّفات BL-xxx).

---

## 1. المكوّنات ووقت التشغيل

### 1.1 نظرة عامة

النظام موقع تعريفي ثنائي اللغة (عربي وإنجليزي) لشركة برمجيات، فيه CRM صغير ومدونة ونشرة بريدية ولوحة إدارة. يعمل على خادم VPS واحد (OVH) ويُخدم من نطاقين: `stingdev.pro` و`stingsystems.sd`.

| المكوّن | التقنية | أين يعمل | المسؤولية |
|---|---|---|---|
| Cloudflare | DNS ووكيل | خارجي | يمرّر نطاقات `www.` فقط (بالوكيل)، وتُحوَّل بـ308 إلى النطاق المجرّد. النطاقات المجردة تصل مباشرة إلى Caddy. |
| Caddy | خادم ويب على المضيف | VPS (خارج Docker) | TLS تلقائي، وضغط zstd/gzip، و`reverse_proxy 127.0.0.1:3202`. `deploy/vps/caddy/*.caddy` |
| حاوية `app` | صورة Docker واحدة (Python 3.12 + Node 20) | Docker | تشغّل عمليتين: **Next.js 15** على `:3000` (الواجهة وSSR/ISR) و**gunicorn/Django 5.1** على `127.0.0.1:8000` (API). `Dockerfile`، `start.sh` |
| Next.js | App Router، next-intl، ISR | داخل `app` | يرسم الصفحات العامة واللوحة، ويعيد توجيه `/api` و`/admin` و`/media` و`/static` إلى Django (`frontend/next.config.mjs:84-97`). |
| Django + DRF | REST API `/api/v1/`، simplejwt، drf-spectacular | داخل `app` | منطق الأعمال كله، والوسائط، وDjango admin، والملفات الثابتة عبر WhiteNoise. |
| حاوية `worker` | الصورة نفسها، الأمر `qcluster` | Docker | ينفّذ django-q2 (المهام غير المتزامنة والمجدولة) بعامل واحد `Q_WORKERS=1`، والوسيط هو قاعدة البيانات نفسها (ORM broker، بلا Redis). |
| حاوية `db` | `postgres:18-alpine` | Docker | البيانات كلها، بما فيها جداول طابور django-q. |
| SMTP | مزوّد خارجي | خارجي | رسائل الحسابات وCRM والنشرة. |
| Web Push | خدمات دفع المتصفحات | خارجي | إشعارات الطلبات والرسائل لفريق CRM (VAPID). |
| GitHub Actions + GHCR | `image.yml` و`uptime.yml` | خارجي | بناء الصورة ونشرها آليًا، ومراقبة التوفر كل 15 دقيقة. |
| مؤقّت النسخ الاحتياطي | systemd timer على المضيف | VPS | `pg_dump` وأرشيف الوسائط يوميًا 02:30 UTC. |

**الموارد** (`deploy/vps/compose.yml`):

| الحاوية | حد الذاكرة | الإعداد |
|---|---|---|
| `app` | 900m | 3 عمّال gunicorn × خيط واحد، `NODE_HEAP_MB=256` |
| `worker` | 350m | — |
| `db` | 300m | — |

**المجلدات:** `media` (volume)، و`db` (volume)، و`/srv/backups/stingdev/panel` → `/app/backend/backups` (bind mount لنسخ اللوحة).

### 1.2 مخطط المكوّنات

```mermaid
flowchart LR
  subgraph Internet
    U[زائر / موظف / تطبيق موبايل]
    CF[Cloudflare<br/>www.* فقط → 308]
    GH[GitHub Actions<br/>image.yml / uptime.yml]
    GHCR[(GHCR<br/>ghcr.io/...:latest, sha-*)]
    SMTP[SMTP provider]
    PUSH[Web Push services]
  end

  subgraph VPS["VPS (OVH)"]
    CADDY[Caddy<br/>TLS + reverse_proxy :3202]
    TIMER[systemd timer<br/>stingdev-backup 02:30 UTC]
    DEPLOY[/usr/local/bin/stingdev-deploy/]
    BK[(/srv/backups/stingdev)]

    subgraph Docker["docker compose (deploy/vps/compose.yml)"]
      subgraph APP["app container"]
        NEXT[Next.js 15 :3000<br/>SSR + ISR + rewrites]
        GUNI[gunicorn 127.0.0.1:8000<br/>Django 5.1 + DRF]
      end
      WORKER[worker container<br/>django-q2 qcluster]
      DB[(postgres:18<br/>data + django-q queue)]
      MEDIA[(volume: media)]
    end
  end

  U -->|HTTPS| CADDY
  U -.->|www| CF -.-> CADDY
  CADDY --> NEXT
  NEXT -->|/api /admin /media /static rewrite| GUNI
  NEXT -->|server fetch INTERNAL_API_URL| GUNI
  GUNI --> DB
  GUNI --> MEDIA
  GUNI -->|async_task| DB
  WORKER -->|poll ORM queue| DB
  WORKER -->|POST /api/revalidate| NEXT
  WORKER --> SMTP
  GUNI -->|thread after commit| PUSH
  GH -->|push image| GHCR
  GH -->|ssh forced command| DEPLOY
  DEPLOY -->|pull + up app worker| Docker
  GHCR --> DEPLOY
  TIMER -->|pg_dump + tar media| BK
  GUNI -->|panel backups| BK
  GH -->|curl health / certs| CADDY
```

### 1.3 إقلاع الحاوية `app` (`start.sh` في الجذر)

1. يولّد `REVALIDATE_SECRET` عشوائيًا إن لم يكن مضبوطًا، ويصدّره لعمليتَي Next وDjango معًا (`start.sh:10-14`).
2. ينفّذ `migrate`، ثم `seed_content --only-if-empty`، ثم `process_media || true`. **لا يشغّل `seed_groups`** (L2-001).
3. يشغّل gunicorn في الخلفية (`--max-requests 300`، `--timeout 120`) وينتظر نجاح `/api/v1/health/` (`start.sh:26-34`).
4. يطلق حلقة خلفية: بعد أن يجهز Next تُفرَّغ ذاكرة ISR كلها (`all:true`)، ثم «تُدفّأ» صفحات خريطة الموقع (`start.sh:51-122`).
5. `exec next start` على `:3000`.

حاوية `worker` تشغّل `qcluster` مباشرة **دون** `start.sh` (`compose.yml:63`).

---

## 2. نموذج البيانات

### 2.1 مخطط الكيانات الرئيسي

```mermaid
erDiagram
  User ||--|| MemberProfile : has
  User }o--o{ Group : "role group"
  User ||--o{ EmailVerificationToken : issues
  User ||--o{ PasswordResetToken : issues
  User ||--o{ LoginAttempt : "by email/ip"
  User ||--o{ AuditLog : actor
  User ||--o{ Notification : recipient
  User ||--o{ PushSubscription : devices

  Service ||--o{ ProjectRequest : "requested for"
  Service }o--o{ Project : related
  Project }o--o{ Technology : uses
  Project ||--o| CaseStudy : "has"
  Testimonial }o--o| Project : about
  MediaFile ||--o{ Project : cover
  MediaFile ||--o{ Post : cover
  MediaFolder ||--o{ MediaFile : contains

  ProjectRequest }o--o| Lead : "creates / links"
  ProjectRequest ||--o{ RequestAttachment : files
  ProjectRequest ||--o{ ClientReply : replies
  ContactMessage ||--o{ ClientReply : replies
  ContactMessage }o--o| Lead : "linked"
  Lead ||--o| Client : "converts to"
  Lead }o--o| User : assigned_to
  Client }o--o| User : "portal user"
  Lead ||--o{ CrmNote : notes
  Lead ||--o{ Interaction : log
  Lead ||--o{ FollowUp : tasks
  Lead ||--o{ CrmAttachment : files
  Client ||--o{ CrmNote : notes
  Client ||--o{ Interaction : log
  Client ||--o{ FollowUp : tasks
  Client ||--o{ CrmAttachment : files

  User ||--o{ Post : author
  Category ||--o{ Post : groups
  Post }o--o{ Tag : tagged
  Post ||--o{ Comment : has
  Comment ||--o{ Comment : "reply (1 level)"
  Comment ||--o{ CommentReport : reports
  User ||--o{ SavedPost : saves
  Post ||--o{ SavedPost : saved

  Subscriber }o--o{ Interest : interests
  Subscriber }o--o| User : "member link"
  Campaign }o--o| EmailTemplate : uses
  Campaign }o--o{ Interest : targets
  Campaign ||--o{ CampaignRecipient : sends
  Subscriber ||--o{ CampaignRecipient : receives

  PageView }o--|| DailyStat : "aggregated (unused)"
```

ملاحظات:

- **سجلات وحيدة** (`SingletonModel`, `pk=1`): `SiteSettings`، `SEOSettings`، `PushKeys`.
- `PageSection` و`ResumeEntry` ونحوها محتوى مستقل بلا علاقات مهمة.
- `Redirect` نموذج قائم بلا استعمال (L2-027).
- `ProjectRequest.reference` و`ContactMessage.reference` فريدان كلٌّ في جدوله، والتفرّد **بين** الجدولين يُفحص في التطبيق فقط (L2-023).
- القيود على مستوى قاعدة البيانات:
  - `CrmNote` و`Interaction` و`FollowUp` يجب أن تُربط بـLead أو Client.
  - `ClientReply` يُربط بهدف واحد بالضبط.
  - التفرّد في `CampaignRecipient(campaign, subscriber)` و`SavedPost(user, post)`.

---

## 3. التدفقات الرئيسية

### 3.1 رسم صفحة عامة + إبطال ISR

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant C as Caddy
  participant N as Next.js (:3000)
  participant D as Django (127.0.0.1:8000)
  participant Q as worker (django-q)
  participant P as Postgres

  B->>C: GET https://stingdev.pro/ar/services/x
  C->>N: proxy :3202→:3000
  N->>N: middleware: strip trailing slash (308), next-intl locale
  alt ISR cache fresh (revalidate 300–3600s, tag "services")
    N-->>B: cached HTML
  else stale / missing
    N->>D: apiGet /api/v1/services/x/?lang=ar (server-side, 5 retries w/ backoff)
    D->>P: SELECT published & published_at<=now
    D-->>N: 200 JSON (Cache-Control public 300s)
    N-->>B: HTML (stored in ISR cache)
  end

  Note over B,D: لاحقًا: موظف يعدّل خدمة من اللوحة
  B->>C: PATCH /api/v1/services/x/ (cookie JWT + X-CSRFToken)
  C->>N: proxy
  N->>D: rewrite /api → Django
  D->>P: UPDATE + AuditLog
  D->>P: async_task(revalidate_model) [ORM queue]
  D-->>B: 200
  Q->>P: poll queue
  Q->>N: POST /api/revalidate {tags:["services",…]} X-Revalidate-Secret
  N->>N: revalidateTag(...) → next request regenerates
```

**ملاحظات على هذا التدفق:**

- `Post` ليس في `MODEL_TAGS`، وفعل publish لا يُبطل الصفحات، فتعديلات المدونة تنتظر انتهاء مهلة الصفحة، أي 300 ثانية (L2-019).
- المقالات المجدولة تُبطَل من مهمتها الخاصة.
- إن لم يجد `worker` السر الصحيح يفشل الإبطال بصمت (L2-012).

### 3.2 طلب مشروع ← عميل محتمل ← متابعة

```mermaid
sequenceDiagram
  autonumber
  participant V as Visitor browser
  participant N as Next.js
  participant D as Django
  participant P as Postgres
  participant Q as worker
  participant M as SMTP
  participant W as Web Push

  V->>N: step 1 of request form
  N->>D: POST /api/v1/project-requests/draft/
  D->>P: INSERT ProjectRequest(status=draft, session_key)
  D-->>V: {id}
  V->>N: final submit (submission_id from browser)
  N->>D: POST /api/v1/project-requests/ {draft_id, submission_id,…}
  D->>D: validate (desc ≥10, email|phone, honeypot, published service), AnonWrite 20/h
  alt submission_id already used
    D-->>V: 200 same record (idempotent)
  else
    D->>P: UPDATE draft→new (same session) or INSERT; reference (5 digits) + tracking_token
    D->>P: post_save signal: create_lead_from_request (dedupe by email, open leads)
    D->>P: Notification(project_request) broadcast
    D-->>W: push to CRM staff (thread after commit)
    D->>P: async_task(send_request_confirmation)
    D-->>V: 201 {reference, tracking_token}
    Q->>M: confirmation email with /<lang>/track/<token>
  end

  Note over V,D: المتابعة العامة
  V->>N: /ar/track (reference + email)
  N->>D: POST /api/v1/track/lookup/ (TrackLookup 10/10m)
  D->>P: candidates by narrowest key, filter by second key, exclude drafts
  D-->>V: list of items (status, first name, replies) or uniform 404
  V->>N: /ar/track/<token>
  N->>D: GET /api/v1/track/<token>/ (no-store)

  Note over D,M: الفريق يرد من اللوحة
  D->>P: ClientReply + AuditLog (+ message→replied)
  D->>P: async_task(send_reply_notification)
  Q->>M: reply email with tracking link
```

### 3.3 الدخول بالكوكيز (JWT)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant N as Next.js (rewrite)
  participant D as Django
  participant P as Postgres
  participant L as LocMemCache (per worker)

  B->>N: POST /api/v1/auth/login/ {email,password}
  N->>D: forward (X-Forwarded-Host kept)
  D->>L: LoginThrottle ip:email 5/15m
  D->>P: LoginAttempt.is_locked? (10 failures/15m)
  alt locked
    D-->>B: 429 account_locked
  else
    D->>D: authenticate()
    alt bad credentials
      D->>P: LoginAttempt(fail) + AuditLog(login_failed)
      D-->>B: 401 generic message
    else ok
      D->>P: clear failures, last_login_ip, AuditLog(login)
      D-->>B: 200 user + Set-Cookie access_token (15m, HttpOnly) + refresh_token (7d, path=/api/v1/auth/) + csrftoken
    end
  end

  Note over B,D: طلب لاحق غير آمن
  B->>D: PATCH … Cookie access_token + X-CSRFToken
  D->>D: CookieJWTAuthentication: verify JWT, enforce CSRF
  alt access expired
    D-->>B: 401
    B->>D: POST /auth/refresh/ (cookie + X-CSRFToken)
    D->>P: blacklist old refresh, issue rotated pair
    D-->>B: new cookies
    B->>D: retry original request once
  end
```

الموبايل يرسل `X-Client: mobile` فيتلقى الرموز في الجسم ويستخدم `Authorization: Bearer` (بلا CSRF).

### 3.4 خط النشر

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Developer
  participant GH as GitHub (main)
  participant A as Actions image.yml
  participant R as GHCR
  participant S as VPS (ssh forced command)
  participant DC as docker compose
  participant H as https://stingdev.pro

  Dev->>GH: merge PR to main
  GH->>A: on push main
  A->>A: docker buildx build (no test job)
  A->>R: push :latest and :sha-<sha>
  alt vars.VPS_DEPLOY == 'true'
    A->>S: ssh ubuntu@vps … (key restricted to stingdev-deploy)
    S->>S: validate sha regex
    S->>R: docker compose pull app worker (IMAGE_TAG=sha-<sha>)
    S->>DC: up -d app worker
    DC->>DC: app start.sh: migrate → seed_content → gunicorn → next
    S->>S: wait for health (healthcheck = Django only)
    S->>S: pin IMAGE_TAG in .env, image prune
    A->>H: curl /api/v1/health/
  end
  Note over A,H: uptime.yml كل 15 دقيقة: URLs + صلاحية الشهادة ≥14 يومًا
```

**ملاحظات على خط النشر:**

- لا خطوة اختبارات قبل البناء أو النشر (L2-002).
- الترحيلات تُطبَّق عند إقلاع الحاوية الجديدة على قاعدة الإنتاج مباشرة.
- الرجوع إلى إصدار سابق يدوي: تغيير `IMAGE_TAG` في `.env`، ولا يُرجع الترحيلات.

---

## 4. تصميم الـAPI

| الجانب | الوضع الحالي |
|---|---|
| **الإصدار** | بادئة ثابتة `/api/v1/` (`config/urls.py:15-28`)، بلا تفاوض على الإصدار. المخطط OpenAPI في `/api/schema/` وواجهة Swagger في `/api/schema/swagger-ui/`، **عامّان** (L2-029). الصحة في `/api/v1/health/`. |
| **المصادقة** | `CookieJWTAuthentication`: كوكي `access_token` (HttpOnly، و`Secure` في الإنتاج) أو `Authorization: Bearer`. التجديد بكوكي محصورة في `/api/v1/auth/` مع تدوير وقائمة سوداء. CSRF مفروض على الطلبات غير الآمنة المصادَقة بالكوكي. الكوكي التالفة = مجهول. (`apps/accounts/authentication.py`، `apps/accounts/cookies.py`) |
| **التفويض** | الافتراضي `IsAuthenticated`. `AllowAny` للنقاط العامة. `PublicReadWriteProtected` لقراءة المحتوى العامة وكتابته المحمية بصلاحيات النموذج. `HasDashboardPermission` للوحة (صلاحيات Django عبر مجموعات الأدوار). `IsSuperAdmin` للمستخدمين والتدقيق والنسخ. `IsCrmStaff` لـCRM. |
| **الترقيم** | `StandardPagination` (`page`/`page_size`، افتراضي 12، أقصى 100) يرجع `count` و`total_pages` و`current_page` و`page_size` و`next` و`previous` و`results`. `LargePagination` (50/200) للقوائم الإدارية. Kanban غير مرقّم (50 لكل عمود). |
| **الترشيح والبحث** | django-filter و`?search=` على `search_text` المطبَّع عربيًا، و`?ordering=`. |
| **اللغة** | `?lang=ar|en` ثم `Accept-Language`، والاستجابة تحمل `Content-Language`. العرض الإداري ثنائي اللغة عبر `?full=true`. |
| **صيغة الخطأ** | موحدة `{ "detail": str, "code": str, "errors": {field: [..]} }`. أكواد ثابتة: `validation_error`، `not_authenticated`، `permission_denied`، `not_found`، `throttled` (+`Retry-After`)، `server_error` (`apps/core/exceptions.py`). |
| **حدود المعدّل** | login 5/15m (IP+بريد)، register 3/h، password_forgot 3/h، resend_verification 1/10m، anon_write 20/h، track_lookup 10/10m. التخزين في LocMemCache لكل عملية (L2-006). |
| **التخزين المؤقت HTTP** | القراءة العامة للمجهول `public, max-age=300, s-w-r=300`، والإداري والمتابعة `private, no-store`. |
| **idempotency** | `submission_id` لطلبات المشاريع فقط. |
| **التوقيت والملفات** | ISO-8601 بتوقيت الموقع. الملفات عبر `multipart/form-data`، والنسخ الاحتياطية برفع مقسّم. |

---

## 5. سلوك الفشل

| الحالة | السلوك الحالي | المرجع |
|---|---|---|
| قاعدة البيانات متوقفة | `/api/v1/health/` يرد 503 `degraded`. Next يعيد المحاولة 5 مرات بتباطؤ، ثم `apiGetSafe` يرجع بيانات فارغة (صفحة فارغة لا خطأ)، و`apiGetStrict` يرمي. صفحات ISR المخزنة تُقدَّم كما هي. | `apps/core/views.py:39-63`، `frontend/src/lib/api/server.ts:101-151` |
| Django بطيء | `proxyTimeout` في Next 150 ثانية، و`--timeout 120` في gunicorn: العامل يُقتل قبل أن يستسلم الوكيل. | `frontend/next.config.mjs`، `start.sh:30` |
| `worker` متوقف | المهام تتراكم في جدول ORM، وتُنفّذ عند العودة (`retry` 360 ثانية، `max_attempts` 3). الرسائل تتأخر، ولا تُبطَل الصفحات، ولا تُنشر المقالات المجدولة. لا تنبيه على ذلك (healthcheck الحاوية لا يفحص الطابور). | `config/settings/base.py:306-318` |
| فشل SMTP | المهمة تفشل وتُعاد حتى 3 مرات. فشل الحملة يُسجَّل لكل مستلم، وإن لم تنجح أي رسالة تصبح `failed` مع إشعار `email_failed`. فشل البريد لا يُبطل الطلب الأصلي. | `apps/newsletter/tasks.py:171-252` |
| فشل Web Push | يُلتقط في الخيط، ولا يؤثر على الطلب. 404/410 يحذف الاشتراك. | `apps/notifications/push.py:72-122` |
| فشل الإبطال (Next غير متاح أو السر خاطئ) | يُسجَّل تحذير، والصفحة تتحدث بعد انتهاء مهلتها (300–3600 ثانية). | `apps/core/revalidate.py:19-43` |
| انقطاع إرسال حملة | الحملة `sending` بلا نشاط 10 دقائق تُستأنف من آخر مستلم `pending` بلا تكرار. | `apps/newsletter/services.py:282-299` |
| فشل الاستعادة | تحميل البيانات في معاملة واحدة، فلا يتغير شيء، وتبقى نسخة `pre-restore` للأمان. فشل الوسائط بعد نجاح البيانات لا يُرجع البيانات. | `apps/core/backup.py:499-539` |
| تسرب ذاكرة في العمّال | `--max-requests 300` يدوّر عمّال gunicorn، وحدود الذاكرة في compose تعيد تشغيل الحاوية. | `start.sh:31`، `compose.yml:50,64,79` |
| فشل النشر | السكربت ينتظر الصحة. إن فشلت لا يُثبَّت `IMAGE_TAG` الجديد، لكن الحاوية الجديدة تبقى تعمل (لا تراجع آلي)، والترحيلات طُبّقت. | `deploy/vps/stingdev-deploy` |
| حجب الإنترنت عن الخادم | التحقق الخارجي من `uptime.yml` كل 15 دقيقة (تنبيه GitHub عند الفشل). | `.github/workflows/uptime.yml` |

---

## 6. الإعدادات

### 6.1 تقسيم settings

| الملف | الدور |
|---|---|
| `config/settings/base.py` | كل الافتراضيات: التطبيقات، وDB (SQLite أو Postgres عبر `DB_ENGINE`)، وDRF، وSIMPLE_JWT، والكوكيز، والبريد، وQ_CLUSTER، والكاش LocMem، والتسجيل للـconsole. |
| `config/settings/dev.py` | `DEBUG`، وCORS متساهل، وبريد console، و`Q_SYNC` اختياري. |
| `config/settings/prod.py` | يتطلب `ALLOWED_HOSTS`، وكوكيز Secure، وHSTS سنة، و`SECURE_SSL_REDIRECT` (افتراضيًا False لأن Caddy يتولاه)، وSMTP، وWhiteNoise manifest، وسجل دوّار `logs/app.log`. **لا يتحقق من وجود `SECRET_KEY`** (L2-014). |
| `config/settings/test.py` | SQLite في الذاكرة، وMD5 hasher، وبريد locmem، وQ sync، و`PUSH_SYNC`. |

### 6.2 متغيرات البيئة

القيم في `.env` (جذر المستودع للتطوير، و`deploy/vps/.env` للإنتاج). القيم نفسها لم تُطبع.

| المجموعة | المتغيرات |
|---|---|
| Django الأساسية | `DJANGO_SETTINGS_MODULE`، `DEBUG`، `SECRET_KEY`، `ALLOWED_HOSTS`، `CSRF_TRUSTED_ORIGINS`، `SECURE_SSL_REDIRECT` |
| قاعدة البيانات | `DB_ENGINE`، `DB_NAME`، `DB_USER`، `DB_PASSWORD`، `DB_HOST`، `DB_PORT` |
| الرموز والكوكيز | `ACCESS_TOKEN_LIFETIME_MINUTES`، `REFRESH_TOKEN_LIFETIME_DAYS`، `COOKIE_DOMAIN`، `COOKIE_SECURE`، `COOKIE_SAMESITE` |
| البريد | `EMAIL_HOST`، `EMAIL_PORT`، `EMAIL_HOST_USER`، `EMAIL_HOST_PASSWORD`، `EMAIL_USE_TLS`/`SSL`، `DEFAULT_FROM_EMAIL`، `EMAIL_VERIFICATION_HOURS`، `PASSWORD_RESET_HOURS`، `NEWSLETTER_CONFIRM_HOURS` |
| الواجهة والإبطال | `FRONTEND_URL`، `REVALIDATE_SECRET`، `NEXT_PUBLIC_SITE_URL`، `NEXT_PUBLIC_API_URL`، `INTERNAL_API_URL`، `BACKEND_ORIGIN`، `NEXT_BUILD_OFFLINE` |
| الوسائط والنسخ | `MAX_UPLOAD_SIZE_MB`، `MEDIA_PROCESS_INLINE`، `BACKUP_DIR`، `BACKUP_MAX_SIZE_MB` |
| التشغيل | `GUNICORN_WORKERS`، `GUNICORN_THREADS`، `NODE_HEAP_MB`، `PORT`، `API_PORT`، `WEB_PORT`، `Q_WORKERS`، `Q_SYNC` |
| النشر | `APP_PORT` (compose، افتراضي 3200، وCaddy يتوقع 3202)، `IMAGE_TAG` |
| غير معرّف رغم قراءته | `PUSH_CONTACT` يُقرأ بـ`getattr` ولا يُعرّف في settings، فيبقى دائمًا `mailto:admin@stingdev.pro` (`apps/notifications/push.py:55`) |

`frontend/next.config.mjs` يحمّل مفاتيح محددة فقط من `.env` الجذري.

---

## 7. المهام الخلفية

### 7.1 django-q2

- **الإعداد:** وسيط ORM على Postgres. `workers` = `Q_WORKERS` (الإنتاج 1)، `recycle` 500، `timeout` 300s، `retry` 360s، `queue_limit` 50، `save_limit` 250، `max_attempts` 3 (`config/settings/base.py:306-318`).
- **الجداول الدورية** تُسجَّل بـ`seed_groups._schedule_tasks` (get_or_create بالاسم):

| المهمة | النوع | الوظيفة |
|---|---|---|
| `cleanup_expired_tokens` | D | حذف الرموز المنتهية |
| `remind_due_follow_ups` | H | تذكير بالمتابعات خلال 24 ساعة |
| `mark_missed_follow_ups` | D | `pending` الفائتة → `missed` |
| `publish_scheduled_posts` | I (5 دقائق) | نشر المقالات المجدولة وإبطال الصفحات |
| `aggregate_daily_stats` | D | تجميع أمس في `DailyStat` |
| `prune_old_page_views` | D | حذف المشاهدات الأقدم من 90 يومًا |
| `process_scheduled_campaigns` | I (5 دقائق) | بدء الحملات المستحقة واستئناف المنقطعة |
| `purge_stale_pending_subscribers` | D | حذف المعلّقين الأقدم من 7 أيام |

- **مهام عند الحدث (`async_task`):**
  - رسائل الحسابات: التحقق، والاستعادة، والتغيير، والترحيب.
  - CRM: تأكيدات الطلبات والرسائل، والردود على العملاء.
  - النشرة: رسائل التأكيد، و`send_campaign`.
  - `revalidate_model`، و`process_media_image` إن كانت المعالجة الفورية معطّلة.
- **خارج django-q:**
  - Web Push يُرسل في خيط داخل عملية gunicorn.
  - معالجة الصور تجري فوريًا داخل طلب الرفع افتراضيًا.
  - النسخ والاستعادة من اللوحة تجري متزامنة داخل الطلب.

### 7.2 `process_queue`

أمر إدارة مخصص لبيئة لا تسمح بعملية دائمة (Render cron كل 5 دقائق، `render.yaml`): ينفّذ الجداول المستحقة يدويًا، ثم يشغّل cluster مؤقتًا يفرّغ الطابور بحد 240 ثانية (`apps/core/management/commands/process_queue.py:31-57`). **غير مستخدم في VPS** لأن `worker` يشغّل `qcluster` دائمًا. بقي إرثًا من Render مع `backend/start.sh`.

---

## 8. التسجيل والمراقبة

- **Django:** `console` بمستوى INFO في كل البيئات. الإنتاج يضيف `RotatingFileHandler` إلى `backend/logs/app.log` (10MB × 5) **داخل الحاوية دون volume**، فيضيع مع كل نشر (`config/settings/prod.py`). سجلات الحاويات تُقرأ بـ`docker compose logs`، ولا تجميع ولا تنبيه.
- **gunicorn وNext:** stdout/stderr للحاوية.
- **سجل التدقيق (`AuditLog`):**
  - يحفظ في قاعدة البيانات: الدخول بنجاحه وفشله، والخروج، والإنشاء والتعديل والحذف مع فرق الحقول، والنشر، والتصدير، والنسخ والاستعادة، وتغيير الأدوار.
  - الـIP من أول قيمة في `X-Forwarded-For`، وهي قابلة للتزوير من العميل إن لم ينظفها Caddy (`apps/core/audit.py:11-17`).
  - لا تقليم لهذا السجل.
- **المراقبة الخارجية:** `uptime.yml` كل 15 دقيقة يفحص الصفحات وصلاحية الشهادة (14 يومًا على الأقل)، وCI يفحص الصحة بعد النشر.
- **ما لا يُراقَب:** لا مقاييس (metrics)، ولا تتبع أخطاء (Sentry أو مثله)، ولا مراقبة لطابور django-q أو لنجاح النسخ الاحتياطي.

---

## 9. النسخ الاحتياطي

| الآلية | ما تشمله | الجدولة والاحتفاظ | المكان |
|---|---|---|---|
| **السكربت الليلي** `deploy/vps/backup.sh` + `stingdev-backup.timer` | `pg_dump -Fc` كامل للقاعدة، و`tar` لمجلد `media` | يوميًا 02:30 UTC، يحذف الأقدم من 14 يومًا (`KEEP_DAYS`)، والملفات بصلاحيات `UMask 0077` | `/srv/backups/stingdev` على **الخادم نفسه** (L2-011) |
| **نسخ اللوحة** (`apps/core/backup.py`) | ZIP: manifest + dumpdata للتطبيقات (بلا contenttypes/permissions/django_q/sessions) + الوسائط | يدوي من اللوحة للمدير العام، والاستعادة بكلمة المرور وعبارة التأكيد، ونسخة `pre-restore` آلية | `/app/backend/backups` → `/srv/backups/stingdev/panel` |

**ملاحظات:**

- الاستعادة من اللوحة تتوافق مع ترحيلات الموقع الحالية أو الأقدم منها فقط.
- نسخ اللوحة لا تحمل جدول django-q (`Schedule`)، فاستعادتها على تثبيت جديد بلا `seed_groups` تترك الموقع بلا مهام دورية (L2-001).
- لا يوجد اختبار استعادة دوري للنسخة الليلية، ولا تشفير خارج صلاحيات الملفات.

---

## 10. نقاط الضعف (L2)

| ID | الملاحظة | الموضع | لماذا يهم | الخطورة |
|---|---|---|---|---|
| L2-001 | **`start.sh` الجذري لا يشغّل `seed_groups`**، ولا يوجد ترحيل يزرع المجموعات أو الجداول. الإنتاج يعتمد على بيانات موروثة من Render (`backend/start.sh` كان يشغّله). `git log -S` يؤكد أنه لم يكن في `start.sh` قط. تعليق `backup.py:18` يدّعي العكس. | `start.sh:16-21`، `backend/start.sh`، `apps/core/backup.py:18`، `apps/core/management/commands/seed_groups.py:13-22` | تثبيت جديد أو استعادة على قاعدة فارغة ينتج مجموعات أدوار بلا صلاحيات (المدراء غير المطلقين يفقدون اللوحة) **وبلا أي مهمة دورية**: لا نشر مجدول، ولا حملات مجدولة، ولا تذكير متابعات، ولا تنظيف. والصلاحيات الجديدة في `ROLE_PERMISSIONS` لا تصل للإنتاج أبدًا بلا تشغيل يدوي. | **High** |
| L2-002 | **لا بوابة اختبارات قبل النشر الآلي.** `.github/workflows/` فيه `image.yml` (بناء ونشر) و`uptime.yml` فقط. 21 ملف اختبار backend وملف frontend لا تُشغَّل في CI. | `.github/workflows/image.yml` | أي دمج إلى `main` يُبنى ويُنشر إلى الإنتاج مع ترحيلاته مباشرة، والانكسار يُكتشف من المستخدمين. | **High** |
| L2-003 | **مرفقات CRM عامة وبلا تحقق.** `CrmAttachment` و`RequestAttachment` تحت `/media/crm/%Y/%m/<اسم الملف الأصلي>`، وDjango يقدّم كل `/media/` بلا مصادقة في الإنتاج، ولا `validate_upload` (لا قيود امتداد أو حجم أو توقيع). | `apps/crm/models.py:239,467`، `apps/crm/views.py:542-552`، `config/urls.py:80-86` | ملفات عملاء سرية (عقود، عروض أسعار) قابلة للتخمين بالاسم والشهر. رفع `.html` أو `.svg` يعطي XSS مخزّن على نفس أصل اللوحة (الكوكيز HttpOnly، لكن CSRF token مقروء وطلبات باسم المدير ممكنة). | **High** |
| L2-004 | **Editor يتجاوز `publish_post`** بضبط `status=scheduled` مع `published_at` ماضٍ، فتنشره المهمة خلال 5 دقائق. المسلسل يمنع `published` فقط. | `apps/blog/serializers.py:127-138`، `apps/blog/tasks.py:20-23` | يكسر فصل المهام «يكتب ولا ينشر» الذي هو سبب وجود دور Editor. والاختبار `test_editor_cannot_publish_via_serializer` يعطي ثقة زائفة. | Medium |
| L2-005 | **الصلاحيات لا تميّز طريقة HTTP في اللوحة.** `HasDashboardPermission` يطلب القائمة نفسها لكل الطرق، و`IsCrmStaff` يطلب `crm.view_lead` فقط للكتابة والحذف أيضًا. النشرة: `view_subscriber`/`view_emailtemplate`/`view_campaign` تفتح التعديل والحذف. القاموس `CRM_PERMISSIONS` ميت. | `apps/core/permissions.py:32-54`، `apps/crm/permissions.py:3-26`، `apps/newsletter/views.py:306,418,437` | كامن اليوم لأن كل دور يملك صلاحيات تطبيقه كاملة. أي دور «قارئ فقط» مستقبلي (مثلًا مساعد CRM بـ`view_*`) سيحصل على حذف Leads والمشتركين بصمت. | Medium |
| L2-006 | **حدود المعدّل ومكافحة السبام في `LocMemCache` لكل عملية.** 3 عمّال gunicorn لكل منهم عدّاد مستقل، ويُصفَّر عند تدوير العامل كل 300 طلب. | `config/settings/base.py:322-327`، `start.sh:31`، `apps/comments/antispam.py:51-69`، `apps/core/throttling.py` | حد الدخول الفعلي حتى 3 أضعاف المعلن، ويُصفَّر دوريًا. نفس الشيء لحدود التسجيل والاستعادة والمتابعة والتعليقات. القفل في DB (10/15m) يبقى خط الدفاع الحقيقي للدخول فقط. | Medium |
| L2-007 | **الإشعارات العامة مشتركة الحالة والحذف.** `recipient=NULL` يظهر لكل مستخدمي اللوحة بمن فيهم Editor (الذي يرى أسماء مرسلي الطلبات والرسائل)، و`is_read` حقل واحد للجميع، وأي مستخدم لوحة يحذفه للجميع. | `apps/notifications/models.py:104-114`، `apps/notifications/views.py:23-58` | موظف يقرأ أو يحذف إشعار طلب جديد فيختفي عن فريق CRM. وتسرّب بيانات عملاء لدور لا يُفترض أن يراها (الملخص يخفي CRM عن Editor لكن الجرس لا يخفيه). | Medium |
| L2-008 | **`purge_stale_pending` يحذف بـ`created_at`.** مشترك قديم ألغى ثم أعاد الاشتراك يصبح `pending` بسجل عمره أكثر من 7 أيام، فيُحذف في الليلة نفسها قبل أن يؤكد (الرابط صالح 48 ساعة). | `apps/newsletter/services.py:190-195` | فقدان صامت لمشتركين راغبين، ورابط تأكيد يفشل. الاختبار `test_stale_pending_are_purged` لا يغطي إعادة التفعيل. الحل: المقارنة بـ`confirm_sent_at`. | Medium |
| L2-009 | **أرقام التحليلات تُقرأ من بيانات مقلّمة.** `PageView` يُحذف بعد 90 يومًا، لكن مقارنة المدى 90 بالفترة السابقة تقرأ أيامًا 91–180 المحذوفة فتكون ≈0 (نمو وهمي). `PublicStatsView.total_views` يُعرض كإجمالي وهو آخر 90 يومًا فقط. و`DailyStat` يُكتب ولا يُقرأ، وأعلى 20 مصدرًا فيه بلا ترتيب. | `apps/analytics/views.py:75-104,128-150`، `apps/analytics/tasks.py:40-61` | أرقام مضللة في اللوحة وعلى الموقع العام. | Low |
| L2-010 | **النسخ والاستعادة من اللوحة متزامنة داخل طلب gunicorn** (`--timeout 120`، خيط واحد لكل عامل). | `apps/core/backup_views.py:61-75,146-193`، `start.sh:30` | مع نمو الوسائط تتجاوز المدة 120 ثانية فيُقتل العامل في منتصف الاستعادة (البيانات محمية بالمعاملة، لكن الوسائط تُكتب جزئيًا ونسخة الأمان قد لا تكتمل). كما يُحجز عامل من ثلاثة. | Medium |
| L2-011 | **النسخ الاحتياطية على الخادم نفسه فقط.** | `deploy/vps/backup.sh:5-6`، `compose.yml:31` | فقدان الخادم أو القرص أو اختراقه يُفقد البيانات ونسخها معًا. لا نسخة خارجية ولا اختبار استعادة. | Medium |
| L2-012 | **حاوية `worker` لا تشغّل `start.sh`.** إن لم يكن `REVALIDATE_SECRET` في `.env` يولّد `app` سرًا عشوائيًا لنفسه، بينما يستخدم `worker` الافتراضي `"change-me"`، فكل إبطال من `AuditLogMixin` والمقالات المجدولة يُرفض 401 بصمت. | `start.sh:10-14`، `config/settings/base.py:24`، `apps/core/revalidate.py:75-86`، `compose.yml:63` | تعديلات اللوحة لا تظهر إلا بعد انتهاء مهلة ISR (حتى ساعة)، دون أي خطأ ظاهر. `deploy/vps/.env.example` يذكر المتغير، فالخطر في الإعداد لا في الكود، لكن التصميم هش. | Medium |
| L2-013 | **Django admin (`/admin/`) مكشوف للإنترنت عبر rewrite في Next، بلا قفل ولا حد معدّل** (القفل وLoginThrottle في `LoginView` الخاص بالـAPI فقط). | `frontend/next.config.mjs:90-91`، `config/urls.py` | مسار تخمين كلمات مرور بلا قيود لحسابات المدراء. | Medium |
| L2-014 | **`SECRET_KEY` غير مفروض في الإنتاج**، والافتراضي في `base.py` ثابت معروف. | `config/settings/base.py:19`، `config/settings/prod.py` | نسيانه في `.env` يجعل توقيع JWT وبصمة التحليلات بمفتاح علني، أي تزوير رموز دخول لأي مستخدم. يجب أن يرفض `prod.py` الإقلاع. | Medium |
| L2-015 | **تعقيم SVG بقائمة سوداء regex**، وملفات SVG تُقدَّم من نفس الأصل `/media/`. | `apps/media_library/validators.py:39-41,135-146` | قوائم الحظر تُتجاوز (ترميز الكيانات، `<use href>`، `<animate>`، `xlink:href="data:…"`). الرفع لأصحاب `manage_media` فقط، فالخطر من حساب مخترق أو ملف من طرف ثالث. | Medium |
| L2-016 | **لا آلة حالات مفروضة** لـ`Lead` و`ProjectRequest`: أي حالة إلى أي حالة، بما فيها إرجاع طلب مُرسل إلى `draft` (فيختفي من القوائم والمتابعة). | `apps/crm/serializers.py:178-206,376-383` | بيانات قمع وتقارير غير متسقة، وفقدان طلب من نظر الفريق بخطأ نقرة. | Low |
| L2-017 | **عدّادات CRM في الملخص تشمل المسودات** (طلبات 30 يومًا ونسبة التغير والسلسلة الأسبوعية)، بينما قوائم اللوحة والتحليلات تستبعدها. | `apps/core/dashboard.py:153-156,177` | أرقام متناقضة بين صفحتين، وتضخيم بزوار تركوا النموذج في الخطوة الأولى. | Low |
| L2-018 | **ثغرات صغيرة في التعليقات:** النص الفارغ مقبول، والتعليق على مقال غير منشور مقبول (بمعرّفه)، ونقطة البلاغ بلا أي حد معدّل، و`notify_reply_author` يُطلق مع كل حفظ لرد معتمد. | `apps/comments/serializers.py:56-77`، `apps/comments/views.py:113-130`، `apps/comments/signals.py:27-54` | إغراق المشرفين بالبلاغات وإشعارات مكررة للأعضاء. | Low |
| L2-019 | **تعديل المقالات لا يُبطل صفحات Next:** `Post` ليس في `MODEL_TAGS`، وفعل `publish` يحفظ دون إبطال. | `apps/core/revalidate.py:47-64`، `apps/blog/views.py:96-100` | مقال يُنشر يدويًا أو يُصحَّح يظهر بعد 5 دقائق لا فورًا، خلافًا لبقية المحتوى. | Low |
| L2-020 | **حقن الصيغ في تصدير CSV** (قيم تبدأ بـ`=`/`+`/`-`/`@` من نماذج عامة تُكتب كما هي). | `apps/crm/views.py:473-479` | فتح التصدير في Excel قد ينفّذ صيغًا من إدخال زائر. | Low |
| L2-021 | **Editor لا يملك `core.manage_media`** بينما المكتبة كلها تتطلبها، فلا يرفع صورة غلاف لمقاله. | `apps/accounts/roles.py:85-96`، `apps/media_library/views.py:24-28` | دور Editor ناقص وظيفيًا، يعتمد على Content Manager للصور. | Low |
| L2-022 | **Content Manager لا يحفظ إعدادات الموقع:** يرى قسم «الموقع» (`change_sitesettings`) لكن الحفظ يتطلب `core.manage_settings`، وهي للمدير العام وحده، والواجهة تخفي الصفحة بها. | `apps/core/views.py:113`، `apps/accounts/roles.py:55`، `frontend/src/lib/constants/dashboard-nav.ts:223` | تعارض بين الملخص والصلاحية الفعلية، وكل تعديل نصي في الإعدادات يحتاج المدير العام. قد يكون مقصودًا، لكنه غير موثق. | Low |
| L2-023 | **الرقم المرجعي «فريد» بفحص ثم إدراج**، والتفرّد بين جدولَي الطلبات والرسائل في التطبيق فقط. | `apps/crm/models.py:35-50` | تصادم نادر بين إرسالين متزامنين: IntegrityError (500) داخل الجدول نفسه، أو مرجع مكرر بين الجدولين يربك المتابعة. | Low |
| L2-024 | **المدير يعيد مشتركًا ملغيًا إلى `active` يدويًا** دون موافقة جديدة. | `apps/newsletter/serializers.py:89-97` | خرق مبدأ الموافقة (GDPR وقوانين مكافحة السبام). | Low |
| L2-025 | **كلمة المرور التي يضعها المدير لا تمر بـ`validate_password`.** | `apps/accounts/admin_api.py:45-56` | حسابات إدارية بكلمات ضعيفة. | Low |
| L2-026 | **مقارنة سر الإبطال في Next ليست ثابتة الزمن** (`!==`). | `frontend/src/app/api/revalidate/route.ts:15` | خطر نظري (timing attack) على مسار يفرّغ الكاش كله (`all:true`)، أي هجوم إنهاك. | Low |
| L2-027 | **نموذج `Redirect` ميت:** تعليقه يقول «يُنشأ آليًا عند تغيير slug»، ولا شيء ينشئه أو يقدّمه. | `apps/core/models/system.py:59-79` | تغيير slug منشور يكسر الروابط وSEO بصمت. | Low |
| L2-028 | **وثائق النشر والمعمارية قديمة** (Nginx وsystemd «بلا Docker»). | `docs/01-architecture.md`، `docs/09-deployment.md` | مشغّل جديد يتبع تعليمات خاطئة أثناء حادث. | Low |
| L2-029 | **لا ترويسة CSP، ومخطط OpenAPI وSwagger عامّان.** | `frontend/next.config.mjs:108-118`، `config/urls.py:66-71` | CSP كانت ستحدّ من أثر L2-003 وL2-015. والمخطط يكشف كل نقاط اللوحة للمستطلع. | Low |
| L2-030 | **بصمة الزائر تستخدم `date.today()`** (توقيت النظام UTC) بينما التجميع بتوقيت الموقع. | `apps/analytics/utils.py:70` | «الزوار الفريدون» ينقسمون عند منتصف ليل UTC لا منتصف ليل الموقع. | Low |
| L2-031 | **healthcheck الحاوية `app` يفحص Django فقط**، و`APP_PORT` الافتراضي في compose (3200) لا يطابق Caddy (3202). | `deploy/vps/compose.yml:49-56`، `deploy/vps/caddy/*.caddy:13` | Next معطّل والحاوية «سليمة»، فسكربت النشر يثبّت إصدارًا مكسورًا. والمنفذ يعتمد على تذكّر ضبط `APP_PORT` في `.env`. | Low |
| L2-032 | **إرسال الحملة مهمة واحدة طويلة** (دفعات 50 مع توقف ثانيتين) على عامل واحد، تتجاوز `timeout` 300 ثانية لقوائم بالمئات، فتُقتل وتُستأنف بعد 10 دقائق، وتحجز العامل الوحيد عن بقية المهام. | `apps/newsletter/tasks.py:171-252`، `config/settings/base.py:310`، `compose.yml` (`Q_WORKERS=1`) | تأخر رسائل التحقق والاستعادة أثناء الحملات، وإرسال متقطع. يعمل بفضل الاستئناف، لكن بالصدفة لا بالتصميم. | Low |
| L2-033 | **سجل الملفات في الإنتاج داخل الحاوية** (`logs/app.log` بلا volume)، و`AuditLog` بلا تقليم، و`X-Forwarded-For` يُؤخذ أوله. | `config/settings/prod.py`، `apps/core/audit.py:11-17` | السجلات تضيع مع كل نشر، وجدول التدقيق ينمو بلا حد، والـIP في التدقيق والقفل قابل للتزوير إن مرّر Caddy الترويسة كما هي. | Low |

**التوزيع:** High = 3، Medium = 11، Low = 19، والمجموع 33.
