// Calcula cuántos proyectos esperan corrección en cada cohorte en curso y lo guarda en Supabase.
// Va en segundo plano porque una cohorte con micro-cohortes necesita una consulta por cada una.
import { createStaffTokenProvider } from '../integrations/fourGeeks/auth.js';
import { fetchMicroCohortIds, fetchDeliveredPendingTasks, fetchActiveStudentIds, fetchCohortProgress, fetchCohortModules } from '../integrations/fourGeeks/assignments.js';

const BATCH = 4;

/**
 * Total de una cohorte: entregas esperando revisión de SUS alumnos activos.
 * - Si tiene micro-cohortes se consultan solo las micro-cohortes (los proyectos cuelgan de ellas); si no, la cohorte.
 * - Las micro-cohortes se comparten entre cohortes: solo cuentan las entregas de los alumnos de esta.
 * - Cada entrega cuenta una sola vez.
 * Devuelve { total, micros, students }.
 */
export async function countForCohort({ client, cohortId, cohortSlug }) {
  const [micros, students] = await Promise.all([client.microCohortIds(cohortId), client.activeStudentIds(cohortSlug)]);
  const onlyMicros = micros.filter((id) => id !== cohortId);
  const ids = onlyMicros.length ? onlyMicros : [cohortId];
  const tasks = new Set();
  for (let i = 0; i < ids.length; i += BATCH) {
    const lists = await Promise.all(ids.slice(i, i + BATCH).map((id) => client.pendingTasks(id)));
    for (const list of lists) for (const task of list) if (students.has(task.userId)) tasks.add(task.id);
  }
  return { total: tasks.size, micros: onlyMicros.length, students: students.size };
}

/**
 * Recorre las cohortes (con `bc_cohort_id` y `academy_id`) y guarda el total de cada una.
 * Si una falla, se anota y se sigue con las demás: su número anterior no se toca.
 */
export async function syncProjectsToReview({ cohorts, clientFor, saveCount, saveProgress = null, now, log = () => {} }) {
  const result = { updated: 0, failed: 0, skipped: 0 };
  for (const cohort of cohorts) {
    if (!cohort.bc_cohort_id || !cohort.academy_id) {
      result.skipped += 1;
      continue;
    }
    try {
      const { total, micros, students } = await countForCohort({
        client: clientFor(cohort.academy_id), cohortId: Number(cohort.bc_cohort_id), cohortSlug: cohort.slug,
      });
      await saveCount(cohort.id, total, now.toISOString());
      result.updated += 1;
      log(`${cohort.slug}: ${total} por corregir (${students} alumnos activos, ${micros} micro-cohortes)`);
    } catch (error) {
      result.failed += 1;
      log(`${cohort.slug}: no se pudo calcular: ${error.message}`);
    }
    // Módulo y día: aparte, para que un fallo acá no afecte el conteo.
    if (saveProgress && clientFor(cohort.academy_id).progress) {
      try {
        const progress = await clientFor(cohort.academy_id).progress(Number(cohort.bc_cohort_id));
        await saveProgress(cohort.id, progress);
        log(`${cohort.slug}: módulo ${progress.currentModule ?? '—'}${progress.moduleName ? ` (${progress.moduleName})` : ''}, día ${progress.currentDay ?? '—'}`);
      } catch (error) {
        log(`${cohort.slug}: no se pudo leer el módulo: ${error.message}`);
      }
    }
  }
  return result;
}

const MODULE_NAMES_ENABLED = true;

/** Arma todo desde las variables de entorno. `onlyBcCohortId` limita a una cohorte (para probar). */
export async function runProjectsSync({ env = process.env, now = new Date(), log = () => {}, studentRepo, onlyBcCohortId = null }) {
  const apiUrl = env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
  const academyIds = (env.ACADEMY_IDS_NOTION || env.ACADEMY_IDS || '6').split(',').map((id) => Number(id.trim())).filter(Boolean);
  const tokenProvider = createStaffTokenProvider({
    apiUrl, email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
  });
  // Las micro-cohortes se repiten entre cohortes: cada lista se pide una sola vez por corrida.
  const taskLists = new Map();
  const moduleCache = new Map();
  const clientFor = (academyId) => ({
    // Módulo actual con su nombre (el programa de cada cohorte se pide una sola vez por corrida).
    progress: async (cohortId) => {
      const token = await tokenProvider.get();
      const { cohort, ...progress } = await fetchCohortProgress({ apiUrl, token, academyId, cohortId });
      // Nombre: la lista de asistencia de esta cohorte (micro-programas en su orden), en la posición elegida.
      let moduleName = null;
      if (MODULE_NAMES_ENABLED && Number.isInteger(progress.currentModule) && progress.currentModule > 0) {
        const modules = await fetchCohortModules({ apiUrl, token, academyId, cohort, cache: moduleCache }).catch(() => []);
        const m = modules[progress.currentModule - 1];
        if (m?.name) moduleName = m.group ? `${m.group} · ${m.name}` : m.name;
      }
      return { ...progress, moduleName };
    },
    microCohortIds: async (cohortId) => fetchMicroCohortIds({ apiUrl, token: await tokenProvider.get(), academyId, cohortId }),
    activeStudentIds: async (cohortSlug) => fetchActiveStudentIds({ apiUrl, token: await tokenProvider.get(), academyId, cohortSlug }),
    pendingTasks: (cohortId) => {
      const key = `${academyId}:${cohortId}`;
      if (!taskLists.has(key)) {
        taskLists.set(key, tokenProvider.get().then((token) => fetchDeliveredPendingTasks({ apiUrl, token, academyId, cohortId })));
      }
      return taskLists.get(key);
    },
  });
  let cohorts = await studentRepo.listOpenCohorts(academyIds);
  if (onlyBcCohortId) cohorts = cohorts.filter((c) => Number(c.bc_cohort_id) === Number(onlyBcCohortId));
  log(`${cohorts.length} cohortes en curso`);
  return syncProjectsToReview({
    cohorts, clientFor, now, log,
    saveCount: (id, total, at) => studentRepo.saveProjectsToReview(id, total, at),
    saveProgress: (id, progress) => studentRepo.saveCohortProgress(id, progress),
  });
}
