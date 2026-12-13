/**
 * وجهة تبديل اللغة: المسار نفسه بمعاملاته ومقطعه كما هي.
 *
 * `search` و`hash` يُمرَّران نصًّا خامًا (كما في `window.location`) لا كائنًا:
 * تحويلهما إلى كائن يُسقط القيم المكرَّرة (`?tag=a&tag=b`) ويعيد ترميز ما
 * كتبه الزائر. المسار يصل بلا بادئة اللغة، والموجّه يضيف بادئة اللغة الهدف.
 */
export function localeSwitchHref(pathname: string, search = '', hash = ''): string {
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const query = search && search !== '?' ? (search.startsWith('?') ? search : `?${search}`) : '';
  const fragment = hash && hash !== '#' ? (hash.startsWith('#') ? hash : `#${hash}`) : '';
  return `${path}${query}${fragment}`;
}
