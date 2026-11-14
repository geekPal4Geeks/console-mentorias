import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBookings, absencesByStudent, toCsv } from '../src/domain/bookingReport.js';

const b = (status, overrides = {}) => ({
  status, mentee_id: 200, mentee_name: 'Ana Pérez', mentee_email: 'ana@example.com', starts_at: '2026-11-10T10:00:00Z', ...overrides,
});

test('resume las reservas por grupo de estado', () => {
  const totals = summarizeBookings([b('completed'), b('completed_late'), b('student_no_show'), b('both_no_show'), b('cancelled_by_student_late'), b('booked')]);
  assert.deepEqual(totals, { total: 6, completed: 2, studentNoShow: 2, mentorNoShow: 1, lateCancel: 1, open: 1 });
});

test('lista alumnos con ausencias de los últimos 30 días, del que más falta primero', () => {
  const rows = absencesByStudent([
    b('student_no_show'),
    b('student_no_show', { starts_at: '2026-11-12T10:00:00Z' }),
    b('cancelled_by_student_late', { mentee_id: 300, mentee_name: 'Luis' }),
    b('completed', { mentee_id: 400, mentee_name: 'Sin faltas' }),
    b('student_no_show', { starts_at: '2026-09-01T10:00:00Z', mentee_id: 500, mentee_name: 'Hace mucho' }),
  ], '2026-11-13T00:00:00Z');
  assert.deepEqual(rows.map((r) => [r.name, r.noShows, r.lateCancels]), [['Ana Pérez', 2, 0], ['Luis', 0, 1]]);
});

test('el CSV escapa comas y comillas', () => {
  const csv = toCsv([{ a: 'hola, "mundo"', b: 1 }], [{ header: 'A', value: (r) => r.a }, { header: 'B', value: (r) => r.b }]);
  assert.equal(csv, 'A,B\n"hola, ""mundo""",1\n');
});
