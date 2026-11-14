import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAvailableSlots, zonedTimeToUtc } from '../src/domain/availability.js';

const MADRID = 'Europe/Madrid';
const mondays10to12 = [{ weekday: 1, startTime: '10:00', endTime: '12:00' }];

test('convierte hora de Madrid a UTC en horario de verano y de invierno', () => {
  assert.equal(new Date(zonedTimeToUtc('2026-10-19', '10:00', MADRID)).toISOString(), '2026-10-19T08:00:00.000Z');
  assert.equal(new Date(zonedTimeToUtc('2026-10-26', '10:00', MADRID)).toISOString(), '2026-10-26T09:00:00.000Z');
});

test('las 10:00 del mentor siguen siendo las 10:00 después del cambio de hora', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 60,
    from: '2026-10-19T00:00:00Z', to: '2026-10-27T00:00:00Z', now: '2026-10-01T00:00:00Z',
  });
  assert.deepEqual(slots.map((s) => s.startsAt), [
    '2026-10-19T08:00:00.000Z', '2026-10-19T09:00:00.000Z',
    '2026-10-26T09:00:00.000Z', '2026-10-26T10:00:00.000Z',
  ]);
});

test('parte el bloque en turnos según la duración del tipo de mentoría', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 45,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
  });
  // 10:00 y 10:45 caben; 11:30 + 45 min se pasa de las 12:00.
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T09:00:00.000Z', '2026-11-16T09:45:00.000Z']);
});

test('quita los turnos que se cruzan con algo ocupado', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 60,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
    busy: [{ start: '2026-11-16T09:30:00Z', end: '2026-11-16T09:45:00Z' }],
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T10:00:00.000Z']);
});

test('respeta la anticipación mínima', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 60,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-15T22:00:00Z', minNoticeHours: 12,
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T10:00:00.000Z']);
});

test('no ofrece turnos en un día que ya llegó al máximo de reservas', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 60,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
    maxPerDay: 2, bookedPerDay: { '2026-11-16': 2 },
  });
  assert.deepEqual(slots, []);
});

test('un mentor en otra zona horaria usa su propia hora local', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: 'America/Mexico_City', durationMinutes: 120,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T16:00:00.000Z']);
});

test('deja el margen entre turnos', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 30, bufferMinutes: 15,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
  });
  // 10:00, 10:45 y 11:30 (cada 30 min + 15 de margen).
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T09:00:00.000Z', '2026-11-16T09:45:00.000Z', '2026-11-16T10:30:00.000Z']);
});

test('el margen también se respeta alrededor de lo ocupado', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 30, bufferMinutes: 15,
    from: '2026-11-16T00:00:00Z', to: '2026-11-17T00:00:00Z', now: '2026-11-01T00:00:00Z',
    busy: [{ start: '2026-11-16T10:15:00Z', end: '2026-11-16T10:30:00Z' }],
  });
  // Ocupado 11:15–11:30 (hora de Madrid) con 15 min de margen bloquea 11:00–11:45: quedan fuera 10:45 y 11:30.
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-16T09:00:00.000Z']);
});

test('no ofrece turnos en un día bloqueado por el mentor', () => {
  const slots = computeAvailableSlots({
    rules: mondays10to12, timeZone: MADRID, durationMinutes: 60,
    from: '2026-11-16T00:00:00Z', to: '2026-11-24T00:00:00Z', now: '2026-11-01T00:00:00Z',
    blockedDates: ['2026-11-16'],
  });
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-11-23T09:00:00.000Z', '2026-11-23T10:00:00.000Z']);
});
