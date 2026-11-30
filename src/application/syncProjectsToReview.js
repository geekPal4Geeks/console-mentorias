// Calcula cuántos proyectos esperan corrección en cada cohorte en curso y lo guarda en Supabase.
// Va en segundo plano porque una cohorte con micro-cohortes necesita una consulta por cada una.
import { createStaffTokenProvider } from '../integrations/fourGeeks/auth.js';
import { fetchMicroCohortIds, fetchProjectTasks, fetchProgramProjects, fetchActiveStudentIds, fetchCohortProgress, fetchCohortModules, fetchAttendanceLog } from '../integrations/fourGeeks/assignments.js';
import { absencesFromLog } from '../domain/attendance.js';
import { debtByStudent, debtTotals, withMandatory } from '../domain/projectDebt.js';

const BATCH = 4;

/**
 * Total de una cohorte: entregas esperando revisión de SUS alumnos activos.
 * - Si tiene micro-cohortes se consultan solo las micro-cohortes (los proyectos cuelgan de ellas); si no, la cohorte.
 * - Las micro-cohortes se comparten entre cohortes: solo cuentan las entregas de los alumnos de esta.
 * - Cada entrega cuenta una sola vez.
 * - `debts`: proyectos sin entregar de cada alumno (obligatorios y opcionales), solo si el cliente tiene projectTasks.
 *   Cuáles son opcionales sale del programa (programProjects). Si no se puede leer, no hay `debts` (queda `debtsError`):
 *   así no se pisa lo guardado con todo como obligatorio.
 * Devuelve { total, micros, students, debts, debtsError }.
 */
export async function countForCohort({ client, cohortId, cohortSlug }) {
  const [micros, students] = await Promise.all([client.microCohortIds(cohortId), client.activeStudentIds(cohortSlug)]);
  const onlyMicros = micros.filter((id) => id !== cohortId);
  const ids = onlyMicros.length ? onlyMicros : [cohortId];
  // Con projectTasks se aprovecha la misma recorrida para la deuda de proyectos de cada alumno.
  const load = client.projectTasks
    ? (id) => client.projectTasks(id)
    : async (id) => ({ toReview: await client.pendingTasks(id), undelivered: [] });
  const tasks = new Set();
  const undelivered = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const lists = await Promise.all(ids.slice(i, i + BATCH).map(load));
    for (const list of lists) {
      for (const task of list.toReview) if (students.has(task.userId)) tasks.add(task.id);
    }
    lists.forEach((list, j) => undelivered.push(...list.undelivered.map((task) => ({ ...task, cohortId: ids[i + j] }))));
  }
  const result = { total: tasks.size, micros: onlyMicros.length, students: students.size };
  if (!client.projectTasks) return result;
  try {
    const programs = new Map();
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      const lists = await Promise.all(batch.map((id) => client.programProjects(id, cohortSlug)));
      batch.forEach((id, j) => programs.set(id, lists[j]));
    }
    return { ...result, debts: debtByStudent(withMandatory(undelivered, programs), students) };
  } catch (error) {
    return { ...result, debtsError: error.message };
  }
}

/**
 * Recorre las cohortes (con `bc_cohort_id` y `academy_id`) y guarda el total de cada una.
 * Si una falla, se anota y se sigue con las demás: su número anterior no se toca.
 */
export async function syncProjectsToReview({ cohorts, clientFor, saveCount, saveProgress = null, saveDebts = null, saveAbsences = null, now, log = () => {} }) {
  const result = { updated: 0, failed: 0, skipped: 0 };
  for (const cohort of cohorts) {
    if (!cohort.bc_cohort_id || !cohort.academy_id) {
      result.skipped += 1;
      continue;
    }
    try {
      const { total, micros, students, debts, debtsError } = await countForCohort({
        client: clientFor(cohort.academy_id), cohortId: Number(cohort.bc_cohort_id), cohortSlug: cohort.slug,
      });
      await saveCount(cohort.id, total, now.toISOString());
      result.updated += 1;
      log(`${cohort.slug}: ${total} por corregir (${students} alumnos activos, ${micros} micro-cohortes)`);
      if (debtsError) log(`${cohort.slug}: no se pudo separar obligatorios y opcionales: ${debtsError}`);
      if (debts && saveDebts) {
        await saveDebts(cohort.id, debts, now.toISOString());
        const sum = debtTotals(debts);
        log(`${cohort.slug}: sin entregar ${sum.mandatory} obligatorios y ${sum.optional} opcionales`);
      }
    } catch (error) {
      result.failed += 1;
      log(`${cohort.slug}: no se pudo calcular: ${error.message}`);
    }
    // Inasistencias: aparte, para que un fallo acá no afecte lo demás. En prework se cargan a mano (no se pasa lista).
    if (saveAbsences && clientFor(cohort.academy_id).attendanceLog) {
      try {
        const client = clientFor(cohort.academy_id);
        const counts = cohort.status === 'Prework' ? null : absencesFromLog(
          await client.attendanceLog(Number(cohort.bc_cohort_id)), await client.activeStudentIds(cohort.slug),
        );
        await saveAbsences(cohort.id, counts, now.toISOString());
        log(`${cohort.slug}: ${counts ? `${[...counts.values()].reduce((sum, n) => sum + n, 0)} inasistencias` : 'sin asistencia de 4Geeks, quedan las de Notion'}`);
      } catch (error) {
        log(`${cohort.slug}: no se pudieron calcular las inasistencias: ${error.message}`);
      }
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
  const activeStudents = new Map();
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
    attendanceLog: async (cohortId) => fetchAttendanceLog({ apiUrl, token: await tokenProvider.get(), academyId, cohortId }),
    activeStudentIds: (cohortSlug) => {
      const key = `${academyId}:${cohortSlug}`;
      if (!activeStudents.has(key)) {
        activeStudents.set(key, tokenProvider.get().then((token) => fetchActiveStudentIds({ apiUrl, token, academyId, cohortSlug })));
      }
      return activeStudents.get(key);
    },
    programProjects: async (cohortId, macroSlug) => fetchProgramProjects({ apiUrl, token: await tokenProvider.get(), academyId, cohortId, macroSlug, cache: moduleCache }),
    projectTasks: (cohortId) => {
      const key = `${academyId}:${cohortId}`;
      if (!taskLists.has(key)) {
        taskLists.set(key, tokenProvider.get().then((token) => fetchProjectTasks({ apiUrl, token, academyId, cohortId })));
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
    saveAbsences: (id, counts, at) => studentRepo.saveAbsences(id, counts, at),
    saveDebts: (id, debts, at) => studentRepo.saveProjectDebts(id, debts, at),
  });
}
