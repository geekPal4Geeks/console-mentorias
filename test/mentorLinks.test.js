import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestAbbrev, cleanAbbrev, personSlug, uniqueSlug, serviceStatuses, requestInScope, pendingInScope, activationChanges } from '../src/domain/mentorLinks.js';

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

test('enlace propio: se puede pedir si la agenda se comparte con otros servicios o lleva a otro sitio', () => {
  const services = [{ service_id: 1 }, { service_id: 2 }, { service_id: 3 }, { service_id: 4 }];
  const profiles = [
    { id: 10, slug: 'ana-lopez', bc_status: 'ACTIVE', service_ids: [1, 2], booking_url: 'https://calendly.com/ana' },
    { id: 11, slug: 'ana-lopez-m', bc_status: 'ACTIVE', service_ids: [3], booking_url: 'https://calendly.com/ana-mock' },
    { id: 12, slug: 'ana-lopez-c', bc_status: 'ACTIVE', service_ids: [4], booking_url: 'https://panel.ejemplo.com/reservar/ana-lopez-c' },
  ];
  const rows = serviceStatuses({ services, profiles, links: [], requests: [{ service_id: 2, kind: 'enlace' }], bookingBase: 'https://panel.ejemplo.com/' });
  assert.deepEqual(rows.map((r) => [r.canRequestLink, r.linkReason, r.pendingKind]), [
    [true, 'compartida', null],
    [false, 'compartida', 'enlace'], // ya lo pidió
    [true, 'externo', null],
    [false, null, null], // ya tiene su enlace en la plataforma
  ]);
});

test('reserva del enlace propio: conserva el slug si la agenda es solo de ese servicio; si la comparte, reserva uno nuevo', async () => {
  const { reserveOwnLink } = await import('../src/application/mentorRequests.js');
  const inserted = [];
  const repo = {
    linksFor: async () => [],
    listAbbrevs: async () => [{ service_id: 2, abbrev: 'mock' }],
    takenSlugs: async () => new Set(['ana-lopez', 'ana-lopez-mock']),
    insertLinks: async (rows) => inserted.push(...rows),
  };
  const person = { email: 'Ana@x.com', userId: 7, firstName: 'Ana', lastName: 'López' };
  assert.equal(await reserveOwnLink({ repo, person, service: { service_id: 3 }, profile: { slug: 'ana-lopez-m', service_ids: [3] } }), 'ana-lopez-m');
  assert.equal(inserted.length, 0);
  assert.equal(await reserveOwnLink({ repo, person, service: { service_id: 2, name: 'Mock' }, profile: { slug: 'ana-lopez', service_ids: [1, 2] } }), 'ana-lopez-mock-2');
  assert.deepEqual(inserted, [{ email: 'ana@x.com', user_id: 7, service_id: 2, slug: 'ana-lopez-mock-2' }]);
});

test('aprobar un enlace propio: separa el servicio en una agenda nueva, o solo cambia el enlace si la agenda es suya', async () => {
  const { approveOwnLink } = await import('../src/application/mentorRequests.js');
  const { buildMentorProfilePayload } = await import('../src/integrations/fourGeeks/mentorship.js');
  const calls = [];
  const deps = {
    academyId: '6',
    link: (slug) => `https://panel.ejemplo.com/reservar/${slug}`,
    buildPayload: buildMentorProfilePayload,
    create: async (payload) => calls.push(['crear', payload.slug, payload.services, payload.booking_url, payload.price_per_hour, payload.syllabus]),
    update: async (id, changes) => calls.push(['cambiar', id, changes]),
  };
  const request = { service_id: 2, user_id: 7, email: 'ana@x.com', slug: 'ana-lopez-mock' };
  const shared = { id: 10, slug: 'ana-lopez', services: [{ id: 1 }, { id: 2 }, { id: 3 }], syllabus: [{ id: 40 }], price_per_hour: 20 };
  assert.equal(await approveOwnLink({ request, oldProfile: shared, ...deps }), 'separada');
  assert.deepEqual(calls, [
    ['crear', 'ana-lopez-mock', [2], 'https://panel.ejemplo.com/reservar/ana-lopez-mock', 20, [40]],
    ['cambiar', 10, { services: [1, 3] }],
  ]);
  calls.length = 0;
  const alone = { id: 11, slug: 'ana-lopez-m', services: [2], price_per_hour: 20 };
  assert.equal(await approveOwnLink({ request: { ...request, slug: 'ana-lopez-m' }, oldProfile: alone, ...deps }), 'enlace');
  assert.deepEqual(calls, [['cambiar', 11, { booking_url: 'https://panel.ejemplo.com/reservar/ana-lopez-m' }]]);
});

test('dirección local: desde ahí no se escriben enlaces en 4Geeks', async () => {
  const { isLocalAppUrl } = await import('../src/domain/booking.js');
  for (const url of ['http://localhost:3000', 'http://127.0.0.1:3999', 'http://192.168.1.20:3000', 'http://10.0.0.5', 'http://app.localhost', 'no-es-una-url']) {
    assert.equal(isLocalAppUrl(url), true, url);
  }
  for (const url of ['https://console-mentorias.vercel.app', 'https://panel.ejemplo.com/']) assert.equal(isLocalAppUrl(url), false, url);
});

test('solicitudes pendientes según las sedes del staff', () => {
  const requests = [
    { status: 'pendiente', academy_id: 6 },
    { status: 'pendiente', academy_id: '6' },
    { status: 'pendiente', academy_id: 9 },
    { status: 'pendiente', academy_id: null },
    { status: 'aprobada', academy_id: 6 },
  ];
  assert.equal(pendingInScope(requests, [6]), 3);
  assert.equal(pendingInScope(requests, [9]), 2);
  assert.equal(pendingInScope([], [6]), 0);
  assert.equal(requestInScope({ academy_id: 9 }, [6]), false);
});

test('avisos del enlace: compartido y que lleva a otro sitio pueden darse a la vez, también en una agenda inactiva', () => {
  const services = [{ service_id: 1 }, { service_id: 2 }, { service_id: 3 }];
  const profiles = [
    { id: 10, slug: 'ana', bc_status: 'ACTIVE', service_ids: [1, 2], booking_url: 'https://calendly.com/ana' },
    { id: 11, slug: 'ana-c', bc_status: 'INNACTIVE', service_ids: [3], booking_url: 'https://calendly.com/ana-c' },
  ];
  const rows = serviceStatuses({ services, profiles, links: [], requests: [], bookingBase: 'https://panel.ejemplo.com' });
  assert.deepEqual(rows.map((r) => [r.shared, r.external, r.fixedOnActivate]), [
    [true, true, false],
    [true, true, false],
    [false, true, true],
  ]);
});

test('activar una agenda de un solo servicio también pasa su enlace a la plataforma', () => {
  const app = 'https://panel.ejemplo.com';
  assert.deepEqual(activationChanges({ profile: { slug: 'ana-c', service_ids: [3], booking_url: 'https://calendly.com/ana' }, appUrl: app }),
    { status: 'ACTIVE', booking_url: 'https://panel.ejemplo.com/reservar/ana-c' });
  // Ya lleva a la plataforma, la comparte con otros servicios o se aprueba desde una copia local: solo se activa.
  assert.deepEqual(activationChanges({ profile: { slug: 'ana-c', service_ids: [3], booking_url: 'https://panel.ejemplo.com/reservar/ana-c' }, appUrl: app }), { status: 'ACTIVE' });
  assert.deepEqual(activationChanges({ profile: { slug: 'ana', service_ids: [1, 2], booking_url: 'https://calendly.com/ana' }, appUrl: app }), { status: 'ACTIVE' });
  assert.deepEqual(activationChanges({ profile: { slug: 'ana-c', service_ids: [3], booking_url: 'https://calendly.com/ana' }, appUrl: 'http://localhost:3000' }), { status: 'ACTIVE' });
});

test('sala de respaldo: la toma de la agenda preferida o de otra del mentor; null si ninguna la tiene', async () => {
  const { findBackupMeetingUrl } = await import('../src/application/mentorRequests.js');
  const full = { 1: { online_meeting_url: '' }, 2: { online_meeting_url: 'https://meet.example.com/ana' }, 3: { online_meeting_url: 'https://meet.example.com/otra' } };
  const getProfile = async (p) => { if (p.id === 9) throw new Error('403'); return full[p.id]; };
  assert.equal(await findBackupMeetingUrl({ profiles: [{ id: 9 }, { id: 1 }, { id: 2 }, { id: 3 }], getProfile }), 'https://meet.example.com/ana');
  assert.equal(await findBackupMeetingUrl({ profiles: [{ id: 2 }, { id: 3 }], getProfile, preferId: 3 }), 'https://meet.example.com/otra');
  assert.equal(await findBackupMeetingUrl({ profiles: [{ id: 1 }], getProfile }), null);
});

test('agenda nueva: lleva la sala de respaldo si se conoce', async () => {
  const { buildMentorProfilePayload } = await import('../src/integrations/fourGeeks/mentorship.js');
  const base = { academyId: 6, userId: 1, email: 'a@x.test', slug: 'ana-gp', bookingUrl: 'https://p/reservar/ana-gp', serviceIds: [5], pricePerHour: 20 };
  assert.equal(buildMentorProfilePayload({ ...base, onlineMeetingUrl: 'https://meet.example.com/ana' }).online_meeting_url, 'https://meet.example.com/ana');
  assert.equal('online_meeting_url' in buildMentorProfilePayload(base), false);
});

test('activar: listado o solo con el enlace, según eligió el mentor', async () => {
  const { readListing } = await import('../src/domain/mentorLinks.js');
  const profile = { slug: 'ana', service_ids: [3], booking_url: 'https://panel.ejemplo.com/reservar/ana' };
  assert.equal(activationChanges({ profile, appUrl: 'https://panel.ejemplo.com', listing: 'UNLISTED' }).status, 'UNLISTED');
  assert.equal(activationChanges({ profile, appUrl: 'https://panel.ejemplo.com', listing: 'ACTIVE' }).status, 'ACTIVE');
  assert.equal(activationChanges({ profile, appUrl: 'https://panel.ejemplo.com' }).status, 'ACTIVE'); // solicitudes viejas
  assert.equal(readListing('UNLISTED'), 'UNLISTED');
  assert.equal(readListing('INVITED'), null);
});

test('horarios por servicio: solo cuentan los tipos con reglas cargadas', async () => {
  const { servicesWithHours } = await import('../src/domain/mentorLinks.js');
  const types = [{ id: 1, service_id: 3 }, { id: 2, service_id: 4 }, { id: 3, service_id: '5' }];
  assert.deepEqual([...servicesWithHours(types, [{ booking_type_id: 1 }, { booking_type_id: 3 }])].sort(), [3, 5]);
  const rows = serviceStatuses({ services: [{ service_id: 3 }, { service_id: 4 }], profiles: [], links: [], requests: [], withHours: new Set([3]) });
  assert.deepEqual(rows.map((r) => r.hasHours), [true, false]);
  assert.equal(serviceStatuses({ services: [{ service_id: 3 }], profiles: [], links: [], requests: [] })[0].hasHours, null);
});

test('mensajes de aprobación: servicio nuevo explica los pasos; activar dice quién puede reservar', async () => {
  const { approvalMessage, requestMessage } = await import('../src/application/mentorRequests.js');
  const nuevo = approvalMessage({ request: { kind: 'nuevo', service_name: 'GeekPAL' }, appUrl: 'https://p/', link: 'https://p/reservar/ana-gp' });
  assert.match(nuevo, /Todavía no está activa/);
  assert.match(nuevo, /https:\/\/p\/mi-agenda/);
  assert.match(nuevo, /Solicitar activar/);
  assert.match(approvalMessage({ request: { kind: 'activar', service_name: 'GeekPAL', listing: 'UNLISTED' }, appUrl: 'https://p' }), /Solo tus alumnos/);
  assert.match(approvalMessage({ request: { kind: 'activar', service_name: 'GeekPAL', listing: 'ACTIVE' }, appUrl: 'https://p', newLink: 'https://p/reservar/ana' }), /ahora lleva a la plataforma/);
  assert.match(requestMessage({ name: 'Ana', serviceName: 'GeekPAL', kind: 'activar', listing: 'UNLISTED', panelUrl: 'https://p/x' }), /solo para sus alumnos/);
});
