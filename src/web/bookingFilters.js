// Filtros de la vista de reservas de staff, leídos de la URL.
import { zonedTimeToUtc } from '../domain/availability.js';

const DAY = 24 * 60 * 60 * 1000;
export const PAGE_SIZE = 50;

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function nextDate(date) {
  return isoDate(new Date(`${date}T00:00:00Z`).getTime() + DAY);
}

/**
 * `timeZone` es la zona en la que staff lee las fechas: "desde" y "hasta" son días completos de esa zona
 * (no de UTC), para que una mentoría de las 00:30 de España no caiga en el día anterior.
 */
export function readBookingFilters(params = {}, now = new Date(), timeZone = 'UTC') {
  const nowMs = new Date(now).getTime();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.desde ?? '') ? params.desde : isoDate(nowMs - 30 * DAY);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.hasta ?? '') ? params.hasta : isoDate(nowMs + 14 * DAY);
  return {
    from,
    to,
    fromIso: new Date(zonedTimeToUtc(from, '00:00', timeZone)).toISOString(),
    toIso: new Date(zonedTimeToUtc(nextDate(to), '00:00', timeZone) - 1).toISOString(),
    mentorId: Number(params.mentor) || null,
    status: params.estado || '',
    student: params.alumno || '',
    page: Math.max(1, Math.floor(Number(params.pagina)) || 1),
  };
}

export function filtersToQuery(f, { page, sede } = {}) {
  const q = new URLSearchParams({ desde: f.from, hasta: f.to });
  if (f.mentorId) q.set('mentor', String(f.mentorId));
  if (f.status) q.set('estado', f.status);
  if (f.student) q.set('alumno', f.student);
  if (page && page > 1) q.set('pagina', String(page));
  if (sede) q.set('sede', String(sede));
  return q.toString();
}

/** Corta la lista en la página pedida. Devuelve { rows, page, pages, total }. */
export function paginate(rows, page, pageSize = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((current - 1) * pageSize, current * pageSize), page: current, pages, total: rows.length };
}
