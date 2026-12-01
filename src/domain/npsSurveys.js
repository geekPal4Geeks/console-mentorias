// Encuestas de NPS tal como las da 4Geeks (BreatheCode): encuesta, respuestas y personas evaluadas. Funciones puras.
import { normalizeName } from './nps.js';

// Encuestas automáticas de cada clase en vivo: no son las encuestas de cohorte.
const LIVE_CLASS_TEMPLATE = 'default-live-class';
const NOT_SENT = new Set(['PENDING', 'FATAL']);

const round2 = (value) => Math.round(value * 100) / 100;
const text = (value) => String(value ?? '').trim() || null;
const inRange = (value, max) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= max ? round2(n) : null;
};
const fullName = (person) => text([person?.first_name, person?.last_name].map(text).filter(Boolean).join(' '));
const average = (values) => (values.length ? round2(values.reduce((sum, v) => sum + v, 0) / values.length) : null);

/** ¿Es una encuesta de cohorte que se llegó a enviar? */
export function isCohortSurvey(survey) {
  return Boolean(survey?.id && survey.cohort?.id) && survey.template_slug !== LIVE_CLASS_TEMPLATE && !NOT_SENT.has(survey.status);
}

/** Día de la encuesta ('YYYY-MM-DD'): cuando se envió o, si no consta, cuando se creó. */
export function surveyDay(survey) {
  return String(survey?.sent_at ?? survey?.created_at ?? '').slice(0, 10) || null;
}

/** Puntajes y participación que da 4Geeks. El de academia mezcla academia y plataforma: ver splitAcademyScores. */
export function surveyScores(survey) {
  return {
    total_score: inRange(survey?.scores?.total, 10),
    cohort_score: inRange(survey?.scores?.cohort, 10),
    academy_score: inRange(survey?.scores?.academy, 10),
    participation: inRange(survey?.response_rate, 100),
  };
}

function answerKind(answer) {
  if (answer.mentor) return 'mentor';
  if (answer.cohort) return 'cohort';
  if (answer.question_by_slug === 'PLATFORM') return 'platform';
  if (answer.academy) return 'academy';
  return 'other';
}

/** Respuesta de 4Geeks → fila. Una pregunta sin responder queda con `answered` en false y sin puntaje. */
export function answerFromBreathecode(answer) {
  const answered = answer.status === 'ANSWERED';
  return {
    bc_answer_id: Number(answer.id),
    kind: answerKind(answer),
    question: text(answer.title),
    mentor_user_id: answer.mentor?.id ? Number(answer.mentor.id) : null,
    mentor_name: fullName(answer.mentor),
    student_user_id: answer.user?.id ? Number(answer.user.id) : null,
    student_name: fullName(answer.user),
    answered,
    score: answered ? inRange(answer.score, 10) : null,
    comment: answered ? text(answer.comment) : null,
    answered_at: answered ? (answer.created_at ?? null) : null,
  };
}

/**
 * Academia y plataforma por separado. 4Geeks las promedia juntas en `scores.academy`, así que se calculan con las
 * respuestas; si no hay respuestas sobre la academia, queda el puntaje que da 4Geeks (`academyScore`).
 */
export function splitAcademyScores(answers, academyScore) {
  const of = (kind) => average(answers.filter((a) => a.kind === kind && a.score !== null).map((a) => a.score));
  return { academy_score: of('academy') ?? academyScore, platform_score: of('platform') };
}

/** Alumnos a los que se envió la encuesta. null si no hay respuestas con alumno. */
export function participantCount(answers) {
  const ids = new Set(answers.map((a) => a.student_user_id).filter(Boolean));
  return ids.size || null;
}

/** Equipo de la cohorte en 4Geeks: Map userId → { role: 'teacher' | 'ta', email }. Si tiene los dos roles, es mentor. */
export function teamFromCohortUsers(users, cohortSlug) {
  const team = new Map();
  for (const row of users) {
    if (!row?.user?.id || (row.cohort?.slug && row.cohort.slug !== cohortSlug)) continue;
    const role = { TEACHER: 'teacher', ASSISTANT: 'ta' }[row.role];
    if (!role) continue;
    const id = Number(row.user.id);
    if (team.get(id)?.role === 'teacher') continue;
    team.set(id, { role, email: text(row.user.email)?.toLowerCase() ?? null });
  }
  return team;
}

/**
 * Personas evaluadas: { people: [{ role, name, email, user_id, score }], withoutRole }.
 * El puntaje es el promedio de las respuestas sobre esa persona. El rol y el email salen del equipo de la cohorte;
 * si ya no figura ahí, de `roleOf(name)` y `emailOf(name)`. Sin rol conocido no se adivina: cuenta en `withoutRole`.
 */
export function peopleFromAnswers(answers, { team = new Map(), roleOf = () => null, emailOf = () => null } = {}) {
  const groups = new Map();
  for (const a of answers) {
    if (a.kind !== 'mentor' || !a.mentor_user_id || a.score === null) continue;
    if (!groups.has(a.mentor_user_id)) groups.set(a.mentor_user_id, { name: a.mentor_name, scores: [] });
    const group = groups.get(a.mentor_user_id);
    group.name ??= a.mentor_name;
    group.scores.push(a.score);
  }
  const people = [];
  let withoutRole = 0;
  for (const [userId, { name, scores }] of groups) {
    const member = team.get(userId);
    const role = member?.role ?? roleOf(name);
    if (!role || !name) {
      withoutRole += 1;
      continue;
    }
    const sameName = people.some((p) => p.role === role && normalizeName(p.name) === normalizeName(name));
    people.push({
      role, name: sameName ? `${name} (${userId})` : name, email: member?.email ?? emailOf(name), user_id: userId, score: average(scores),
    });
  }
  return { people, withoutRole };
}

/** Puntaje del mentor en la encuesta: promedio de todas las respuestas sobre quienes la dieron como mentor. */
export function teacherScore(answers, people) {
  const teachers = new Set(people.filter((p) => p.role === 'teacher').map((p) => p.user_id));
  return average(answers.filter((a) => a.kind === 'mentor' && a.score !== null && teachers.has(a.mentor_user_id)).map((a) => a.score));
}

/**
 * Respuestas agrupadas por alumno para el detalle de staff: [{ key, name, answered, lowest, answers }].
 * Primero quien puso la nota más baja; al final, quienes no respondieron.
 */
export function answersByStudent(answers) {
  const groups = new Map();
  for (const a of answers) {
    const key = a.student_user_id ?? `n:${a.student_name}`;
    if (!groups.has(key)) groups.set(key, { key, name: a.student_name ?? 'Alumno sin nombre', answers: [] });
    if (a.answered) groups.get(key).answers.push({ ...a, score: a.score === null || a.score === undefined ? null : Number(a.score) });
  }
  return [...groups.values()].map((group) => {
    const scores = group.answers.map((a) => a.score).filter((v) => v !== null);
    return { ...group, answered: group.answers.length > 0, lowest: scores.length ? Math.min(...scores) : null };
  }).sort((a, b) => Number(b.answered) - Number(a.answered) || (a.lowest ?? 99) - (b.lowest ?? 99) || a.name.localeCompare(b.name, 'es'));
}
