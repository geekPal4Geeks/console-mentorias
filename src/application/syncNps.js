// Copia las encuestas de NPS de Notion ("NPS Por cohorte") a Supabase. Solo lee Notion.
// EN PAUSA: las encuestas salen de 4Geeks (syncNpsSurveys.js). Correrlo pisaría esos puntajes. Se conserva hasta
// decidir si el resumen y las marcas se vuelven a traer de Notion.
import { npsFromNotionPage, surveyPeople, normalizeName, NPS_PROPERTIES } from '../domain/nps.js';
import { parseCohortMentors } from '../domain/studentView.js';

const DAY = 86400000;

/**
 * - Trae todas las filas (son pocas y livianas) y las guarda.
 * - El resumen de cada encuesta es un comentario de su página: se pide solo para las que todavía no lo tienen
 *   (las de los últimos `recentDays` días o, con `full`, todas), hasta `maxComments` por corrida.
 * - Arma las personas evaluadas (mentor y TA) y busca su email por el nombre.
 * `mentors`: [{ name, email }] conocidos por la app, para completar emails.
 */
export async function syncNps({ notion, repo, databaseId, mentors = [], full = false, recentDays = 90, maxComments = 150, now = new Date(), log = () => {} }) {
  if (!databaseId) throw new Error('[syncNps] falta NOTION_DATABASE_NPS_ID');
  const syncedAt = new Date(now).toISOString();

  const [pages, cohorts] = await Promise.all([notion.queryAll(databaseId, { properties: NPS_PROPERTIES }), repo.listCohortsForNps()]);
  const cohortByPage = new Map(cohorts.map((c) => [c.notion_page_id, c]));
  const parsed = pages.map(npsFromNotionPage).filter(Boolean);

  await repo.upsertSurveys(parsed.map(({ survey }) => {
    const cohort = cohortByPage.get(survey.cohort_notion_page_id) ?? null;
    return {
      ...survey,
      cohort_id: cohort?.id ?? null,
      cohort_slug: cohort?.slug ?? null,
      program: cohort?.program ?? null,
      program_manager: cohort?.program_manager ?? null,
      academy_id: cohort?.academy_id ?? survey.academy_id,
      synced_at: syncedAt,
    };
  }));

  // Resúmenes que faltan (comentarios de la página).
  const index = await repo.listSurveyIndex();
  const stored = new Map(index.map((row) => [row.notion_page_id, row]));
  const since = new Date(new Date(now).getTime() - recentDays * DAY).toISOString().slice(0, 10);
  const missing = index
    .filter((row) => !row.summary && (full || row.survey_date >= since))
    .sort((a, b) => String(b.survey_date).localeCompare(String(a.survey_date)))
    .slice(0, maxComments);
  let summaries = 0;
  let commentErrors = 0;
  for (const row of missing) {
    try {
      const texts = await notion.listComments(row.notion_page_id);
      if (texts.length) {
        row.summary = texts.join('\n\n');
        await repo.setSummary(row.id, row.summary);
        summaries += 1;
      }
    } catch (error) {
      commentErrors += 1;
      if (commentErrors === 1) log(`NPS: no se pudieron leer comentarios (${error.message}). La integración de Notion necesita permiso para leer comentarios.`);
      if (commentErrors >= 3) break;
    }
  }

  // Emails por nombre: mentores de todas las cohortes y mentores de la app.
  const directory = new Map();
  const remember = (name, email) => {
    const key = normalizeName(name);
    if (key && email && !directory.has(key)) directory.set(key, String(email).toLowerCase());
  };
  const cohortMentors = new Map(cohorts.map((c) => [c.notion_page_id, parseCohortMentors(c.mentors_text)]));
  for (const list of cohortMentors.values()) for (const m of list) remember(m.name, m.email);
  for (const m of mentors) remember(m.name, m.email);
  const emailOf = (name) => directory.get(normalizeName(name)) ?? null;

  const people = [];
  const surveyIds = [];
  for (const item of parsed) {
    const row = stored.get(item.survey.notion_page_id);
    if (!row) continue;
    surveyIds.push(row.id);
    for (const person of surveyPeople({ ...item, summary: row.summary, cohortMentors: cohortMentors.get(item.survey.cohort_notion_page_id) ?? [], emailOf })) {
      people.push({ survey_id: row.id, ...person });
    }
  }
  // Una misma persona no puede repetirse en una encuesta con el mismo rol.
  const unique = [...new Map(people.map((p) => [`${p.survey_id}|${p.role}|${p.name}`, p])).values()];
  await repo.replacePeople(surveyIds, unique);

  const withoutEmail = unique.filter((p) => !p.email).length;
  const withoutCohort = parsed.filter(({ survey }) => !cohortByPage.has(survey.cohort_notion_page_id)).length;
  log(`NPS: ${parsed.length} encuestas copiadas; ${summaries} resúmenes nuevos (${missing.length - summaries} sin comentario todavía); ${unique.length} evaluaciones de personas, ${withoutEmail} sin email; ${withoutCohort} encuestas de cohortes que no están en la app.`);
  return { surveys: parsed.length, summaries, people: unique.length, peopleWithoutEmail: withoutEmail, surveysWithoutCohort: withoutCohort, commentErrors };
}

/** Arma todo desde las variables de entorno. Lo usan `npm run sync:nps` y la ruta programada. */
export async function runNpsSync({ env = process.env, full = false, maxComments, now = new Date(), log = () => {}, deps }) {
  const { createNotionClient, createNpsRepository, createBookingRepository, createSupabase } = deps;
  const supabase = createSupabase({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  return syncNps({
    notion: createNotionClient({ token: env.NOTION_API_TOKEN }),
    repo: createNpsRepository(supabase),
    databaseId: env.NOTION_DATABASE_NPS_ID,
    mentors: await createBookingRepository(supabase).listMentorsBasic(),
    full,
    maxComments: maxComments ?? (full ? 5000 : 150),
    now,
    log,
  });
}
