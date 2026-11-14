import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canReadAcademyMentorships } from '../src/integrations/fourGeeks/access.js';

const respond = (status) => async () => ({ ok: status >= 200 && status < 300, status });

test('es staff si 4Geeks le deja leer las sesiones de la academia', async () => {
  assert.equal(await canReadAcademyMentorships({ apiUrl: 'x', token: 't', academyId: 6, fetchImpl: respond(200) }), true);
});

test('no es staff si 4Geeks responde 403', async () => {
  assert.equal(await canReadAcademyMentorships({ apiUrl: 'x', token: 't', academyId: 6, fetchImpl: respond(403) }), false);
});

test('manda el token del usuario y la academia en los headers', async () => {
  let seen;
  const fetchImpl = async (url, options) => { seen = options.headers; return { ok: true, status: 200 }; };
  await canReadAcademyMentorships({ apiUrl: 'x', token: 'abc', academyId: 6, fetchImpl });
  assert.deepEqual(seen, { Authorization: 'Token abc', Academy: '6' });
});

test('un error de la API no se confunde con falta de permiso', async () => {
  await assert.rejects(canReadAcademyMentorships({ apiUrl: 'x', token: 't', academyId: 6, fetchImpl: respond(500) }), /error 500/);
});

import { normalizeCurrentUser, roleInAcademy, getCurrentUser } from '../src/integrations/fourGeeks/access.js';

const rawUser = {
  id: 1, email: 'staff@example.com', first_name: 'Ana', last_name: 'Pérez',
  profile: { avatar_url: 'https://example.com/a.png' },
  roles: [
    { academy: { id: 6, slug: 'madrid-spain' }, role: 'country_manager' },
    { academy: { id: 7, slug: 'online' }, role: 'student' },
  ],
};

test('normaliza el usuario y sus roles por academia', () => {
  const user = normalizeCurrentUser(rawUser);
  assert.equal(user.name, 'Ana Pérez');
  assert.equal(roleInAcademy(user, 6), 'country_manager');
  assert.equal(roleInAcademy(user, '7'), 'student');
  assert.equal(roleInAcademy(user, 4), null);
});

test('un token inválido devuelve usuario null', async () => {
  const fetchImpl = async () => ({ ok: false, status: 401 });
  assert.equal(await getCurrentUser({ apiUrl: 'x', token: 't', fetchImpl }), null);
});

test('si tiene varios roles en la academia, usa el de mayor nivel', () => {
  const user = normalizeCurrentUser({
    ...rawUser,
    roles: [
      { academy: { id: 6 }, role: 'student' },
      { academy: { id: 6 }, role: 'academy_coordinator' },
      { academy: { id: 6 }, role: 'admin' },
    ],
  });
  assert.equal(roleInAcademy(user, 6), 'admin');
});
