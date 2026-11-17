import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSession,
  normalizeMentor,
  createMentorshipClient,
  verifyStudentToken,
} from '../src/integrations/fourGeeks/mentorship.js';

// Estructura copiada de una respuesta real de BreatheCode, con datos ficticios.
const rawSession = {
  id: 1,
  status: 'COMPLETED',
  mentor: { id: 100, slug: 'mentor-ficticio', user: { email: 'mentor@example.com' } },
  service: { id: 8, slug: 'geekforce-mock-interview', duration: '2700.0' },
  mentee: { id: 200, email: 'alumno@example.com' },
  started_at: '2026-11-09T16:59:17Z',
  ended_at: '2026-11-09T18:30:33Z',
  mentor_joined_at: '2026-11-09T16:59:06Z',
  mentor_left_at: null,
  mentee_left_at: '2026-11-09T18:30:31Z',
};

const fakeResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  json: async () => body,
});

test('normaliza una sesión con alumno', () => {
  const s = normalizeSession(rawSession);
  assert.equal(s.mentorId, 100);
  assert.equal(s.menteeId, 200);
  assert.equal(s.serviceId, 8);
  assert.equal(s.mentorJoinedAt, '2026-11-09T16:59:06Z');
  assert.equal(s.menteeJoinedAt, '2026-11-09T16:59:17Z');
});

test('el mentor cuenta como presente si escribió un resumen aunque no haya hora de entrada', () => {
  const s = normalizeSession({ ...rawSession, status: 'FAILED', mentor_joined_at: null, summary: 'Repasamos el proyecto' });
  assert.equal(s.mentorPresent, true);
});

test('el alumno cuenta como presente si solo hay hora de salida', () => {
  const s = normalizeSession({ ...rawSession, started_at: null });
  assert.equal(s.menteePresent, true);
  assert.equal(s.menteeJoinedAt, null);
});

test('sin started_at, la sesión se ubica en el tiempo con la primera marca disponible', () => {
  const s = normalizeSession({ ...rawSession, started_at: null, mentor_joined_at: null });
  assert.equal(s.occurredAt, '2026-11-09T18:30:33Z');
});

test('una sesión sin alumno no tiene hora de entrada del alumno', () => {
  const s = normalizeSession({ ...rawSession, mentee: null });
  assert.equal(s.menteeId, null);
  assert.equal(s.menteeJoinedAt, null);
});

test('normaliza un mentor y pasa duración y tolerancia a minutos', () => {
  const m = normalizeMentor({
    id: 100,
    slug: 'mentor-ficticio',
    user: { first_name: 'Ana', last_name: 'Pérez', email: 'mentor@example.com' },
    services: [{ id: 8, slug: 'mock', name: 'Mock', status: 'ACTIVE', duration: '2700.0', missed_meeting_duration: '600.0' }],
  });
  assert.equal(m.name, 'Ana Pérez');
  assert.equal(m.services[0].durationMinutes, 45);
  assert.equal(m.services[0].toleranceMinutes, 10);
});

test('recorre todas las páginas de sesiones', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (calls.length === 1) return fakeResponse(200, { results: [rawSession], next: 'https://api.test/page2' });
    return fakeResponse(200, { results: [{ ...rawSession, id: 2 }], next: null });
  };
  const client = createMentorshipClient({ apiUrl: 'https://api.test/v1', token: 't', academyId: 6, fetchImpl });
  const sessions = await client.listSessions({ mentorEmail: 'mentor@example.com' });
  assert.deepEqual(sessions.map((s) => s.id), [1, 2]);
  assert.match(calls[0], /mentor=mentor%40example.com/);
});

test('un token de alumno inválido devuelve null', async () => {
  const fetchImpl = async () => fakeResponse(401, {});
  const profile = await verifyStudentToken({ apiUrl: 'https://api.test/v1', studentToken: 'x', academyId: 6, fetchImpl });
  assert.equal(profile, null);
});

import { buildMentorProfilePayload, createMentorProfile } from '../src/integrations/fourGeeks/mentorship.js';

test('arma el cuerpo igual al formulario de 4Geeks', () => {
  const payload = buildMentorProfilePayload({
    academyId: '6', userId: '11970', email: 'mentor@example.com', slug: 'ana-mock',
    bookingUrl: 'https://app.test/reservar/ana-mock', serviceIds: ['8'], syllabusIds: ['338'], pricePerHour: '5',
  });
  assert.deepEqual(payload, {
    academy: 6, user: 11970, email: 'mentor@example.com', slug: 'ana-mock',
    booking_url: 'https://app.test/reservar/ana-mock', services: [8], price_per_hour: 5, one_line_bio: '', syllabus: [338],
  });
});

test('si 4Geeks rechaza el alta, el error trae su motivo', async () => {
  const fetchImpl = async () => ({ ok: false, status: 400, json: async () => ({ slug: ['mentor with this slug already exists.'] }) });
  await assert.rejects(
    createMentorProfile({ apiUrl: 'x', token: 't', academyId: 6, payload: {}, fetchImpl }),
    /already exists/,
  );
});

test('cambiar el estado manda slug, precio y servicios actuales', async () => {
  const { updateMentorStatus } = await import('../src/integrations/fourGeeks/mentorship.js');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : null });
    if (options.method === 'GET') return { ok: true, json: async () => ({ id: 766, slug: 'ana-mt', price_per_hour: 5, services: [{ id: 137 }] }) };
    return { ok: true, json: async () => ({ id: 766, status: 'INNACTIVE' }) };
  };
  await updateMentorStatus({ apiUrl: 'https://api', token: 't', academyId: 6, mentorId: 766, status: 'INNACTIVE', fetchImpl });
  assert.equal(calls[1].url, 'https://api/mentorship/academy/mentor/766');
  assert.equal(calls[1].method, 'PUT');
  assert.deepEqual(calls[1].body, { status: 'INNACTIVE', slug: 'ana-mt', price_per_hour: 5, services: [137] });
});
