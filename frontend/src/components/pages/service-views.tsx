import { ArrowRight, Check, MessageCircle } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { ProjectCard, ServiceCard, TechBadge } from '@/components/content/cards';
import { FaqList } from '@/components/content/faq-list';
import { PageCta } from '@/components/content/page-cta';
import { ButtonLink, ExternalButtonLink } from '@/components/ui/button';
import { CardGrid } from '@/components/ui/card-grid';
import { Container } from '@/components/ui/container';
import { Badge, Breadcrumbs, Card, Prose } from '@/components/ui/misc';
import { Section, SectionHeader } from '@/components/ui/section';
import { EmptyState } from '@/components/ui/states';
import { Link } from '@/lib/i18n/navigation';
import type { ServiceDetail, ServiceListItem, SiteSettings } from '@/lib/api/types';
import type { Locale } from '@/lib/i18n/routing';
import { formatPrice, whatsappLink } from '@/lib/utils/format';

export type ServiceKind = 'services' | 'solutions';

/** فهرس الخدمات أو الحلول — نفس العرض لنوعين من نفس النموذج. */
export async function ServiceListView({
  items,
  kind,
  title,
  description,
}: {
  items: ServiceListItem[];
  kind: ServiceKind;
  title: string;
  description: string;
}) {
  const tStates = await getTranslations('states');
  const tNav = await getTranslations('nav');

  return (
    <Container className="py-12 sm:py-16">
      <Breadcrumbs items={[{ name: tNav('home'), href: '/' }, { name: title }]} label={tNav('breadcrumbs')} />

      <header className="mb-8 max-w-prose">
        <h1 className="text-h1 font-semibold">{title}</h1>
        <p className="mt-3 text-muted">{description}</p>
      </header>

      {/* مساران لنفس الحاجة: خدمات تطويرية، أو حلول جاهزة لقطاع بعينه.
          «الحلول» خرجت من الترويسة فصار الوصول إليها من هنا */}
      <nav aria-label={tNav('services')} className="mb-10">
        <ul className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {(['services', 'solutions'] as const).map((path) => (
            <li key={path}>
              <Link
                href={`/${path}`}
                aria-current={kind === path ? 'page' : undefined}
                className={
                  kind === path
                    ? 'inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground'
                    : 'inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-muted hover:bg-surface-hover hover:text-foreground'
                }
              >
                {tNav(path)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {items.length ? (
        <CardGrid count={items.length}>
          {items.map((service) => (
            <ServiceCard key={service.id} service={service} basePath={`/${kind}`} heading="h2" />
          ))}
        </CardGrid>
      ) : (
        <EmptyState
          title={tStates('emptyServices')}
          body={tStates('emptyBody')}
          action={<ButtonLink href="/request-quote">{tNav('requestQuote')}</ButtonLink>}
        />
      )}

      {items.length ? <PageCta className="mt-16" /> : null}
    </Container>
  );
}

/** صفحة الخدمة أو الحل الواحد. */
export async function ServiceDetailView({
  service,
  kind,
  locale,
  settings,
}: {
  service: ServiceDetail;
  kind: ServiceKind;
  locale: Locale;
  settings: SiteSettings | null;
}) {
  const [t, tNav, tCommon] = await Promise.all([
    getTranslations('services'),
    getTranslations('nav'),
    getTranslations('common'),
  ]);

  const indexLabel = kind === 'services' ? tNav('services') : tNav('solutions');
  const price = formatPrice(service.price_from, service.price_currency, locale);
  const waLink = settings?.whatsapp
    ? whatsappLink(settings.whatsapp, settings.whatsapp_default_message)
    : '';

  return (
    <>
      <Container className="py-12 sm:py-16">
        <Breadcrumbs
          label={tNav('breadcrumbs')}
          items={[
            { name: tNav('home'), href: '/' },
            { name: indexLabel, href: `/${kind}` },
            { name: service.title },
          ]}
        />

        <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
          <div>
            {/* شارة «مميّزة» تحكم الترتيب فقط، و«عام» هو القطاع الافتراضي */}
            {service.sector !== 'general' ? (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Badge>{service.sector_display}</Badge>
              </div>
            ) : null}

            <h1 className="text-h1 font-semibold">{service.title}</h1>
            <p className="mt-4 max-w-prose text-body-lg text-muted">
              {service.short_description}
            </p>

            <div className="mt-8">
              <Prose text={service.description} />
            </div>
          </div>

          {/* لوحة الطلب البارزة — السعر أولًا ثم التفاصيل ثم دعوتان */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <Card className="glow-ring relative overflow-hidden">
              {price ? (
                <div className="mb-5">
                  <p className="text-sm text-muted">{t('priceFrom')}</p>
                  <p className="mt-1 text-h1 font-semibold leading-none">
                    <span className="num inline">{price}</span>
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {service.price_note || t('forWholeProject')}
                  </p>
                </div>
              ) : null}

              <dl className="space-y-3 border-t border-border pt-5 text-sm">
                {service.duration_estimate ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">{t('duration')}</dt>
                    <dd className="font-medium">{service.duration_estimate}</dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">{t('languages')}</dt>
                  <dd className="font-medium">{t('languagesValue')}</dd>
                </div>
                {service.sector !== 'general' ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">{tCommon('sector')}</dt>
                    <dd className="font-medium">{service.sector_display}</dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-6 flex flex-col gap-2">
                <ButtonLink
                  href={`/request-quote?service=${encodeURIComponent(service.slug)}${kind === 'solutions' ? '&kind=solutions' : ''}`}
                  size="lg"
                  className="w-full"
                >
                  {t('requestThis')}
                  <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
                </ButtonLink>
                {waLink ? (
                  <ExternalButtonLink href={waLink} variant="secondary" className="w-full">
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {t('whatsappCta')}
                  </ExternalButtonLink>
                ) : null}
              </div>

              <p className="mt-4 text-center text-sm text-muted">
                <Link
                  href="/contact"
                  className="-my-3 inline-flex min-h-11 items-center hover:text-foreground hover:underline"
                >
                  {t('notSureScope')}
                </Link>
              </p>
            </Card>

            {service.technologies.length ? (
              <div className="mt-6">
                <h2 className="mb-3 text-sm font-semibold">{tCommon('technologies')}</h2>
                <ul className="flex flex-wrap gap-2">
                  {service.technologies.map((technology) => (
                    <li key={technology.id}>
                      <TechBadge technology={technology} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>
        </div>
      </Container>

      {/* أسئلة القرار أولًا: هل هذه الخدمة لمشكلتي، وهل تناسبني؟ */}
      {service.problem || service.audience.length ? (
        <Section>
          <div className="grid gap-8 lg:grid-cols-2">
            {service.problem ? (
              <div>
                <h2 className="mb-4 text-h2 font-semibold">{t('problemTitle')}</h2>
                <Prose text={service.problem} />
              </div>
            ) : null}
            {service.audience.length ? (
              <div>
                <h2 className="mb-4 text-h2 font-semibold">{t('audienceTitle')}</h2>
                <CheckList items={service.audience} />
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {service.features.length ? (
        <Section tone="muted">
          <SectionHeader title={t('whatIncluded')} />
          <ul className="grid gap-4 sm:grid-cols-2">
            {service.features.map((feature, index) => (
              <li key={index}>
                <div className="flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-5 shadow-subtle">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                    <Check className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-semibold">{feature.title}</h3>
                    {feature.description ? (
                      <p className="mt-1 text-sm text-muted">{feature.description}</p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {/* ما تستلمه مقابل ما نحتاجه منك — الالتزامان جنبًا إلى جنب */}
      {service.deliverables.length || service.client_inputs.length ? (
        <Section>
          <div className="grid gap-10 lg:grid-cols-2">
            {service.deliverables.length ? (
              <div>
                <h2 className="mb-4 text-h2 font-semibold">{t('deliverables')}</h2>
                <CheckList items={service.deliverables} />
              </div>
            ) : null}
            {service.client_inputs.length ? (
              <div>
                <h2 className="mb-2 text-h2 font-semibold">{t('clientInputsTitle')}</h2>
                <p className="mb-4 text-muted">{t('clientInputsHelp')}</p>
                <CheckList items={service.client_inputs} tone="muted" />
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {service.pricing_approach ? (
        <Section>
          {/* إطار لا خلفية: القسم التالي (مشاريع منفّذة) على السطح الخافت */}
          <div className="max-w-3xl rounded-xl border border-border bg-surface p-6 shadow-subtle sm:p-8">
            <h2 className="mb-4 text-h2 font-semibold">{t('pricingApproachTitle')}</h2>
            <Prose text={service.pricing_approach} />
            <ButtonLink
              href={`/request-quote?service=${encodeURIComponent(service.slug)}${kind === 'solutions' ? '&kind=solutions' : ''}`}
              variant="secondary"
              className="mt-6"
            >
              {t('pricingApproachCta')}
            </ButtonLink>
          </div>
        </Section>
      ) : null}

      {service.related_projects.length ? (
        <Section tone="muted">
          <SectionHeader title={t('relatedProjects')} />
          <CardGrid count={service.related_projects.length}>
            {service.related_projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </CardGrid>
        </Section>
      ) : null}

      {service.faqs.length ? (
        <Section>
          <SectionHeader title={t('faq')} />
          <FaqList faqs={service.faqs} />
        </Section>
      ) : null}

      <Container className="py-16">
        <PageCta />
      </Container>
    </>
  );
}

function CheckList({ items, tone = 'success' }: { items: string[]; tone?: 'success' | 'muted' }) {
  return (
    <ul className="grid max-w-prose gap-3">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-3">
          <Check
            className={tone === 'success' ? 'mt-1 size-4 shrink-0 text-success' : 'mt-1 size-4 shrink-0 text-primary'}
            aria-hidden="true"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
