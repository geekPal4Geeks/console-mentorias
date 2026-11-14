// Recordatorios antes de la mentoría. Funciones puras: `now` llega como parámetro.
const HOUR = 60 * 60 * 1000;

export const DEFAULT_REMINDER_HOURS = 2;
export const MOCK_REMINDER_HOURS = 24;

/**
 * Horas de anticipación del recordatorio según el tipo de mentoría:
 * las mock interviews avisan el día antes (su límite para cancelar a tiempo es de 6 h); el resto, 2 h antes.
 */
export function reminderHoursFor(bookingType, { defaultHours = DEFAULT_REMINDER_HOURS, mockHours = MOCK_REMINDER_HOURS } = {}) {
  const slug = String(bookingType?.service_slug || '').toLowerCase();
  return slug.includes('mock') ? mockHours : defaultHours;
}

/**
 * ¿Toca mandar el recordatorio de esta reserva? Devuelve las horas de anticipación con las que sale, o null.
 * - Está abierta, todavía no empezó, falta `hoursBefore` o menos y no se mandó antes.
 * - Si se reservó ya dentro de esa ventana (una mock reservada para dentro de 10 h), se usa la ventana corta
 *   `fallbackHours`; si también se reservó dentro de esa, no se manda: acaba de recibir el aviso de reserva.
 */
export function reminderDueHours(booking, now, { hoursBefore = DEFAULT_REMINDER_HOURS, fallbackHours = DEFAULT_REMINDER_HOURS } = {}) {
  if (booking.status !== 'booked' && booking.status !== 'confirmed') return null;
  if (booking.reminder_sent_at) return null;
  const nowMs = new Date(now).getTime();
  const startMs = new Date(booking.starts_at).getTime();
  if (nowMs >= startMs) return null;
  const createdMs = booking.created_at ? new Date(booking.created_at).getTime() : -Infinity;
  for (const hours of [...new Set([hoursBefore, Math.min(hoursBefore, fallbackHours)])]) {
    const windowStart = startMs - hours * HOUR;
    if (createdMs >= windowStart) continue; // reservada ya dentro de esta ventana
    return nowMs >= windowStart ? hours : null;
  }
  return null;
}

export function isReminderDue(booking, now, options) {
  return reminderDueHours(booking, now, options) !== null;
}
