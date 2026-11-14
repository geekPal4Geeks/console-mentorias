import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_STATUS,
  matchSessionToBooking,
  resolveBookingOutcome,
  studentCancellationStatus,
  partitionSessions,
} from '../src/domain/reconciliation.js';

// Datos ficticios: nunca datos reales de alumnos.
const booking = {
  id: 'b1',
  status: BOOKING_STATUS.BOOKED,
  mentorId: 100,
  menteeId: 200,
  serviceId: 8,
  startsAt: '2026-11-20T16:00:00Z',
  endsAt: '2026-11-20T16:45:00Z',
};

const session = (overrides = {}) => ({
  id: 1,
  mentorId: 100,
  menteeId: 200,
  serviceId: 8,
  startedAt: '2026-11-20T16:02:00Z',
  mentorJoinedAt: '2026-11-20T16:00:30Z',
  menteeJoinedAt: '2026-11-20T16:02:00Z',
  ...overrides,
});

test('une una sesión con la reserva del mismo mentor, alumno y horario', () => {
  assert.equal(matchSessionToBooking(session(), [booking])?.id, 'b1');
});

test('no une una sesión de otro alumno', () => {
  assert.equal(matchSessionToBooking(session({ menteeId: 999 }), [booking]), null);
});

test('no une una sesión que empieza más de 10 minutos antes de la reserva', () => {
  const early = session({ startedAt: '2026-11-20T15:45:00Z', menteeJoinedAt: '2026-11-20T15:45:00Z' });
  assert.equal(matchSessionToBooking(early, [booking]), null);
});

test('une una sesión que empieza 10 minutos antes de la reserva', () => {
  const early = session({ startedAt: '2026-11-20T15:50:00Z' });
  assert.equal(matchSessionToBooking(early, [booking])?.id, 'b1');
});

test('prefiere la reserva del mismo servicio cuando hay dos posibles', () => {
  const other = { ...booking, id: 'b2', serviceId: 5 };
  assert.equal(matchSessionToBooking(session(), [other, booking])?.id, 'b1');
});

test('no une sesiones con reservas ya cerradas', () => {
  const cancelled = { ...booking, status: BOOKING_STATUS.CANCELLED_BY_MENTOR };
  assert.equal(matchSessionToBooking(session(), [cancelled]), null);
});

test('cierra como realizada en cuanto ambos entraron a tiempo, sin esperar al final', () => {
  const outcome = resolveBookingOutcome(booking, [session()], '2026-11-20T16:05:00Z');
  assert.equal(outcome, BOOKING_STATUS.COMPLETED);
});

test('no decide mientras no termina el horario si el alumno todavía no entró', () => {
  const mentorOnly = session({ menteeId: null, menteeJoinedAt: null });
  assert.equal(resolveBookingOutcome(booking, [mentorOnly], '2026-11-20T16:20:00Z'), null);
});

test('marca realizada con retraso si el alumno entra después de los 10 minutos', () => {
  const late = session({ startedAt: '2026-11-20T16:20:00Z', menteeJoinedAt: '2026-11-20T16:20:00Z' });
  assert.equal(resolveBookingOutcome(booking, [late], '2026-11-20T16:46:00Z'), BOOKING_STATUS.COMPLETED_LATE);
});

test('marca ausencia del alumno si solo entró el mentor', () => {
  const mentorOnly = session({ menteeId: null, menteeJoinedAt: null });
  assert.equal(resolveBookingOutcome(booking, [mentorOnly], '2026-11-20T16:46:00Z'), BOOKING_STATUS.STUDENT_NO_SHOW);
});

test('marca ausencia del mentor si solo entró el alumno', () => {
  const studentOnly = session({ mentorJoinedAt: null });
  assert.equal(resolveBookingOutcome(booking, [studentOnly], '2026-11-20T16:46:00Z'), BOOKING_STATUS.MENTOR_NO_SHOW);
});

test('marca ausencia de ambos si no hay sesiones', () => {
  assert.equal(resolveBookingOutcome(booking, [], '2026-11-20T16:46:00Z'), BOOKING_STATUS.BOTH_NO_SHOW);
});

test('ignora sesiones de otro mentor al decidir', () => {
  const otherMentor = session({ mentorId: 101 });
  assert.equal(resolveBookingOutcome(booking, [otherMentor], '2026-11-20T16:46:00Z'), BOOKING_STATUS.BOTH_NO_SHOW);
});

test('no toca reservas que ya tienen estado final', () => {
  const done = { ...booking, status: BOOKING_STATUS.COMPLETED };
  assert.equal(resolveBookingOutcome(done, [], '2026-11-20T17:00:00Z'), null);
});

test('una cancelación con anticipación suficiente cuenta a tiempo', () => {
  assert.equal(
    studentCancellationStatus(booking, '2026-11-19T16:00:00Z', { minNoticeHours: 12 }),
    BOOKING_STATUS.CANCELLED_BY_STUDENT_ON_TIME,
  );
});

test('una cancelación con poca anticipación cuenta tarde', () => {
  assert.equal(
    studentCancellationStatus(booking, '2026-11-20T10:00:00Z', { minNoticeHours: 12 }),
    BOOKING_STATUS.CANCELLED_BY_STUDENT_LATE,
  );
});

test('separa sesiones con reserva, sin reserva y solo del mentor', () => {
  const instant = session({ id: 2, menteeId: 300, startedAt: '2026-11-21T10:00:00Z', menteeJoinedAt: '2026-11-21T10:00:00Z' });
  const mentorOnly = session({ id: 3, menteeId: null, menteeJoinedAt: null });
  const { matched, unbooked, mentorOnly: alone } = partitionSessions([session(), instant, mentorOnly], [booking]);
  assert.deepEqual(matched.map((m) => m.bookingId), ['b1']);
  assert.deepEqual(unbooked.map((s) => s.id), [2]);
  assert.deepEqual(alone.map((s) => s.id), [3]);
});

test('ignora el estado FAILED: si hay evidencia de ambos, la reserva se realizó', () => {
  const failedButDone = session({
    status: 'FAILED', mentorJoinedAt: null, mentorPresent: true, menteePresent: true,
  });
  assert.equal(resolveBookingOutcome(booking, [failedButDone], '2026-11-20T16:46:00Z'), BOOKING_STATUS.COMPLETED);
});

test('un alumno presente sin hora de entrada cuenta como a tiempo', () => {
  const noJoinTime = session({ startedAt: null, menteeJoinedAt: null, menteePresent: true, mentorPresent: true, endedAt: '2026-11-20T16:40:00Z' });
  assert.equal(resolveBookingOutcome(booking, [noJoinTime], '2026-11-20T16:46:00Z'), BOOKING_STATUS.COMPLETED);
});

test('una sesión que solo tiene hora de fin se une si cae dentro de la reserva', () => {
  const onlyEnd = session({ startedAt: null, mentorJoinedAt: null, menteeJoinedAt: null, endedAt: '2026-11-20T16:40:00Z' });
  assert.equal(matchSessionToBooking(onlyEnd, [booking])?.id, 'b1');
});

test('una sesión con alumno pero sin evidencia de que entró no evita la ausencia', () => {
  const opened = session({ startedAt: null, menteeJoinedAt: null, menteePresent: false, mentorPresent: true, endedAt: '2026-11-20T16:30:00Z' });
  assert.equal(resolveBookingOutcome(booking, [opened], '2026-11-20T16:46:00Z'), BOOKING_STATUS.STUDENT_NO_SHOW);
});
