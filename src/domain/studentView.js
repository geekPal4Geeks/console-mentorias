// Cómo se muestran alumnos y cohortes a los mentores. Funciones puras.
import { absencesOf } from './attendance.js';

export const SKILLS = Object.freeze([
  { key: 'skill_responsibility', label: 'Responsabilidad' },
  { key: 'skill_organization', label: 'Organización' },
  { key: 'skill_attention', label: 'Capacidad de atención' },
  { key: 'skill_concepts', label: 'Dominio de conceptos' },
  { key: 'skill_technical', label: 'Habilidad técnica' },
  { key: 'skill_problem_solving', label: 'Capacidad resolutiva' },
  { key: 'skill_teamwork', label: 'Trabajo en equipo' },
]);

/** Puntajes de skill review cargados y su promedio (null si no hay ninguno). */
export function skillReview(student) {
  const scores = SKILLS
    .map((s) => ({ ...s, value: student[s.key] === null || student[s.key] === undefined ? null : Number(student[s.key]) }))
    .filter((s) => s.value !== null && Number.isFinite(s.value));
  const average = scores.length ? Math.round((scores.reduce((sum, s) => sum + s.value, 0) / scores.length) * 10) / 10 : null;
  return { scores, average };
}

const STUDYING = ['Active', 'Projects pending', 'Final Project delayed', 'Own pace', 'Certificate pending'];
const GONE = ['Dropped', 'Early Dropped', 'Postponed', 'Early Postponed', 'Suspended', 'Not-completing'];

/** Tono del estado educativo: 'ok' (cursando), 'done' (graduado), 'bad' (se fue o está en pausa), 'neutral'. */
export function statusTone(educationalStatus) {
  if (educationalStatus === 'Graduated') return 'done';
  if (STUDYING.includes(educationalStatus)) return 'ok';
  if (GONE.includes(educationalStatus)) return 'bad';
  return 'neutral';
}

/** ¿Hay algo en la ficha que el mentor deba ver antes de la mentoría? */
export function needsAttention(student) {
  return Boolean(student.late_payment) || (student.alerts ?? []).length > 0;
}

/** Resumen de una cohorte a partir de sus alumnos. */
export function cohortSummary(students) {
  const active = students.filter((s) => statusTone(s.educational_status) === 'ok');
  return {
    total: students.length,
    active: active.length,
    withAlerts: active.filter(needsAttention).length,
    absences: active.reduce((sum, s) => sum + (absencesOf(s) ?? 0), 0),
    undelivered: active.reduce((sum, s) => sum + (s.projects_undelivered ?? 0), 0),
    // Separados (de 4Geeks), solo si ya se calcularon para algún alumno; si no, null y se usa el total de Notion.
    debt: active.some(hasDebtSplit)
      ? {
        mandatory: active.reduce((sum, s) => sum + (s.projects_pending_mandatory ?? 0), 0),
        optional: active.reduce((sum, s) => sum + (s.projects_pending_optional ?? 0), 0),
      }
      : null,
  };
}

/** ¿Ya tiene calculados los proyectos sin entregar separados en obligatorios y opcionales? */
export function hasDebtSplit(student) {
  return Number.isInteger(student?.projects_pending_mandatory) && Number.isInteger(student?.projects_pending_optional);
}

/** Alumnos de una cohorte: primero los que cursan (los que necesitan atención arriba), después el resto; por nombre. */
export function sortStudents(students) {
  const rank = (s) => (statusTone(s.educational_status) === 'ok' ? (needsAttention(s) ? 0 : 1) : 2);
  return [...students].sort((a, b) => rank(a) - rank(b) || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'es'));
}

const EDUCATIONAL_STATUS_LABEL = {
  Active: 'Cursando',
  'Projects pending': 'Proyectos pendientes',
  'Final Project delayed': 'Proyecto final atrasado',
  'Own pace': 'A su ritmo',
  'Certificate pending': 'Certificado pendiente',
  Graduated: 'Graduado',
  Dropped: 'Abandonó',
  'Early Dropped': 'Abandonó al inicio',
  Postponed: 'Pospuso',
  'Early Postponed': 'Pospuso al inicio',
  Suspended: 'Suspendido',
  'Not-completing': 'No completa',
};

/** Estado educativo en español; si no se conoce, tal como viene. */
export function educationalStatusLabel(status) {
  return EDUCATIONAL_STATUS_LABEL[status] ?? status ?? 'Sin estado';
}

const COHORT_STATUS_LABEL = { Prework: 'Prework', Active: 'En curso', 'Final Project': 'Proyecto final', Finished: 'Terminada' };

export function cohortStatusLabel(status) {
  return COHORT_STATUS_LABEL[status] ?? status ?? 'Sin estado';
}

const BOOKING_STATUS = {
  booked: ['Reservada', 'neutral'],
  confirmed: ['Confirmada', 'neutral'],
  rescheduled: ['Reprogramada', 'neutral'],
  cancelled_by_student_on_time: ['Cancelada a tiempo', 'neutral'],
  cancelled_by_student_late: ['Cancelada tarde', 'bad'],
  cancelled_by_mentor: ['Cancelada por el mentor', 'neutral'],
  completed: ['Realizada', 'ok'],
  completed_late: ['Realizada con retraso', 'ok'],
  student_no_show: ['El alumno no se presentó', 'bad'],
  mentor_no_show: ['El mentor no se presentó', 'bad'],
  both_no_show: ['Nadie se presentó', 'bad'],
};

/** Texto y tono ('ok' | 'bad' | 'neutral') del estado de una reserva, visto por el mentor o el staff. */
export function bookingStatusView(status) {
  const [label, tone] = BOOKING_STATUS[status] ?? [status, 'neutral'];
  return { label, tone };
}

/** Agrupa alumnos por cohorte: { [cohortId]: alumnos }. */
export function groupByCohort(students) {
  const groups = {};
  for (const s of students) (groups[s.cohort_id] ??= []).push(s);
  return groups;
}

// Claves del texto de Notion normalizadas (sin mayúsculas, espacios ni guiones): "Last name" → "lastname".
const normalizeKey = (key) => key.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const pick = (fields, keys) => keys.map((k) => fields[k]).find(Boolean) ?? null;
const ROLE_WORDS = /^(mentor|teacher|teaching assistant|assistant|ta|t\.a\.)$/i;

/** Rol corto para mostrar: "Teaching Assistant" → "TA". */
export function shortRole(role) {
  if (!role) return null;
  if (/assistant|^t\.?a\.?$/i.test(role)) return 'TA';
  if (/mentor|teacher/i.test(role)) return 'Mentor';
  return role;
}

/**
 * Mentores de la cohorte a partir del texto que arma Notion en "Mentors in this cohort":
 * registros separados por coma, con campos `clave:valor` separados por `|`
 * (notion_id, last_name, first_name, email, role, 4Geeks_id). Tolera variantes en los nombres
 * de las claves. Si el texto no tiene ese formato, cada parte separada por coma se toma como un nombre.
 */
export function parseCohortMentors(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  if (!raw.includes(':')) {
    return raw.split(',').map((name) => name.trim()).filter(Boolean).map((name) => ({ name, email: null, role: null }));
  }
  // Un registro nuevo empieza en "notion_id:"; así una coma dentro de un valor no lo parte.
  const records = raw.split(/,(?=\s*notion[_ ]?id\s*:)/i);
  return records.map((record) => {
    const fields = {};
    let loneRole = null;
    for (const part of record.split(/[|│¦]/)) {
      const index = part.indexOf(':');
      if (index > 0) fields[normalizeKey(part.slice(0, index))] = part.slice(index + 1).trim();
      else if (ROLE_WORDS.test(part.trim())) loneRole = part.trim();
    }
    const first = pick(fields, ['firstname', 'nombre', 'name']);
    const last = pick(fields, ['lastname', 'apellido', 'apellidos', 'surname']);
    const email = pick(fields, ['email', 'mail', 'correo']);
    const name = [first, last].filter(Boolean).join(' ') || email || null;
    return { name, email: email?.toLowerCase() || null, role: pick(fields, ['role', 'rol', 'cohortrole']) ?? loneRole };
  }).filter((m) => m.name);
}

/**
 * Avance de la cohorte por semanas entre el inicio del contenido y el fin del curso ('YYYY-MM-DD').
 * Devuelve { state: 'upcoming' | 'running' | 'finished', week, totalWeeks, percent, daysToStart }.
 */
export function cohortProgress(start, end, today) {
  const day = (value) => Date.parse(`${value}T00:00:00Z`);
  if (!start || !end || Number.isNaN(day(start)) || Number.isNaN(day(end)) || day(end) <= day(start)) return null;
  const DAY = 86400000;
  const totalWeeks = Math.max(1, Math.ceil((day(end) - day(start) + DAY) / (7 * DAY)));
  const now = day(today);
  if (now < day(start)) return { state: 'upcoming', week: 0, totalWeeks, percent: 0, daysToStart: Math.round((day(start) - now) / DAY) };
  if (now > day(end)) return { state: 'finished', week: totalWeeks, totalWeeks, percent: 100, daysToStart: 0 };
  const week = Math.min(totalWeeks, Math.floor((now - day(start)) / (7 * DAY)) + 1);
  return { state: 'running', week, totalWeeks, percent: Math.round(((now - day(start)) / (day(end) - day(start))) * 100), daysToStart: 0 };
}

/** Estado del alumno que vale la pena mostrar en la lista de una cohorte: ninguno si simplemente está cursando. */
export function notableStatus(educationalStatus) {
  return educationalStatus && educationalStatus !== 'Active' ? educationalStatus : null;
}

const DAY_CODES = [
  ['Th', 'jueves'], ['TH', 'jueves'], ['Su', 'domingo'], ['SU', 'domingo'], ['Sa', 'sábado'], ['SA', 'sábado'],
  ['M', 'lunes'], ['T', 'martes'], ['W', 'miércoles'], ['R', 'jueves'], ['F', 'viernes'], ['S', 'sábado'], ['U', 'domingo'],
];
const DAY_ORDER = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function listJoin(items) {
  if (items.length <= 1) return items.join('');
  const last = items[items.length - 1];
  const joiner = /^h?i/i.test(last) ? ' e ' : ' y ';
  return `${items.slice(0, -1).join(', ')}${joiner}${last}`;
}

// 'MWF' → ['lunes', 'miércoles', 'viernes']; 'TT' = martes y jueves. null si no se reconoce.
function parseDays(code) {
  if (code === 'TT' || code === 'TTh' || code === 'TTH') return ['martes', 'jueves'];
  const days = [];
  let rest = code;
  while (rest) {
    const match = DAY_CODES.find(([c]) => rest.startsWith(c));
    if (!match) return null;
    if (!days.includes(match[1])) days.push(match[1]);
    rest = rest.slice(match[0].length);
  }
  return days.length ? days.sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b)) : null;
}

// '630pm' → '18:30', '10am' → '10:00', '13pm' → '13:00'. null si no se reconoce.
function parseClock(value) {
  const match = /^(\d{1,2})(\d{2})?\s*(am|pm)?$/i.exec(value);
  if (!match) return null;
  let hour = Number(match[1]);
  const minutes = match[2] ?? '00';
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (hour > 23 || Number(minutes) > 59) return null;
  return `${String(hour).padStart(2, '0')}:${minutes}`;
}

/**
 * Horario de una cohorte legible: 'ES-MWF-630pm-930pm' + 'Europe/Madrid' →
 * { days: 'Lunes, miércoles y viernes', hours: '18:30 a 21:30', zone: 'hora de Madrid' }.
 * Si el código no tiene ese formato, se devuelve tal cual en `days`.
 */
export function readableSchedule(schedule, timeZone) {
  const raw = String(schedule ?? '').trim();
  const zone = timeZone ? `hora de ${String(timeZone).split('/').pop().replaceAll('_', ' ')}` : null;
  if (!raw) return null;
  const parts = raw.split('-');
  const rest = /^[A-Z]{2}$/.test(parts[0]) && parts.length > 1 ? parts.slice(1) : parts; // quita el país (ES, US…)
  const days = rest[0] ? parseDays(rest[0]) : null;
  if (!days) return { days: raw, hours: null, zone };
  const label = listJoin(days);
  const daysText = label.charAt(0).toUpperCase() + label.slice(1);
  if (rest.length === 2 && /rotativ/i.test(rest[1])) return { days: daysText, hours: 'horario rotativo', zone };
  const from = rest[1] ? parseClock(rest[1]) : null;
  const to = rest[2] ? parseClock(rest[2]) : null;
  return { days: daysText, hours: from && to ? `${from} a ${to}` : null, zone };
}

/** El horario en una sola línea: 'Lunes, miércoles y viernes · 18:30 a 21:30 (hora de Madrid)'. */
export function scheduleLine(schedule, timeZone) {
  const s = readableSchedule(schedule, timeZone);
  if (!s) return null;
  const main = [s.days, s.hours].filter(Boolean).join(' · ');
  return s.zone && s.hours ? `${main} (${s.zone})` : main;
}

const HELD = new Set(['completed', 'completed_late']);
const STUDENT_ABSENT = new Set(['student_no_show', 'both_no_show']);

/**
 * Mentorías recientes por alumno: Map studentId → { held, absent }.
 * `held` = realizadas (a tiempo o con retraso); `absent` = el alumno no se presentó.
 * Una reserva se asigna al alumno por id de 4Geeks o, si no coincide, por email.
 */
export function recentMentorshipsByStudent(students, bookings) {
  const byUserId = new Map();
  const byEmail = new Map();
  const result = new Map();
  for (const s of students) {
    result.set(s.id, { held: 0, absent: 0 });
    if (s.user_id) byUserId.set(Number(s.user_id), s.id);
    if (s.email) byEmail.set(String(s.email).toLowerCase(), s.id);
  }
  for (const b of bookings) {
    const studentId = byUserId.get(Number(b.mentee_id)) ?? byEmail.get(String(b.mentee_email || '').toLowerCase());
    if (studentId === undefined) continue;
    const entry = result.get(studentId);
    if (HELD.has(b.status)) entry.held += 1;
    else if (STUDENT_ABSENT.has(b.status)) entry.absent += 1;
  }
  return result;
}
