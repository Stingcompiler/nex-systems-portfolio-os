import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ProductCard, ReadyOrCustom } from '@/components/content/products';
import { PageCta } from '@/components/content/page-cta';
import { ButtonLink } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { Breadcrumbs, JsonLd } from '@/components/ui/misc';
import { EmptyState } from '@/components/ui/states';
import { getProjects, getSeoSettings, getSiteSettings } from '@/lib/api/queries';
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
    getTranslations({ locale, namespace: 'products' }),
    getSiteSettings(locale as Locale),
    getSeoSettings(locale as Locale),
  ]);

  return buildMetadata({
    locale: locale as Locale,
    path: '/products',
    title: t('title'),
    description: t('description'),
    settings,
    seoSettings,
  });
}

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sector?: string }>;
}) {
  const { locale: rawLocale } = await params;
  const { sector } = await searchParams;
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const [t, tNav, tCommon, products] = await Promise.all([
    getTranslations('products'),
    getTranslations('nav'),
    getTranslations('common'),
    getProjects(locale, { is_product: true, page_size: 50 }, { strict: true }),
  ]);

  // المرشحات من القائمة الكاملة، والتصفية هنا: المنتجات قليلة فلا داعي لطلب ثانٍ
  const sectors = Array.from(
    new Map(
      products.results
        .filter((product) => product.sector !== 'general')
        .map((product) => [product.sector, product.sector_display]),
    ).entries(),
  );
  const shown = sector
    ? products.results.filter((product) => product.sector === sector)
    : products.results;

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: tNav('home'), path: '/' },
            { name: t('title'), path: '/products' },
          ],
          locale,
        )}
      />

      <Container className="py-12 sm:py-16">
        <Breadcrumbs
          items={[{ name: tNav('home'), href: '/' }, { name: t('title') }]}
          label={tNav('breadcrumbs')}
        />

        <header className="mb-8 max-w-prose">
          <h1 className="text-h1 font-semibold">{t('title')}</h1>
          <p className="mt-3 text-muted">{t('description')}</p>
        </header>

        {sectors.length > 1 ? (
          <nav aria-label={t('filterLabel')} className="mb-8">
            <ul className="flex flex-wrap gap-2">
              <li>
                <FilterChip href="/products" active={!sector}>
                  {tCommon('all')}
                </FilterChip>
              </li>
              {sectors.map(([value, label]) => (
                <li key={value}>
                  <FilterChip href={`/products?sector=${value}`} active={sector === value}>
                    {label}
                  </FilterChip>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        {shown.length ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((product, index) => (
              <li key={product.id}>
                <ProductCard product={product} priority={index < 3} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t('empty')}
            action={<ButtonLink href="/request-quote">{tNav('requestQuote')}</ButtonLink>}
          />
        )}

        <ReadyOrCustom />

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
      className={cn(
        'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-fast',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border text-muted hover:border-border-strong hover:text-foreground',
      )}
    >
      {children}
    </Link>
  );
}
