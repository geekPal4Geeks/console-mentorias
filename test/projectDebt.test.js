import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUndelivered, isMandatory, debtByStudent, debtTotals } from '../src/domain/projectDebt.js';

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
  const t = (id, userId, mandatory) => ({ id, userId, mandatory });
  const client = {
    microCohortIds: async () => [11, 12],
    activeStudentIds: async () => new Set([1, 2]),
    projectTasks: async (id) => (id === 11
      ? { toReview: [{ id: 50, userId: 1 }], undelivered: [t(1, 1, true), t(2, 1, false), t(3, 9, true)] }
      : { toReview: [], undelivered: [t(1, 1, true), t(4, 2, true)] }),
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
