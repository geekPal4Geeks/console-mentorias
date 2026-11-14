import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBlocks, bookingsInBlocks, cancellationDeadline, slotsForBookingType } from '../src/domain/booking.js';

const TZ = 'Europe/Madrid';

test('separa bloqueos de día entero y de tramo de horas (en la hora local del mentor)', () => {
  const { blockedDates, busy } = splitBlocks([
    { blocked_on: '2026-11-16', start_time: null, end_time: null },
    { blocked_on: '2026-11-17', start_time: '10:00:00', end_time: '12:00:00' },
  ], TZ);
  assert.deepEqual(blockedDates, ['2026-11-16']);
  assert.deepEqual(busy, [{ start: '2026-11-17T09:00:00.000Z', end: '2026-11-17T11:00:00.000Z' }]);
});

test('un bloqueo por horas quita solo los turnos de ese tramo', () => {
  const { blockedDates, busy } = splitBlocks([{ blocked_on: '2026-11-16', start_time: '10:00', end_time: '11:00' }], TZ);
  const slots = slotsForBookingType({
    bookingType: { id: 1, duration_minutes: 60 },
    rules: [{ weekday: 1, start_time: '10:00', end_time: '13:00', min_notice_hours: 0 }],
    timeZone: TZ, openBookings: [], now: '2026-11-13T12:00:00Z', days: 5, blockedDates, busy,
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T10:00:00.000Z', '2026-11-16T11:00:00.000Z']);
});

test('encuentra las reservas afectadas por un bloqueo de día o de horas', () => {
  const bookings = [
    { id: 'a', starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-16T10:00:00Z' }, // lunes 10:00 Madrid
    { id: 'b', starts_at: '2026-11-17T09:30:00Z', ends_at: '2026-11-17T10:00:00Z' }, // martes 10:30 Madrid
    { id: 'c', starts_at: '2026-11-17T14:00:00Z', ends_at: '2026-11-17T15:00:00Z' }, // martes 15:00 Madrid
  ];
  const affected = bookingsInBlocks(bookings, [
    { blocked_on: '2026-11-16', start_time: null, end_time: null },
    { blocked_on: '2026-11-17', start_time: '10:00', end_time: '12:00' },
  ], TZ);
  assert.deepEqual(affected.map((b) => b.id), ['a', 'b']);
});

test('el límite para cancelar a tiempo depende del tipo: 6 h en mock, 1 h en el resto', () => {
  const booking = { starts_at: '2026-11-16T10:00:00Z' };
  const mock = cancellationDeadline(booking, '2026-11-16T05:00:00Z', { service_slug: 'mock-interview' });
  assert.equal(mock.deadline, '2026-11-16T04:00:00.000Z');
  assert.equal(mock.late, true);
  const regular = cancellationDeadline(booking, '2026-11-16T05:00:00Z', { service_slug: 'geekpal' });
  assert.equal(regular.hours, 1);
  assert.equal(regular.late, false);
});
