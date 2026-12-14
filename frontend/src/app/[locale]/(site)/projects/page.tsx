import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ProjectCard } from '@/components/content/cards';
import { PageCta } from '@/components/content/page-cta';
import { ButtonLink } from '@/components/ui/button';
import { CardGrid } from '@/components/ui/card-grid';
import { IndicatorTrack } from '@/components/ui/indicator-track';
import { Container } from '@/components/ui/container';
import { Breadcrumbs, JsonLd } from '@/components/ui/misc';
import { EmptyState } from '@/components/ui/states';
import { getCaseStudies, getProjects, getSeoSettings, getSiteSettings } from '@/lib/api/queries';
import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';
import { breadcrumbJsonLd } from '@/lib/seo/json-ld';
import { buildMetadata } from '@/lib/seo/metadata';
import { cn } from '@/lib/utils/cn';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [t, settings, seoSettings] = await Promise.all([
    getTranslations({ locale, namespace: 'projects' }),
    getSiteSettings(locale as Locale),
    getSeoSettings(locale as Locale),
  ]);

  return buildMetadata({
    locale: locale as Locale,
    path: '/projects',
    title: t('title'),
    description: t('description'),
    settings,
    seoSettings,
  });
}

export default async function ProjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sector?: string; project_type?: string; product?: string }>;
}) {
  const { locale: rawLocale } = await params;
  const filters = await searchParams;
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const productsOnly = filters.product === '1';
  const filtered = Boolean(filters.sector || filters.project_type || productsOnly);

  const [t, tNav, tStates, tCommon, projects, allProjects, caseStudies] = await Promise.all([
    getTranslations('projects'),
    getTranslations('nav'),
    getTranslations('states'),
    getTranslations('common'),
    getProjects(locale, {
      sector: filters.sector,
      project_type: filters.project_type,
      is_product: productsOnly || undefined,
      page_size: 50,
    }, { strict: true }),
    // خيارات الفلترة من القائمة الكاملة لا من النتائج المفلترة: وإلا
    // اختفت بقية القطاعات فور اختيار أحدها وعلق الزائر في قطاع واحد
    filtered ? getProjects(locale, { page_size: 50 }) : null,
    getCaseStudies(locale, { page_size: 1 }),
  ]);

  const hasProducts = (allProjects ?? projects).results.some((project) => project.is_product);
  const sectors = Array.from(
    new Map(
      (allProjects ?? projects).results.map((project) => [
        project.sector,
        project.sector_display,
      ]),
    ).entries(),
  );

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: tNav('home'), path: '/' },
            { name: t('title'), path: '/projects' },
          ],
          locale,
        )}
      />

      <Container className="py-12 sm:py-16">
        <Breadcrumbs items={[{ name: tNav('home'), href: '/' }, { name: t('title') }]} label={tNav('breadcrumbs')} />

        <header className="mb-8 max-w-prose">
          <h1 className="text-h1 font-semibold">{t('title')}</h1>
          <p className="mt-3 text-muted">{t('description')}</p>
          {/* رابط دراسات الحالة يظهر حين تُنشر واحدة على الأقل — لا وجهة فارغة */}
          {caseStudies.count > 0 ? (
            <Link
              href="/case-studies"
              className="mt-4 inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
            >
              {t('caseStudiesLink')}
              <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
            </Link>
          ) : null}
        </header>

        {/* المرشحات تظهر إن كان هناك ما يُفرز: أكثر من قطاع، أو منتجات لنا */}
        {sectors.length > 1 || hasProducts ? (
          <nav aria-label={tNav('projects')} className="mb-8">
            {/* خلفية المرشح النشط تنزلق إليه عند التبديل — يرى الزائر ما تغيّر */}
            <IndicatorTrack indicatorClassName="rounded-full bg-primary">
            <ul className="flex flex-wrap gap-2">
              <li>
                <FilterChip href="/projects" active={!filters.sector && !productsOnly}>
                  {tCommon('all')}
                </FilterChip>
              </li>
              {/* منتجاتنا قبل القطاعات: ما نملكه ونشغّله أقوى دليل بعد «الكل» */}
              {hasProducts ? (
                <li>
                  <FilterChip href="/projects?product=1" active={productsOnly}>
                    {t('ourProducts')}
                  </FilterChip>
                </li>
              ) : null}
              {sectors.map(([value, label]) => (
                <li key={value}>
                  <FilterChip
                    href={`/projects?sector=${value}`}
                    active={filters.sector === value}
                  >
                    {label}
                  </FilterChip>
                </li>
              ))}
            </ul>
            </IndicatorTrack>
          </nav>
        ) : null}

        {projects.results.length ? (
          <CardGrid count={projects.results.length}>
            {projects.results.map((project, index) => (
              <ProjectCard key={project.id} project={project} priority={index < 3} heading="h2" />
            ))}
          </CardGrid>
        ) : (
          <EmptyState
            title={
              filters.sector || filters.project_type || productsOnly
                ? tStates('emptySearch')
                : tStates('emptyProjects')
            }
            body={filtered ? undefined : tStates('emptyBody')}
            action={
              filtered ? (
                <ButtonLink href="/projects" variant="secondary">
                  {tCommon('resetFilters')}
                </ButtonLink>
              ) : (
                <ButtonLink href="/request-quote">{tNav('requestQuote')}</ButtonLink>
              )
            }
          />
        )}

        <PageCta className="mt-16" />
      </Container>
    </>
  );
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      data-active={active}
      className={cn(
        // خلفية النشط هي المؤشر المنزلق خلفه. قبل أن يُقاس المؤشر (HTML الخادم،
        // جافاسكربت متأخرة أو معطّلة) يحمل الخيار خلفيته، وإلا بقي نصه الأبيض
        // على خلفية الصفحة الفاتحة
        'relative z-10 inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-fast',
        active
          ? 'border-transparent bg-primary text-primary-foreground group-data-[indicator=ready]/indicator:bg-transparent'
          : 'border-border text-muted hover:border-border-strong hover:text-foreground',
      )}
    >
      {children}
    </Link>
  );
}
