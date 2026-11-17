// Carga lo necesario para la liquidación de un periodo y arma las filas. Lo usan la página del mentor,
// la vista de staff y las descargas, para que todos vean exactamente los mismos números.
import { localDate } from '../domain/availability.js';
import { payrollRows, DEFAULT_PAID_SERVICES } from '../domain/payroll.js';

const DAY = 86400000;
const lower = (value) => String(value || '').trim().toLowerCase();

/**
 * Reglas de pago vigentes: { paidNames, rules (Map email → regla), ready }.
 * Si las tablas todavía no existen (falta la migración 0018) se usan los servicios por defecto, sin excepciones,
 * y `ready` queda en false para poder avisarlo.
 */
export async function loadPayPolicy({ payRepo, log = console.error }) {
  try {
    const [names, rules] = await Promise.all([payRepo.listPaidServices(), payRepo.listPayRules()]);
    return { paidNames: names, rules: new Map(rules.map((rule) => [lower(rule.email), rule])), ruleList: rules, ready: true };
  } catch (error) {
    log(`[loadPayPolicy] no se pudieron leer las reglas de pago: ${error.message}`);
    return { paidNames: [...DEFAULT_PAID_SERVICES], rules: new Map(), ruleList: [], ready: false };
  }
}

/**
 * Liquidación de esos perfiles de mentor en un periodo ({ from, to }, fechas en la zona `zone`).
 * `mentors`: filas de mentors ({ id, name, email, user_id, slug, academy_id }).
 * `adjustmentAcademyIds`: sedes cuyos ajustes se traen (por defecto, las de esos perfiles).
 * Devuelve { rows, adjustments, personOf, policy } donde personOf(mentorId) = { key, name, email, academyId }:
 * una persona con varios perfiles en la misma sede es una sola; en dos sedes, una por sede.
 */
export async function loadPayroll({ bookingRepo, studentRepo, payRepo, mentors, period, zone, adjustmentAcademyIds = null, allAdjustments = false }) {
  const policy = await loadPayPolicy({ payRepo });
  const mentorIds = mentors.map((m) => m.id);
  const byId = new Map(mentors.map((m) => [m.id, m]));
  const personOf = (mentorId) => {
    const mentor = byId.get(mentorId) ?? {};
    const email = lower(mentor.email);
    return {
      key: `${mentor.academy_id}:${email || `m${mentorId}`}`,
      name: mentor.name || mentor.slug || `Mentor ${mentorId}`,
      email,
      academyId: mentor.academy_id,
    };
  };
  if (!mentorIds.length) return { rows: [], adjustments: [], personOf, policy };

  // Margen de un par de días a cada lado: el corte exacto se decide con la fecha local de cada mentoría.
  const fromIso = new Date(new Date(`${period.from}T00:00:00Z`).getTime() - 2 * DAY).toISOString();
  const toIso = new Date(new Date(`${period.to}T00:00:00Z`).getTime() + 3 * DAY).toISOString();
  // Ajustes: los de las sedes pedidas (un ajuste puede pagarlo una sede donde la persona no tiene perfil de mentor).
  // `allAdjustments` (staff): todos los de esas sedes; si no (mentor): solo los de esas personas.
  const academyIds = adjustmentAcademyIds ?? [...new Set(mentors.map((m) => Number(m.academy_id)).filter(Boolean))];
  const emails = [...new Set(mentors.map((m) => lower(m.email)).filter(Boolean))];

  const [sessions, bookings, types, adjustments] = await Promise.all([
    bookingRepo.listSessionsForMentorsBetween(mentorIds, fromIso, toIso),
    bookingRepo.listBookingsForMentorsBetween(mentorIds, fromIso, toIso),
    bookingRepo.listBookingTypes(mentorIds),
    policy.ready ? payRepo.listAdjustments({ from: period.from, to: period.to, academyIds, emails: allAdjustments ? null : emails }) : [],
  ]);
  const names = await studentRepo.namesByUserIds([...sessions.map((s) => s.mentee_id), ...bookings.map((b) => b.mentee_id)]);
  const serviceOf = new Map(types.map((t) => [`${t.mentor_id}:${t.service_id}`, { name: t.name, slug: t.service_slug }]));
  const bookingName = new Map(bookings.map((b) => [b.id, b.mentee_name || b.mentee_email]));

  const rows = payrollRows({
    period,
    localDateOf: (ms) => localDate(ms, zone),
    policyFor: (mentorId) => ({ paidNames: policy.paidNames, rule: policy.rules.get(lower(byId.get(mentorId)?.email)) ?? null }),
    sessions: sessions.map((s) => ({
      ...s,
      service: serviceOf.get(`${s.mentor_id}:${s.service_id}`) ?? { name: null, slug: null },
      studentName: names.get(Number(s.mentee_id)) ?? bookingName.get(s.booking_id) ?? (s.mentee_id ? 'Alumno sin ficha' : 'Sin alumno'),
    })),
    bookings: bookings.map((b) => ({
      ...b,
      service: { name: b.booking_type?.name ?? null, slug: b.booking_type?.service_slug ?? null },
      studentName: names.get(Number(b.mentee_id)) ?? b.mentee_name ?? b.mentee_email,
    })),
  });
  return { rows, adjustments, personOf, policy };
}
