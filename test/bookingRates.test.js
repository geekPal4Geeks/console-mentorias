import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratesByMentor, weeklyTrend, rate } from '../src/domain/bookingReport.js';
import { readBookingFilters, paginate, filtersToQuery } from '../src/web/bookingFilters.js';

const b = (mentor_id, status, starts_at) => ({ mentor_id, status, starts_at, mentor: { name: `Mentor ${mentor_id}` } });

test('tasa de ausencias por mentor: la base son realizadas más ausencias', () => {
  const rows = ratesByMentor([
    b(1, 'completed', '2026-11-02T10:00:00Z'),
    b(1, 'student_no_show', '2026-11-03T10:00:00Z'),
    b(1, 'cancelled_by_mentor', '2026-11-04T10:00:00Z'),
    b(1, 'booked', '2026-11-20T10:00:00Z'),
    b(2, 'mentor_no_show', '2026-11-03T10:00:00Z'),
    b(2, 'both_no_show', '2026-11-04T10:00:00Z'),
    b(2, 'completed_late', '2026-11-05T10:00:00Z'),
    b(2, 'completed', '2026-11-06T10:00:00Z'),
  ]);
  assert.equal(rows[0].mentorId, 2);
  assert.equal(rows[0].due, 4);
  assert.equal(rows[0].mentorNoShowRate, 50);
  assert.equal(rows[0].studentNoShowRate, 25);
  assert.equal(rows[1].due, 2);
  assert.equal(rows[1].studentNoShowRate, 50);
});

test('tendencia semanal: agrupa de lunes a domingo en la zona pedida', () => {
  const weeks = weeklyTrend([
    b(1, 'completed', '2026-11-08T22:30:00Z'), // domingo 23:30 en Madrid → semana del 2
    b(1, 'student_no_show', '2026-11-08T23:30:00Z'), // lunes 00:30 en Madrid → semana del 9
    b(1, 'completed', '2026-11-10T10:00:00Z'),
  ], 'Europe/Madrid');
  assert.deepEqual(weeks.map((w) => w.week), ['2026-11-02', '2026-11-09']);
  assert.equal(weeks[1].studentNoShowRate, 50);
});

test('rate no divide por cero', () => {
  assert.equal(rate(3, 0), 0);
  assert.equal(rate(1, 3), 33);
});

test('los filtros de fecha son días completos de la zona de staff, no de UTC', () => {
  const f = readBookingFilters({ desde: '2026-11-01', hasta: '2026-11-01' }, '2026-11-14T00:00:00Z', 'Europe/Madrid');
  assert.equal(f.fromIso, '2026-10-31T23:00:00.000Z');
  assert.equal(f.toIso, '2026-11-01T22:59:59.999Z');
});

test('paginación: corta la lista y no se pasa de la última página', () => {
  const rows = Array.from({ length: 120 }, (_, i) => i);
  const p = paginate(rows, 9, 50);
  assert.equal(p.page, 3);
  assert.equal(p.rows.length, 20);
  assert.equal(p.pages, 3);
  assert.match(filtersToQuery({ from: '2026-11-01', to: '2026-11-02' }, { page: 2 }), /pagina=2/);
});
