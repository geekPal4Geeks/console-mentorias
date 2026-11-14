import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  slotsForBookingType, findRequestedSlot, canStudentCancel, studentCancellation, parseWeeklyAvailability, BOOKING_STATUS,
} from '../src/domain/booking.js';

const bookingType = { id: 1, duration_minutes: 60 };
const mondayRules = [{ weekday: 1, start_time: '10:00', end_time: '12:00', min_notice_hours: 12 }];
const rules = [{ weekday: 1, start_time: '10:00:00', end_time: '12:00:00', min_notice_hours: 12 }];

test('una reserva abierta de cualquier tipo bloquea ese horario', () => {
  const slots = slotsForBookingType({
    bookingType, rules, timeZone: 'Europe/Madrid', now: '2026-11-13T12:00:00Z', days: 7,
    openBookings: [{ starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-16T09:45:00Z' }],
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T10:00:00.000Z']);
});

test('solo acepta un turno que coincide con uno ofrecido', () => {
  const slots = [{ startsAt: '2026-11-16T09:00:00.000Z', endsAt: '2026-11-16T10:00:00.000Z' }];
  assert.ok(findRequestedSlot(slots, '2026-11-16T09:00:00Z'));
  assert.equal(findRequestedSlot(slots, '2026-11-16T09:30:00Z'), null);
});

test('el alumno puede cancelar reservas abiertas que no empezaron', () => {
  const booking = { status: BOOKING_STATUS.BOOKED, starts_at: '2026-11-16T09:00:00Z' };
  assert.equal(canStudentCancel(booking, '2026-11-15T09:00:00Z'), true);
  assert.equal(canStudentCancel(booking, '2026-11-16T09:05:00Z'), false);
  assert.equal(canStudentCancel({ ...booking, status: BOOKING_STATUS.COMPLETED }, '2026-11-15T09:00:00Z'), false);
});

test('cancelar con poca anticipación queda como cancelación tarde', () => {
  const booking = { starts_at: '2026-11-16T09:00:00Z' };
  assert.equal(studentCancellation(booking, '2026-11-16T05:00:00Z', 12), BOOKING_STATUS.CANCELLED_BY_STUDENT_LATE);
  assert.equal(studentCancellation(booking, '2026-11-14T09:00:00Z', 12), BOOKING_STATUS.CANCELLED_BY_STUDENT_ON_TIME);
});

test('lee la disponibilidad semanal del formulario e ignora los días vacíos', () => {
  const { rules: parsed, errors } = parseWeeklyAvailability({ start_1: '10:00', end_1: '12:00', start_3: '', end_3: '' });
  assert.deepEqual(errors, []);
  assert.deepEqual(parsed, [{ weekday: 1, start_time: '10:00', end_time: '12:00', min_notice_hours: 12 }]);
});

test('marca error si el fin es antes del inicio o el formato es inválido', () => {
  const { rules: parsed, errors } = parseWeeklyAvailability({ start_2: '15:00', end_2: '14:00', start_4: '9', end_4: '10:00' });
  assert.deepEqual(parsed, []);
  assert.deepEqual(errors.map((e) => e.weekday), [2, 4]);
});

test('no ofrece turnos de un tipo en un día que ya llegó a su máximo', () => {
  const slots = slotsForBookingType({
    bookingType: { id: 1, duration_minutes: 30, max_per_day: 1 }, rules, timeZone: 'Europe/Madrid',
    now: '2026-11-13T12:00:00Z', days: 7,
    openBookings: [{ booking_type_id: 1, starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-16T09:30:00Z' }],
  });
  assert.deepEqual(slots, []);
});

test('las reservas de otro tipo no cuentan para el máximo por día, pero sí ocupan el horario', () => {
  const slots = slotsForBookingType({
    bookingType: { id: 1, duration_minutes: 60, max_per_day: 1 }, rules, timeZone: 'Europe/Madrid',
    now: '2026-11-13T12:00:00Z', days: 7,
    openBookings: [{ booking_type_id: 2, starts_at: '2026-11-16T09:00:00Z', ends_at: '2026-11-16T10:00:00Z' }],
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T10:00:00.000Z']);
});

import { lateCancellationHoursFor } from '../src/domain/booking.js';

test('cancelar tarde: 6 h para mock interviews y 1 h para el resto, salvo valor propio', () => {
  assert.equal(lateCancellationHoursFor({ service_slug: 'geekforce-mock-interview' }), 6);
  assert.equal(lateCancellationHoursFor({ service_slug: 'geekpal-full-stack-ejercicios' }), 1);
  assert.equal(lateCancellationHoursFor({ service_slug: 'geekcare', late_cancellation_hours: 3 }), 3);
});

import { scheduleSummary, bookingLink, normalizeSlug } from '../src/domain/booking.js';

test('resume la disponibilidad semanal empezando por el lunes', () => {
  assert.equal(
    scheduleSummary([{ weekday: 3, start_time: '15:00:00', end_time: '18:00:00' }, { weekday: 1, start_time: '10:00:00', end_time: '12:00:00' }]),
    'Lun 10:00–12:00 · Mié 15:00–18:00',
  );
  assert.equal(scheduleSummary([]), 'Sin horarios');
});

test('arma el link de reservas y normaliza el slug', () => {
  assert.equal(bookingLink('https://mentorias.4geeks.com/', 'ana-perez'), 'https://mentorias.4geeks.com/reservar/ana-perez');
  assert.equal(normalizeSlug('  Nataly Castañeda Mock '), 'nataly-castaneda-mock');
});

import { bookingsOnLocalDate } from '../src/domain/booking.js';

test('encuentra las reservas de un día en la hora local del mentor', () => {
  const bookings = [{ starts_at: '2026-11-16T23:30:00Z' }, { starts_at: '2026-11-16T10:00:00Z' }];
  // 23:30 UTC del 16 ya es 17 en Madrid.
  assert.equal(bookingsOnLocalDate(bookings, '2026-11-16', 'Europe/Madrid').length, 1);
  assert.equal(bookingsOnLocalDate(bookings, '2026-11-17', 'Europe/Madrid').length, 1);
});

import { dateRange } from '../src/domain/booking.js';

test('expande un rango de fechas incluyendo ambos extremos', () => {
  assert.deepEqual(dateRange('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(dateRange('2026-12-30', ''), ['2026-12-30']);
  assert.equal(dateRange('2026-01-01', '2026-12-31', 60).length, 60);
});

test('acepta varios bloques en un mismo día (mañana y tarde), ordenados', () => {
  const { rules: parsed, errors } = parseWeeklyAvailability({ start_1: ['15:00', '09:00'], end_1: ['18:00', '12:00'] });
  assert.deepEqual(errors, []);
  assert.deepEqual(parsed.map((r) => `${r.weekday} ${r.start_time}-${r.end_time}`), ['1 09:00-12:00', '1 15:00-18:00']);
});

test('marca error si dos bloques del mismo día se pisan', () => {
  const { rules: parsed, errors } = parseWeeklyAvailability({ start_1: ['09:00', '11:00'], end_1: ['12:00', '13:00'] });
  assert.deepEqual(parsed, []);
  assert.deepEqual(errors.map((e) => e.weekday), [1]);
});

test('ignora las filas vacías entre bloques', () => {
  const { rules: parsed, errors } = parseWeeklyAvailability({ start_2: ['', '10:00'], end_2: ['', '11:00'] });
  assert.deepEqual(errors, []);
  assert.equal(parsed.length, 1);
});
