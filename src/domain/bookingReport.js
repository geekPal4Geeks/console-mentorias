// Reportes de reservas para staff: etiquetas, ausencias por alumno, tasas y CSV. Funciones puras.
import { localDate } from './availability.js';

export const STATUS_LABELS = Object.freeze({
  booked: 'Reservada',
  confirmed: 'Confirmada',
  rescheduled: 'Reprogramada',
  cancelled_by_student_on_time: 'Cancelada a tiempo',
  cancelled_by_student_late: 'Cancelada tarde',
  cancelled_by_mentor: 'Cancelada por el mentor',
  completed: 'Realizada',
  completed_late: 'Realizada con retraso',
  student_no_show: 'Ausencia del alumno',
  mentor_no_show: 'Ausencia del mentor',
  both_no_show: 'Nadie se presentó',
});

const DAY = 24 * 60 * 60 * 1000;

/** Totales por grupo de estado. */
export function summarizeBookings(bookings) {
  const totals = { total: 0, completed: 0, studentNoShow: 0, mentorNoShow: 0, lateCancel: 0, open: 0 };
  for (const b of bookings) {
    totals.total += 1;
    if (b.status === 'completed' || b.status === 'completed_late') totals.completed += 1;
    if (b.status === 'student_no_show' || b.status === 'both_no_show') totals.studentNoShow += 1;
    if (b.status === 'mentor_no_show' || b.status === 'both_no_show') totals.mentorNoShow += 1;
    if (b.status === 'cancelled_by_student_late') totals.lateCancel += 1;
    if (b.status === 'booked' || b.status === 'confirmed') totals.open += 1;
  }
  return totals;
}

/**
 * Alumnos con ausencias o cancelaciones tarde en los últimos `days` días, del que más falta al que menos.
 * "Ausencia" incluye cuando no se presentó nadie.
 */
export function absencesByStudent(bookings, now, days = 30) {
  const since = new Date(now).getTime() - days * DAY;
  const byStudent = new Map();
  for (const b of bookings) {
    if (new Date(b.starts_at).getTime() < since || new Date(b.starts_at).getTime() > new Date(now).getTime()) continue;
    const key = b.mentee_id;
    if (!byStudent.has(key)) {
      byStudent.set(key, { menteeId: key, name: b.mentee_name || b.mentee_email, email: b.mentee_email, noShows: 0, lateCancels: 0, completed: 0 });
    }
    const s = byStudent.get(key);
    if (b.status === 'student_no_show' || b.status === 'both_no_show') s.noShows += 1;
    if (b.status === 'cancelled_by_student_late') s.lateCancels += 1;
    if (b.status === 'completed' || b.status === 'completed_late') s.completed += 1;
  }
  return [...byStudent.values()]
    .filter((s) => s.noShows > 0 || s.lateCancels > 0)
    .sort((a, b) => b.noShows - a.noShows || b.lateCancels - a.lateCancels);
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV con encabezado. `columns` = [{ header, value: (row) => ... }]. */
export function toCsv(rows, columns) {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row))).join(','));
  return `${lines.join('\n')}\n`;
}

/** Estados finales que staff puede poner a mano al corregir una reserva. */
export const CORRECTABLE_STATUSES = Object.freeze([
  'completed', 'completed_late', 'student_no_show', 'mentor_no_show', 'both_no_show',
  'cancelled_by_student_on_time', 'cancelled_by_student_late', 'cancelled_by_mentor',
]);

const OUTCOMES = ['completed', 'completed_late', 'student_no_show', 'mentor_no_show', 'both_no_show'];

function emptyRates() {
  return { due: 0, completed: 0, studentNoShow: 0, mentorNoShow: 0, lateCancel: 0 };
}

function addToRates(r, status) {
  if (OUTCOMES.includes(status)) r.due += 1;
  if (status === 'completed' || status === 'completed_late') r.completed += 1;
  if (status === 'student_no_show' || status === 'both_no_show') r.studentNoShow += 1;
  if (status === 'mentor_no_show' || status === 'both_no_show') r.mentorNoShow += 1;
  if (status === 'cancelled_by_student_late') r.lateCancel += 1;
}

/** Porcentaje entero de `part` sobre `total` (0 si no hay total). */
export function rate(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

function withRates(r) {
  return { ...r, studentNoShowRate: rate(r.studentNoShow, r.due), mentorNoShowRate: rate(r.mentorNoShow, r.due) };
}

/**
 * Tasas de ausencia por mentor. La base (`due`) son las reservas que debían hacerse:
 * realizadas más ausencias; las canceladas y las abiertas no cuentan.
 * Ordenado por más ausencias del mentor y luego del alumno.
 */
export function ratesByMentor(bookings) {
  const byMentor = new Map();
  for (const b of bookings) {
    if (!byMentor.has(b.mentor_id)) {
      byMentor.set(b.mentor_id, { mentorId: b.mentor_id, name: b.mentor?.name || b.mentor?.slug || String(b.mentor_id), ...emptyRates() });
    }
    addToRates(byMentor.get(b.mentor_id), b.status);
  }
  return [...byMentor.values()]
    .filter((m) => m.due > 0 || m.lateCancel > 0)
    .map(withRates)
    .sort((a, b) => b.mentorNoShowRate - a.mentorNoShowRate || b.studentNoShowRate - a.studentNoShowRate || b.due - a.due);
}

/** Lunes ('YYYY-MM-DD') de la semana de una fecha local. */
function mondayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** Tasas por semana (de lunes a domingo, en `timeZone`), de la más vieja a la más nueva. */
export function weeklyTrend(bookings, timeZone) {
  const byWeek = new Map();
  for (const b of bookings) {
    const week = mondayOf(localDate(new Date(b.starts_at).getTime(), timeZone));
    if (!byWeek.has(week)) byWeek.set(week, { week, ...emptyRates() });
    addToRates(byWeek.get(week), b.status);
  }
  return [...byWeek.values()]
    .filter((w) => w.due > 0 || w.lateCancel > 0)
    .map(withRates)
    .sort((a, b) => a.week.localeCompare(b.week));
}
