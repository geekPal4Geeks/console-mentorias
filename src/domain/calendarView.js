// Vista de calendario mensual para reservar (estilo Calendly). Funciones puras.
import { localDate } from './availability.js';

/** 'YYYY-MM' → { year, month } (month 1–12), o null si no es válido. */
export function parseMonth(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null;
}

export function monthKey({ year, month }) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function addMonths({ year, month }, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/**
 * Semanas del mes, de lunes a domingo. Cada celda es 'YYYY-MM-DD' o null (relleno fuera del mes).
 */
export function monthGrid({ year, month }) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // 0 = lunes
  const cells = Array(firstWeekday).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Agrupa los turnos por día en la zona horaria de quien mira: Map 'YYYY-MM-DD' → turnos. */
export function slotsByDay(slots, timeZone) {
  const byDay = new Map();
  for (const slot of slots) {
    const day = localDate(new Date(slot.startsAt).getTime(), timeZone);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(slot);
  }
  return byDay;
}

/** Día a mostrar: el pedido si tiene turnos; si no, el primero con turnos de ese mes. */
export function pickDay(byDay, month, requested) {
  if (requested && byDay.has(requested)) return requested;
  const prefix = monthKey(month);
  return [...byDay.keys()].sort().find((day) => day.startsWith(prefix)) ?? null;
}
