import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySession, summarizeSessions, SESSION_OUTCOME } from '../src/domain/sessionStats.js';

const row = (overrides) => ({
  mentor_id: 100, mentor: { name: 'Ana Pérez' }, bc_status: 'FAILED',
  mentor_present: false, mentee_present: false, ...overrides,
});

test('clasifica cada combinación de presencia', () => {
  assert.equal(classifySession(row({ mentor_present: true, mentee_present: true })), SESSION_OUTCOME.BOTH);
  assert.equal(classifySession(row({ mentor_present: true })), SESSION_OUTCOME.MENTOR_ONLY);
  assert.equal(classifySession(row({ mentee_present: true })), SESSION_OUTCOME.MENTEE_ONLY);
  assert.equal(classifySession(row({})), SESSION_OUTCOME.NOBODY);
});

test('cuenta las FAILED que en realidad se hicieron', () => {
  const { overall } = summarizeSessions([
    row({ bc_status: 'COMPLETED', mentor_present: true, mentee_present: true }),
    row({ mentor_present: true, mentee_present: true }),
    row({ mentor_present: true }),
  ]);
  assert.equal(overall.both, 2);
  assert.equal(overall.platformCompleted, 1);
  assert.equal(overall.failedButDone, 1);
  assert.equal(overall.mentor_only, 1);
});

test('ordena mentores con más sesiones de solo alumno primero', () => {
  const { mentors } = summarizeSessions([
    row({ mentor_id: 1, mentor: { name: 'A' }, mentor_present: true }),
    row({ mentor_id: 2, mentor: { name: 'B' }, mentee_present: true }),
  ]);
  assert.deepEqual(mentors.map((m) => m.name), ['B', 'A']);
});
