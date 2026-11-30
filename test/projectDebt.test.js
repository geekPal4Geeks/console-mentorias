import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUndelivered, isMandatory, debtByStudent, debtTotals, withMandatory } from '../src/domain/projectDebt.js';

test('sin entregar: solo proyectos en estado PENDING', () => {
  assert.equal(isUndelivered({ task_type: 'PROJECT', task_status: 'PENDING' }), true);
  assert.equal(isUndelivered({ task_type: 'PROJECT', task_status: 'DONE' }), false);
  assert.equal(isUndelivered({ task_type: 'EXERCISE', task_status: 'PENDING' }), false);
  assert.equal(isUndelivered(null), false);
});

test('obligatorio: lo que dice 4Geeks; sin el dato, cuenta como obligatorio', () => {
  assert.equal(isMandatory({ mandatory: true }), true);
  assert.equal(isMandatory({ mandatory: false }), false);
  assert.equal(isMandatory({}), true);
});

test('deuda por alumno: separa obligatorios y opcionales, sin repetir tareas y solo de los alumnos de la cohorte', () => {
  const tasks = [
    { id: 1, userId: 10, mandatory: true },
    { id: 2, userId: 10, mandatory: false },
    { id: 1, userId: 10, mandatory: true }, // la misma tarea en otra micro-cohorte
    { id: 3, userId: 10 }, // sin el dato: obligatorio
    { id: 4, userId: 99, mandatory: true }, // alumno de otra cohorte
  ];
  const debts = debtByStudent(tasks, new Set([10, 11]));
  assert.deepEqual(debts.get(10), { mandatory: 2, optional: 1 });
  assert.deepEqual(debts.get(11), { mandatory: 0, optional: 0 });
  assert.equal(debts.has(99), false);
  assert.deepEqual(debtTotals(debts), { mandatory: 2, optional: 1 });
});

test('la sincronización cuenta la deuda de los alumnos de la cohorte, una vez por tarea, y la guarda', async () => {
  const { countForCohort, syncProjectsToReview } = await import('../src/application/syncProjectsToReview.js');
  const t = (id, userId, slug) => ({ id, userId, slug });
  const client = {
    microCohortIds: async () => [11, 12],
    activeStudentIds: async () => new Set([1, 2]),
    programProjects: async (id, macroSlug) => {
      assert.equal(macroSlug, 'ficticia-1');
      return id === 11 ? [{ slug: 'api', mandatory: true }, { slug: 'extra', mandatory: false }] : [{ slug: 'web', mandatory: true }];
    },
    projectTasks: async (id) => (id === 11
      ? { toReview: [{ id: 50, userId: 1 }], undelivered: [t(1, 1, 'api'), t(2, 1, 'extra'), t(3, 9, 'api')] }
      : { toReview: [], undelivered: [t(1, 1, 'api'), t(4, 2, 'web')] }),
  };
  const { total, debts } = await countForCohort({ client, cohortId: 900, cohortSlug: 'ficticia-1' });
  assert.equal(total, 1);
  assert.deepEqual(Object.fromEntries(debts), { 1: { mandatory: 1, optional: 1 }, 2: { mandatory: 1, optional: 0 } });

  const saved = [];
  await syncProjectsToReview({
    cohorts: [{ id: 3, bc_cohort_id: 900, academy_id: 6, slug: 'ficticia-1' }],
    clientFor: () => client, now: new Date('2026-11-17T10:00:00Z'),
    saveCount: async () => {}, saveDebts: async (id, d, at) => saved.push([id, d.size, at]),
  });
  assert.deepEqual(saved, [[3, 2, '2026-11-17T10:00:00.000Z']]);

  // Sin el programa no se sabe qué es opcional: se guarda lo por corregir y la deuda anterior no se toca.
  const counts = [];
  const logs = [];
  const result = await syncProjectsToReview({
    cohorts: [{ id: 3, bc_cohort_id: 900, academy_id: 6, slug: 'ficticia-1' }],
    clientFor: () => ({ ...client, programProjects: async () => { throw new Error('error 500'); } }),
    now: new Date('2026-11-17T10:00:00Z'), log: (m) => logs.push(m),
    saveCount: async (id, total) => counts.push([id, total]), saveDebts: async () => saved.push('no debería'),
  });
  assert.deepEqual(result, { updated: 1, failed: 0, skipped: 0 });
  assert.deepEqual(counts, [[3, 1]]);
  assert.equal(saved.length, 1);
  assert.ok(logs.some((m) => m.includes('no se pudo separar')));
});

test('obligatorio u opcional sale del programa de su micro-cohorte; si no figura, del resto; si no se sabe, obligatorio', () => {
  const programs = new Map([
    [11, [{ slug: 'a', mandatory: false }, { slug: 'b', mandatory: true }]],
    [12, [{ slug: 'a', mandatory: true }, { slug: 'c', mandatory: false }, { slug: 'd', mandatory: true }, { slug: 'd', mandatory: false }]],
  ]);
  const flag = (slug, cohortId) => withMandatory([{ id: 1, userId: 1, slug, cohortId }], programs)[0].mandatory;
  assert.equal(flag('a', 11), false);
  assert.equal(flag('a', 12), true);
  assert.equal(flag('b', 11), true);
  assert.equal(flag('c', 11), false); // figura solo en la otra
  assert.equal(flag('a', 13), true); // las demás no coinciden: obligatorio
  assert.equal(flag('d', 12), true); // repetido con distinto valor: obligatorio
  assert.equal(flag('desconocido', 11), true);
  assert.equal(flag(null, 11), true);
});

test('proyectos del programa: se piden para la cohorte grande y se lee cuáles son opcionales', async () => {
  const { fetchProgramProjects } = await import('../src/integrations/fourGeeks/assignments.js');
  const urls = [];
  const replies = (syllabus, cohort = { syllabus_version: { slug: 'prog', version: 2 } }) => async (url) => {
    urls.push(url);
    return { ok: true, json: async () => (url.includes('/syllabus/') ? syllabus : cohort) };
  };
  const load = (fetchImpl) => fetchProgramProjects({ apiUrl: 'https://api.test', token: 't', academyId: 6, cohortId: 11, macroSlug: 'ficticia-1', fetchImpl });
  const json = { days: [{ assignments: [{ slug: 'a', mandatory: true }, { slug: 'b', mandatory: false }] }, {}, { assignments: ['c'] }] };
  const expected = [{ slug: 'a', mandatory: true }, { slug: 'b', mandatory: false }, { slug: 'c' }];
  assert.deepEqual(await load(replies({ json })), expected);
  assert.deepEqual(await load(replies({ json: JSON.stringify(json) })), expected);
  assert.equal(urls[1], 'https://api.test/admissions/academy/6/syllabus/prog/version/2?macro-cohort=ficticia-1');
  assert.deepEqual(await load(replies({}, {})), []);
  await assert.rejects(load(replies({ json: {} })), /no trae sus módulos/);
});

test('resumen de la cohorte: separa obligatorios y opcionales solo cuando ya se calcularon', async () => {
  const { cohortSummary, hasDebtSplit } = await import('../src/domain/studentView.js');
  const a = { educational_status: 'Active', projects_undelivered: 9, projects_pending_mandatory: 4, projects_pending_optional: 2 };
  const b = { educational_status: 'Active', projects_undelivered: 3, projects_pending_mandatory: 1, projects_pending_optional: 0 };
  const sinCalcular = { educational_status: 'Active', projects_undelivered: 5 };
  assert.equal(hasDebtSplit(a), true);
  assert.equal(hasDebtSplit(sinCalcular), false);
  assert.deepEqual(cohortSummary([a, b]).debt, { mandatory: 5, optional: 2 });
  assert.equal(cohortSummary([sinCalcular]).debt, null);
  assert.equal(cohortSummary([sinCalcular]).undelivered, 5);
});
