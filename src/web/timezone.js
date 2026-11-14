// Zona horaria del visitante: el navegador la guarda en una cookie (ver TimezoneSync).
import { cookies } from 'next/headers';

export const TZ_COOKIE = 'tz';

export function isValidTimezone(tz) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('es-ES', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Zona horaria del visitante o, si todavía no se conoce, la de la app. */
export async function viewerTimezone() {
  const store = await cookies();
  const tz = store.get(TZ_COOKIE)?.value;
  return isValidTimezone(tz) ? tz : (process.env.APP_TIMEZONE || 'Europe/Madrid');
}

/** Nombre legible de la zona: "America/Caracas" → "Caracas". */
export function timezoneLabel(tz) {
  return tz.split('/').pop().replaceAll('_', ' ');
}
