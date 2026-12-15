import { ArrowRight, Check, Mail } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import {
  CaseStudyCard,
  ProjectCard,
  ServiceCard,
  StatCard,
} from '@/components/content/cards';
import { FaqList } from '@/components/content/faq-list';
import { ProductFilter } from '@/components/content/product-filter';
import { ProductCard, ReadyOrCustom } from '@/components/content/products';
import { CoverImage, TechLogo } from '@/components/content/media';
import { CardGrid } from '@/components/ui/card-grid';
import { NewsletterForm } from '@/features/newsletter/newsletter-form';
import { ButtonLink, buttonClass } from '@/components/ui/button';
import { IntentLink } from '@/components/ui/intent-link';
import { Container } from '@/components/ui/container';
import { InView } from '@/components/ui/in-view';
import { WhatsAppIcon } from '@/components/ui/whatsapp-icon';
import { Card, Prose } from '@/components/ui/misc';
import { Section, SectionHeader, type SectionTone } from '@/components/ui/section';
import type {
  CaseStudyListItem,
  Faq,
  PageSection,
  PostListItem,
  ProcessStep,
  ProjectListItem,
  ServiceListItem,
  SiteSettings,
  Stat,
  Technology,
  Testimonial,
} from '@/lib/api/types';
import { sectorIcon } from '@/lib/constants/sector-icons';
import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils/cn';
import { formatDate, whatsappLink } from '@/lib/utils/format';

interface SectionProps {
  section: PageSection;
  locale: Locale;
  /** رقم القسم في ترتيب الصفحة — يُعرض في سطر الجذب. تحسبه الصفحة من الأقسام المعروضة فعلًا. */
  index?: number;
}

/** عنوان القسم من قاعدة البيانات مع ارتداد إلى ملف الترجمة. */
async function resolveTitle(section: PageSection) {
  const t = await getTranslations('sections');
  if (section.title) return section.title;
  try {
    return t(section.key);
  } catch {
    return '';
  }
}

export async function HeroSection({
  section,
  settings,
  preview,
}: SectionProps & {
  settings: SiteSettings | null;
  /** لقطة حقيقية من نظام سلّمناه — يراه الزائر قبل أن يقرأ أي وعد */
  preview?: ProjectListItem | null;
}) {
  const t = await getTranslations('home');

  // العنوان من اللوحة أولًا؛ النص الاحتياطي يمنع بطلًا فارغًا إن تعذّر جلب المحتوى
  const title = section.title || settings?.tagline || t('heroTitle');
  const subtitle = section.subtitle || (section.title ? '' : t('heroSubtitle'));

  const words = title.trim().split(/\s+/);
  const highlight = words.length > 1;
  const trust = Object.values(t.raw('trust') as Record<string, string>);
  const whatsapp = settings?.whatsapp
    ? whatsappLink(settings.whatsapp, settings.whatsapp_default_message)
    : '';

  /* اللقطة تحت النص لا بجواره: لقطة جانبية كانت جوالًا داكنًا ممدّدًا يبدو
     فارغًا. هنا لقطة شاشة عرضية كاملة (منتجنا أولًا) تُقرأ كمعاينة، والنص
     يبقى في المنتصف */
  return (
    <section className="hero-surface relative overflow-hidden border-b border-border">
      <Container className="relative py-14 sm:py-20">
        {/* الشاشة الواسعة: المحتوى في المنتصف — بلا لقطة بجواره كان نصفها الآخر فارغًا */}
        <div className="max-w-3xl lg:mx-auto lg:text-center">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1 text-sm font-medium text-primary backdrop-blur">
            <span className="inline-flex size-2 rounded-full bg-primary" aria-hidden="true" />
            {t('heroBadge')}
          </p>

          {/* كل كلمة تصعد من خلف قناع بالتتابع (مرة واحدة عند الدخول). الكلمة
              كاملة داخل قناعها فلا ينكسر وصل الحروف العربية، والهامش فوق/تحت
              القناع يحفظ الهمزات والنقاط من القص. النص في HTML من الخادم كما هو */}
          <h1 className="text-display font-bold [text-wrap:balance]">
            {words.map((word, index) => (
              <span key={index}>
                <span className="-my-[0.2em] inline-block overflow-hidden py-[0.2em] align-bottom">
                  <span
                    className={cn(
                      'inline-block motion-safe:animate-rise',
                      highlight && index === words.length - 1 && 'text-primary',
                    )}
                    style={{ animationDelay: `${index * 25}ms` }}
                  >
                    {word}
                  </span>
                </span>
                {index < words.length - 1 ? ' ' : null}
              </span>
            ))}
          </h1>

          {subtitle ? (
            <p
              className="mt-6 max-w-prose text-lead text-muted motion-safe:animate-fade-up lg:mx-auto"
              style={{ animationDelay: `${words.length * 25 + 50}ms` }}
            >
              {subtitle}
            </p>
          ) : null}

          <div
            className="mt-8 flex flex-wrap gap-3 motion-safe:animate-fade-up lg:justify-center"
            style={{ animationDelay: `${words.length * 25 + 83}ms` }}
          >
            <ButtonLink href="/request-quote" size="lg">
              {section.cta_label || t('ctaPrimary')}
              <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
            </ButtonLink>
            {whatsapp ? (
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-border-strong bg-surface px-6 font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                <WhatsAppIcon className="size-5 text-[#25D366]" />
                {t('ctaWhatsapp')}
              </a>
            ) : (
              <IntentLink href="/projects" className={buttonClass('secondary', 'lg')}>
                {t('ctaSecondary')}
              </IntentLink>
            )}
          </div>

          {/* شريط الثقة: ثلاثة التزامات بلا بطاقات — إيقاع مختلف عن بقية الأقسام */}
          <ul
            aria-label={t('trustLabel')}
            style={{ animationDelay: `${words.length * 25 + 116}ms` }}
            className="motion-safe:animate-fade-up mt-10 flex flex-col gap-3 border-t border-border pt-6 text-sm font-medium sm:flex-row sm:flex-wrap sm:gap-x-8 lg:justify-center"
          >
            {trust.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <Check className="size-6 shrink-0 text-primary" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>

          {/* بلا أرقام في البطل: «خدمات منشورة» و«حلول قطاعية» تعدّ محتوى الموقع
              لا تثبت خبرة (مراجعة 2026-11). يعود سطر أرقام حين تتوفر أرقام عمل
              حقيقية — عملاء، أنظمة قيد التشغيل — من «الإحصائيات» في اللوحة */}
        </div>

        {preview?.cover_image ? (
          <figure
            className="motion-safe:animate-fade-up mx-auto mt-12 max-w-5xl"
            style={{ animationDelay: `${words.length * 25 + 150}ms` }}
          >
            <IntentLink
              href={`/projects/${preview.slug}`}
              className="group/preview relative block overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
            >
              {/* شريط النافذة زجاجي فوق أعلى اللقطة: المنتج يمرّ تحت إطاره كنافذة
                  حقيقية. زخرفي بلا نص (aria-hidden)، طبقة واحدة ساكنة */}
              <div
                className="glass-strip absolute inset-x-0 top-0 z-10 flex items-center gap-1.5 border-b border-white/40 px-4 py-2.5 dark:border-white/5"
                aria-hidden="true"
              >
                <span className="size-2.5 rounded-full bg-border-strong" />
                <span className="size-2.5 rounded-full bg-border-strong" />
                <span className="size-2.5 rounded-full bg-border-strong" />
              </div>
              <CoverImage
                media={preview.cover_image}
                alt={preview.title}
                priority
                natural
                sizes="(max-width: 1024px) calc(100vw - 2rem), 1024px"
                className="rounded-none transition-transform duration-slow group-hover/preview:scale-[1.01]"
              />
            </IntentLink>
            <figcaption className="mt-3 text-center text-sm text-muted">
              {t('heroPreviewCaption', { title: preview.title })}
            </figcaption>
          </figure>
        ) : null}
      </Container>
    </section>
  );
}

/** رابط «عرض الكل» نصي صغير على سطر العنوان — كان زرًا يأخذ سطرًا وحده على الجوال. */
async function ViewAll({ href, label }: { href: string; label?: string }) {
  const t = await getTranslations('common');
  return (
    // رابط ثانوي: يُجلب عند القصد لا عند الظهور
    <IntentLink
      href={href}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
    >
      {label ?? t('viewAll')}
      <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
    </IntentLink>
  );
}

export async function IntroSection({
  section,
  settings,
}: SectionProps & { settings: SiteSettings | null }) {
  const bio = settings?.owner_bio;
  if (!bio) return null;

  const t = await getTranslations('common');
  const title = await resolveTitle(section);

  return (
    <Section tone="muted">
      <SectionHeader
        title={title}
        action={
          <ButtonLink href="/about" variant="secondary" size="sm">
            {t('readMore')}
          </ButtonLink>
        }
      />
      <Prose text={bio} />
    </Section>
  );
}

export async function StatsSection({
  section,
  stats,
  index,
}: SectionProps & { stats: Stat[] }) {
  if (!stats.length) return null;

  return (
    <Section>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </div>
    </Section>
  );
}

export async function ServicesSection({
  section,
  services,
  basePath,
  tone,
  index,
}: SectionProps & {
  services: ServiceListItem[];
  basePath: '/services' | '/solutions';
  tone?: SectionTone;
}) {
  if (!services.length) return null;

  const t = await getTranslations('common');
  const limit = section.config?.limit ?? 6;

  return (
    <Section tone={tone}>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href={basePath} />}
      />
      <CardGrid count={Math.min(services.length, limit)}>
        {services.slice(0, limit).map((service) => (
          <ServiceCard key={service.id} service={service} basePath={basePath} />
        ))}
      </CardGrid>
    </Section>
  );
}

/** «أنظمة جاهزة لقطاعك»: المنتجات بمرشح قطاعات، ثم «جاهز أم مخصّص؟». */
export async function ProductsSection({
  section,
  products,
  index,
}: SectionProps & { products: ProjectListItem[] }) {
  if (!products.length) return null;

  const [t, tCommon] = await Promise.all([
    getTranslations('products'),
    getTranslations('common'),
  ]);
  const sectors = Array.from(
    new Map(
      products
        .filter((product) => product.sector !== 'general')
        .map((product) => [product.sector, product.sector_display]),
    ),
    ([value, label]) => ({ value, label }),
  );

  return (
    <Section id="products">
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/products" />}
      />
      <ProductFilter
        sectors={sectors}
        allLabel={tCommon('all')}
        label={t('filterLabel')}
        cards={products.map((product) => ({
          key: product.id,
          sector: product.sector,
          // بلا priority: القسم تحت البطل (1400px وأكثر على الجوال)، و priority
          // يجعل الصور الثلاث تُحمَّل مسبقًا مع الصفحة (~234KB في الإنتاج) قبل أن
          // يصل إليها الزائر. صورة البطل وحدها ذات أولوية في الرئيسية
          node: <ProductCard product={product} />,
        }))}
      />
      <ReadyOrCustom />
    </Section>
  );
}

export async function ProjectsSection({
  section,
  projects,
  index,
}: SectionProps & { projects: ProjectListItem[] }) {
  if (!projects.length) return null;

  const t = await getTranslations('common');
  // مشروعان بارزان بلقطات واسعة يقنعان أكثر من ستة مصغّرة؛ اللوحة تغيّر العدد
  const limit = section.config?.limit ?? 2;

  return (
    <Section tone="dark">
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/projects" />}
      />
      <CardGrid count={Math.min(projects.length, limit)}>
        {projects.slice(0, limit).map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </CardGrid>
    </Section>
  );
}

export async function CaseStudiesSection({
  section,
  caseStudies,
  index,
}: SectionProps & { caseStudies: CaseStudyListItem[] }) {
  if (!caseStudies.length) return null;

  const t = await getTranslations('common');
  const limit = section.config?.limit ?? 3;

  return (
    <Section tone="muted">
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/case-studies" />}
      />
      <CardGrid count={Math.min(caseStudies.length, limit)}>
        {caseStudies.slice(0, limit).map((caseStudy) => (
          <CaseStudyCard key={caseStudy.id} caseStudy={caseStudy} />
        ))}
      </CardGrid>
    </Section>
  );
}

/**
 * طريقة العمل على الرئيسية: أربع خطوات بلغة العميل (ملف الترجمة)، لا مراحل
 * صفحة «طريقة العمل» بمصطلحاتها التقنية (ERD وUML) — العميل يشتري النتيجة.
 * من الفهم إلى الدعم بعد الإطلاق — ما يمر به العميل لا ما نفعله نحن.
 */
export async function ProcessSection({ section, index }: SectionProps & { steps?: ProcessStep[] }) {
  const t = await getTranslations('common');
  const tHome = await getTranslations('home');
  const steps = Object.values(
    tHome.raw('processSteps') as Record<string, { title: string; body: string }>,
  );

  return (
    <Section tone="muted">
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/process" label={t('details')} />}
      />
      {/* مسار متصل (Flowing paths): خط أعلى كل خطوة يمتلئ بالتتابع حين يصل
          الزائر إلى القسم — الخطوات تُقرأ رحلةً واحدة لا قائمة متفرقة */}
      <InView as="ol" className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, position) => (
          <li key={step.title} className="relative flex gap-4 pt-5">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-full bg-border">
              <span
                className="block h-full bg-primary ltr:origin-left rtl:origin-right motion-safe:scale-x-0 motion-safe:group-data-[shown=true]:animate-fill"
                style={{ animationDelay: `${position * 180}ms` }}
              />
            </span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-base font-semibold text-primary-foreground">
              {position + 1}
            </span>
            <div className="min-w-0">
              <h3 className="text-h3 font-semibold">{step.title}</h3>
              <p className="mt-1 text-base leading-relaxed text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </InView>
    </Section>
  );
}

/**
 * «اختر قطاعك»: الحلول بطاقات صغيرة (أيقونة + اسم) بعمودين على الجوال.
 * كانت ست بطاقات طويلة بعمود واحد، ثم ست خدمات تقنية مثلها — قرابة
 * شاشتين قبل أي دليل. الخدمات التقنية رابط نصي هنا وصفحتها كاملة.
 */
export async function SectorsSection({
  section,
  solutions,
  index,
}: SectionProps & { solutions: ServiceListItem[] }) {
  if (!solutions.length) return null;

  const tHome = await getTranslations('home');
  const limit = section.config?.limit ?? 6;

  return (
    <Section>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/solutions" label={tHome('sectorsCta')} />}
      />
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {solutions.slice(0, limit).map((solution) => {
          const Icon = sectorIcon(solution.slug, solution.sector);
          return (
            <li key={solution.id}>
              <Link
                href={`/solutions/${solution.slug}`}
                // الجوال: الأيقونة فوق الاسم — بجانبه كان «منصات إدارة الجامعات
                // والكليات» يلتف على أربعة أسطر في نصف عرض الشاشة
                className="group/sector flex h-full flex-col items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors duration-fast hover:border-primary/40 sm:flex-row sm:items-center sm:p-5"
              >
                {/* أيقونة القطاع بلا مربع مصبوغ: اسم القطاع يكفي، والأيقونة علامة مسح سريعة */}
                <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 font-heading text-sm font-semibold leading-snug group-hover/sector:text-primary sm:text-base">
                  {solution.title}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-muted">
        {/* رابط منفرد لا داخل جملة: مساحة لمس 44px، والهامش السالب يحفظ التباعد */}
        <Link
          href="/services"
          className="-my-3 inline-flex min-h-11 items-center font-medium text-primary hover:underline"
        >
          {tHome('servicesLink')}
        </Link>
      </p>
    </Section>
  );
}

export async function TechnologiesSection({
  section,
  technologies,
  index,
}: SectionProps & { technologies: Technology[] }) {
  if (!technologies.length) return null;

  const t = await getTranslations('common');

  return (
    <Section>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/technologies" />}
      />
      {/* شعارات أحادية اللون إن رُفعت من اللوحة، وإلا شارات نصية:
          التساقط عنصرًا بعنصر، فقائمة مختلطة تظل متسقة الارتفاع */}
      <ul className="flex flex-wrap items-center gap-x-10 gap-y-6">
        {technologies.map((technology) => (
          <li key={technology.id}>
            {technology.logo ? (
              <Link
                href="/technologies"
                title={technology.name}
                className="group/logo inline-flex min-h-11 items-center text-muted transition-colors duration-fast hover:text-primary"
              >
                <TechLogo media={technology.logo} name={technology.name} className="h-7 w-auto min-w-7 sm:h-8 sm:min-w-8" />
              </Link>
            ) : (
              /* أسماء التقنيات لاتينية ومعرّفات بطبيعتها: بخط المونو ومعزولة
                 اتجاهيًا — «C#» كان يُرسم «#C» داخل السياق العربي */
              <Link
                href="/technologies"
                className="num inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hover"
              >
                {technology.name}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export async function TestimonialsSection({
  section,
  testimonials,
  index,
}: SectionProps & { testimonials: Testimonial[] }) {
  if (!testimonials.length) return null;
  const [lead, ...rest] = testimonials;

  return (
    <Section tone="dark">
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
      />
      {/* اقتباسات مكتوبة لا بطاقات: الأول كبير والباقي أصغر بخط جانبي رفيع
          (خط الاقتباس استثناء وظيفي). رأي واحد يُعرض كبيرًا ولا يُترك في ثلث شبكة */}
      <div className={cn('grid gap-x-14 gap-y-10', rest.length && 'lg:grid-cols-[1.3fr_1fr]')}>
        <figure className="flex flex-col justify-center">
          <blockquote className="mb-6 text-h3 font-medium leading-relaxed">{lead.content}</blockquote>
          <Attribution testimonial={lead} />
        </figure>
        {rest.length ? (
          <div className="flex flex-col gap-8">
            {rest.map((testimonial) => (
              <figure key={testimonial.id} className="border-s border-border ps-6">
                <blockquote className="mb-4 text-body-lg leading-relaxed text-muted">
                  {testimonial.content}
                </blockquote>
                <Attribution testimonial={testimonial} />
              </figure>
            ))}
          </div>
        ) : null}
      </div>
    </Section>
  );
}

function Attribution({ testimonial }: { testimonial: Testimonial }) {
  const role = [testimonial.client_title, testimonial.company].filter(Boolean).join(' — ');
  return (
    <figcaption>
      <p className="font-heading text-base font-semibold">{testimonial.client_name}</p>
      {role ? <p className="text-label text-muted">{role}</p> : null}
    </figcaption>
  );
}

export async function PostsSection({
  section,
  posts,
  index,
  locale,
}: SectionProps & { posts: PostListItem[] }) {
  if (!posts.length) return null;

  const tBlog = await getTranslations('blog');
  const limit = section.config?.limit ?? 3;
  const [lead, ...rest] = posts.slice(0, limit);

  // «تحرير» لا شبكة بطاقات: مقال رئيسي بعنوان كبير وبجانبه الباقي كصفوف
  // بخط فاصل. الفصل بالتسلسل والحجم لا بصندوق لكل مقال، والتاريخ ومدة القراءة
  // نصًا في سطر واحد بلا أيقونات (docs/ui-profile.md)
  const meta = (post: PostListItem) =>
    [
      post.published_at ? formatDate(post.published_at, locale) : null,
      post.reading_time ? tBlog('readingTime', { minutes: post.reading_time }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Section>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
        action={<ViewAll href="/blog" />}
      />
      <div className={cn('grid gap-x-12 gap-y-8', rest.length && 'lg:grid-cols-[1.35fr_1fr]')}>
        <article className="group/lead relative flex flex-col justify-center py-2">
          {lead.category ? (
            <p className="mb-3 text-sm font-medium text-primary">{lead.category.name}</p>
          ) : null}
          <h3 className="mb-4 text-h2 font-semibold leading-snug">
            <Link
              href={`/blog/${lead.slug}`}
              className="after:absolute after:inset-0 hover:text-primary focus-visible:outline-none"
            >
              {lead.title}
            </Link>
          </h3>
          {lead.excerpt ? (
            <p className="mb-5 max-w-prose text-lg leading-relaxed text-muted">{lead.excerpt}</p>
          ) : null}
          <p className="text-sm text-muted">{meta(lead)}</p>
        </article>

        {rest.length ? (
          <ul className="flex flex-col border-t border-border">
            {rest.map((post) => (
              <li key={post.id} className="relative border-b border-border py-5">
                {post.category ? (
                  <p className="mb-1.5 text-xs font-medium text-primary">{post.category.name}</p>
                ) : null}
                <h3 className="mb-1.5 text-lg font-semibold leading-snug">
                  <Link
                    href={`/blog/${post.slug}`}
                    className="after:absolute after:inset-0 hover:text-primary focus-visible:outline-none"
                  >
                    {post.title}
                  </Link>
                </h3>
                <p className="text-sm text-muted">{meta(post)}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Section>
  );
}

export async function FaqSection({
  section,
  faqs,
  index,
}: SectionProps & { faqs: Faq[] }) {
  if (!faqs.length) return null;

  const limit = section.config?.limit ?? 6;

  return (
    <Section>
      <SectionHeader
        title={await resolveTitle(section)}
        subtitle={section.subtitle}
        index={index}
      />
      <FaqList faqs={faqs.slice(0, limit)} />
    </Section>
  );
}

export async function CtaSection({
  section,
  settings,
}: SectionProps & { settings: SiteSettings | null }) {
  const t = await getTranslations('home');
  const tContact = await getTranslations('contact');
  const title = await resolveTitle(section);

  return (
    <Section tone="muted">
      {/* لوحة دعوة بتدرّج العلامة العميق ونص أبيض كامل: الوهج الشعاعي
          وطبقة hero-surface كانا يفتّحان الخلفية تحت النص فينخفض التباين */}
      <div className="relative overflow-hidden rounded-2xl bg-brand p-8 text-center shadow-elevated sm:p-14">
        <h2 className="text-h2 font-semibold text-white">{title}</h2>
        {section.subtitle ? (
          <p className="mx-auto mt-3 max-w-prose text-white">{section.subtitle}</p>
        ) : null}

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink
            href="/request-quote"
            size="lg"
            className="bg-white text-brand-ink shadow-lg hover:bg-white/90"
          >
            {section.cta_label || t('ctaPrimary')}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </ButtonLink>
        </div>

        {settings?.whatsapp ? (
          <p className="mt-4 inline-flex items-center gap-2 text-sm text-white">
            <Check className="size-4" aria-hidden="true" />
            {tContact('preferWhatsapp')}
          </p>
        ) : null}
      </div>
    </Section>
  );
}

export async function NewsletterSection({ section }: SectionProps) {
  const t = await getTranslations('newsletter');
  const title = await resolveTitle(section);

  return (
    <Section id="newsletter">
      <div className="grid gap-8 rounded-2xl border border-border bg-surface p-8 sm:p-12 lg:grid-cols-[1fr_1.2fr] lg:items-center">
        <div className="max-w-prose">
          <Mail className="mb-3 size-6 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-h2 font-semibold">{title || t('title')}</h2>
          <p className="mt-3 text-muted">{section.subtitle || t('subtitle')}</p>
        </div>
        <NewsletterForm source="home" className="relative" />
      </div>
    </Section>
  );
}
