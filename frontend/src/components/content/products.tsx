import { ArrowRight, Check } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { CoverImage } from '@/components/content/media';
import { buttonClass } from '@/components/ui/button-styles';
import { Badge, Card } from '@/components/ui/misc';
import type { ProjectListItem } from '@/lib/api/types';
import { Link } from '@/lib/i18n/navigation';

/** سطر الملكية تحت المنتج: منتجنا، أو مشروع عميل نقدّمه منتجًا (باسمه إن أذن). */
export async function ProductOrigin({ product }: { product: ProjectListItem }) {
  const t = await getTranslations('products');
  if (product.offering === 'client_product') {
    return product.client_name
      ? t('builtForClient', { client: product.client_name })
      : t('builtForClientAnonymous');
  }
  return t('ownProduct');
}

/**
 * بطاقة منتج: الوجهة الأولى صفحة المنتج، والثانية طلب عرض تجريبي في
 * أسفلها مباشرة. لا رابط ممتد على البطاقة كلها — فيها زرّان.
 */
export async function ProductCard({
  product,
  priority = false,
}: {
  product: ProjectListItem;
  priority?: boolean;
}) {
  const t = await getTranslations('products');
  const href = `/products/${product.slug}`;

  return (
    <Card className="flex h-full flex-col overflow-hidden p-0">
      {product.cover_image ? (
        <Link href={href} tabIndex={-1} aria-hidden="true" className="block border-b border-border">
          <CoverImage
            media={product.cover_image}
            alt=""
            priority={priority}
            className="rounded-b-none rounded-t-xl"
          />
        </Link>
      ) : null}

      <div className="flex flex-1 flex-col p-6">
        {product.sector !== 'general' ? (
          <Badge className="mb-3 self-start">{product.sector_display}</Badge>
        ) : null}
        <h3 className="mb-1 text-h3 font-semibold">
          <Link href={href} className="hover:text-primary">
            {product.title}
          </Link>
        </h3>
        <p className="mb-3 text-label text-muted">
          <ProductOrigin product={product} />
        </p>
        <p className="mb-6 line-clamp-3 text-base text-muted">{product.summary}</p>

        <div className="mt-auto flex flex-wrap gap-2">
          <Link href={href} className={buttonClass('primary', 'sm')}>
            {t('viewProduct')}
            <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
          </Link>
          <Link href={`${href}#demo`} className={buttonClass('secondary', 'sm')}>
            {t('requestDemo')}
          </Link>
        </div>
      </div>
    </Card>
  );
}

/** «منتج جاهز أم نظام مخصّص؟» — يوجّه من لا يجد منتجًا لقطاعه إلى طلب مشروع. */
export async function ReadyOrCustom() {
  const t = await getTranslations('products');
  const columns = [
    {
      title: t('compareReadyTitle'),
      points: [t('compareReady1'), t('compareReady2'), t('compareReady3')],
      action: null,
    },
    {
      title: t('compareCustomTitle'),
      points: [t('compareCustom1'), t('compareCustom2'), t('compareCustom3')],
      action: (
        <Link href="/request-quote" className={buttonClass('secondary', 'sm', 'mt-5')}>
          {t('compareCustomCta')}
        </Link>
      ),
    },
  ];

  return (
    <div className="mt-14">
      <h3 className="mb-5 text-h3 font-semibold">{t('compareTitle')}</h3>
      <div className="grid gap-4 md:grid-cols-2">
        {columns.map((column) => (
          <Card key={column.title}>
            <h4 className="mb-3 font-heading font-semibold">{column.title}</h4>
            <ul className="space-y-2 text-muted">
              {column.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
            {column.action}
          </Card>
        ))}
      </div>
    </div>
  );
}
