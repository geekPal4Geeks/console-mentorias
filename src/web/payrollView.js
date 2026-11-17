// Lo que comparten la vista de staff de la liquidación y sus descargas: leer el mes y el corte, y cargar las filas.
import { displayTimezone } from './currentUser.js';
import { localDate } from '../domain/availability.js';
import { payMonthOf, payPeriodForMonth } from '../domain/payroll.js';
import { loadPayroll } from '../application/payroll.js';
import { createBookingRepositoryFromEnv } from '../integrations/bookingRepository.js';
import { createStudentRepositoryFromEnv } from '../integrations/studentRepository.js';
import { createPayRepositoryFromEnv } from '../integrations/payRepository.js';

export const PAY_STATUS_LABEL = {
  paid: 'A pagar',
  unheld_paid: 'No realizada, a pagar',
  not_due: 'No corresponde',
  not_held: 'No realizada',
};

/** Lee `tipo` (mensual | académico) y `mes` (YYYY-MM) de la URL; sin mes, el del periodo que contiene a hoy. */
export function readPayrollQuery(params, now = Date.now()) {
  const zone = displayTimezone();
  const type = params?.tipo === 'mensual' ? 'monthly' : 'academic';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(params?.mes || '')) ? params.mes : payMonthOf(localDate(now, zone), type);
  return { zone, type, month, period: payPeriodForMonth(month, type) };
}

/** Liquidación de todos los mentores de esas sedes para ese periodo. También devuelve la lista de mentores. */
export async function loadStaffPayroll({ period, zone, academyIds, allowedAcademyIds = academyIds }) {
  const bookingRepo = createBookingRepositoryFromEnv();
  const everyone = await bookingRepo.listMentorsBasic();
  const mentors = everyone.filter((m) => academyIds.includes(Number(m.academy_id)));
  // Mentores de todas las sedes del usuario, para elegir a quién cargarle un ajuste.
  const allMentors = everyone.filter((m) => allowedAcademyIds.includes(Number(m.academy_id)));
  const payroll = await loadPayroll({
    bookingRepo, studentRepo: createStudentRepositoryFromEnv(), payRepo: createPayRepositoryFromEnv(), mentors, period, zone,
    adjustmentAcademyIds: academyIds, allAdjustments: true,
  });
  return { ...payroll, mentors, allMentors };
}

/** Personas (una por email y sede) para elegir en los formularios, ordenadas por nombre. */
export function mentorPeople(mentors) {
  const people = new Map();
  for (const m of mentors) {
    const email = String(m.email || '').trim().toLowerCase();
    if (!email) continue;
    const key = `${m.academy_id}:${email}`;
    if (!people.has(key)) people.set(key, { key, email, name: m.name || m.slug || email, academyId: Number(m.academy_id) });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.academyId - b.academyId);
}
