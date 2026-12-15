import { ArrowRight, Quote } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';

import { CoverImage } from '@/components/content/media';
import { Badge, Card, CoverChip } from '@/components/ui/misc';
import type {
  CaseStudyListItem,
  ProjectListItem,
  ServiceListItem,
  Stat,
  TechnologyRef,
  Testimonial,
} from '@/lib/api/types';
import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';
import { formatMonthYear, formatPrice } from '@/lib/utils/format';

/**
 * [بند 9] سهم واحد ثابت ينعكس بالـCSS عبر .flip-rtl —
 * لا تفريع على locale في مكوّنات العرض، ولا استيراد سهمين.
 * السهم «إلى الأمام»: يمين في الإنجليزية، ويسار بعد الانعكاس في العربية،
 * والإزاحة عند التحويم في اتجاه القراءة نفسه.
 */
function DirectionArrow() {
  return (
    <ArrowRight
      className="size-4 shrink-0 flip-rtl transition-transform duration-fast group-hover/card:translate-x-1 rtl:group-hover/card:-translate-x-1"
      aria-hidden="true"
    />
  );
}

export async function ServiceCard({
  service,
  basePath,
  heading: Heading = 'h3',
}: {
  service: ServiceListItem;
  basePath: '/services' | '/solutions';
  heading?: CardHeading;
}) {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations('common');
  const tServices = await getTranslations('services');
  const price = formatPrice(service.price_from, service.price_currency, locale);

  return (
    <Card interactive className="relative flex h-full flex-col">
      {/* «مميّزة» تحكم الترتيب فقط: أغلب الخدمات تحملها فلا تميّز شيئًا كشارة */}
      <Heading className="mb-3 text-h3 font-semibold">
        <Link
          href={`${basePath}/${service.slug}`}
          className="after:absolute after:inset-0 focus-visible:outline-none"
        >
          {service.title}
        </Link>
      </Heading>

      {/* 16px لا 14: وصف يُقرأ، لا حاشية — كانت ستّ بطاقات نص متكاثف */}
      <p className="mb-5 flex-1 text-base text-muted">{service.short_description}</p>

      <div className="flex flex-wrap items-center gap-2 text-label text-muted">
        {/* «عام» هو القطاع الافتراضي في الباكند — شارة بلا معلومة */}
        {service.sector !== 'general' ? <Badge>{service.sector_display}</Badge> : null}
        {price ? (
          <span>
            {tServices('priceFrom')}{' '}
            <span className="num inline text-foreground">{price}</span>
          </span>
        ) : null}
      </div>

      <span className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary">
        {t('readMore')}
        <DirectionArrow />
      </span>
    </Card>
  );
}

/** مستوى عنوان البطاقة: h2 حين تأتي البطاقات مباشرة تحت h1 الصفحة (صفحات
 *  القوائم)، وh3 (الافتراضي) حين تقع داخل قسم له h2 كالرئيسية. الشكل لا يتغيّر. */
export type CardHeading = 'h2' | 'h3';

export async function ProjectCard({
  project,
  priority = false,
  heading: Heading = 'h3',
}: {
  project: ProjectListItem;
  priority?: boolean;
  heading?: CardHeading;
}) {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations('projects');

  return (
    <Card interactive className="relative flex h-full flex-col overflow-hidden p-0">
      {/* بلا غلاف: بطاقة نصية مقصودة، لا مساحة لونية فارغة بحجم صورة
          توحي بأن المحتوى لم يكتمل */}
      {project.cover_image ? (
        <div className="relative">
          <div className="overflow-hidden border-b border-border">
            <CoverImage
              media={project.cover_image}
              alt={project.title}
              priority={priority}
              className="rounded-b-none rounded-t-xl transition-transform duration-slow group-hover/card:scale-[1.04]"
            />
          </div>
          {/* القطاع على الغلاف: يُرى مع الصورة عند تصفّح القائمة. خارج الحاوية
              المكبَّرة عند التحويم فلا يكبر معها */}
          {project.sector !== 'general' ? <CoverChip>{project.sector_display}</CoverChip> : null}
        </div>
      ) : null}

      <div className="flex flex-1 flex-col p-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {project.is_product ? (
            <Badge tone="primary">
              {t(project.offering === 'product' ? 'productBadge' : 'readyProductBadge')}
            </Badge>
          ) : null}
          {project.sector !== 'general' && !project.cover_image ? (
            <Badge>{project.sector_display}</Badge>
          ) : null}
          <Badge>{project.project_type_display}</Badge>
          {/* بديل قسم «دراسات الحالة» على الرئيسية الذي كان يكرّر المشروع نفسه */}
          {project.has_case_study ? <Badge tone="primary">{t('hasCaseStudy')}</Badge> : null}
        </div>

        <Heading className="mb-2 text-h3 font-semibold">
          <Link
            href={`/projects/${project.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {project.title}
          </Link>
        </Heading>

        {/* ثلاثة أسطر: في صف من أربع بطاقات كان الملخص الكامل سبعة أسطر (176px)
            فتضاعف ارتفاع البطاقة؛ النص كاملًا في صفحة المشروع. بلا flex-1: التمدد
            يرفع ارتفاع الفقرة فتظهر الأسطر المقصوصة، والتذييل يُدفع بـ mt-auto */}
        <p className="mb-5 line-clamp-3 text-base text-muted">{project.summary}</p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-label text-muted">
          <span>
            {project.client_name ||
              (project.offering === 'product' ? t('ownProduct') : t('anonymous'))}
          </span>
          {project.completed_at ? (
            <time dateTime={project.completed_at} className="num inline">
              {formatMonthYear(project.completed_at, locale)}
            </time>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export async function CaseStudyCard({
  caseStudy,
  heading: Heading = 'h3',
}: {
  caseStudy: CaseStudyListItem;
  heading?: CardHeading;
}) {
  const t = await getTranslations('common');

  return (
    <Card interactive className="relative flex h-full flex-col">
      <Badge className="mb-3 self-start">{caseStudy.project?.sector_display}</Badge>

      <Heading className="mb-2 text-h3 font-semibold">
        <Link
          href={`/case-studies/${caseStudy.slug}`}
          className="after:absolute after:inset-0 focus-visible:outline-none"
        >
          {caseStudy.title}
        </Link>
      </Heading>

      <p className="mb-5 flex-1 text-base text-muted">{caseStudy.overview}</p>

      <span className="inline-flex items-center gap-2 text-sm font-medium text-primary">
        {t('readMore')}
        <DirectionArrow />
      </span>
    </Card>
  );
}

export function TechBadge({ technology }: { technology: TechnologyRef }) {
  return (
    <span className="num inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted transition-colors duration-fast hover:border-primary/40 hover:text-primary">
      {technology.name}
    </span>
  );
}

export function StatCard({ stat }: { stat: Stat }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-6 text-center shadow-subtle transition-all duration-normal hover:-translate-y-1 hover:border-primary/30 hover:shadow-card">
      {/* الرقم بخط المونو وبلون صلب: التدرّج على الأرقام كان آخر أثر «قالب»،
          والمونو يجعل الأرقام تُقرأ كبيانات مقاسة لا كزخرفة */}
      <p className="num text-h1 font-medium text-primary">
        <span className="num inline">{stat.value}</span>
        {stat.suffix ? <span className="text-h3">{stat.suffix}</span> : null}
      </p>
      <p className="mt-2 text-label uppercase tracking-wide text-muted">{stat.label}</p>
    </div>
  );
}

/**
 * بلا نجوم تقييم: لم تأتِ من تقييم فعلي، وأربع نجوم تلفت النظر إلى الخامسة
 * الناقصة. النص يُعرض كاملًا — آراء العملاء تُختصر في المحتوى لا بقصّها هنا.
 */
export async function TestimonialCard({ testimonial }: { testimonial: Testimonial }) {
  return (
    <Card className="flex h-full flex-col">
      {/* علامة الاقتباس اتجاهية — تنعكس؛ التقييم بالنجوم لا ينعكس */}
      <Quote className="mb-4 size-7 text-primary/40 flip-rtl" aria-hidden="true" />
      {/* أقوى دليل اجتماعي في الصفحة كان أصغر نص فيها. الاقتباس يُقرأ
          كاقتباس (17px) ويُقتطع عند ثمانية أسطر — رسائل الشكر الكاملة
          تُعرض في صفحة الآراء لا في بطاقة */}
      <blockquote className="mb-6 text-body-lg leading-relaxed">
        {testimonial.content}
      </blockquote>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
        <div>
          <p className="font-heading text-base font-semibold">{testimonial.client_name}</p>
          <p className="text-label text-muted">
            {[testimonial.client_title, testimonial.company].filter(Boolean).join(' — ')}
          </p>
        </div>
      </div>
    </Card>
  );
}
