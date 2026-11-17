import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestAbbrev, cleanAbbrev, personSlug, uniqueSlug, serviceStatuses } from '../src/domain/mentorLinks.js';

test('abreviatura sugerida por iniciales', () => {
  assert.equal(suggestAbbrev('Mentoría técnica'), 'mt');
  assert.equal(suggestAbbrev('Career Support'), 'cs');
  assert.equal(suggestAbbrev('Mock interview de 1 hora'), 'mi1h');
  assert.equal(suggestAbbrev('Python'), 'pyth');
  assert.equal(cleanAbbrev(' Téc-1 '), 'tec1');
  assert.equal(cleanAbbrev('---'), null);
});

test('slug de la persona con primera palabra del nombre y del apellido', () => {
  assert.equal(personSlug({ firstName: 'María José', lastName: 'Pérez Gómez' }), 'maria-perez');
  assert.equal(personSlug({ name: 'Ana Belén López' }), 'ana-lopez');
  assert.equal(personSlug({ name: '' }), 'mentor');
});

test('slug único agrega un número si ya existe', () => {
  assert.equal(uniqueSlug('maria-perez', 'mt', new Set()), 'maria-perez-mt');
  assert.equal(uniqueSlug('maria-perez', 'mt', new Set(['maria-perez-mt', 'maria-perez-mt-2'])), 'maria-perez-mt-3');
});

test('estado por servicio y si se puede pedir', () => {
  const services = [{ service_id: 1, name: 'Técnica' }, { service_id: 2, name: 'Carrera' }, { service_id: 3, name: 'Mock' }];
  const profiles = [
    { id: 10, slug: 'ana-lopez-t', bc_status: 'ACTIVE', service_ids: [1] },
    { id: 11, slug: 'ana-lopez-c', bc_status: 'INNACTIVE', service_ids: [2] },
  ];
  const rows = serviceStatuses({ services, profiles, links: [{ service_id: 3, slug: 'ana-lopez-m' }], requests: [] });
  assert.deepEqual(rows.map((r) => [r.status, r.slug, r.canRequest, r.kind]), [
    ['ACTIVE', 'ana-lopez-t', false, 'activar'],
    ['INNACTIVE', 'ana-lopez-c', true, 'activar'],
    ['NONE', 'ana-lopez-m', true, 'nuevo'],
  ]);
  const pending = serviceStatuses({ services, profiles, links: [], requests: [{ service_id: 3 }] });
  assert.equal(pending[2].canRequest, false);
  assert.equal(pending[2].pending, true);
});

test('reserva enlaces solo para servicios sin perfil ni enlace', async () => {
  const { ensureLinks, abbrevMap, requestMessage } = await import('../src/application/mentorRequests.js');
  const store = { links: [{ email: 'ana@x.com', service_id: 3, slug: 'ana-lopez-mi' }] };
  const repo = {
    async linksFor() { return store.links; },
    async listAbbrevs() { return [{ service_id: 2, abbrev: 'car' }]; },
    async takenSlugs() { return new Set(['ana-lopez-car', 'ana-lopez-mi']); },
    async insertLinks(rows) { store.links.push(...rows); },
  };
  const services = [{ service_id: 1, name: 'Mentoría técnica' }, { service_id: 2, name: 'Carrera' }, { service_id: 3, name: 'Mock interview' }, { service_id: 4, name: 'Tutoría' }];
  const profiles = [{ slug: 'ana-tec', service_ids: [1] }];
  const links = await ensureLinks({ repo, person: { email: 'Ana@x.com', firstName: 'Ana', lastName: 'López' }, services, profiles });
  assert.deepEqual(links.map((l) => [l.service_id, l.slug]), [[3, 'ana-lopez-mi'], [2, 'ana-lopez-car-2'], [4, 'ana-lopez-tuto']]);
  assert.equal(abbrevMap([{ service_id: 1, name: 'Mock interview' }, { service_id: 2, name: 'Mentoría individual' }], []).get(2), 'mi2');
  assert.match(requestMessage({ name: 'Ana', serviceName: 'Carrera', kind: 'nuevo', panelUrl: 'https://p/x' }), /dar mentorías de \*Carrera\*/);
});
