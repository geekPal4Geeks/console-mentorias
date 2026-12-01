// Copia las encuestas de NPS de 4Geeks (BreatheCode) a Supabase: puntajes, participación, personas y respuestas.
// Lo que ya se había copiado de Notion (resumen y marcas) no se toca.
import { normalizeName } from '../domain/nps.js';
import {
  isCohortSurvey, surveyDay, surveyScores, answerFromBreathecode, participantCount, teamFromCohortUsers, peopleFromAnswers, teacherScore, splitAcademyScores,
} from '../domain/npsSurveys.js';
import { parseCohortMentors } from '../domain/studentView.js';
import { createStaffTokenProvider } from '../integrations/fourGeeks/auth.js';
import { fetchSurveys, fetchSurveyAnswers, fetchCohortTeam } from '../integrations/fourGeeks/feedback.js';

const DAY = 86400000;
const BATCH = 4;
// Desde antes de la primera encuesta en 4Geeks. La fecha que tenían en Notion no sirve de corte: en las más viejas
// es la del día en que se cargaron, no la de envío.
export const HISTORY_START = '2021-01-01';
// Plantillas de las encuestas de cohorte. En Latam, "default-template" se usó en envíos masivos que nunca se
// contaron como NPS de cohorte; España la sigue usando para las suyas.
const LATAM = 7;
export const templatesFor = (academyId) => (Number(academyId) === LATAM ? ['default-cohort'] : ['default-cohort', 'default-template']);

/**
 * - `full`: todo el histórico; si no, las encuestas de los últimos `recentDays` días (los alumnos responden después de enviada).
 * - Solo encuestas de cohortes que están en la app o que ya estaban copiadas.
 * - Si no se pueden leer las respuestas de una encuesta, se anota y sus datos anteriores no se tocan.
 * `clientFor(academyId)`: surveys(templateSlug, since), answers(surveyId), team(cohortSlug).
 * `mentors`: [{ name, email }] de la app, por si la persona ya no figura en la cohorte.
 */
export async function syncNpsSurveys({ academyIds, clientFor, repo, mentors = [], full = false, recentDays = 45, now = new Date(), log = () => {} }) {
  const syncedAt = now.toISOString();
  const since = full ? HISTORY_START : new Date(now.getTime() - recentDays * DAY).toISOString().slice(0, 10);
  const [cohorts, refs] = await Promise.all([repo.listCohortsForNps(), repo.listSurveyRefs()]);
  const cohortByBcId = new Map(cohorts.filter((c) => c.bc_cohort_id).map((c) => [Number(c.bc_cohort_id), c]));
  const cohortById = new Map(cohorts.map((c) => [c.id, c]));
  const storedByNpsId = new Map(refs.map((r) => [String(r.nps_id), r]));

  const directory = new Map();
  const remember = (name, email) => {
    const key = normalizeName(name);
    if (key && email && !directory.has(key)) directory.set(key, String(email).toLowerCase());
  };
  const cohortMentors = new Map(cohorts.map((c) => [c.id, parseCohortMentors(c.mentors_text)]));
  for (const list of cohortMentors.values()) for (const m of list) remember(m.name, m.email);
  for (const m of mentors) remember(m.name, m.email);
  const emailOf = (name) => directory.get(normalizeName(name)) ?? null;

  const work = new Map();
  for (const academyId of academyIds) {
    for (const template of templatesFor(academyId)) {
      for (const survey of await clientFor(academyId).surveys(template, since)) {
        const stored = storedByNpsId.get(String(survey.id)) ?? null;
        const cohort = cohortByBcId.get(Number(survey.cohort?.id)) ?? cohortById.get(stored?.cohort_id) ?? null;
        if (isCohortSurvey(survey) && (cohort || stored)) work.set(survey.id, { survey, academyId, cohort, stored });
      }
    }
  }

  const items = [...work.values()];
  const oldPeople = await repo.listPeople(items.map((i) => i.stored?.id).filter(Boolean));
  const teams = new Map();
  const teamOf = (academyId, slug) => {
    const key = `${academyId}:${slug}`;
    if (!teams.has(key)) teams.set(key, clientFor(academyId).team(slug).then((users) => teamFromCohortUsers(users, slug)));
    return teams.get(key);
  };

  const result = { surveys: 0, created: 0, failed: 0, answers: 0, people: 0, peopleWithoutEmail: 0, peopleWithoutRole: 0 };
  const process = async ({ survey, academyId, cohort, stored }) => {
    const [rawAnswers, team] = await Promise.all([clientFor(academyId).answers(survey.id), teamOf(academyId, survey.cohort.slug)]);
    const answers = rawAnswers.map(answerFromBreathecode);
    // Rol de quien ya no figura en la cohorte: el que tenía en esta encuesta o el que dice la cohorte en Notion.
    const roleOf = (name) => {
      const key = normalizeName(name);
      const before = oldPeople.find((p) => p.survey_id === stored?.id && normalizeName(p.name) === key)?.role;
      if (before) return before;
      const listed = (cohortMentors.get(cohort?.id) ?? []).find((m) => normalizeName(m.name) === key);
      if (!listed?.role) return null;
      return /assistant|^t\.?a\.?$/i.test(listed.role) ? 'ta' : 'teacher';
    };
    const { people, withoutRole } = peopleFromAnswers(answers, { team, roleOf, emailOf });
    const scores = surveyScores(survey);
    const surveyId = await repo.saveSurvey({
      nps_id: String(survey.id),
      academy_id: cohort?.academy_id ?? stored?.academy_id ?? academyId,
      cohort_id: cohort?.id ?? stored?.cohort_id ?? null,
      cohort_slug: cohort?.slug ?? stored?.cohort_slug ?? survey.cohort.slug,
      program: cohort?.program ?? stored?.program ?? null,
      program_manager: cohort?.program_manager ?? stored?.program_manager ?? null,
      survey_date: surveyDay(survey),
      ...scores,
      ...splitAcademyScores(answers, scores.academy_score),
      teacher_score: teacherScore(answers, people),
      participants: participantCount(answers),
      source: '4geeks',
      synced_at: syncedAt,
    });
    await repo.replaceAnswers(surveyId, answers);
    await repo.replacePeople([surveyId], people.map((p) => ({ survey_id: surveyId, ...p })));
    result.surveys += 1;
    if (!stored) result.created += 1;
    result.answers += answers.filter((a) => a.answered).length;
    result.people += people.length;
    result.peopleWithoutEmail += people.filter((p) => !p.email).length;
    result.peopleWithoutRole += withoutRole;
  };

  for (let i = 0; i < items.length; i += BATCH) {
    await Promise.all(items.slice(i, i + BATCH).map(async (item) => {
      try {
        await process(item);
      } catch (error) {
        result.failed += 1;
        log(`NPS: no se pudo copiar la encuesta ${item.survey.id}: ${error.message}`);
      }
    }));
  }
  log(`NPS: ${result.surveys} encuestas desde ${since} (${result.created} nuevas, ${result.failed} con error); ${result.answers} respuestas; ${result.people} evaluaciones de personas, ${result.peopleWithoutEmail} sin email y ${result.peopleWithoutRole} sin rol conocido (no se muestran).`);
  return result;
}

/** Arma todo desde las variables de entorno. Lo usan `npm run sync:nps` y la ruta programada. */
export async function runNpsSurveysSync({ env = process.env, full = false, now = new Date(), log = () => {}, repo, mentors = [] }) {
  const apiUrl = env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
  const academyIds = (env.ACADEMY_IDS_NOTION || env.ACADEMY_IDS || '6').split(',').map((id) => Number(id.trim())).filter(Boolean);
  const tokenProvider = createStaffTokenProvider({
    apiUrl, email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
  });
  const clientFor = (academyId) => ({
    surveys: async (templateSlug, since) => fetchSurveys({ apiUrl, token: await tokenProvider.get(), academyId, templateSlug, since }),
    answers: async (surveyId) => fetchSurveyAnswers({ apiUrl, token: await tokenProvider.get(), academyId, surveyId }),
    team: async (cohortSlug) => fetchCohortTeam({ apiUrl, token: await tokenProvider.get(), academyId, cohortSlug }),
  });
  return syncNpsSurveys({ academyIds, clientFor, repo, mentors, full, now, log });
}
