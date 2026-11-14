'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Guarda la zona horaria del navegador en una cookie para que el servidor muestre los horarios en ella.
export default function TimezoneSync() {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return;
    const current = document.cookie.split('; ').find((c) => c.startsWith('tz='))?.slice(3);
    if (decodeURIComponent(current || '') !== tz) {
      document.cookie = `tz=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
      router.refresh();
    }
  }, [router]);
  return null;
}
