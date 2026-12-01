// NPS de las cohortes: lectura de las filas de Notion y estadísticas. Funciones puras.
// Los puntajes van de 0 a 10 (son promedios de las respuestas, no el NPS clásico de -100 a 100).
import { academyIdFromOption } from './notionMapping.js';

export const NPS_GOOD = 9;
export const NPS_ALERT = 8;
export const LOW_PARTICIPATION = 50;
export const BIG_DROP = 1;

export const NPS_PROPERTIES = Object.freeze([
  'NPS ID', 'Academy', 'Cohorts', 'Date of Creation', 'Teacher Score', 'Cohort Score', 'Academy Score', 'Total',
  'TAs Scores', 'Numero de Participantes', 'Participación', 'Mentor Bonus', 'Group Bonus', 'Visto',
  'Contacted students with low nps', 'Report Data',
]);

const prop = (page, name) => page?.properties?.[name] ?? null;
const plain = (p) => (p?.[p?.type] ?? []).map?.((t) => t.plain_text ?? t.text?.content ?? '').join('').trim() || null;
const num = (p) => (typeof p?.number === 'number' && Number.isFinite(p.number) ? p.number : null);
const score = (p) => {
  const value = num(p);
  return value !== null && value >= 0 && value <= 10 ? Math.round(value * 100) / 100 : null;
};
const round2 = (value) => Math.round(value * 100) / 100;

/** Nombre sin mayúsculas, acentos ni espacios de más, para comparar personas escritas de distintas formas. */
export function normalizeName(name) {
  return String(name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** "Ana Uno: 9.31,Luis Dos: 9.08" → [{ name, score }]. */
export function parseTaScores(text) {
  return String(text ?? '').split(/,(?=[^,]*:)/).map((part) => {
    const index = part.lastIndexOf(':');
    if (index < 1) return null;
    const value = Number(part.slice(index + 1).trim());
    const name = part.slice(0, index).trim();
    return name && Number.isFinite(value) && value >= 0 && value <= 10 ? { name, score: round2(value) } : null;
  }).filter(Boolean);
}

/** Del reporte guardado en "Report Data": nombre del mentor y de los TA que tenía la cohorte en esa encuesta. */
export function parseReportNames(report) {
  const value = (key) => {
    const match = new RegExp(`^\\s*${key}\\s*:\\s*(.*?),?\\s*$`, 'mi').exec(String(report ?? ''));
    return match?.[1]?.trim() || null;
  };
  return { teacherName: value('Teacher_Name'), taNames: [value('TA_Name'), value('TA_2Name')].filter(Boolean) };
}

/**
 * Nombre del mentor según el resumen ("Sobre Ana Uno: 9.54"): la persona cuyo puntaje coincide con el del mentor
 * y que no es TA. null si no se puede saber.
 */
export function teacherNameFromSummary(summary, teacherScore, taNames = []) {
  if (teacherScore === null || teacherScore === undefined) return null;
  const tas = new Set(taNames.map(normalizeName));
  for (const match of String(summary ?? '').matchAll(/Sobre\s+(.+?):\s*(\d+(?:[.,]\d+)?)/g)) {
    const name = match[1].trim();
    if (Math.abs(Number(match[2].replace(',', '.')) - Number(teacherScore)) < 0.006 && !tas.has(normalizeName(name))) return name;
  }
  return null;
}

/** Página de la base "NPS Por cohorte" → { survey, taScores, reportNames }. null si está archivada. */
export function npsFromNotionPage(page) {
  if (page.archived || page.in_trash) return null;
  const created = prop(page, 'Date of Creation')?.date?.start ?? page.created_time ?? null;
  if (!created) return null;
  const report = plain(prop(page, 'Report Data'));
  const participants = num(prop(page, 'Numero de Participantes'));
  const participation = num(prop(page, 'Participación'));
  return {
    survey: {
      notion_page_id: page.id,
      nps_id: plain(prop(page, 'NPS ID')),
      academy_id: academyIdFromOption(prop(page, 'Academy')?.select?.name),
      cohort_notion_page_id: prop(page, 'Cohorts')?.relation?.[0]?.id ?? null,
      survey_date: String(created).slice(0, 10),
      teacher_score: score(prop(page, 'Teacher Score')),
      cohort_score: score(prop(page, 'Cohort Score')),
      academy_score: score(prop(page, 'Academy Score')),
      total_score: score(prop(page, 'Total')),
      participants: participants !== null && participants >= 0 && participants < 100000 ? Math.round(participants) : null,
      participation: participation !== null && participation >= 0 && participation <= 100 ? round2(participation) : null,
      mentor_bonus: Boolean(prop(page, 'Mentor Bonus')?.checkbox),
      group_bonus: Boolean(prop(page, 'Group Bonus')?.checkbox),
      seen: Boolean(prop(page, 'Visto')?.checkbox),
      contacted_low: Boolean(prop(page, 'Contacted students with low nps')?.checkbox),
      report_data: report,
      notion_last_edited: page.last_edited_time ?? null,
    },
    taScores: parseTaScores(plain(prop(page, 'TAs Scores'))),
    reportNames: parseReportNames(report),
  };
}

/**
 * Personas evaluadas en una encuesta: [{ role, name, email, score }].
 * - TA: los de "TAs Scores".
 * - Mentor: el nombre del reporte; si no hay, el del resumen; si no, el mentor actual de la cohorte.
 * `cohortMentors`: mentores de la cohorte ({ name, email, role }); `emailOf(name)`: email de un nombre, o null.
 */
export function surveyPeople({ survey, taScores, reportNames, summary = null, cohortMentors = [], emailOf = () => null }) {
  const people = taScores.map((ta) => ({ role: 'ta', name: ta.name, email: emailOf(ta.name), score: ta.score }));
  if (survey.teacher_score !== null) {
    const taNames = taScores.map((ta) => ta.name);
    const current = cohortMentors.find((m) => /mentor|teacher/i.test(m.role ?? '') && !/assistant/i.test(m.role ?? ''));
    const name = reportNames.teacherName ?? teacherNameFromSummary(summary, survey.teacher_score, taNames) ?? current?.name ?? null;
    if (name) {
      const sameAsCurrent = current && normalizeName(current.name) === normalizeName(name);
      people.push({ role: 'teacher', name, email: emailOf(name) ?? (sameAsCurrent ? current.email : null), score: survey.teacher_score });
    }
  }
  return people;
}

/** ¿Respondió alguien? Una encuesta con todo en cero y sin participación no cuenta para los promedios. */
export function isAnswered(survey) {
  const scores = [survey.teacher_score, survey.cohort_score, survey.academy_score, survey.total_score].map((v) => Number(v ?? 0));
  return scores.some((v) => v > 0) || Number(survey.participation ?? 0) > 0;
}

/** Tono de un puntaje: 'good' (9 o más), 'warn' (entre 8 y 9), 'bad' (menos de 8); null si no hay puntaje. */
export function npsTone(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (n >= NPS_GOOD) return 'good';
  return n >= NPS_ALERT ? 'warn' : 'bad';
}

const average = (values) => {
  const list = values.filter((v) => v !== null && v !== undefined && v !== '').map(Number);
  return list.length ? round2(list.reduce((sum, v) => sum + v, 0) / list.length) : null;
};

/** Promedios de un grupo de encuestas. Solo cuentan las respondidas. */
export function summarizeNps(surveys) {
  const answered = surveys.filter(isAnswered);
  const totals = answered.map((s) => s.total_score).filter((v) => v !== null && v !== undefined);
  return {
    surveys: surveys.length,
    answered: answered.length,
    unanswered: surveys.length - answered.length,
    teacher: average(answered.map((s) => s.teacher_score)),
    cohort: average(answered.map((s) => s.cohort_score)),
    academy: average(answered.map((s) => s.academy_score)),
    platform: average(answered.map((s) => s.platform_score)),
    total: average(totals),
    participation: average(answered.map((s) => s.participation)),
    goodShare: totals.length ? Math.round((totals.filter((v) => Number(v) >= NPS_GOOD).length / totals.length) * 100) : null,
  };
}

/** Evolución por mes ('YYYY-MM'), del más viejo al más nuevo. */
export function monthlyNps(surveys) {
  const months = new Map();
  for (const survey of surveys) {
    const month = String(survey.survey_date).slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(survey);
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, list]) => ({ month, ...summarizeNps(list) }));
}

/**
 * Ranking de personas para un rol ('teacher' | 'ta'). `people`: filas { survey_id, role, name, email, score };
 * `surveysById`: Map con las encuestas ya filtradas. Devuelve por persona: encuestas, promedio, último puntaje y
 * cuánto cambió respecto al anterior. Ordenado del promedio más bajo al más alto (lo que hay que mirar, primero).
 */
export function rankPeople(people, surveysById, role) {
  const groups = new Map();
  for (const person of people) {
    const survey = surveysById.get(person.survey_id);
    if (person.role !== role || !survey || person.score === null || person.score === undefined || !isAnswered(survey)) continue;
    const key = person.email || `n:${normalizeName(person.name)}`;
    if (!groups.has(key)) groups.set(key, { key, name: person.name, email: person.email ?? null, entries: [] });
    groups.get(key).entries.push({ date: survey.survey_date, score: Number(person.score) });
  }
  return [...groups.values()].map(({ entries, ...person }) => {
    const sorted = entries.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const last = sorted[sorted.length - 1];
    const previous = sorted[sorted.length - 2] ?? null;
    return {
      ...person,
      surveys: sorted.length,
      average: average(sorted.map((e) => e.score)),
      last: last.score,
      lastDate: last.date,
      change: previous ? round2(last.score - previous.score) : null,
    };
  }).sort((a, b) => a.average - b.average || a.name.localeCompare(b.name, 'es'));
}

/** Por cohorte: encuestas, promedio del total, última y cambio respecto a la anterior. De la última más baja a la más alta. */
export function npsByCohort(surveys) {
  const groups = new Map();
  for (const survey of surveys.filter(isAnswered)) {
    const key = survey.cohort_id ?? survey.cohort_slug ?? `p:${survey.id ?? survey.notion_page_id}`;
    if (!groups.has(key)) groups.set(key, { key, cohortId: survey.cohort_id ?? null, slug: survey.cohort_slug ?? 'Sin cohorte', program: survey.program ?? null, list: [] });
    groups.get(key).list.push(survey);
  }
  return [...groups.values()].map(({ list, ...cohort }) => {
    const sorted = list.sort((a, b) => String(a.survey_date).localeCompare(String(b.survey_date)));
    const last = sorted[sorted.length - 1];
    const previous = sorted[sorted.length - 2] ?? null;
    const lastTotal = last.total_score === null ? null : Number(last.total_score);
    return {
      ...cohort,
      surveys: sorted.length,
      average: average(sorted.map((s) => s.total_score)),
      last: lastTotal,
      lastDate: last.survey_date,
      change: previous && lastTotal !== null && previous.total_score !== null ? round2(lastTotal - Number(previous.total_score)) : null,
    };
  }).sort((a, b) => (a.last ?? 99) - (b.last ?? 99) || a.slug.localeCompare(b.slug, 'es'));
}

/**
 * Lo que pide atención: [{ survey, reasons }]. Motivos: puntaje bajo (total o mentor por debajo de 8), caída fuerte
 * respecto a la encuesta anterior de la misma cohorte (1 punto o más), participación baja (menos de 50 %),
 * sin respuestas y, si el puntaje es bajo, cuántos alumnos con nota baja faltan contactar (`pending`: Map id de
 * encuesta → cantidad). De la más nueva a la más vieja.
 */
export function npsAlerts(surveys, { pending = new Map() } = {}) {
  const idOf = (survey) => survey.id ?? survey.notion_page_id;
  const previousOf = new Map();
  const byCohort = new Map();
  for (const survey of [...surveys].sort((a, b) => String(a.survey_date).localeCompare(String(b.survey_date)))) {
    const key = survey.cohort_id ?? survey.cohort_slug;
    if (!key || !isAnswered(survey)) continue;
    if (byCohort.has(key)) previousOf.set(idOf(survey), byCohort.get(key));
    byCohort.set(key, survey);
  }
  const alerts = [];
  for (const survey of surveys) {
    const reasons = [];
    if (!isAnswered(survey)) {
      reasons.push('Sin respuestas');
    } else {
      const low = [['total', survey.total_score], ['mentor', survey.teacher_score]].filter(([, v]) => v !== null && v !== undefined && Number(v) < NPS_ALERT);
      if (low.length) reasons.push(`Puntaje bajo (${low.map(([label, v]) => `${label} ${Number(v)}`).join(', ')})`);
      const previous = previousOf.get(idOf(survey));
      if (previous && survey.total_score !== null && previous.total_score !== null) {
        const drop = round2(Number(previous.total_score) - Number(survey.total_score));
        if (drop >= BIG_DROP) reasons.push(`Bajó ${drop} respecto a la anterior`);
      }
      if (survey.participation !== null && survey.participation !== undefined && Number(survey.participation) < LOW_PARTICIPATION) {
        reasons.push(`Participación baja (${Math.round(Number(survey.participation))} %)`);
      }
      const missing = pending.get(survey.id) ?? 0;
      if (low.length && missing) reasons.push(`${missing} ${missing === 1 ? 'alumno' : 'alumnos'} con nota baja sin contactar`);
    }
    if (reasons.length) alerts.push({ survey, reasons });
  }
  return alerts.sort((a, b) => String(b.survey.survey_date).localeCompare(String(a.survey.survey_date)));
}

/** Filtra encuestas por fechas ('YYYY-MM-DD'), cohorte, programa, PM y sedes. Los filtros vacíos no aplican. */
export function filterSurveys(surveys, { from = null, to = null, cohortId = null, program = null, pm = null, academyIds = null } = {}) {
  return surveys.filter((s) => (!from || s.survey_date >= from)
    && (!to || s.survey_date <= to)
    && (!cohortId || Number(s.cohort_id) === Number(cohortId))
    && (!program || s.program === program)
    && (!pm || s.program_manager === pm)
    && (!academyIds || s.academy_id === null || s.academy_id === undefined || academyIds.includes(Number(s.academy_id))));
}

/**
 * Parte del resumen que le corresponde a una persona: la introducción, su propia sección ("Sobre <nombre>: …") y las
 * observaciones generales del final. Las secciones sobre otras personas (con su puntaje) se quitan.
 * Si el resumen no tiene secciones por persona, se devuelve entero.
 */
export function personalSummary(summary, personName) {
  const text = String(summary ?? '').trim();
  if (!text) return null;
  const marker = /^[ \t]*Sobre\s+(.+?):\s*\d+(?:[.,]\d+)?[ \t]*$/gm;
  const sections = [...text.matchAll(marker)];
  if (!sections.length) return text;

  const closing = /^[ \t]*Observaciones adicionales\b.*$/im.exec(text);
  const end = closing ? closing.index : text.length;
  const parts = [text.slice(0, sections[0].index).trim()];
  const mine = normalizeName(personName);
  sections.forEach((section, i) => {
    const stop = Math.min(sections[i + 1]?.index ?? text.length, Math.max(end, section.index));
    if (normalizeName(section[1]) === mine) parts.push(text.slice(section.index, stop).trim());
  });
  if (closing) parts.push(text.slice(end).trim());
  return parts.filter(Boolean).join('\n\n');
}

/**
 * Completa las personas evaluadas con la base de mentores de Notion (`directory`: [{ name, email, status }]).
 * El NPS a veces trae solo el nombre de pila ("Daniela") o una mención escrita ("@Ricardo Lence"):
 * se busca primero por email, después por nombre completo y, si es un solo nombre, por un único mentor
 * con ese nombre de pila. Devuelve las filas con `name` y `email` corregidos y `mentor` (la ficha encontrada o null).
 */
export function resolvePeople(people, directory) {
  const byEmail = new Map();
  const byName = new Map();
  const byFirst = new Map();
  for (const m of directory) {
    if (m.email) byEmail.set(m.email.toLowerCase(), m);
    const full = normalizeName(m.name);
    if (full) byName.set(full, m);
    const first = full.split(' ')[0];
    if (first) byFirst.set(first, byFirst.has(first) ? null : m); // null = hay más de uno: ambiguo
  }
  return people.map((person) => {
    const clean = String(person.name ?? '').replace(/^@+/, '').trim();
    const key = normalizeName(clean);
    const mentor = (person.email && byEmail.get(person.email.toLowerCase()))
      ?? byName.get(key)
      ?? (key && !key.includes(' ') ? byFirst.get(key) ?? null : null)
      ?? null;
    // Con ficha encontrada, su email es el que identifica a la persona: así no aparece dos veces
    // cuando una encuesta trae otro email o ninguno.
    return { ...person, name: mentor?.name ?? clean, email: mentor?.email ?? person.email ?? null, mentor };
  });
}
