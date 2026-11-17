// Copia cohortes y alumnos de Notion a Supabase (parte 1 de la unificación con el dashboard).
// Notion sigue siendo la fuente: esto solo lee Notion y escribe en Supabase.
import {
  cohortFromNotionPage, studentFromNotionPage, invalidSkillCount, COHORT_PROPERTIES, STUDENT_PROPERTIES,
  mentorFromNotionPage, MENTOR_PROPERTIES,
} from '../domain/notionMapping.js';

const HOUR = 60 * 60 * 1000;

/**
 * `notion.queryAll(databaseId, { editedSince })`; `repo`: upsertCohorts, upsertStudents,
 * cohortIdsByNotionPage, lastStudentEdit.
 * `academyIds`: solo se copian cohortes y alumnos de esas academias (p. ej. [6, 7]).
 * `full`: trae todos los alumnos; si no, solo los editados desde la última sincronización (con 1 h de margen).
 */
export async function syncNotion({ notion, repo, cohortsDatabaseId, studentsDatabaseId, mentorsDatabaseId = null, academyIds, full = false, now = new Date(), log = () => {} }) {
  if (!cohortsDatabaseId || !studentsDatabaseId) {
    throw new Error('[syncNotion] faltan NOTION_DATABASE_COHORTS_ID y NOTION_DATABASE_STUDENTS_ID');
  }
  const allowed = new Set(academyIds.map(Number));
  const syncedAt = new Date(now).toISOString();

  // Cohortes: son pocas, se traen siempre todas (sus campos calculados no cambian la fecha de edición).
  const cohortPages = await notion.queryAll(cohortsDatabaseId, { properties: COHORT_PROPERTIES });
  const cohorts = cohortPages
    .map(cohortFromNotionPage)
    .filter((c) => c && allowed.has(c.academy_id))
    .map((c) => ({ ...c, synced_at: syncedAt }));
  await repo.upsertCohorts(cohorts);
  log(`Notion: ${cohorts.length} cohortes copiadas (de ${cohortPages.length} en la base).`);

  const cohortIds = await repo.cohortIdsByNotionPage();
  const last = full ? null : await repo.lastStudentEdit([...allowed]);
  const editedSince = last ? new Date(new Date(last).getTime() - HOUR).toISOString() : null;

  // La base de alumnos tiene cientos de propiedades calculadas: se piden solo las que se copian.
  const studentPages = await notion.queryAll(studentsDatabaseId, { editedSince, properties: STUDENT_PROPERTIES });
  const students = studentPages
    .map(studentFromNotionPage)
    .filter((s) => allowed.has(s.academy_id))
    .map((s) => ({ ...s, cohort_id: cohortIds.get(s.cohort_notion_page_id) ?? null, synced_at: syncedAt }));
  await repo.upsertStudents(students);

  const invalidSkills = studentPages.reduce((n, page) => n + invalidSkillCount(page), 0);
  if (invalidSkills) log(`Notion: ${invalidSkills} puntajes de skill review fuera de 0–5 no se copiaron (revisar en Notion).`);
  const withoutId = students.filter((s) => !s.user_id).length;
  log(`Notion: ${students.length} alumnos copiados${editedSince ? ' (editados desde la última vez)' : ' (todos)'}; ${withoutId} sin id de 4Geeks.`);
  // Mentores (opcional): su estado decide quién aparece en los promedios de NPS.
  let mentors = 0;
  if (mentorsDatabaseId) {
    const mentorPages = await notion.queryAll(mentorsDatabaseId, { properties: MENTOR_PROPERTIES });
    const rows = mentorPages.map(mentorFromNotionPage).filter(Boolean).map((m) => ({ ...m, synced_at: syncedAt }));
    await repo.upsertNotionMentors(rows);
    mentors = rows.length;
    log(`Notion: ${mentors} mentores copiados (${rows.filter((m) => m.status === '🔋').length} activos).`);
  }

  return { ...(mentorsDatabaseId ? { mentors } : {}), cohorts: cohorts.length, students: students.length, studentsWithoutUserId: withoutId, invalidSkills, incremental: Boolean(editedSince) };
}

/** Arma todo desde las variables de entorno. Lo usan `npm run sync:notion` y la ruta programada. */
export async function runNotionSync({ env = process.env, full = false, now = new Date(), log = () => {}, deps }) {
  const { createNotionClient, createSupabase, createStudentRepository } = deps;
  const notion = createNotionClient({ token: env.NOTION_API_TOKEN });
  const supabase = createSupabase({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  return syncNotion({
    notion,
    repo: createStudentRepository(supabase),
    cohortsDatabaseId: env.NOTION_DATABASE_COHORTS_ID,
    studentsDatabaseId: env.NOTION_DATABASE_STUDENTS_ID,
    mentorsDatabaseId: env.NOTION_DATABASE_MENTORS_ID || null,
    academyIds: (env.ACADEMY_IDS_NOTION || env.ACADEMY_IDS || '6').split(',').map((id) => Number(id.trim())).filter(Boolean),
    full,
    now,
    log,
  });
}
