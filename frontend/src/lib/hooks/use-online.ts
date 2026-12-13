'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * هل الجهاز متصل؟ (Design Reference §8، بحدود D-0008: إشعار وتعطيل ما
 * يحتاج الخادم، بلا طابور ولا إعادة إرسال تلقائية.)
 *
 * على الخادم وعند أول رسم القيمة «متصل» فلا يختلف HTML عن المتصفح؛
 * `navigator.onLine` يُقرأ بعد الترطيب. القيمة تلميح من المتصفح: `true`
 * لا تضمن وصول الطلب، فمسار الخطأ عند الإرسال يبقى كما هو.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
