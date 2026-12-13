/**
 * بعد فشل التحقق: التركيز على أول حقل خاطئ وإظهار تسميته وحقله ورسالته
 * تحت الترويسة الثابتة (Design Reference §15.3 «تمرير إلى أول خطأ»).
 *
 * `scrollIntoView` وحده يضع الحقل تحت الترويسة اللاصقة أو يترك رسالته خارج
 * الشاشة، والتركيز الافتراضي يمرّر إلى الحقل لا إلى تسميته. هنا يُحسب
 * الموضع صراحة: أعلى المجموعة (`data-error-group`، أو `data-field`) يقع تحت
 * الترويسة بهامش، ولا تمرير إن كانت ظاهرة كلها.
 */

const GAP = 16;

/** ارتفاع ما يغطي أعلى الصفحة: ترويسة لاصقة أو ثابتة تلامس الحافة العليا. */
export function stickyTopOffset(doc: Document = document): number {
  let offset = 0;
  for (const element of Array.from(doc.querySelectorAll<HTMLElement>('header, [data-sticky-top]'))) {
    const position = getComputedStyle(element).position;
    if (position !== 'sticky' && position !== 'fixed') continue;
    const rect = element.getBoundingClientRect();
    if (rect.top <= 0 && rect.bottom > 0 && rect.height < window.innerHeight / 2) {
      offset = Math.max(offset, rect.bottom);
    }
  }
  return offset;
}

/**
 * كم يُمرَّر كي يظهر المستطيل تحت الترويسة؟ صفر إن كان ظاهرًا كله.
 * منفصلة عن DOM كي تُفحص وحدها.
 */
export function scrollDeltaToReveal(
  rect: { top: number; bottom: number },
  viewportHeight: number,
  topOffset: number,
  gap: number = GAP,
): number {
  const visibleTop = topOffset + gap;
  const fullyVisible = rect.top >= visibleTop && rect.bottom <= viewportHeight - gap;
  if (fullyVisible) return 0;
  // المحاذاة إلى الأعلى دائمًا: التسمية أول ما يُقرأ، ولوحة مفاتيح الهاتف
  // تغطي النصف السفلي بعد التركيز
  return Math.round(rect.top - visibleTop);
}

function scrollToReveal(target: HTMLElement) {
  const viewport = window.visualViewport?.height ?? window.innerHeight;
  const delta = scrollDeltaToReveal(target.getBoundingClientRect(), viewport, stickyTopOffset());
  if (!delta) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: delta, behavior: reduced ? 'auto' : 'smooth' });
}

/**
 * يركّز أول عنصر `aria-invalid` داخل الحاوية ويُظهره. بلا حقل خاطئ (خطأ
 * شبكة أو خادم) يُظهر إشعار النموذج `data-form-error` دون نقل التركيز.
 * يعيد العنصر الذي أُظهر، أو null.
 */
export function revealFirstInvalid(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  const control = root.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (control) {
    // التمرير هنا لا في focus: المتصفح يمرّر إلى الحقل ويترك تسميته فوق الشاشة
    control.focus({ preventScroll: true });
    const group =
      control.closest<HTMLElement>('[data-error-group]') ??
      control.closest<HTMLElement>('[data-field]') ??
      control;
    scrollToReveal(group);
    return control;
  }
  const notice = root.querySelector<HTMLElement>('[data-form-error]');
  if (notice) scrollToReveal(notice);
  return notice;
}
