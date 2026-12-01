// Seguimiento de alumnos con nota baja en una encuesta de NPS. Funciones puras.

/** Nota a partir de la cual (hacia abajo) hay que contactar al alumno: los "detractores" del NPS. */
export const LOW_SCORE = 6;
export const CONTACT_NOTE_MAX = 500;
export const CONTACT_ACTIONS = Object.freeze(['contacted', 'reopened']);

const keyOf = (surveyId, studentUserId) => `${surveyId}:${studentUserId}`;
const isLow = (score) => score !== null && score !== undefined && Number(score) <= LOW_SCORE;

/** Último movimiento de cada alumno en cada encuesta: Map clave → evento. */
function latestEvents(events) {
  const latest = new Map();
  for (const event of events) {
    const key = keyOf(event.survey_id, event.student_user_id);
    if (!latest.has(key) || Number(event.id) > Number(latest.get(key).id)) latest.set(key, event);
  }
  return latest;
}

/**
 * Alumnos que pusieron LOW_SCORE o menos en alguna pregunta, uno por encuesta:
 * [{ key, surveyId, studentUserId, name, lowest, answers (solo las bajas), survey, contact }].
 * `contact`: { source: 'app' | 'notion', by, at, note } o null si falta contactarlo. Si nadie lo tocó en la app,
 * vale la marca "contactados" que la encuesta traía de Notion.
 * De la encuesta más nueva a la más vieja y, dentro de cada una, primero la nota más baja.
 */
export function lowScoreStudents(answers, { surveysById, events = [] }) {
  const latest = latestEvents(events);
  const groups = new Map();
  for (const a of answers) {
    const survey = surveysById.get(a.survey_id);
    if (!survey || !a.student_user_id || !a.answered || !isLow(a.score)) continue;
    const key = keyOf(a.survey_id, a.student_user_id);
    if (!groups.has(key)) {
      groups.set(key, {
        key, surveyId: a.survey_id, studentUserId: Number(a.student_user_id), name: a.student_name ?? 'Alumno sin nombre', answers: [], survey,
      });
    }
    groups.get(key).answers.push({ ...a, score: Number(a.score) });
  }
  return [...groups.values()].map((group) => {
    const event = latest.get(group.key) ?? null;
    let contact = null;
    if (event?.action === 'contacted') {
      contact = { source: 'app', by: event.author_name ?? event.author_email ?? null, at: event.created_at, note: event.note ?? null };
    } else if (!event && group.survey.contacted_low) {
      contact = { source: 'notion', by: null, at: null, note: null };
    }
    const sorted = group.answers.sort((x, y) => x.score - y.score);
    return { ...group, answers: sorted, lowest: sorted[0].score, contact };
  }).sort((x, y) => String(y.survey.survey_date).localeCompare(String(x.survey.survey_date))
    || y.surveyId - x.surveyId || x.lowest - y.lowest || x.name.localeCompare(y.name, 'es'));
}

/** `status`: 'pending' | 'contacted' | 'all'. `kind`: tipo de pregunta con nota baja. `pm`: Program Manager. Vacío no filtra. */
export function filterLowScores(rows, { status = 'all', kind = '', pm = '' } = {}) {
  return rows.filter((r) => (status === 'all' || (status === 'contacted') === Boolean(r.contact))
    && (!kind || r.answers.some((a) => a.kind === kind))
    && (!pm || r.survey.program_manager === pm));
}

/** Cuántos faltan contactar por encuesta: Map surveyId → cantidad. */
export function pendingBySurvey(rows) {
  const pending = new Map();
  for (const r of rows) if (!r.contact) pending.set(r.surveyId, (pending.get(r.surveyId) ?? 0) + 1);
  return pending;
}

/** Encuestas de un alumno con sus respuestas, de la más nueva a la más vieja: [{ survey, answered, lowest, answers }]. */
export function surveysOfStudent(answers) {
  const groups = new Map();
  for (const { survey, ...a } of answers) {
    if (!survey) continue;
    if (!groups.has(survey.id)) groups.set(survey.id, { survey, answers: [] });
    if (a.answered) groups.get(survey.id).answers.push({ ...a, score: a.score === null || a.score === undefined ? null : Number(a.score) });
  }
  return [...groups.values()].map((group) => {
    const scores = group.answers.map((a) => a.score).filter((v) => v !== null);
    return { ...group, answered: group.answers.length > 0, lowest: scores.length ? Math.min(...scores) : null };
  }).sort((x, y) => String(y.survey.survey_date).localeCompare(String(x.survey.survey_date)));
}
