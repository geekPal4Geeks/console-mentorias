// Reglas de reserva: horarios ofrecidos, validación de un turno pedido y cancelaciones.
// Funciones puras: `now` llega como parámetro.
import { computeAvailableSlots, localDate, zonedTimeToUtc } from './availability.js';
import { BOOKING_STATUS, OPEN_STATUSES, studentCancellationStatus } from './reconciliation.js';

const DAY = 24 * 60 * 60 * 1000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Turnos libres de un tipo de mentoría para los próximos `days` días.
 * `rules` son filas de `availability_rules` (start_time, end_time en 'HH:MM' o 'HH:MM:SS').
 * `openBookings` son todas las reservas abiertas del mentor (de cualquier tipo): bloquean su agenda.
 */
export function slotsForBookingType({ bookingType, rules, timeZone, openBookings, now, days = 14, busy = [], blockedDates = [] }) {
  const nowMs = new Date(now).getTime();

  // Reservas de este tipo por día (en la hora local del mentor), para el máximo por día.
  const bookedPerDay = {};
  for (const b of openBookings.filter((b) => b.booking_type_id === bookingType.id)) {
    const day = localDate(new Date(b.starts_at).getTime(), timeZone);
    bookedPerDay[day] = (bookedPerDay[day] ?? 0) + 1;
  }

  return computeAvailableSlots({
    blockedDates,
    bufferMinutes: bookingType.buffer_minutes ?? 0,
    maxPerDay: bookingType.max_per_day ?? null,
    bookedPerDay,
    rules: rules.map((r) => ({ weekday: r.weekday, startTime: String(r.start_time).slice(0, 5), endTime: String(r.end_time).slice(0, 5) })),
    timeZone,
    durationMinutes: bookingType.duration_minutes,
    from: new Date(nowMs).toISOString(),
    to: new Date(nowMs + days * DAY).toISOString(),
    now,
    minNoticeHours: rules[0]?.min_notice_hours ?? 12,
    busy: [
      ...openBookings.map((b) => ({ start: b.starts_at, end: b.ends_at })),
      ...busy,
    ],
  });
}

/** El turno pedido sigue libre si coincide exactamente con uno de los ofrecidos. */
export function findRequestedSlot(slots, startsAt) {
  const requested = new Date(startsAt).getTime();
  return slots.find((s) => new Date(s.startsAt).getTime() === requested) ?? null;
}

/** Un alumno puede cancelar sus reservas abiertas que todavía no empezaron. */
export function canStudentCancel(booking, now) {
  return OPEN_STATUSES.has(booking.status) && new Date(booking.starts_at).getTime() > new Date(now).getTime();
}

/**
 * Horas de anticipación para cancelar "a tiempo" en un tipo de mentoría.
 * Si el tipo no tiene un valor propio: 6 h para mock interviews y 1 h para el resto.
 */
export function lateCancellationHoursFor(bookingType) {
  if (bookingType?.late_cancellation_hours !== null && bookingType?.late_cancellation_hours !== undefined) {
    return bookingType.late_cancellation_hours;
  }
  const slug = String(bookingType?.service_slug || '').toLowerCase();
  return slug.includes('mock') ? 6 : 1;
}

/** Estado final de una cancelación del alumno: a tiempo o tarde, según la anticipación. */
export function studentCancellation(booking, now, minNoticeHours) {
  return studentCancellationStatus({ startsAt: booking.starts_at }, now, { minNoticeHours });
}

export { BOOKING_STATUS };

/**
 * Lee la disponibilidad que manda el formulario del mentor.
 * `fields` es un objeto plano: `start_<weekday>` y `end_<weekday>` con 'HH:MM' o vacío.
 * Para varios bloques en un mismo día (mañana y tarde), cada campo puede ser una lista de horas.
 * Devuelve { rules, errors }: un bloque por cada par inicio–fin, sin bloques que se pisen.
 */
export function parseWeeklyAvailability(fields, { minNoticeHours = 12 } = {}) {
  const rules = [];
  const errors = [];
  const list = (value) => (Array.isArray(value) ? value : [value]).map((v) => String(v ?? '').trim());
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const starts = list(fields[`start_${weekday}`]);
    const ends = list(fields[`end_${weekday}`]);
    const blocks = [];
    let failed = false;
    for (let i = 0; i < Math.max(starts.length, ends.length); i += 1) {
      const start = starts[i] ?? '';
      const end = ends[i] ?? '';
      if (!start && !end) continue;
      if (!TIME.test(start) || !TIME.test(end)) {
        errors.push({ weekday, message: 'Usa el formato HH:MM en inicio y fin.' });
        failed = true;
        break;
      }
      if (end <= start) {
        errors.push({ weekday, message: 'La hora de fin tiene que ser posterior a la de inicio.' });
        failed = true;
        break;
      }
      blocks.push({ start, end });
    }
    if (failed) continue;
    blocks.sort((a, b) => a.start.localeCompare(b.start));
    if (blocks.some((b, i) => i > 0 && b.start < blocks[i - 1].end)) {
      errors.push({ weekday, message: 'Los bloques de un mismo día no pueden pisarse.' });
      continue;
    }
    for (const b of blocks) rules.push({ weekday, start_time: b.start, end_time: b.end, min_notice_hours: minNoticeHours });
  }
  return { rules, errors };
}

const SHORT_DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Resumen corto de la disponibilidad semanal: "Lun 10:00–12:00 · Mié 15:00–18:00". */
export function scheduleSummary(rules) {
  const byDay = [...rules].sort((a, b) => WEEK_ORDER.indexOf(a.weekday) - WEEK_ORDER.indexOf(b.weekday)
    || String(a.start_time).localeCompare(String(b.start_time)));
  if (!byDay.length) return 'Sin horarios';
  return byDay
    .map((r) => `${SHORT_DAYS[r.weekday]} ${String(r.start_time).slice(0, 5)}–${String(r.end_time).slice(0, 5)}`)
    .join(' · ');
}

/** Link de reservas de un perfil de mentor. Es el que va en su booking_url de 4Geeks. */
export function bookingLink(appUrl, slug) {
  return `${String(appUrl).replace(/\/$/, '')}/reservar/${encodeURIComponent(String(slug).trim())}`;
}

/**
 * ¿La dirección de la app es local (localhost, 127.0.0.1, una red de la casa…)? Desde ahí no se deben
 * escribir enlaces en 4Geeks: los alumnos no podrían abrirlos.
 */
export function isLocalAppUrl(appUrl) {
  let host;
  try {
    host = new URL(String(appUrl)).hostname.toLowerCase();
  } catch {
    return true;
  }
  return host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '[::1]' || host === '::1'
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

/** Slug válido de 4Geeks: minúsculas, números y guiones. */
export function normalizeSlug(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Reservas abiertas que caen en una fecha local del mentor (para avisarle al bloquear ese día). */
export function bookingsOnLocalDate(bookings, date, timeZone) {
  return bookings.filter((b) => localDate(new Date(b.starts_at).getTime(), timeZone) === date);
}

/** Expande un rango de fechas 'YYYY-MM-DD' (incluye ambos extremos), con un máximo de días. */
export function dateRange(from, to, maxDays = 60) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from)) return [];
  const end = re.test(to || '') && to >= from ? to : from;
  const dates = [];
  for (let d = new Date(`${from}T00:00:00Z`); dates.length < maxDays; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > end) break;
    dates.push(iso);
  }
  return dates;
}

/** Hora 'HH:MM' válida. */
export function isTime(value) {
  return TIME.test(String(value ?? ''));
}

/**
 * Separa los bloqueos del mentor en días enteros y tramos de horas.
 * `blocks` son filas de `mentor_blocked_dates` (blocked_on, start_time, end_time en hora local del mentor).
 * Devuelve { blockedDates: ['YYYY-MM-DD'], busy: [{ start, end }] } para el cálculo de turnos.
 */
export function splitBlocks(blocks, timeZone) {
  const blockedDates = [];
  const busy = [];
  for (const b of blocks) {
    if (!b.start_time || !b.end_time) {
      blockedDates.push(b.blocked_on);
      continue;
    }
    busy.push({
      start: new Date(zonedTimeToUtc(b.blocked_on, String(b.start_time).slice(0, 5), timeZone)).toISOString(),
      end: new Date(zonedTimeToUtc(b.blocked_on, String(b.end_time).slice(0, 5), timeZone)).toISOString(),
    });
  }
  return { blockedDates, busy };
}

/** Reservas que caen dentro de alguno de los bloqueos (día entero o tramo de horas). */
export function bookingsInBlocks(bookings, blocks, timeZone) {
  const { blockedDates, busy } = splitBlocks(blocks, timeZone);
  const days = new Set(blockedDates);
  const ranges = busy.map((b) => ({ start: new Date(b.start).getTime(), end: new Date(b.end).getTime() }));
  return bookings.filter((b) => {
    const start = new Date(b.starts_at).getTime();
    const end = new Date(b.ends_at).getTime();
    return days.has(localDate(start, timeZone)) || ranges.some((r) => start < r.end && end > r.start);
  });
}

/**
 * Límite para cancelar "a tiempo": el instante a partir del cual la cancelación del alumno cuenta como tarde.
 * Devuelve { deadline: ISO, late: boolean } según `now`.
 */
export function cancellationDeadline(booking, now, bookingType) {
  const hours = lateCancellationHoursFor(bookingType);
  const deadlineMs = new Date(booking.starts_at).getTime() - hours * 60 * 60 * 1000;
  return { hours, deadline: new Date(deadlineMs).toISOString(), late: new Date(now).getTime() > deadlineMs };
}
