import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStaffTokenProvider } from '../src/integrations/fourGeeks/auth.js';
import { createMentorshipClient } from '../src/integrations/fourGeeks/mentorship.js';

const fakeResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  json: async () => body,
});

test('se loguea con email y contraseña y guarda el token', async () => {
  let logins = 0;
  const fetchImpl = async (url, options) => {
    assert.match(url, /\/auth\/login\/$/);
    assert.deepEqual(JSON.parse(options.body), { email: 'staff@example.com', password: 'secreto' });
    logins += 1;
    return fakeResponse(200, { token: `tok${logins}` });
  };
  const provider = createStaffTokenProvider({ apiUrl: 'https://api.test/v1', email: 'staff@example.com', password: 'secreto', fetchImpl });
  assert.equal(await provider.get(), 'tok1');
  assert.equal(await provider.get(), 'tok1');
  assert.equal(logins, 1);
});

test('vuelve a loguear cuando el token está por vencer', async () => {
  let logins = 0;
  const fetchImpl = async () => {
    logins += 1;
    return fakeResponse(200, { token: `tok${logins}`, expires_at: '2026-11-13T10:00:00Z' });
  };
  let clock = new Date('2026-11-13T09:00:00Z');
  const provider = createStaffTokenProvider({ apiUrl: 'https://api.test/v1', email: 'a', password: 'b', fetchImpl, now: () => clock });
  assert.equal(await provider.get(), 'tok1');
  clock = new Date('2026-11-13T09:58:00Z');
  assert.equal(await provider.get(), 'tok2');
});

test('usa el token fijo si está configurado, sin loguear', async () => {
  const fetchImpl = async () => { throw new Error('no debería llamar a la API'); };
  const provider = createStaffTokenProvider({ apiUrl: 'x', fixedToken: 'fijo', fetchImpl });
  assert.equal(await provider.get(), 'fijo');
});

test('falla con un mensaje claro si el login es rechazado', async () => {
  const fetchImpl = async () => fakeResponse(400, { detail: 'invalid' });
  const provider = createStaffTokenProvider({ apiUrl: 'x', email: 'a', password: 'b', fetchImpl });
  await assert.rejects(provider.get(), /no se pudo iniciar sesión/);
});

test('ante un 401 de la API vuelve a loguear y reintenta una vez', async () => {
  let logins = 0;
  const fetchImpl = async (url, options) => {
    if (url.endsWith('/auth/login/')) {
      logins += 1;
      return fakeResponse(200, { token: `tok${logins}` });
    }
    if (options.headers.Authorization === 'Token tok1') return fakeResponse(401, {});
    return fakeResponse(200, { results: [], next: null });
  };
  const tokenProvider = createStaffTokenProvider({ apiUrl: 'https://api.test/v1', email: 'a', password: 'b', fetchImpl });
  const client = createMentorshipClient({ apiUrl: 'https://api.test/v1', tokenProvider, academyId: 6, fetchImpl });
  assert.deepEqual(await client.listMentors(), []);
  assert.equal(logins, 2);
});
