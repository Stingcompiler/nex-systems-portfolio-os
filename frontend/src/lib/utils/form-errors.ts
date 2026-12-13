/**
 * الخطأ يبقى ظاهرًا حتى يُستوفى شرطه، ويختفي فور استيفائه (Design Reference
 * §15.3). عند تعديل حقل تُفحص أخطاؤه المعروضة فقط: لا يظهر خطأ جديد أثناء
 * الكتابة، ولا يُمسح خطأ حقل آخر.
 *
 * @param current الأخطاء المعروضة الآن
 * @param stillFailing ما يفشل بعد التعديل
 * @param related مفاتيح الأخطاء المرتبطة بالحقل المعدَّل
 */
export function dropResolvedErrors<K extends string>(
  current: Partial<Record<K, string>>,
  stillFailing: Partial<Record<K, string>>,
  related: readonly K[],
): Partial<Record<K, string>> {
  let next = current;
  for (const key of related) {
    if (key in current && !(key in stillFailing)) {
      if (next === current) next = { ...current };
      delete next[key];
    }
  }
  return next;
}

/** معرّفات الوصف مجتمعة لـ `aria-describedby`، أو undefined إن خلت. */
export function describedBy(...ids: (string | false | null | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}
