import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncAcademy, sessionsSince, toBookingTypeRows } from '../src/application/syncMentorship.js';

const mentor = {
  id: 100,
  slug: 'mentor-ficticio',
  email: 'mentor@example.com',
  name: 'Ana Pérez',
  status: 'UNLISTED',
  services: [
    { id: 8, slug: 'mock', name: 'Mock', status: 'ACTIVE', durationMinutes: 45, toleranceMinutes: 10 },
    { id: 9, slug: 'viejo', name: 'Viejo', status: 'INNACTIVE', durationMinutes: 30, toleranceMinutes: 10 },
  ],
};

const session = (id, startedAt) => ({
  id, status: 'COMPLETED', mentorId: 100, serviceId: 8, menteeId: 200,
  occurredAt: startedAt, startedAt, endedAt: null, mentorJoinedAt: startedAt, menteeLeftAt: null,
});

function fakeRepo(lastStart = null) {
  const saved = { mentors: [], bookingTypes: [], sessions: [] };
  return {
    saved,
    upsertMentors: async (rows) => saved.mentors.push(...rows),
    upsertBookingTypes: async (rows) => saved.bookingTypes.push(...rows),
    upsertSessions: async (rows) => saved.sessions.push(...rows),
    lastSessionStart: async () => lastStart,
  };
}

test('sin sesiones guardadas, pide las de los últimos N días', () => {
  assert.equal(sessionsSince(null, '2026-11-13T00:00:00Z', 60), '2026-09-14T00:00:00.000Z');
});

test('con sesiones guardadas, pide desde un día antes de la última', () => {
  assert.equal(sessionsSince('2026-11-10T12:00:00Z', '2026-11-13T00:00:00Z', 60), '2026-11-09T12:00:00.000Z');
});

test('solo sincroniza los servicios activos como tipos de mentoría', () => {
  assert.deepEqual(toBookingTypeRows(mentor).map((r) => r.service_id), [8]);
});

test('guarda mentores, tipos y solo las sesiones desde la fecha pedida', async () => {
  const repo = fakeRepo();
  const client = {
    listMentors: async () => [mentor],
    // Simula una API que ignora el filtro de fecha.
    listSessions: async () => [session(1, '2026-11-10T10:00:00Z'), session(2, '2026-01-01T10:00:00Z')],
  };
  const result = await syncAcademy({ client, repo, academyId: '6', now: '2026-11-13T00:00:00Z' });
  assert.equal(repo.saved.mentors[0].academy_id, 6);
  assert.equal(repo.saved.bookingTypes.length, 1);
  assert.deepEqual(repo.saved.sessions.map((s) => s.id), [1]);
  assert.equal(result.sessions, 1);
});

test('si falla un mentor, sigue con los demás y lo informa', async () => {
  const repo = fakeRepo();
  const other = { ...mentor, id: 101, slug: 'otro', email: 'otro@example.com' };
  const client = {
    listMentors: async () => [mentor, other],
    listSessions: async ({ mentorEmail }) => {
      if (mentorEmail === 'mentor@example.com') throw new Error('error 500');
      return [session(3, '2026-11-12T10:00:00Z')];
    },
  };
  const result = await syncAcademy({ client, repo, academyId: '6', now: '2026-11-13T00:00:00Z' });
  assert.deepEqual(result.failures.map((f) => f.mentor), ['mentor-ficticio']);
  assert.deepEqual(repo.saved.sessions.map((s) => s.id), [3]);
});

test('no guarda sesiones sin ninguna marca de tiempo', async () => {
  const repo = fakeRepo();
  const empty = { ...session(4, null), occurredAt: null };
  const client = { listMentors: async () => [mentor], listSessions: async () => [empty, session(5, '2026-11-12T10:00:00Z')] };
  await syncAcademy({ client, repo, academyId: '6', now: '2026-11-13T00:00:00Z' });
  assert.deepEqual(repo.saved.sessions.map((s) => s.id), [5]);
});

test('solo los perfiles ACTIVE o UNLISTED quedan activos', async () => {
  const { toMentorRow } = await import('../src/application/syncMentorship.js');
  const row = (status) => toMentorRow({ id: 1, slug: 's', email: 'e', name: 'n', status }, 6, 'x').active;
  assert.equal(row('ACTIVE'), true);
  assert.equal(row('UNLISTED'), true);
  assert.equal(row('INNACTIVE'), false);
  assert.equal(row('INVITED'), false);
});
