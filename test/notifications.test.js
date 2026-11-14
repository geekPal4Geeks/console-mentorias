import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingCreatedMessages } from '../src/domain/notifications.js';
import { notifyByEmail } from '../src/application/notifyBooking.js';

const base = {
  typeName: 'GeekCARE', mentorName: 'Lucía Belén', menteeName: 'Ana Pérez', startsAt: '2026-11-16T09:00:00Z',
  studentTimezone: 'America/Caracas', mentorTimezone: 'Europe/Madrid', topic: 'Repasar el proyecto',
  myBookingsUrl: 'https://app.test/mis-reservas', agendaUrl: 'https://app.test/mi-agenda', meetUrl: 'https://s.4geeks.com/mentor/meet/lucia',
};

test('cada uno ve la hora en su zona y el alumno recibe el link para cancelar', () => {
  const { student, mentor } = bookingCreatedMessages(base);
  assert.match(student, /Reservaste una mentoría de GeekCARE\* con Lucía Belén/);
  assert.match(student, /05:00 \(hora de Caracas\)/);
  assert.match(student, /<https:\/\/app\.test\/mis-reservas\|Mis reservas>/);
  assert.match(mentor, /Te reservaron una mentoría de GeekCARE\* con Ana Pérez/);
  assert.match(mentor, /10:00 \(hora de Madrid\)/);
  assert.match(mentor, /Tema:\* Repasar el proyecto/);
});

test('al reprogramar el texto lo dice', () => {
  const { student, mentor } = bookingCreatedMessages({ ...base, rescheduled: true });
  assert.match(student, /Reprogramaste/);
  assert.match(mentor, /Te reprogramaron/);
});

test('si alguien no está en Slack, avisa al otro igual', async () => {
  const sent = [];
  const slack = {
    lookupUserIdByEmail: async (email) => (email === 'mentor@example.com' ? 'U123' : null),
    sendDirectMessage: async (userId, text) => sent.push({ userId, text }),
  };
  const results = await notifyByEmail({
    slack,
    recipients: [
      { role: 'alumno', email: 'alumno@example.com', text: 'a' },
      { role: 'mentor', email: 'mentor@example.com', text: 'm' },
    ],
  });
  assert.deepEqual(results.map((r) => r.status), ['no_esta_en_slack', 'enviado']);
  assert.deepEqual(sent, [{ userId: 'U123', text: 'm' }]);
});

test('un error de Slack no corta el envío al otro', async () => {
  const slack = {
    lookupUserIdByEmail: async () => 'U1',
    sendDirectMessage: async (userId, text) => { if (text === 'a') throw new Error('ratelimited'); },
  };
  const results = await notifyByEmail({
    slack, recipients: [{ role: 'alumno', email: 'a@x', text: 'a' }, { role: 'mentor', email: 'm@x', text: 'm' }],
  });
  assert.deepEqual(results.map((r) => r.status), ['error', 'enviado']);
});

import { chainResolvers } from '../src/application/notifyBooking.js';
import { createNotionSlackDirectory } from '../src/integrations/notionSlackDirectory.js';

test('usa el Slack ID de Notion antes que la búsqueda por email en Slack', async () => {
  const resolve = chainResolvers([
    { name: 'notion', find: async (email) => (email === 'alumno@example.com' ? 'U_NOTION' : null) },
    { name: 'slack', find: async () => 'U_SLACK' },
  ]);
  assert.deepEqual(await resolve('alumno@example.com'), { id: 'U_NOTION', source: 'notion' });
  assert.deepEqual(await resolve('mentor@example.com'), { id: 'U_SLACK', source: 'slack' });
});

test('si Notion falla, sigue con Slack', async () => {
  const resolve = chainResolvers([
    { name: 'notion', find: async () => { throw new Error('caído'); } },
    { name: 'slack', find: async () => 'U_SLACK' },
  ]);
  assert.deepEqual(await resolve('a@x'), { id: 'U_SLACK', source: 'slack' });
});

test('lee el Slack ID de Notion; si Email es texto, reintenta con ese filtro', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body.filter);
    if (body.filter.email) return { ok: false, status: 400, json: async () => ({}) };
    return {
      ok: true, status: 200,
      json: async () => ({ results: [{ properties: { 'Slack ID': { type: 'rich_text', rich_text: [{ plain_text: 'U123' }] } } }] }),
    };
  };
  const directory = createNotionSlackDirectory({ token: 't', databaseId: 'db', fetchImpl });
  assert.equal(await directory.findSlackIdByEmail('ana@example.com'), 'U123');
  assert.deepEqual(calls.map((f) => Object.keys(f)[1]), ['email', 'rich_text']);
});

import { bookingCancelledMessage } from '../src/domain/notifications.js';

test('si cancela el alumno, el mentor recibe el aviso en su hora y sabe si fue tarde', () => {
  const text = bookingCancelledMessage({
    cancelledBy: 'student', typeName: 'GeekCARE', menteeName: 'Ana Pérez', mentorName: 'Lucía',
    startsAt: '2026-11-16T09:00:00Z', timezone: 'Europe/Madrid', late: true, agendaUrl: 'https://app.test/mi-agenda',
  });
  assert.match(text, /Ana Pérez canceló su mentoría de GeekCARE/);
  assert.match(text, /10:00 \(hora de Madrid\)/);
  assert.match(text, /cancelación tarde/);
});

test('si cancela el mentor, el alumno recibe el link para reservar de nuevo', () => {
  const text = bookingCancelledMessage({
    cancelledBy: 'mentor', typeName: 'GeekCARE', menteeName: 'Ana', mentorName: 'Lucía Belén',
    startsAt: '2026-11-16T09:00:00Z', timezone: 'America/Caracas', rebookUrl: 'https://app.test/reservar/luciabelen?tipo=2',
  });
  assert.match(text, /Lucía Belén canceló tu mentoría/);
  assert.match(text, /05:00 \(hora de Caracas\)/);
  assert.match(text, /<https:\/\/app\.test\/reservar\/luciabelen\?tipo=2\|Reservar de nuevo>/);
});
