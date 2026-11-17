// Diagnóstico de "proyectos por corregir": muestra, para una cohorte y cada micro-cohorte, qué devuelve 4Geeks
// con distintos filtros. Solo imprime números (ningún nombre ni email).
// Uso: node --env-file=.env scripts/inspect-projects.mjs --cohort 1606
import { createStaffTokenProvider } from '../src/integrations/fourGeeks/auth.js';
import { fetchMicroCohortIds } from '../src/integrations/fourGeeks/assignments.js';

const env = process.env;
const apiUrl = env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
const cohortId = Number(process.argv[process.argv.indexOf('--cohort') + 1]);
const academyId = Number(process.argv.includes('--academy') ? process.argv[process.argv.indexOf('--academy') + 1] : (env.ACADEMY_IDS || '6').split(',')[0]);
if (!cohortId) throw new Error('Falta --cohort <id de 4Geeks>');

const token = await createStaffTokenProvider({
  apiUrl, email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
}).get();

async function get(id, params) {
  const response = await fetch(`${apiUrl}/assignment/academy/cohort/${id}/task?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Token ${token}`, Academy: String(academyId) },
  });
  if (!response.ok) return { error: response.status };
  return response.json();
}
const total = (data) => (data.error ? `error ${data.error}` : Array.isArray(data) ? data.length : data.count);

const micros = await fetchMicroCohortIds({ apiUrl, token, academyId, cohortId });
console.log(`Cohorte ${cohortId} (academia ${academyId}): ${micros.length} micro-cohortes → ${micros.join(', ') || '—'}`);
console.log('id | todos los proyectos | entregados | entregados+revisión pendiente | lo mismo +ACTIVE | únicos (tareas / alumnos) | por estado de revisión');

const allTasks = new Set();
for (const id of [cohortId, ...micros.filter((m) => m !== cohortId)]) {
  const base = { task_type: 'PROJECT', limit: '1', offset: '0' };
  const [all, done, pending, pendingActive, list] = await Promise.all([
    get(id, base),
    get(id, { ...base, task_status: 'DONE' }),
    get(id, { ...base, task_status: 'DONE', revision_status: 'PENDING' }),
    get(id, { ...base, task_status: 'DONE', revision_status: 'PENDING', educational_status: 'ACTIVE' }),
    get(id, { task_type: 'PROJECT', task_status: 'DONE', revision_status: 'PENDING', limit: '500', offset: '0' }),
  ]);
  const rows = Array.isArray(list) ? list : (list.results ?? []);
  const taskIds = new Set(rows.map((t) => t.id));
  const students = new Set(rows.map((t) => t.user?.id));
  const byRevision = {};
  for (const t of rows) {
    const key = `${t.task_status}/${t.revision_status}`;
    byRevision[key] = (byRevision[key] ?? 0) + 1;
    allTasks.add(t.id);
  }
  console.log(`${id} | ${total(all)} | ${total(done)} | ${total(pending)} | ${total(pendingActive)} | ${taskIds.size} / ${students.size} | ${JSON.stringify(byRevision)}`);
}
console.log(`Tareas únicas entregadas con revisión pendiente, sumando todo: ${allTasks.size}`);
