import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReminderDue, reminderDueHours, reminderHoursFor } from '../src/domain/reminders.js';
import { bookingReminderMessage } from '../src/domain/notifications.js';
import { createActionToken, verifyActionToken, reminderLinks } from '../src/application/reminderLinks.js';
import { sendDueReminders } from '../src/application/sendReminders.js';
import { cancelOpenBooking } from '../src/application/cancelBooking.js';

const SECRET = 'clave-de-prueba';
const booking = {
  id: 'b1', status: 'booked', starts_at: '2026-11-16T10:00:00Z', ends_at: '2026-11-16T10:30:00Z',
  created_at: '2026-11-10T09:00:00Z', reminder_sent_at: null,
  mentee_email: 'ana@example.com', mentee_name: 'Ana Pérez', mentee_timezone: 'America/Caracas', topic: 'Repasar el proyecto',
  mentor: { slug: 'lucia', name: 'Lucía Belén', email: 'lucia@example.com', timezone: 'Europe/Madrid' },
  booking_type: { name: 'GeekPal', service_slug: 'geekpal', late_cancellation_hours: null },
};

test('el recordatorio toca dentro de las 2 h previas, una sola vez y no si ya empezó', () => {
  assert.equal(isReminderDue(booking, '2026-11-16T07:59:00Z'), false);
  assert.equal(isReminderDue(booking, '2026-11-16T08:00:00Z'), true);
  assert.equal(isReminderDue(booking, '2026-11-16T09:59:00Z'), true);
  assert.equal(isReminderDue(booking, '2026-11-16T10:00:00Z'), false);
  assert.equal(isReminderDue({ ...booking, reminder_sent_at: '2026-11-16T08:00:00Z' }, '2026-11-16T08:05:00Z'), false);
  assert.equal(isReminderDue({ ...booking, status: 'cancelled_by_mentor' }, '2026-11-16T08:05:00Z'), false);
});

test('no recuerda una reserva hecha ya dentro de la ventana: acaba de recibir el aviso de reserva', () => {
  assert.equal(isReminderDue({ ...booking, created_at: '2026-11-16T08:30:00Z' }, '2026-11-16T08:35:00Z'), false);
});

test('el link firmado vale para esa reserva, persona y acción, y vence', () => {
  const token = createActionToken({ bookingId: 'b1', role: 'student', action: 'cancel', expiresAt: '2026-11-16T10:30:00Z' }, SECRET);
  assert.deepEqual(verifyActionToken(token, SECRET, '2026-11-16T09:00:00Z'), { bookingId: 'b1', role: 'student', action: 'cancel' });
  assert.equal(verifyActionToken(token, SECRET, '2026-11-16T10:31:00Z'), null);
  assert.equal(verifyActionToken(token, 'otra-clave', '2026-11-16T09:00:00Z'), null);
  assert.equal(verifyActionToken(`${token}x`, SECRET, '2026-11-16T09:00:00Z'), null);
  assert.equal(verifyActionToken('cualquier-cosa', SECRET), null);
});

test('no se puede cambiar el contenido del link sin romper la firma', () => {
  const token = createActionToken({ bookingId: 'b1', role: 'student', action: 'confirm', expiresAt: '2026-11-16T10:30:00Z' }, SECRET);
  const forged = Buffer.from(JSON.stringify({ b: 'b2', r: 'mentor', a: 'cancel', e: Date.parse('2026-11-16T10:30:00Z') })).toString('base64url');
  assert.equal(verifyActionToken(`${forged}.${token.split('.')[1]}`, SECRET, '2026-11-16T09:00:00Z'), null);
});

test('el mensaje del alumno va en su hora, con botones y el límite para cancelar a tiempo', () => {
  const links = reminderLinks({ appUrl: 'https://app.test/', bookingId: 'b1', role: 'student', expiresAt: booking.ends_at }, SECRET);
  const message = bookingReminderMessage({
    role: 'student', typeName: 'GeekPal', mentorName: 'Lucía Belén', menteeName: 'Ana Pérez', startsAt: booking.starts_at,
    timezone: 'America/Caracas', meetUrl: 'https://s.4geeks.com/mentor/meet/lucia', ...links,
    cancelDeadline: '2026-11-16T09:00:00Z', now: '2026-11-16T08:00:00Z',
  });
  assert.match(message.text, /con Lucía Belén es hoy a las 06:00\* \(hora de Caracas\)/);
  assert.match(message.text, /cancela antes de las 05:00/);
  const buttons = message.blocks[1].elements;
  assert.deepEqual(buttons.map((b) => b.text.text), ['Confirmar asistencia', 'Cancelar']);
  assert.match(buttons[0].url, /^https:\/\/app\.test\/api\/recordatorio\//);
  assert.match(buttons[1].url, /^https:\/\/app\.test\/recordatorio\//);
});

test('si ya pasó el límite, le dice al alumno que cancelar cuenta como tarde; al mentor le llega el tema', () => {
  const base = { typeName: 'Mock', mentorName: 'Lucía', menteeName: 'Ana', startsAt: booking.starts_at, meetUrl: 'https://m', confirmUrl: 'https://c', cancelUrl: 'https://x' };
  const student = bookingReminderMessage({ ...base, role: 'student', timezone: 'Europe/Madrid', cancelDeadline: '2026-11-16T04:00:00Z', now: '2026-11-16T08:00:00Z' });
  assert.match(student.text, /cancelación tarde/);
  const mentor = bookingReminderMessage({ ...base, role: 'mentor', timezone: 'Europe/Madrid', topic: 'Repasar el proyecto', now: '2026-11-16T08:00:00Z' });
  assert.match(mentor.text, /con Ana es hoy a las 11:00/);
  assert.match(mentor.text, /Tema:\* Repasar el proyecto/);
});

function fakeRepo(rows) {
  const calls = { claimed: [], events: [] };
  return {
    calls,
    async listBookingsForReminder() { return rows; },
    async claimReminder(id) { if (calls.claimed.includes(id)) return false; calls.claimed.push(id); return true; },
    async addEvent(id, type, detail) { calls.events.push({ id, type, detail }); },
  };
}

test('manda el recordatorio al alumno y al mentor, lo marca y lo deja en el historial', async () => {
  const repo = fakeRepo([booking, { ...booking, id: 'b2', created_at: '2026-11-16T08:30:00Z' }]);
  const sent = [];
  const result = await sendDueReminders({
    repo, now: '2026-11-16T08:40:00Z', secret: SECRET, appUrl: 'https://app.test', meetUrlFor: () => 'https://meet',
    send: async (recipients) => { sent.push(recipients); return recipients.map((r) => ({ role: r.role, status: 'enviado' })); },
  });
  assert.equal(result.sent, 1);
  assert.deepEqual(repo.calls.claimed, ['b1']);
  assert.deepEqual(sent[0].map((r) => [r.role, r.email]), [['alumno', 'ana@example.com'], ['mentor', 'lucia@example.com']]);
  assert.ok(sent[0].every((r) => r.blocks?.length === 2));
  assert.equal(repo.calls.events[0].type, 'reminder_sent');
});

test('sin token de Slack o sin clave de firma no manda nada ni marca la reserva', async () => {
  const repo = fakeRepo([booking]);
  const base = { repo, now: '2026-11-16T08:40:00Z', appUrl: 'https://app.test', meetUrlFor: () => 'https://meet' };
  assert.equal((await sendDueReminders({ ...base, send: null, secret: SECRET })).sent, 0);
  assert.equal((await sendDueReminders({ ...base, send: async () => [], secret: '' })).sent, 0);
  assert.deepEqual(repo.calls.claimed, []);
});

test('cancelar: el alumno queda a tiempo o tarde según la hora; el mentor, cancelada por el mentor; ya empezada, no', async () => {
  const cancelled = [];
  const repo = { async cancelBooking(id, status, at, by) { cancelled.push([status, by]); return true; } };
  assert.equal(await cancelOpenBooking({ repo, booking, by: 'student', now: '2026-11-16T08:00:00Z' }), 'cancelled_by_student_on_time');
  assert.equal(await cancelOpenBooking({ repo, booking, by: 'student', now: '2026-11-16T09:30:00Z' }), 'cancelled_by_student_late');
  assert.equal(await cancelOpenBooking({ repo, booking, by: 'mentor', now: '2026-11-16T09:30:00Z' }), 'cancelled_by_mentor');
  assert.equal(await cancelOpenBooking({ repo, booking, by: 'student', now: '2026-11-16T10:05:00Z' }), null);
  assert.equal(cancelled.length, 3);
});

const mockBooking = { ...booking, id: 'm1', booking_type: { name: 'Mock Interview', service_slug: 'mock-interview', late_cancellation_hours: null } };

test('las mock interviews avisan el día antes; el resto, 2 h antes', () => {
  assert.equal(reminderHoursFor(mockBooking.booking_type), 24);
  assert.equal(reminderHoursFor(booking.booking_type), 2);
  assert.equal(reminderDueHours(mockBooking, '2026-11-15T09:59:00Z', { hoursBefore: 24 }), null);
  assert.equal(reminderDueHours(mockBooking, '2026-11-15T10:00:00Z', { hoursBefore: 24 }), 24);
});

test('una mock reservada con menos de un día de anticipación recibe el recordatorio 2 h antes', () => {
  const late = { ...mockBooking, created_at: '2026-11-15T20:00:00Z' };
  assert.equal(reminderDueHours(late, '2026-11-15T20:05:00Z', { hoursBefore: 24 }), null);
  assert.equal(reminderDueHours(late, '2026-11-16T08:00:00Z', { hoursBefore: 24 }), 2);
  assert.equal(reminderDueHours({ ...mockBooking, created_at: '2026-11-16T08:30:00Z' }, '2026-11-16T08:40:00Z', { hoursBefore: 24 }), null);
});

test('el recordatorio del día antes dice "mañana" y hasta cuándo se cancela a tiempo', async () => {
  const repo = fakeRepo([mockBooking]);
  const sent = [];
  await sendDueReminders({
    repo, now: '2026-11-15T10:05:00Z', secret: SECRET, appUrl: 'https://app.test', meetUrlFor: () => 'https://meet',
    send: async (recipients) => { sent.push(recipients); return []; },
  });
  const [student, mentor] = sent[0];
  assert.match(student.text, /es mañana a las 06:00\* \(hora de Caracas\)/);
  assert.match(student.text, /cancela antes de mañana a las 00:00/);
  assert.match(mentor.text, /es mañana a las 11:00/);
  assert.equal(repo.calls.events[0].detail.hoursBefore, 24);
});
