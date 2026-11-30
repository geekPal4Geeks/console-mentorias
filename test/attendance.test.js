import { test } from 'node:test';
import assert from 'node:assert/strict';
import { absencesFromLog, absencesOf } from '../src/domain/attendance.js';
import { fetchAttendanceLog } from '../src/integrations/fourGeeks/assignments.js';
import { syncProjectsToReview } from '../src/application/syncProjectsToReview.js';
import { cohortSummary } from '../src/domain/studentView.js';
import { riskAlerts } from '../src/domain/studentRisk.js';

const day = (present, absent, extra = {}) => ({ attendance_ids: present, unattendance_ids: absent, ...extra });

test('inasistencias: un día por cada lista en la que figura ausente; sin marca no cuenta', () => {
  const log = { 1: day([1], [2]), 2: day([1, 3], ['2']), 3: day([], [1, 2]), 4: day([], []), 5: null };
  assert.deepEqual(Object.fromEntries(absencesFromLog(log, [1, 2, 3, 4])), { 1: 1, 2: 3, 3: 0, 4: 0 });
});

test('inasistencias: días cargados juntos cuentan por separado, ids repetidos una vez, y presente gana a ausente', () => {
  const date = { liveclass_date: '2026-11-17T18:00:00Z' };
  const log = { 1: day([2], [1, 1], date), 2: day([2], [1], date), 3: day([1], [1]) };
  assert.equal(absencesFromLog(log).get(1), 2);
  assert.equal(absencesFromLog(log).get(2), 0);
});

test('inasistencias: si no se pasó ninguna lista no hay dato (no es lo mismo que 0)', () => {
  assert.equal(absencesFromLog({}, [1]), null);
  assert.equal(absencesFromLog(null, [1]), null);
  assert.equal(absencesFromLog({ 1: day([], []), 2: {} }, [1]), null);
});

test('se muestran las de 4Geeks, aunque sean 0; si no hay, las de Notion. También en alertas y totales', () => {
  assert.equal(absencesOf({ absences: 4, absences_4geeks: 0 }), 0);
  assert.equal(absencesOf({ absences: 4, absences_4geeks: null }), 4);
  assert.equal(absencesOf({ absences: null }), null);
  assert.equal(riskAlerts({ absences: 2, absences_4geeks: 13 })[0].level, 'danger');
  assert.deepEqual(riskAlerts({ absences: 13, absences_4geeks: 0 }), []);
  const active = { educational_status: 'Active' };
  assert.equal(cohortSummary([{ ...active, absences: 2, absences_4geeks: 5 }, { ...active, absences: 3 }]).absences, 8);
});

test('asistencia de 4Geeks: pide el registro de la cohorte y rechaza una respuesta que no lo es', async () => {
  let seen;
  const reply = (body) => async (url) => { seen = url; return { ok: true, json: async () => body }; };
  const load = (body) => fetchAttendanceLog({ apiUrl: 'https://api.test', token: 't', academyId: 6, cohortId: 900, fetchImpl: reply(body) });
  assert.deepEqual(await load({ 1: day([1], []) }), { 1: day([1], []) });
  assert.equal(seen, 'https://api.test/admissions/academy/cohort/900/log');
  assert.deepEqual(await load(null), {});
  await assert.rejects(load([]), /no trae el registro/);
});

test('la sincronización guarda las inasistencias; en prework las deja vacías y, si falla la lectura, no toca lo guardado', async () => {
  const run = async (status, attendanceLog) => {
    const saved = [];
    const logs = [];
    const result = await syncProjectsToReview({
      cohorts: [{ id: 3, bc_cohort_id: 900, academy_id: 6, slug: 'ficticia-1', status }],
      clientFor: () => ({
        microCohortIds: async () => [], activeStudentIds: async () => new Set([1, 2]), pendingTasks: async () => [], attendanceLog,
      }),
      now: new Date('2026-11-30T10:00:00Z'), log: (m) => logs.push(m), saveCount: async () => {},
      saveAbsences: async (id, counts, at) => saved.push([id, counts && Object.fromEntries(counts), at]),
    });
    assert.equal(result.updated, 1);
    return { saved, logs };
  };
  const at = '2026-11-30T10:00:00.000Z';
  const lists = async () => ({ 1: day([1], [2]) });
  assert.deepEqual((await run('Active', lists)).saved, [[3, { 1: 0, 2: 1 }, at]]);
  assert.deepEqual((await run('Prework', lists)).saved, [[3, null, at]]);
  assert.deepEqual((await run('Active', async () => ({}))).saved, [[3, null, at]]);
  const failed = await run('Active', async () => { throw new Error('error 500'); });
  assert.deepEqual(failed.saved, []);
  assert.ok(failed.logs.some((m) => m.includes('no se pudieron calcular las inasistencias')));
});
