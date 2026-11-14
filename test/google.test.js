import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptToken, decryptToken } from '../src/integrations/google/tokenCrypto.js';
import { buildAuthUrl, buildBookingEvent, createGoogleClient } from '../src/integrations/google/googleCalendar.js';

test('el refresh token se cifra y se recupera, y no se lee con otra clave', () => {
  const enc = encryptToken('1//secreto', 'clave-a');
  assert.ok(!enc.includes('secreto'));
  assert.equal(decryptToken(enc, 'clave-a'), '1//secreto');
  assert.throws(() => decryptToken(enc, 'clave-b'));
});

test('pide acceso offline con libre/ocupado y el calendario propio de la app', () => {
  const url = new URL(buildAuthUrl({ clientId: 'cid', redirectUri: 'http://localhost:3000/api/google/callback', state: 'abc' }));
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('scope'), /calendar\.freebusy/);
  assert.match(url.searchParams.get('scope'), /calendar\.app\.created/);
  assert.doesNotMatch(url.searchParams.get('scope'), /calendar\.events/);
  assert.equal(url.searchParams.get('state'), 'abc');
});

test('el evento invita al alumno y lleva el link del meet', () => {
  const event = buildBookingEvent({
    title: 'Mentoría', description: 'Tema: x', startsAt: '2026-11-16T09:00:00Z', endsAt: '2026-11-16T09:15:00Z',
    meetUrl: 'https://s.4geeks.com/mentor/meet/ana', studentEmail: 'alumno@gmail.com', studentName: 'Alumno',
  });
  assert.deepEqual(event.attendees, [{ email: 'alumno@gmail.com', displayName: 'Alumno' }]);
  assert.equal(event.location, 'https://s.4geeks.com/mentor/meet/ana');
  assert.equal(event.start.dateTime, '2026-11-16T09:00:00.000Z');
});

test('crea el evento avisando a los invitados', async () => {
  let called;
  const fetchImpl = async (url, options) => { called = { url, options }; return { ok: true, status: 200, json: async () => ({ id: 'ev1' }) }; };
  const google = createGoogleClient({ clientId: 'c', clientSecret: 's', redirectUri: 'r', fetchImpl });
  const event = await google.createEvent('tok', 'cal@group.calendar.google.com', { summary: 'x' });
  assert.equal(event.id, 'ev1');
  assert.match(called.url, /calendars\/cal%40group\.calendar\.google\.com\/events\?sendUpdates=all/);
  assert.equal(called.options.headers.Authorization, 'Bearer tok');
});

test('un refresh token revocado devuelve el código de error de Google', async () => {
  const fetchImpl = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) });
  const google = createGoogleClient({ clientId: 'c', clientSecret: 's', redirectUri: 'r', fetchImpl });
  await assert.rejects(google.refreshAccessToken('x'), (error) => error.code === 'invalid_grant');
});

import { createMentorGoogle } from '../src/application/mentorGoogle.js';
import { encryptToken as enc } from '../src/integrations/google/tokenCrypto.js';

function fakeRepo(connection) {
  const calls = { errors: [], events: [] };
  return {
    calls,
    getGoogleConnection: async () => connection,
    setGoogleConnectionError: async (userId, message) => calls.errors.push(message),
    setBookingGoogleEvent: async (...args) => calls.events.push(args),
  };
}

test('sin conexión de Google no hay ocupados y no se crea evento', async () => {
  const mg = createMentorGoogle({ repo: fakeRepo(null), google: {}, secret: 'k' });
  assert.deepEqual(await mg.busy(1, 'a', 'b'), []);
  assert.equal(await mg.createEventForBooking(1, 'b1', {}), null);
});

test('si Google revocó el acceso, lo deja anotado para pedir reconectar', async () => {
  const repo = fakeRepo({ refresh_token_enc: enc('rt', 'k'), calendar_id: 'cal' });
  const google = { refreshAccessToken: async () => { const e = new Error('x'); e.code = 'invalid_grant'; throw e; } };
  const mg = createMentorGoogle({ repo, google, secret: 'k' });
  assert.deepEqual(await mg.busy(1, 'a', 'b'), []);
  assert.match(repo.calls.errors[0], /Vuelve a conectarla/);
});

test('crea el evento en el calendario de la app y guarda su id en la reserva', async () => {
  const repo = fakeRepo({ refresh_token_enc: enc('rt', 'k'), calendar_id: 'cal' });
  const google = { refreshAccessToken: async (rt) => `at-${rt}`, createEvent: async (at, cal) => ({ id: `${at}-${cal}-ev` }) };
  const mg = createMentorGoogle({ repo, google, secret: 'k' });
  assert.equal(await mg.createEventForBooking(1, 'b1', { summary: 'x' }), 'at-rt-cal-ev');
  assert.deepEqual(repo.calls.events, [['b1', 'cal', 'at-rt-cal-ev']]);
});
