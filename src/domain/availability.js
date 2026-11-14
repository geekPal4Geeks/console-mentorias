// Cálculo de horarios libres de un mentor. Funciones puras: `now` llega como parámetro.
// Las reglas se escriben en la hora local del mentor y se convierten a UTC con su zona horaria,
// así que el cambio de horario de verano se respeta solo.

const MINUTE = 60 * 1000;

function partsInZone(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Diferencia en ms entre la hora local de `timeZone` y UTC en el instante `ms`. */
function offsetMs(ms, timeZone) {
  const p = partsInZone(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Convierte una fecha y hora locales ('2026-10-26', '10:00') de `timeZone` a ms UTC. */
export function zonedTimeToUtc(date, time, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - offsetMs(guess, timeZone);
  return guess - offsetMs(first, timeZone);
}

/** Fecha local 'YYYY-MM-DD' de un instante en `timeZone`. */
export function localDate(ms, timeZone) {
  const p = partsInZone(ms, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
}

function overlapsAny(start, end, busy) {
  return busy.some((b) => start < b.end && end > b.start);
}

/**
 * Horarios libres entre `from` y `to`.
 *
 * - `rules`: [{ weekday: 0-6, startTime: 'HH:MM', endTime: 'HH:MM' }] en hora local del mentor.
 * - `busy`: [{ start, end }] ocupados (reservas existentes y bloques de Google Calendar), en ISO o ms.
 * - `minNoticeHours`: anticipación mínima para reservar.
 * - `bufferMinutes`: margen libre antes y después de cada mentoría (entre turnos y alrededor de lo ocupado).
 * - `maxPerDay`: máximo de reservas por día local; `bookedPerDay` dice cuántas hay ya: { 'YYYY-MM-DD': n }.
 * - `blockedDates`: fechas locales del mentor ('YYYY-MM-DD') en las que no atiende.
 */
export function computeAvailableSlots({
  rules,
  timeZone,
  durationMinutes,
  from,
  to,
  now,
  minNoticeHours = 0,
  busy = [],
  stepMinutes,
  bufferMinutes = 0,
  maxPerDay = null,
  bookedPerDay = {},
  blockedDates = [],
}) {
  const blocked = new Set(blockedDates);
  const buffer = bufferMinutes * MINUTE;
  const step = (stepMinutes ?? durationMinutes + bufferMinutes) * MINUTE;
  const duration = durationMinutes * MINUTE;
  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  const earliest = new Date(now).getTime() + minNoticeHours * 60 * MINUTE;
  // Lo ocupado se agranda con el margen, para dejar ese tiempo libre antes y después.
  const busyMs = busy.map((b) => ({ start: new Date(b.start).getTime() - buffer, end: new Date(b.end).getTime() + buffer }));

  const slots = [];
  const lastDate = localDate(toMs, timeZone);
  for (let date = localDate(fromMs, timeZone); date <= lastDate; date = addDays(date, 1)) {
    if (blocked.has(date)) continue;
    const daySlots = [];
    for (const rule of rules.filter((r) => r.weekday === weekdayOf(date))) {
      const ruleEnd = zonedTimeToUtc(date, rule.endTime, timeZone);
      for (let start = zonedTimeToUtc(date, rule.startTime, timeZone); start + duration <= ruleEnd; start += step) {
        const end = start + duration;
        if (start < fromMs || end > toMs || start < earliest) continue;
        if (overlapsAny(start, end, busyMs)) continue;
        daySlots.push({ start, end });
      }
    }
    // Si el día ya llegó al máximo de mentorías, no se ofrece ningún turno ese día.
    const remaining = maxPerDay === null || maxPerDay === undefined ? Infinity : maxPerDay - (bookedPerDay[date] ?? 0);
    if (remaining <= 0) continue;
    slots.push(...daySlots);
  }

  slots.sort((a, b) => a.start - b.start);
  return slots
    .filter((s, i) => i === 0 || s.start !== slots[i - 1].start)
    .map((s) => ({ startsAt: new Date(s.start).toISOString(), endsAt: new Date(s.end).toISOString() }));
}
