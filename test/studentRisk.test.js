import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riskAlerts, riskLevel, tooManyToReview } from '../src/domain/studentRisk.js';

const levels = (student, extra) => riskAlerts(student, extra).map((a) => [a.key, a.level]);

test('sin números preocupantes no hay alertas', () => {
  assert.deepEqual(riskAlerts({ absences: 4, projects_undelivered: 9 }), []);
  assert.deepEqual(riskAlerts({ absences: null, projects_undelivered: null }), []);
  assert.equal(riskLevel([]), 0);
});

test('inasistencias (máximo 15): amarillo desde 5, naranja desde 10, rojo desde 13', () => {
  assert.deepEqual(levels({ absences: 5 }), [['absences', 'warn']]);
  assert.deepEqual(levels({ absences: 10 }), [['absences', 'caution']]);
  assert.deepEqual(levels({ absences: 13 }), [['absences', 'danger']]);
  assert.equal(riskAlerts({ absences: 7 })[0].label, '7 de 15 inasistencias');
  assert.equal(riskAlerts({ absences: 15 })[0].label, '15 inasistencias (máximo 15)');
});

test('proyectos sin entregar: amarillo desde 10, naranja desde 20, rojo con más de 30', () => {
  assert.deepEqual(levels({ projects_undelivered: 10 }), [['undelivered', 'warn']]);
  assert.deepEqual(levels({ projects_undelivered: 20 }), [['undelivered', 'caution']]);
  assert.deepEqual(levels({ projects_undelivered: 30 }), [['undelivered', 'caution']]);
  assert.deepEqual(levels({ projects_undelivered: 31 }), [['undelivered', 'danger']]);
  assert.equal(riskAlerts({ projects_undelivered: 12 })[0].label, '12 sin entregar');
});

test('faltar a una mentoría reservada también cuenta, y lo más grave va primero', () => {
  const alerts = riskAlerts({ absences: 5, projects_undelivered: 40 }, { missedMentorships: 2 });
  assert.deepEqual(alerts.map((a) => [a.key, a.level]), [['undelivered', 'danger'], ['missedMentorships', 'caution'], ['absences', 'warn']]);
  assert.equal(riskAlerts({}, { missedMentorships: 1 })[0].label, 'Faltó a 1 mentoría');
  assert.equal(riskLevel(alerts), 3);
  assert.equal(riskLevel(riskAlerts({ absences: 10 })), 2);
  assert.equal(riskLevel(riskAlerts({ absences: 5 })), 1);
});

test('los umbrales se pueden cambiar', () => {
  const rules = { absences: { warn: 2, caution: 3, danger: 4 }, undelivered: { warn: 99, caution: 99, danger: 99 }, missedMentorships: { warn: 9, caution: 9, danger: 9 } };
  assert.deepEqual(riskAlerts({ absences: 1, projects_undelivered: 50 }, {}, rules), []);
  assert.equal(riskAlerts({ absences: 4 }, {}, rules)[0].level, 'danger');
});

test('una cohorte entra en alerta con más de 30 proyectos esperando corrección', () => {
  assert.equal(tooManyToReview(30), false);
  assert.equal(tooManyToReview(31), true);
  assert.equal(tooManyToReview(null), false);
  assert.equal(tooManyToReview(undefined), false);
});
