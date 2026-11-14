import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeDueBookings } from '../src/application/closeBookings.js';

const bookingRow = (overrides = {}) => ({
  id: 'b1', status: 'booked', mentor_id: 100, mentee_id: 200,
  starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-16T09:15:00Z',
  booking_type: { service_id: 16, tolerance_minutes: 10 }, ...overrides,
});

const sessionRow = (overrides = {}) => ({
  id: 1, mentor_id: 100, mentee_id: 200, service_id: 16,
  occurred_at: '2026-11-16T09:02:00Z', started_at: '2026-11-16T09:02:00Z', ended_at: '2026-11-16T09:14:00Z',
  mentor_joined_at: '2026-11-16T09:00:30Z', mentor_present: true, mentee_present: true, ...overrides,
});

function fakeRepo({ bookings, sessions }) {
  const closedCalls = [];
  return {
    closedCalls,
    listBookingsToClose: async () => bookings,
    listSessionsAround: async () => sessions,
    closeBooking: async (id, status, sessionIds) => closedCalls.push({ id, status, sessionIds }),
  };
}

test('cierra como realizada y une la sesión a la reserva', async () => {
  const repo = fakeRepo({ bookings: [bookingRow()], sessions: [sessionRow()] });
  await closeDueBookings({ repo, now: '2026-11-16T09:20:00Z' });
  assert.deepEqual(repo.closedCalls, [{ id: 'b1', status: 'completed', sessionIds: [1] }]);
});

test('cierra como ausencia del alumno si solo entró el mentor', async () => {
  const repo = fakeRepo({
    bookings: [bookingRow()],
    sessions: [sessionRow({ mentee_id: null, mentee_present: false, started_at: null })],
  });
  await closeDueBookings({ repo, now: '2026-11-16T09:20:00Z' });
  assert.deepEqual(repo.closedCalls, [{ id: 'b1', status: 'student_no_show', sessionIds: [] }]);
});

test('no cierra una reserva en curso si el alumno todavía no entró', async () => {
  const repo = fakeRepo({ bookings: [bookingRow()], sessions: [] });
  const result = await closeDueBookings({ repo, now: '2026-11-16T09:05:00Z' });
  assert.deepEqual(repo.closedCalls, []);
  assert.equal(result.pending, 1);
});

test('si nadie entró, al terminar el horario queda como ausencia de ambos', async () => {
  const repo = fakeRepo({ bookings: [bookingRow()], sessions: [] });
  await closeDueBookings({ repo, now: '2026-11-16T09:16:00Z' });
  assert.deepEqual(repo.closedCalls, [{ id: 'b1', status: 'both_no_show', sessionIds: [] }]);
});
