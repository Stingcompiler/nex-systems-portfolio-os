import { getLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { SiteMark } from '@/components/layout/site-mark';
import { Container } from '@/components/ui/container';
import { getSiteSettings } from '@/lib/api/queries';
import { Link } from '@/lib/i18n/navigation';
import type { Locale } from '@/lib/i18n/routing';
import { SITE_NAME_FALLBACK } from '@/lib/constants/site';

export async function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const settings = await getSiteSettings((await getLocale()) as Locale);
  const siteName = settings?.site_name || SITE_NAME_FALLBACK;

  return (
    <div className="hero-surface">
      <Container className="grid min-h-[80vh] place-items-center py-16">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <Link
              href="/"
              className="mx-auto -mt-1 mb-3 inline-flex min-h-11 items-center gap-2 font-heading text-lg font-bold"
            >
              <SiteMark settings={settings} size={36} />
              {siteName}
            </Link>
            <h1 className="text-h2 font-semibold">{title}</h1>
            {subtitle ? <p className="mt-2 text-sm text-muted">{subtitle}</p> : null}
          </div>

          <div className="rounded-xl border border-border bg-surface/80 p-6 shadow-elevated backdrop-blur">
            {children}
          </div>

          {footer ? (
            <div className="mt-6 text-center text-sm text-muted">{footer}</div>
          ) : null}
        </div>
      </Container>
    </div>
  );
}
