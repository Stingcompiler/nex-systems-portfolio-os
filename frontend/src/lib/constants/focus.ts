/**
 * تركيز الموقع: الأنظمة التعليمية أولًا، ثم التجارية (الصيدليات، المتاجر،
 * المنظمات). بقية القطاعات لا تُحذف: تنزل إلى «أنظمة أخرى» آخر الصفحة
 * وتغيب عن الرئيسية وقائمة القطاعات.
 *
 * مصدر واحد لترتيب المنتجات والحلول في كل الموقع.
 */

export type FocusGroup = 'education' | 'commerce' | 'other';

const SECTOR_RANK: Record<string, number> = {
  education: 0,
  pharmacy: 1,
  retail: 2,
  ngo: 3,
  logistics: 4,
  general: 5,
};

const OTHER_RANK = 100;

export function sectorRank(sector: string): number {
  return SECTOR_RANK[sector] ?? OTHER_RANK;
}

export function focusGroup(sector: string): FocusGroup {
  const rank = sectorRank(sector);
  if (rank === 0) return 'education';
  return rank < OTHER_RANK ? 'commerce' : 'other';
}

export function isFocusSector(sector: string): boolean {
  return sectorRank(sector) < OTHER_RANK;
}

/** ترتيب ثابت: القطاع أولًا، ويبقى ترتيب قاعدة البيانات داخل القطاع الواحد. */
export function byFocus<T extends { sector: string }>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => sectorRank(a.item.sector) - sectorRank(b.item.sector) || a.index - b.index)
    .map(({ item }) => item);
}

/** عناصر التركيز وحدها، مرتبة. */
export function focusOnly<T extends { sector: string }>(items: readonly T[]): T[] {
  return byFocus(items).filter((item) => isFocusSector(item.sector));
}
