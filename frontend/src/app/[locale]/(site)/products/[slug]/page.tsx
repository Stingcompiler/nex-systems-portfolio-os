import { ArrowRight, Check, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { FaqList } from '@/components/content/faq-list';
import { CoverImage } from '@/components/content/media';
import { liveUrl, ProductOrigin } from '@/components/content/products';
import { ScreenTour } from '@/components/content/screen-tour';
import { ButtonLink, ExternalButtonLink } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { Badge, Breadcrumbs, Card, JsonLd } from '@/components/ui/misc';
import { Section, SectionHeader } from '@/components/ui/section';
import { WhatsAppIcon } from '@/components/ui/whatsapp-icon';
import { ContactForm } from '@/features/contact/contact-form';
import { findProject, loadProject, notFoundMetadata } from '@/lib/api/detail';
import { getProjects, getSeoSettings, getSiteSettings } from '@/lib/api/queries';
import { Link } from '@/lib/i18n/navigation';
import { locales, type Locale } from '@/lib/i18n/routing';
import { breadcrumbJsonLd } from '@/lib/seo/json-ld';
import { buildMetadata } from '@/lib/seo/metadata';
import { whatsappLink } from '@/lib/utils/format';

export async function generateStaticParams() {
  const products = await getProjects('ar', { is_product: true, page_size: 100 });
  return locales.flatMap((locale) =>
    products.results.map((product) => ({ locale, slug: product.slug })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const [product, settings, seoSettings] = await Promise.all([
    findProject(locale as Locale, slug),
    getSiteSettings(locale as Locale),
    getSeoSettings(locale as Locale),
  ]);

  if (!product || !product.is_product) return notFoundMetadata(locale);

  return buildMetadata({
    locale: locale as Locale,
    path: `/products/${slug}`,
    title: product.seo.title || product.title,
    description: product.seo.description || product.summary,
    image: product.seo.image?.url ?? product.cover_image?.url ?? null,
    settings,
    seoSettings,
  });
}

/**
 * صفحة منتج: لمن يبحث عن نظام لقطاعه لا عن قصة مشروع. كل قسم يختفي حين
 * لا محتوى له في اللوحة (رحلة العمل، الوحدات، الأسئلة، اللقطات)، فلا
 * يظهر عنوان فوق فراغ. مشروع العميل العادي لا صفحة منتج له: يُحوَّل إلى
 * صفحته في «أعمالنا».
 */
export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: rawLocale, slug } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const [product, settings, t, tNav, tCommon] = await Promise.all([
    loadProject(locale, slug),
    getSiteSettings(locale),
    getTranslations('products'),
    getTranslations('nav'),
    getTranslations('common'),
  ]);

  if (!product.is_product) permanentRedirect(`/${locale}/projects/${slug}`);

  const whatsapp = settings?.whatsapp
    ? whatsappLink(settings.whatsapp, t('demoSubject', { product: product.title }))
    : '';
  const live = liveUrl(product);
  const steps = product.product_steps ?? [];
  const features = product.product_features ?? [];
  const faqs = (product.product_faqs ?? []).map((faq, index) => ({
    id: index,
    question: faq.question,
    answer: faq.answer ?? '',
  }));

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: tNav('home'), path: '/' },
            { name: t('title'), path: '/products' },
            { name: product.title, path: `/products/${slug}` },
          ],
          locale,
        )}
      />

      {/* البطل: ماذا يفعل النظام، ولمن، وأقرب خطوة تالية */}
      <section className="border-b border-border bg-surface">
        <Container className="pb-0 pt-10 sm:pt-14">
          <Breadcrumbs
            label={tNav('breadcrumbs')}
            items={[
              { name: tNav('home'), href: '/' },
              { name: t('title'), href: '/products' },
              { name: product.title },
            ]}
          />
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-4 flex flex-wrap justify-center gap-2">
              {product.sector !== 'general' ? <Badge>{product.sector_display}</Badge> : null}
              <Badge tone="primary">
                <ProductOrigin product={product} />
              </Badge>
            </div>
            <h1 className="text-h1 font-bold text-balance">{product.title}</h1>
            <p className="mt-4 text-lead text-muted">{product.summary}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="#demo">{t('requestDemo')}</ButtonLink>
              {live ? (
                <ExternalButtonLink href={live} variant="secondary">
                  {t('visitLive')}
                  <ExternalLink className="size-4" aria-hidden="true" />
                  <span className="sr-only">({t('opensNewTab')})</span>
                </ExternalButtonLink>
              ) : null}
              {whatsapp ? (
                <ExternalButtonLink href={whatsapp} variant="secondary">
                  <WhatsAppIcon className="size-4 text-[#25D366]" />
                  {tNav('whatsapp')}
                </ExternalButtonLink>
              ) : null}
            </div>
          </div>
          {product.cover_image ? (
            <CoverImage
              media={product.cover_image}
              alt={product.title}
              natural
              priority
              sizes="(max-width: 1280px) 100vw, 1200px"
              className="mx-auto mt-12 max-w-5xl rounded-t-xl border border-b-0 border-border shadow-card"
            />
          ) : (
            <div className="pb-12" />
          )}
        </Container>
      </section>

      {steps.length ? (
        <Section>
          <SectionHeader title={t('journeyTitle')} />
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
            {steps.map((step, index) => (
              <li key={index} className="rounded-xl border border-border bg-surface p-4">
                <span className="num mb-2 block text-sm font-semibold text-primary">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <p className="font-heading font-semibold">{step.title}</p>
                {step.body ? <p className="mt-1 text-sm text-muted">{step.body}</p> : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {product.images.length ? (
        <Section tone="muted">
          <SectionHeader
            title={t('tourTitle')}
            subtitle={product.images.length > 1 ? t('tourSubtitle') : undefined}
          />
          <ScreenTour images={product.images} label={t('tourTabs')} fallbackTitle={product.title} />
        </Section>
      ) : null}

      {features.length ? (
        <Section>
          <SectionHeader title={t('featuresTitle')} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, index) => (
              <li key={index}>
                <Card className="h-full">
                  <h3 className="mb-2 font-heading text-lg font-semibold">{feature.title}</h3>
                  {feature.body ? (
                    <p className="whitespace-pre-line text-muted">{feature.body}</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section tone={features.length ? 'muted' : 'default'}>
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="mb-5 text-section-title font-bold">{t('includedTitle')}</h2>
            <ul className="space-y-3">
              {[t('included1'), t('included2'), t('included3')].map((item) => (
                <li
                  key={item}
                  className="flex gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
            <Card className="mt-4">
              <h3 className="font-heading font-semibold">{t('pricingTitle')}</h3>
              <p className="mt-1 text-muted">{t('pricingBody')}</p>
              <ButtonLink href="#demo" variant="secondary" size="sm" className="mt-4">
                {t('pricingCta')}
              </ButtonLink>
            </Card>
          </div>
          {faqs.length ? (
            <div>
              <h2 className="mb-5 text-section-title font-bold">{t('faqTitle')}</h2>
              <FaqList faqs={faqs} />
            </div>
          ) : null}
        </div>
      </Section>

      <Section id="demo" tone="dark" className="scroll-mt-20">
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="text-section-title font-bold">{t('demoTitle')}</h2>
            <p className="mt-3 text-lead text-muted">{t('demoBody')}</p>
            <Link
              href={`/projects/${product.slug}`}
              className="mt-6 inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline"
            >
              {t('technicalDetails')}
              <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
            </Link>
          </div>
          <ContactForm
            subject={t('demoSubject', { product: product.title })}
            help={t('demoHelp')}
            messageLabel={t('demoMessageLabel')}
            messagePlaceholder={t('demoMessagePlaceholder')}
            submitLabel={t('requestDemo')}
          />
        </div>
      </Section>

      {/* مسار الرجوع لمن جاء من «أعمالنا» */}
      <Container className="py-10 text-center">
        <Link
          href="/products"
          className="-my-3 inline-flex min-h-11 items-center font-medium text-primary hover:underline"
        >
          {tCommon('backTo', { page: t('title') })}
        </Link>
      </Container>
    </>
  );
}
