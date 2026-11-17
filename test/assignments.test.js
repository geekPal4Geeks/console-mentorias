import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchDeliveredPendingTasks, fetchMicroCohortIds, fetchActiveStudentIds } from '../src/integrations/fourGeeks/assignments.js';
import { countForCohort, syncProjectsToReview } from '../src/application/syncProjectsToReview.js';

const respond = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const base = { apiUrl: 'https://api.test/v1', token: 'abc', academyId: 6, cohortId: 900 };

test('proyectos por corregir: pide los proyectos de alumnos activos y se queda con los entregados sin revisar', async () => {
  let seen;
  const rows = [
    { id: 1, user: { id: 77 }, task_type: 'PROJECT', task_status: 'DONE', revision_status: 'PENDING', delivered_at: '2026-11-11T16:09:26.601000Z' },
    { id: 6, task_type: 'PROJECT', task_status: 'DONE', revision_status: 'PENDING', delivered_at: null },
    { id: 2, task_type: 'PROJECT', task_status: 'DONE', revision_status: 'APPROVED' },
    { id: 3, task_type: 'PROJECT', task_status: 'PENDING', revision_status: 'PENDING' },
    { id: 4, task_type: 'EXERCISE', task_status: 'DONE', revision_status: 'PENDING', delivered_at: '2026-11-11T16:09:26Z' },
    { id: 5, task_type: 'PROJECT', task_status: 'DONE', revision_status: 'REJECTED' },
  ];
  const fetchImpl = async (url, options) => { seen = { url, headers: options.headers }; return respond(200, { count: 6, results: rows })(); };
  assert.deepEqual(await fetchDeliveredPendingTasks({ ...base, fetchImpl }), [{ id: 1, userId: 77 }]);
  assert.equal(seen.url, 'https://api.test/v1/assignment/academy/cohort/900/task?limit=500&offset=0&task_type=PROJECT&educational_status=ACTIVE');
  assert.deepEqual(seen.headers, { Authorization: 'Token abc', Academy: '6' });
  assert.deepEqual(await fetchDeliveredPendingTasks({ ...base, fetchImpl: respond(200, rows) }), [{ id: 1, userId: 77 }]);
});

test('si hay más de 500 proyectos, sigue pidiendo páginas', async () => {
  const offsets = [];
  const task = (id) => ({ id, task_type: 'PROJECT', task_status: 'DONE', revision_status: 'PENDING', delivered_at: '2026-11-11T16:09:26Z' });
  const fetchImpl = async (url) => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    offsets.push(offset);
    const results = offset === 0 ? Array.from({ length: 500 }, (_, i) => task(i)) : [task(900), task(901)];
    return respond(200, { count: 502, results })();
  };
  assert.equal((await fetchDeliveredPendingTasks({ ...base, fetchImpl })).length, 502);
  assert.deepEqual(offsets, [0, 500]);
});

test('si 4Geeks responde mal, falla con un error claro (el proceso lo anota y sigue)', async () => {
  await assert.rejects(fetchDeliveredPendingTasks({ ...base, fetchImpl: respond(403, {}) }), /error 403/);
  await assert.rejects(fetchDeliveredPendingTasks({ ...base, fetchImpl: respond(200, { otra: 'cosa' }) }), /no trae la lista/);
});

test('micro-cohortes: salen de la cohorte, vengan como objetos o como ids; sin ellas, lista vacía', async () => {
  assert.deepEqual(await fetchMicroCohortIds({ ...base, fetchImpl: respond(200, { id: 900, micro_cohorts: [{ id: 1817, slug: 'x' }, 1818, null] }) }), [1817, 1818]);
  assert.deepEqual(await fetchMicroCohortIds({ ...base, fetchImpl: respond(200, { id: 900 }) }), []);
});

test('alumnos activos de una cohorte: solo STUDENT y ACTIVE de ese slug', async () => {
  let seen;
  const rows = [
    { role: 'STUDENT', educational_status: 'ACTIVE', user: { id: 1 }, cohort: { slug: 'ficticia-1' } },
    { role: 'STUDENT', educational_status: 'DROPPED', user: { id: 2 }, cohort: { slug: 'ficticia-1' } },
    { role: 'TEACHER', educational_status: 'ACTIVE', user: { id: 3 }, cohort: { slug: 'ficticia-1' } },
    { role: 'STUDENT', educational_status: 'ACTIVE', user: { id: 4 }, cohort: { slug: 'otra' } },
  ];
  const fetchImpl = async (url) => { seen = url; return respond(200, rows)(); };
  const ids = await fetchActiveStudentIds({ apiUrl: 'https://api.test/v1', token: 't', academyId: 6, cohortSlug: 'ficticia-1', fetchImpl });
  assert.deepEqual([...ids], [1]);
  assert.equal(seen, 'https://api.test/v1/admissions/academy/cohort/user?cohorts=ficticia-1&roles=STUDENT&limit=500&offset=0');
});

const task = (id, userId) => ({ id, userId });

test('con micro-cohortes compartidas, cuentan solo las entregas de los alumnos de esta cohorte, una vez cada una', async () => {
  const lists = { 900: [task(99, 1)], 1817: [task(2, 1), task(3, 2), task(4, 50)], 1818: [], 1819: [task(4, 50), task(2, 1), task(5, 60)] };
  const asked = [];
  const client = {
    microCohortIds: async () => [1817, 1818, 1819, 900],
    activeStudentIds: async (slug) => { assert.equal(slug, 'ficticia-1'); return new Set([1, 2]); },
    pendingTasks: async (id) => { asked.push(id); return lists[id]; },
  };
  assert.deepEqual(await countForCohort({ client, cohortId: 900, cohortSlug: 'ficticia-1' }), { total: 2, micros: 3, students: 2 });
  assert.deepEqual(asked.sort(), [1817, 1818, 1819]);
});

test('una cohorte sin micro-cohortes se consulta directamente', async () => {
  const asked = [];
  const client = {
    microCohortIds: async () => [], activeStudentIds: async () => new Set([1]),
    pendingTasks: async (id) => { asked.push(id); return [task(1, 1), task(2, 1), task(3, 9)]; },
  };
  assert.deepEqual(await countForCohort({ client, cohortId: 900, cohortSlug: 'ficticia-1' }), { total: 2, micros: 0, students: 1 });
  assert.deepEqual(asked, [900]);
});

test('el proceso guarda cada total; si una cohorte falla, sigue con las demás y no pisa su número', async () => {
  const saved = [];
  const lines = [];
  const clientFor = () => ({
    microCohortIds: async (id) => { if (id === 2) throw new Error('caído'); return []; },
    activeStudentIds: async () => new Set([1]),
    pendingTasks: async () => [1, 2, 3, 4, 5].map((id) => task(id, 1)),
  });
  const result = await syncProjectsToReview({
    cohorts: [
      { id: 10, slug: 'ficticia-1', bc_cohort_id: 1, academy_id: 6 },
      { id: 20, slug: 'ficticia-2', bc_cohort_id: 2, academy_id: 6 },
      { id: 30, slug: 'ficticia-3', bc_cohort_id: null, academy_id: 6 },
    ],
    clientFor, now: new Date('2026-11-20T10:00:00Z'), log: (m) => lines.push(m),
    saveCount: async (...args) => saved.push(args),
  });
  assert.deepEqual(result, { updated: 1, failed: 1, skipped: 1 });
  assert.deepEqual(saved, [[10, 5, '2026-11-20T10:00:00.000Z']]);
  assert.match(lines[1], /ficticia-2: no se pudo calcular: caído/);
});

test('moduleForDay ubica el día dentro de los módulos según su duración', async () => {
  const { moduleForDay } = await import('../src/integrations/fourGeeks/assignments.js');
  const mods = [{ name: 'Intro', days: 3 }, { name: 'Python', days: 5 }, { name: 'RAG', days: 4 }];
  assert.deepEqual(moduleForDay(mods, 1), { position: 1, name: 'Intro' });
  assert.deepEqual(moduleForDay(mods, 3), { position: 1, name: 'Intro' });
  assert.deepEqual(moduleForDay(mods, 4), { position: 2, name: 'Python' });
  assert.deepEqual(moduleForDay(mods, 12), { position: 3, name: 'RAG' });
  assert.deepEqual(moduleForDay(mods, 40), { position: 3, name: 'RAG' });
  assert.equal(moduleForDay(mods, 0), null);
  assert.equal(moduleForDay([], 2), null);
});

test('los nombres de módulo aceptan etiquetas por idioma', async () => {
  const { fetchSyllabusModules, labelText } = await import('../src/integrations/fourGeeks/assignments.js');
  assert.equal(labelText({ us: 'Intro', es: 'Introducción' }), 'Introducción');
  assert.equal(labelText({ us: 'Intro' }), 'Intro');
  assert.equal(labelText('  RAG  '), 'RAG');
  assert.equal(labelText(null), null);
  const fetchImpl = async () => ({ ok: true, json: async () => ({ json: { days: [{ label: { us: 'A', es: 'Uno' }, duration_in_days: 4 }, { label: 'Dos' }, {}] } }) });
  const mods = await fetchSyllabusModules({ apiUrl: 'x', token: 't', academyId: 6, slug: 's', version: 1, fetchImpl });
  assert.deepEqual(mods, [{ name: 'Uno', days: 4 }, { name: 'Dos', days: 1 }, { name: null, days: 1 }]);
});

test('la lista de módulos sigue el orden de micro-cohortes de cada cohorte', async () => {
  const { fetchCohortModules } = await import('../src/integrations/fourGeeks/assignments.js');
  const cohorts = {
    10: { syllabus_version: { slug: 'agentic-engineering.v2', version: 1 } },
    11: { syllabus_version: { slug: 'agentic-workflows.v2', version: 1, name: 'Agentic Workflows' } },
  };
  const syllabi = {
    'agentic-engineering.v2': [{ label: 'Creating agents', replits: [1] }, { label: 'Sin contenido', replits: [], assignments: [] }, { label: { en: 'Giving agents a memory' }, assignments: [1] }],
    'agentic-workflows.v2': [{ label: 'Multi-agent systems', lessons: [1] }],
  };
  const fetchImpl = async (url) => {
    const c = url.match(/cohort\/(\d+)$/);
    const sy = url.match(/syllabus\/([^/]+)\/version/);
    const body = c ? cohorts[c[1]] : { json: { days: syllabi[decodeURIComponent(sy[1])] } };
    return { ok: true, json: async () => body };
  };
  const base = { apiUrl: 'x', token: 't', academyId: 6, fetchImpl };
  const a = await fetchCohortModules({ ...base, cohort: { micro_cohorts: [{ id: 10 }, { id: 11 }] } });
  assert.deepEqual(a.map((m) => `${m.group}|${m.name}`), ['Agentic Engineering|Creating agents', 'Agentic Engineering|Giving agents a memory', 'Agentic Workflows|Multi-agent systems']);
  const b = await fetchCohortModules({ ...base, cohort: { micro_cohorts: [10, 11], cohorts_order: '11,10' } });
  assert.equal(b[0].name, 'Multi-agent systems');
  assert.equal(b[2].name, 'Giving agents a memory');
});
