import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCancellationReason, reasonText, mockCancellationComment } from '../src/domain/cancellationReasons.js';
import { cancelOpenBooking } from '../src/application/cancelBooking.js';
import { copyMockCancellation } from '../src/application/mockCancellation.js';
import { bookingCancelledMessage } from '../src/domain/notifications.js';

test('el alumno tiene que elegir un motivo; "otro" pide contarlo', () => {
  assert.deepEqual(validateCancellationReason({ by: 'student', code: 'cannot_attend', detail: '' }), { ok: true, motive: { code: 'cannot_attend', detail: null } });
  assert.deepEqual(validateCancellationReason({ by: 'student', code: 'other', detail: ' Viaje ' }), { ok: true, motive: { code: 'other', detail: 'Viaje' } });
  assert.deepEqual(validateCancellationReason({ by: 'student', code: 'other', detail: '  ' }), { ok: false });
  assert.deepEqual(validateCancellationReason({ by: 'student', code: null }), { ok: false });
  assert.deepEqual(validateCancellationReason({ by: 'student', code: 'inventado' }), { ok: false });
});

test('para el mentor la nota es opcional, y una nota larga se recorta', () => {
  assert.deepEqual(validateCancellationReason({ by: 'mentor' }), { ok: true, motive: null });
  assert.deepEqual(validateCancellationReason({ by: 'mentor', detail: 'Me enfermé' }), { ok: true, motive: { code: null, detail: 'Me enfermé' } });
  assert.equal(validateCancellationReason({ by: 'mentor', detail: 'x'.repeat(900) }).motive.detail.length, 500);
});

test('el motivo se muestra en una línea', () => {
  assert.equal(reasonText({ code: 'cannot_attend', detail: 'Tengo examen' }), 'No puedo asistir a esa hora — Tengo examen');
  assert.equal(reasonText({ code: 'other', detail: 'Viaje' }), 'Viaje');
  assert.equal(reasonText({ code: null, detail: null }), null);
  assert.equal(reasonText(null), null);
});

test('el comentario de mock cancelada mantiene el formato que reconoce carreras', () => {
  assert.equal(mockCancellationComment({ motive: { code: 'not_ready', detail: 'Quiero repasar SQL' }, late: true }),
    '🔴 Cancelación Mock Interview:\nMotivo: Todavía no estoy listo/a (canceló con poca anticipación)\nNotas: Quiero repasar SQL');
  assert.equal(mockCancellationComment({ motive: null }), '🔴 Cancelación Mock Interview:\nMotivo: No especifica');
});

test('el motivo queda en el historial de la reserva y en el aviso al mentor', async () => {
  const saved = [];
  const repo = { cancelBooking: async (...args) => { saved.push(args); return true; } };
  const booking = { id: 'b1', status: 'booked', starts_at: '2026-11-25T10:00:00Z', booking_type: { service_slug: 'geekpal' } };
  await cancelOpenBooking({ repo, booking, by: 'student', now: new Date('2026-11-20T10:00:00Z'), motive: { code: 'other', detail: 'Viaje' }, extra: { via: 'reminder' } });
  assert.deepEqual(saved[0][4], { via: 'reminder', motive: 'other', motive_detail: 'Viaje' });

  const text = bookingCancelledMessage({ cancelledBy: 'student', typeName: 'GeekPal', menteeName: 'Alumno Ejemplo', startsAt: '2026-11-25T10:00:00Z', timezone: 'Europe/Madrid', reason: 'Viaje', agendaUrl: 'http://x/mi-agenda' });
  assert.match(text, /\*Motivo:\* Viaje/);
});

test('mock cancelada por el alumno: comentario en Notion y aviso al canal con el coach en copia', async () => {
  const calls = [];
  const results = await copyMockCancellation({
    bookingRepo: { addEvent: async (...args) => { calls.push(['addEvent', ...args]); } },
    studentRepo: { findStudentForBooking: async () => ({ id: 7, name: 'Alumno Ejemplo', slack_id: 'U1', notion_page_id: 'page-1', geekforce_coach: 'Coach Ejemplo' }) },
    notion: { createComment: async (...args) => { calls.push(['createComment', ...args]); } },
    slack: { postToChannel: async (...args) => { calls.push(['postToChannel', ...args]); } },
    config: { careersChannel: 'C1', coachSlackIds: { 'Coach Ejemplo': 'U2' } },
    booking: { id: 'b1', mentee_id: 20, mentee_email: 'alumno@example.com' },
    motive: { code: 'cannot_attend', detail: null }, late: false,
  });
  assert.deepEqual(results, [{ step: 'notion', status: 'hecho' }, { step: 'canal de carreras', status: 'hecho' }]);
  assert.deepEqual(calls[0], ['createComment', 'page-1', ['🔴 Cancelación Mock Interview:\nMotivo: No puedo asistir a esa hora']]);
  assert.deepEqual(calls[1], ['postToChannel', 'C1', '<@U1> 🔴 Cancelación Mock Interview:\nMotivo: No puedo asistir a esa hora cc <@U2>']);
  assert.equal(calls[2][2], 'careers_notified');
});
