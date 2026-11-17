// Liquidación de mentorías: qué se le paga al mentor en cada periodo. Funciones puras.
// Regla única acordada: la presencia sale de la evidencia de cada sesión (no del estado de BreatheCode)
// y el pago sigue la regla del dashboard de mentores: más de 15 minutos y un servicio pago = 1 hora.
// El periodo académico se usa para los mentores en nómina; el mes calendario, para los que facturan.

export const MIN_PAID_MINUTES = 15;

// Servicios que se pagan (los mismos del dashboard de mentores). Las mock interviews se pagan siempre.
export const DEFAULT_PAID_SERVICES = Object.freeze([
  'Full-Stack: Ejercicios',
  'Data Science: Ejercicios',
  'Full-Stack: Proyectos Finales',
  'Ciberseguridad: Ejercicios',
  'Ai-Engineering: Ejercicios',
]);

const DAY = 86400000;
const utc = (y, m, d) => Date.UTC(y, m, d);
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Lunes anterior al último viernes del mes: ese día termina el periodo académico. `month` va de 0 a 11. */
export function periodCut(year, month) {
  const lastDay = utc(year, month + 1, 0);
  const lastFriday = lastDay - ((new Date(lastDay).getUTCDay() + 7 - 5) % 7) * DAY;
  return lastFriday - 4 * DAY;
}

/**
 * Periodo que cierra en un mes ('YYYY-MM'): { from, to } con fechas incluidas.
 * - 'academic': del martes siguiente al corte del mes anterior al lunes de corte de ese mes (incluido).
 * - 'monthly': el mes calendario.
 */
export function payPeriodForMonth(month, type = 'academic') {
  const [y, m] = month.split('-').map(Number);
  if (type === 'monthly') return { from: ymd(utc(y, m - 1, 1)), to: ymd(utc(y, m, 0)) };
  return { from: ymd(periodCut(y, m - 2) + DAY), to: ymd(periodCut(y, m - 1)) };
}

/** Mes ('YYYY-MM') cuyo periodo contiene a esa fecha ('YYYY-MM-DD'). */
export function payMonthOf(today, type = 'academic') {
  const [y, m, d] = today.split('-').map(Number);
  const shift = type === 'academic' && utc(y, m - 1, d) > periodCut(y, m - 1) ? 1 : 0;
  return ymd(utc(y, m - 1 + shift, 1)).slice(0, 7);
}

/** Mes anterior o siguiente a uno dado ('YYYY-MM'). */
export function shiftMonth(month, offset) {
  const [y, m] = month.split('-').map(Number);
  return ymd(utc(y, m - 1 + offset, 1)).slice(0, 7);
}

/** Periodo actual y anterior para una fecha ('YYYY-MM-DD'): { current, previous }. */
export function payPeriods(today, type = 'academic') {
  const month = payMonthOf(today, type);
  return { current: payPeriodForMonth(month, type), previous: payPeriodForMonth(shiftMonth(month, -1), type) };
}

const time = (value) => (value ? new Date(value).getTime() : null);

/** Inicio de la sesión para la liquidación: lo más tarde entre que empezó y que entró el mentor. */
export function sessionStart(session) {
  const marks = [time(session.started_at), time(session.mentor_joined_at)].filter((t) => t !== null);
  if (marks.length) return Math.max(...marks);
  return time(session.occurred_at);
}

/** Minutos que duró: del inicio a lo primero entre que terminó y que se fue el alumno. null si falta algún dato. */
export function sessionMinutes(session) {
  const start = sessionStart(session);
  const ends = [time(session.ended_at), time(session.mentee_left_at)].filter((t) => t !== null);
  if (start === null || !ends.length) return null;
  return Math.max(0, Math.round((Math.min(...ends) - start) / 60000));
}

export function isMockService(name, slug) {
  return `${name ?? ''} ${slug ?? ''}`.toLowerCase().includes('mock');
}

/** ¿El servicio se paga? Sin nombre de servicio se asume que sí (como en el dashboard). */
export function isPaidService({ name, slug }, paidNames = DEFAULT_PAID_SERVICES) {
  if (!name && !slug) return true;
  return isMockService(name, slug) || paidNames.includes(name);
}

export const RULE_REASON = 'No se le paga según las reglas de pago de esta persona';

/**
 * ¿Se le paga este servicio a esta persona? `policy` = { paidNames, rule }.
 * `rule` es la excepción de la persona, si tiene: { mode: 'none' } (no se le paga ninguna) o
 * { mode: 'only', services } (solo esos servicios, por nombre). Devuelve { paid, reason }.
 */
export function payDecision(service, policy = {}) {
  const { paidNames = DEFAULT_PAID_SERVICES, rule = null } = Array.isArray(policy) ? { paidNames: policy } : policy;
  if (rule?.mode === 'none') return { paid: false, reason: RULE_REASON };
  if (rule?.mode === 'only') {
    return (rule.services ?? []).includes(service?.name) ? { paid: true, reason: null } : { paid: false, reason: RULE_REASON };
  }
  return isPaidService(service ?? {}, paidNames) ? { paid: true, reason: null } : { paid: false, reason: 'Este servicio no se paga' };
}

/**
 * Resultado de una sesión para el pago: { status, reason, minutes }.
 * status: 'paid' (realizada, a pagar) | 'not_due' (se hizo pero no corresponde pago) | 'not_held' (no se realizó).
 */
export function sessionPay(session, service, policy) {
  const minutes = sessionMinutes(session);
  if (!session.mentor_present || !session.mentee_present) {
    return { status: 'not_held', minutes, reason: session.mentor_present ? 'El alumno no entró' : session.mentee_present ? 'No hay registro de que entraras' : 'No entró nadie' };
  }
  if (minutes === null) return { status: 'not_due', minutes, reason: 'Falta la hora de inicio o de fin' };
  if (minutes <= MIN_PAID_MINUTES) return { status: 'not_due', minutes, reason: `Duró ${MIN_PAID_MINUTES} minutos o menos` };
  const decision = payDecision(service, policy);
  if (!decision.paid) return { status: 'not_due', minutes, reason: decision.reason };
  return { status: 'paid', minutes, reason: null };
}

// Minutos antes del inicio: una cancelación del alumno con esa anticipación o menos se le paga al mentor.
export const LAST_MINUTE_CANCEL_MINUTES = 10;

/**
 * Si la reserva no se hizo pero se paga, devuelve el motivo; si no, null. Se paga cuando:
 * - el alumno no canceló y no entró (el mentor sí estuvo), o
 * - el alumno canceló 10 minutos antes del inicio o menos.
 */
export function unheldPaidReason(booking, service, policy) {
  if (!payDecision(service, policy).paid) return null;
  if (booking.status === 'student_no_show') return 'El alumno no se presentó';
  const byStudent = booking.status === 'cancelled_by_student_late' || booking.status === 'cancelled_by_student_on_time';
  const cancelled = time(booking.cancelled_at);
  if (byStudent && cancelled !== null && time(booking.starts_at) - cancelled <= LAST_MINUTE_CANCEL_MINUTES * 60000) {
    return `El alumno canceló ${LAST_MINUTE_CANCEL_MINUTES} minutos antes o menos`;
  }
  return null;
}

/** Totales del periodo. Cada mentoría a pagar vale 1 hora. */
export function payrollSummary(rows) {
  const count = (status) => rows.filter((r) => r.status === status).length;
  const paid = count('paid');
  const unheldPaid = count('unheld_paid');
  return { paid, unheldPaid, total: paid + unheldPaid, notDue: count('not_due'), notHeld: count('not_held') };
}

/**
 * Arma las filas de un periodo a partir de sesiones y reservas ya cargadas.
 * - `sessions`: filas de mentorship_sessions con `service` ({ name, slug }) y `studentName`.
 * - `bookings`: reservas del mentor con `service` y `studentName`.
 * - `localDateOf(ms)`: fecha local ('YYYY-MM-DD') para decidir a qué periodo pertenece.
 * - `policyFor(mentorId)`: { paidNames, rule } de la persona dueña de ese perfil de mentor.
 * Una reserva no realizada que se paga reemplaza a la sesión unida a ella (para no mostrarla dos veces).
 */
export function payrollRows({ sessions, bookings, period, localDateOf, paidNames = DEFAULT_PAID_SERVICES, policyFor = () => ({ paidNames }) }) {
  const inPeriod = (ms) => ms !== null && localDateOf(ms) >= period.from && localDateOf(ms) <= period.to;
  const rows = [];
  const coveredBookings = new Set();
  for (const booking of bookings) {
    const at = time(booking.starts_at);
    const reason = unheldPaidReason(booking, booking.service, policyFor(booking.mentor_id));
    if (!reason || !inPeriod(at)) continue;
    coveredBookings.add(booking.id);
    rows.push({ key: `b-${booking.id}`, at, mentorId: booking.mentor_id, studentName: booking.studentName, service: booking.service, minutes: null, status: 'unheld_paid', reason });
  }
  for (const session of sessions) {
    const at = sessionStart(session);
    if (!inPeriod(at) || (session.booking_id && coveredBookings.has(session.booking_id))) continue;
    rows.push({ key: `s-${session.id}`, at, mentorId: session.mentor_id, studentName: session.studentName, service: session.service, ...sessionPay(session, session.service, policyFor(session.mentor_id)) });
  }
  return rows.sort((a, b) => b.at - a.at);
}

export const ADJUSTMENT_KINDS = Object.freeze({ extra_hours: 'Horas extra', absence: 'Ausencia' });
export const CURRENCIES = Object.freeze(['EUR', 'USD']);

/**
 * Revisa un ajuste cargado por el staff. Devuelve { ok: true, value } o { ok: false, error }.
 * - Horas extra: cantidad en horas (hasta 200) y, si se sabe, el valor de la hora.
 * - Ausencia: cantidad en días (hasta 31); no lleva valor.
 */
export function validateAdjustment({ kind, date, quantity, hourlyRate, currency, comment }) {
  if (!ADJUSTMENT_KINDS[kind]) return { ok: false, error: 'tipo' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, error: 'fecha' };
  const amount = Number(String(quantity ?? '').replace(',', '.'));
  const max = kind === 'absence' ? 31 : 200;
  if (!Number.isFinite(amount) || amount <= 0 || amount > max) return { ok: false, error: 'cantidad' };
  const text = String(comment ?? '').trim();
  if (!text || text.length > 500) return { ok: false, error: 'comentario' };
  let rate = null;
  if (kind === 'extra_hours' && String(hourlyRate ?? '').trim() !== '') {
    rate = Number(String(hourlyRate).replace(',', '.'));
    if (!Number.isFinite(rate) || rate < 0 || rate > 100000) return { ok: false, error: 'valor' };
  }
  return {
    ok: true,
    value: {
      kind, occurred_on: date, quantity: Math.round(amount * 100) / 100, comment: text,
      hourly_rate: rate, currency: rate !== null && CURRENCIES.includes(currency) ? currency : null,
    },
  };
}

/** Totales de los ajustes: horas extra, días de ausencia e importe de las horas extra por moneda. */
export function adjustmentsSummary(adjustments) {
  const summary = { extraHours: 0, absenceDays: 0, extraAmounts: {} };
  for (const adj of adjustments) {
    const quantity = Number(adj.quantity);
    if (adj.kind === 'absence') {
      summary.absenceDays += quantity;
    } else {
      summary.extraHours += quantity;
      if (adj.hourly_rate !== null && adj.hourly_rate !== undefined) {
        const currency = adj.currency || '';
        summary.extraAmounts[currency] = Math.round(((summary.extraAmounts[currency] ?? 0) + quantity * Number(adj.hourly_rate)) * 100) / 100;
      }
    }
  }
  summary.extraHours = Math.round(summary.extraHours * 100) / 100;
  summary.absenceDays = Math.round(summary.absenceDays * 100) / 100;
  return summary;
}

/**
 * Totales por persona y sede. `personOf(mentorId)` devuelve { key, name, email, academyId } (una persona puede tener
 * varios perfiles de mentor; si trabaja para dos sedes, sale una fila por sede).
 * `adjustments` (opcional): ajustes del periodo; se suman a la persona por email y sede, aunque no tenga mentorías.
 * Ordenado por nombre.
 */
export function payrollByPerson(rows, personOf, adjustments = []) {
  const groups = new Map();
  const group = (person) => {
    if (!groups.has(person.key)) groups.set(person.key, { ...person, rows: [], adjustments: [] });
    return groups.get(person.key);
  };
  for (const row of rows) group(personOf(row.mentorId)).rows.push(row);
  for (const adj of adjustments) {
    group({ key: `${adj.academy_id}:${adj.mentor_email}`, name: adj.mentor_name || adj.mentor_email, email: adj.mentor_email, academyId: adj.academy_id }).adjustments.push(adj);
  }
  return [...groups.values()]
    .map(({ rows: own, adjustments: adjs, ...person }) => {
      const base = payrollSummary(own);
      const extra = adjustmentsSummary(adjs);
      return { ...person, ...base, ...extra, totalHours: Math.round((base.total + extra.extraHours) * 100) / 100 };
    })
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'es') || Number(a.academyId ?? 0) - Number(b.academyId ?? 0));
}
