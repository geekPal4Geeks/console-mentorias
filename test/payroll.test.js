import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodCut, payPeriods, payPeriodForMonth, payMonthOf, shiftMonth, sessionMinutes, isPaidService, sessionPay, unheldPaidReason, payrollRows, payrollSummary, payrollByPerson, payDecision, RULE_REASON, validateAdjustment, adjustmentsSummary } from '../src/domain/payroll.js';

const day = (ms) => new Date(ms).toISOString().slice(0, 10);

test('el periodo académico termina el lunes anterior al último viernes del mes', () => {
  assert.equal(day(periodCut(2026, 9)), '2026-10-26'); // último viernes de octubre: 30
  assert.equal(day(periodCut(2026, 10)), '2026-11-23'); // último viernes de noviembre: 27
  assert.equal(day(periodCut(2026, 11)), '2026-12-21'); // último viernes de diciembre: 25
});

test('periodo académico: del martes siguiente a un corte al lunes del corte siguiente, sin días repetidos', () => {
  assert.deepEqual(payPeriodForMonth('2026-11'), { from: '2026-10-27', to: '2026-11-23' });
  assert.deepEqual(payPeriodForMonth('2026-12'), { from: '2026-11-24', to: '2026-12-21' });
  assert.deepEqual(payPeriodForMonth('2027-01'), { from: '2026-12-22', to: '2027-01-25' });
  assert.deepEqual(payPeriods('2026-11-15'), {
    current: { from: '2026-10-27', to: '2026-11-23' },
    previous: { from: '2026-09-22', to: '2026-10-26' },
  });
  // El lunes de corte todavía es del periodo que cierra; el martes ya es del siguiente.
  assert.equal(payMonthOf('2026-11-23'), '2026-11');
  assert.equal(payMonthOf('2026-11-24'), '2026-12');
  assert.equal(payMonthOf('2026-12-30'), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

test('periodo mensual: mes calendario, también al cruzar de año', () => {
  assert.deepEqual(payPeriods('2026-11-15', 'monthly'), {
    current: { from: '2026-11-01', to: '2026-11-30' }, previous: { from: '2026-10-01', to: '2026-10-31' },
  });
  assert.deepEqual(payPeriods('2027-01-10', 'monthly').previous, { from: '2026-12-01', to: '2026-12-31' });
});

const session = (overrides = {}) => ({
  id: 1, mentor_present: true, mentee_present: true, booking_id: null,
  started_at: '2026-11-10T10:00:00Z', mentor_joined_at: '2026-11-10T10:02:00Z',
  ended_at: '2026-11-10T10:50:00Z', mentee_left_at: '2026-11-10T10:45:00Z', occurred_at: '2026-11-10T10:00:00Z', ...overrides,
});
const paidService = { name: 'Full-Stack: Ejercicios', slug: 'full-stack-ejercicios' };

test('la duración va de lo más tarde del inicio a lo más temprano del final', () => {
  assert.equal(sessionMinutes(session()), 43);
  assert.equal(sessionMinutes(session({ ended_at: null, mentee_left_at: null })), null);
  assert.equal(sessionMinutes(session({ started_at: null, mentor_joined_at: null, occurred_at: '2026-11-10T10:00:00Z' })), 45);
});

test('se pagan los servicios de la lista y las mock; sin servicio se asume que sí', () => {
  assert.equal(isPaidService(paidService), true);
  assert.equal(isPaidService({ name: 'GeekFORCE: Mock Interview', slug: 'mock-interview' }), true);
  assert.equal(isPaidService({ name: 'Prework', slug: 'prework' }), false);
  assert.equal(isPaidService({ name: null, slug: null }), true);
  assert.equal(isPaidService({ name: 'Prework', slug: 'prework' }, ['Prework']), true);
});

test('una sesión se paga si estuvieron los dos, duró más de 15 minutos y el servicio es pago', () => {
  assert.deepEqual(sessionPay(session(), paidService), { status: 'paid', minutes: 43, reason: null });
  assert.equal(sessionPay(session({ bc_status: 'FAILED' }), paidService).status, 'paid');
  assert.deepEqual(sessionPay(session({ mentee_left_at: '2026-11-10T10:17:00Z' }), paidService), { status: 'not_due', minutes: 15, reason: 'Duró 15 minutos o menos' });
  assert.equal(sessionPay(session(), { name: 'Prework', slug: 'prework' }).reason, 'Este servicio no se paga');
  assert.equal(sessionPay(session({ ended_at: null, mentee_left_at: null }), paidService).reason, 'Falta la hora de inicio o de fin');
  assert.deepEqual(sessionPay(session({ mentee_present: false }), paidService), { status: 'not_held', minutes: 43, reason: 'El alumno no entró' });
  assert.equal(sessionPay(session({ mentor_present: false }), paidService).reason, 'No hay registro de que entraras');
});

test('una reserva no realizada se paga si el alumno no entró o canceló 10 minutos antes o menos', () => {
  const booking = (status, cancelled_at = null) => ({ status, starts_at: '2026-11-12T09:00:00Z', cancelled_at });
  assert.equal(unheldPaidReason(booking('student_no_show'), paidService), 'El alumno no se presentó');
  assert.equal(unheldPaidReason(booking('cancelled_by_student_late', '2026-11-12T08:50:00Z'), paidService), 'El alumno canceló 10 minutos antes o menos');
  assert.equal(unheldPaidReason(booking('cancelled_by_student_late', '2026-11-12T08:49:00Z'), paidService), null);
  assert.equal(unheldPaidReason(booking('cancelled_by_student_on_time', '2026-11-12T08:55:00Z'), paidService), 'El alumno canceló 10 minutos antes o menos');
  assert.equal(unheldPaidReason(booking('cancelled_by_mentor', '2026-11-12T08:55:00Z'), paidService), null);
  assert.equal(unheldPaidReason(booking('mentor_no_show'), paidService), null);
  assert.equal(unheldPaidReason(booking('both_no_show'), paidService), null);
  assert.equal(unheldPaidReason(booking('student_no_show'), { name: 'Prework', slug: 'prework' }), null);
  assert.equal(isPaidService({ name: 'Ai-Engineering: Ejercicios', slug: 'ai-engineering-ejercicios' }), true);
});

test('las filas del periodo: solo lo que cae adentro, sin repetir la sesión de una reserva no realizada', () => {
  const rows = payrollRows({
    period: { from: '2026-10-27', to: '2026-11-23' },
    localDateOf: day,
    sessions: [
      { ...session(), service: paidService, studentName: 'Alumno Uno' },
      { ...session({ id: 2, booking_id: 'b9', mentee_present: false, started_at: '2026-11-12T09:00:00Z', mentor_joined_at: null }), service: paidService, studentName: 'Alumno Dos' },
      { ...session({ id: 3, started_at: '2026-10-20T09:00:00Z', mentor_joined_at: null }), service: paidService, studentName: 'Alumno Tres' },
    ],
    bookings: [
      { id: 'b9', status: 'student_no_show', starts_at: '2026-11-12T09:00:00Z', service: paidService, studentName: 'Alumno Dos' },
      { id: 'b8', status: 'student_no_show', starts_at: '2026-11-24T09:00:00Z', service: paidService, studentName: 'Alumno Cuatro' },
    ],
  });
  assert.deepEqual(rows.map((r) => [r.key, r.status]), [['b-b9', 'unheld_paid'], ['s-1', 'paid']]);
  assert.deepEqual(payrollSummary(rows), { paid: 1, unheldPaid: 1, total: 2, notDue: 0, notHeld: 0 });
});

test('excepciones por persona: a quien no se le paga ninguna, o solo ciertos servicios', () => {
  const geekCare = { name: 'Geek Care', slug: 'geek-care' };
  const mockService = { name: 'GeekFORCE: Mock Interview', slug: 'mock-interview' };
  assert.deepEqual(payDecision(paidService, {}), { paid: true, reason: null });
  assert.deepEqual(payDecision(geekCare, {}), { paid: false, reason: 'Este servicio no se paga' });
  assert.deepEqual(payDecision(paidService, { rule: { mode: 'none' } }), { paid: false, reason: RULE_REASON });
  assert.equal(payDecision(mockService, { rule: { mode: 'none' } }).paid, false);
  const only = { rule: { mode: 'only', services: ['GeekFORCE: Mock Interview'] } };
  assert.equal(payDecision(mockService, only).paid, true);
  assert.deepEqual(payDecision(paidService, only), { paid: false, reason: RULE_REASON });
  assert.equal(payDecision({ name: 'Otro', slug: 'otro' }, { paidNames: ['Otro'] }).paid, true);
  assert.equal(sessionPay(session(), paidService, { rule: { mode: 'none' } }).reason, RULE_REASON);
  assert.equal(unheldPaidReason({ status: 'student_no_show' }, paidService, { rule: { mode: 'none' } }), null);
});

test('ajustes: horas extra con o sin valor, ausencias en días; lo mal cargado se rechaza', () => {
  const base = { kind: 'extra_hours', date: '2026-11-10', quantity: '3,5', hourlyRate: '20', currency: 'EUR', comment: ' Corrección de proyectos ' };
  assert.deepEqual(validateAdjustment(base), { ok: true, value: { kind: 'extra_hours', occurred_on: '2026-11-10', quantity: 3.5, comment: 'Corrección de proyectos', hourly_rate: 20, currency: 'EUR' } });
  assert.deepEqual(validateAdjustment({ ...base, hourlyRate: '' }).value.hourly_rate, null);
  assert.deepEqual(validateAdjustment({ kind: 'absence', date: '2026-11-10', quantity: '1', hourlyRate: '50', comment: 'No dio la clase' }).value, { kind: 'absence', occurred_on: '2026-11-10', quantity: 1, comment: 'No dio la clase', hourly_rate: null, currency: null });
  assert.equal(validateAdjustment({ ...base, kind: 'otro' }).error, 'tipo');
  assert.equal(validateAdjustment({ ...base, date: '10/11/2026' }).error, 'fecha');
  assert.equal(validateAdjustment({ ...base, quantity: '0' }).error, 'cantidad');
  assert.equal(validateAdjustment({ ...base, kind: 'absence', quantity: '40' }).error, 'cantidad');
  assert.equal(validateAdjustment({ ...base, comment: '  ' }).error, 'comentario');
  assert.equal(validateAdjustment({ ...base, hourlyRate: '-1' }).error, 'valor');
});

test('totales de ajustes: horas, días e importe por moneda', () => {
  assert.deepEqual(adjustmentsSummary([
    { kind: 'extra_hours', quantity: '3.50', hourly_rate: '20.00', currency: 'EUR' },
    { kind: 'extra_hours', quantity: 2, hourly_rate: null },
    { kind: 'extra_hours', quantity: 1, hourly_rate: 15, currency: 'USD' },
    { kind: 'absence', quantity: 1.5 },
  ]), { extraHours: 6.5, absenceDays: 1.5, extraAmounts: { EUR: 70, USD: 15 } });
});

test('totales por persona y sede: junta perfiles, separa sedes, suma ajustes y ordena por nombre', () => {
  const rows = [
    { mentorId: 1, status: 'paid' }, { mentorId: 2, status: 'unheld_paid' }, { mentorId: 3, status: 'paid' }, { mentorId: 3, status: 'not_due' }, { mentorId: 4, status: 'paid' },
  ];
  const zoe = { name: 'Zoe Mentora', email: 'zoe@example.com' };
  const people = {
    1: { key: '6:zoe@example.com', academyId: 6, ...zoe }, 2: { key: '6:zoe@example.com', academyId: 6, ...zoe }, 4: { key: '7:zoe@example.com', academyId: 7, ...zoe },
    3: { key: '6:ana@example.com', academyId: 6, name: 'Ana Mentora', email: 'ana@example.com' },
  };
  const adjustments = [
    { mentor_email: 'zoe@example.com', mentor_name: 'Zoe Mentora', academy_id: 6, kind: 'extra_hours', quantity: 3, hourly_rate: 20, currency: 'EUR' },
    { mentor_email: 'bruno@example.com', mentor_name: 'Bruno Mentor', academy_id: 6, kind: 'absence', quantity: 1 },
  ];
  const result = payrollByPerson(rows, (id) => people[id], adjustments);
  assert.deepEqual(result.map((p) => [p.name, p.academyId, p.total, p.extraHours, p.absenceDays, p.totalHours]), [
    ['Ana Mentora', 6, 1, 0, 0, 1],
    ['Bruno Mentor', 6, 0, 0, 1, 0],
    ['Zoe Mentora', 6, 2, 3, 0, 5],
    ['Zoe Mentora', 7, 1, 0, 0, 1],
  ]);
  assert.deepEqual(result[2].extraAmounts, { EUR: 60 });
});
