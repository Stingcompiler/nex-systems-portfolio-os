import { useEffect, useState } from 'react';

/**
 * قيمة تتأخر عن مصدرها حتى يتوقف تغيّره: البحث في القوائم يرسل طلبًا
 * بعد أن يتوقف الكاتب لا مع كل حرف.
 */
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
