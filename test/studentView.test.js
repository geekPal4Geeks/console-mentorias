import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skillReview, statusTone, needsAttention, cohortSummary, sortStudents } from '../src/domain/studentView.js';
import { normalizeMyCohorts, teachingCohorts } from '../src/integrations/fourGeeks/admissions.js';
import { studentDataRole } from '../src/integrations/fourGeeks/access.js';

const student = (overrides = {}) => ({ name: 'Ana', educational_status: 'Active', absences: 1, projects_undelivered: 0, late_payment: false, alerts: [], ...overrides });

test('skill review: promedia solo los puntajes cargados', () => {
  const { scores, average } = skillReview({ skill_responsibility: 4, skill_teamwork: '3.5', skill_technical: null });
  assert.deepEqual(scores.map((s) => s.label), ['Responsabilidad', 'Trabajo en equipo']);
  assert.equal(average, 3.8);
  assert.equal(skillReview({}).average, null);
});

test('el estado educativo se agrupa en cursando, graduado, afuera u otro', () => {
  assert.equal(statusTone('Active'), 'ok');
  assert.equal(statusTone('Own pace'), 'ok');
  assert.equal(statusTone('Graduated'), 'done');
  assert.equal(statusTone('Dropped'), 'bad');
  assert.equal(statusTone(null), 'neutral');
});

test('una ficha pide atención si hay pago atrasado o alguna alerta', () => {
  assert.equal(needsAttention(student()), false);
  assert.equal(needsAttention(student({ late_payment: true })), true);
  assert.equal(needsAttention(student({ alerts: ['Proyectos atrasados'] })), true);
});

test('el resumen de la cohorte cuenta solo a los que están cursando', () => {
  const summary = cohortSummary([
    student({ absences: 2, projects_undelivered: 1 }),
    student({ alerts: ['No comunica'], absences: 3 }),
    student({ educational_status: 'Dropped', absences: 9, late_payment: true }),
  ]);
  assert.deepEqual(summary, { total: 3, active: 2, withAlerts: 1, absences: 5, undelivered: 1, debt: null });
});

test('en el listado van primero los que cursan y necesitan atención, al final los que ya no están', () => {
  const sorted = sortStudents([
    student({ name: 'Zoe' }), student({ name: 'Bruno', educational_status: 'Dropped' }),
    student({ name: 'Marta', late_payment: true }), student({ name: 'Álvaro' }),
  ]);
  assert.deepEqual(sorted.map((s) => s.name), ['Marta', 'Álvaro', 'Zoe', 'Bruno']);
});

test('mis cohortes: solo las que están en curso, donde enseño y de mis academias', () => {
  const mine = normalizeMyCohorts({ cohorts: [
    { role: 'TEACHER', cohort: { id: 1, slug: 'spain-fs-1', stage: 'STARTED', academy: { id: 6 } } },
    { role: 'STUDENT', cohort: { id: 2, slug: 'spain-ds-2', stage: 'STARTED', academy: { id: 6 } } },
    { role: 'ASSISTANT', cohort: { id: 3, slug: 'spain-fs-3', stage: 'ENDED', academy: { id: 6 } } },
    { role: 'REVIEWER', cohort: { id: 4, slug: 'miami-fs-4', stage: 'FINAL_PROJECT', academy: { id: 4 } } },
    { role: 'ASSISTANT', cohort: { id: 5, slug: 'latam-fs-5', stage: 'PREWORK', academy: { id: 7 } } },
  ] });
  assert.deepEqual(teachingCohorts(mine, [6, 7]).map((c) => c.cohortId), [1, 5]);
  assert.deepEqual(normalizeMyCohorts({}), []);
});

test('un alumno no tiene rol para ver fichas; un mentor o staff sí, en sus academias', () => {
  const roles = (list) => ({ roles: list.map(([academyId, role]) => ({ academyId, role })) });
  assert.equal(studentDataRole(roles([[6, 'student']]), [6, 7]), null);
  assert.equal(studentDataRole(roles([[6, 'student'], [7, 'assistant']]), [6, 7]), 'assistant');
  assert.equal(studentDataRole(roles([[6, 'teacher'], [6, 'academy_coordinator']]), [6]), 'academy_coordinator');
  assert.equal(studentDataRole(roles([[4, 'teacher']]), [6, 7]), null);
});

test('los estados se muestran en español y, si no se conocen, tal como vienen', async () => {
  const { educationalStatusLabel, cohortStatusLabel, bookingStatusView, groupByCohort } = await import('../src/domain/studentView.js');
  assert.equal(educationalStatusLabel('Dropped'), 'Abandonó');
  assert.equal(educationalStatusLabel('Algo nuevo'), 'Algo nuevo');
  assert.equal(educationalStatusLabel(null), 'Sin estado');
  assert.equal(cohortStatusLabel('Final Project'), 'Proyecto final');
  assert.deepEqual(bookingStatusView('student_no_show'), { label: 'El alumno no se presentó', tone: 'bad' });
  assert.deepEqual(bookingStatusView('otro'), { label: 'otro', tone: 'neutral' });
  assert.deepEqual(groupByCohort([{ id: 1, cohort_id: 5 }, { id: 2, cohort_id: 5 }, { id: 3, cohort_id: 8 }]),
    { 5: [{ id: 1, cohort_id: 5 }, { id: 2, cohort_id: 5 }], 8: [{ id: 3, cohort_id: 8 }] });
});

test('parseCohortMentors lee el formato de Notion', async () => {
  const { parseCohortMentors } = await import('../src/domain/studentView.js');
  const text = 'notion_id:abc|last_name:Pérez|first_name:Ana|email:Ana@Example.com|role:Mentor|4Geeks_id:1,notion_id:def|last_name:Gómez|first_name:Luis|email:luis@example.com|role:Teaching Assistant|4Geeks_id:2';
  assert.deepEqual(parseCohortMentors(text), [
    { name: 'Ana Pérez', email: 'ana@example.com', role: 'Mentor' },
    { name: 'Luis Gómez', email: 'luis@example.com', role: 'Teaching Assistant' },
  ]);
  assert.deepEqual(parseCohortMentors('Ana Pérez, Luis Gómez').map((m) => m.name), ['Ana Pérez', 'Luis Gómez']);
  assert.deepEqual(parseCohortMentors(''), []);
});

test('notableStatus oculta el "cursando" común', async () => {
  const { notableStatus } = await import('../src/domain/studentView.js');
  assert.equal(notableStatus('Active'), null);
  assert.equal(notableStatus('Projects pending'), 'Projects pending');
});

test('readableSchedule traduce el código de horario de la cohorte', async () => {
  const { readableSchedule, scheduleLine } = await import('../src/domain/studentView.js');
  assert.deepEqual(readableSchedule('ES-MWF-630pm-930pm', 'Europe/Madrid'), { days: 'Lunes, miércoles y viernes', hours: '18:30 a 21:30', zone: 'hora de Madrid' });
  assert.equal(scheduleLine('ES-MWF-10am-13pm', 'Europe/Madrid'), 'Lunes, miércoles y viernes · 10:00 a 13:00 (hora de Madrid)');
  assert.equal(scheduleLine('ES-MWF-Rotativo', null), 'Lunes, miércoles y viernes · horario rotativo');
  assert.equal(scheduleLine('ES-TT-7pm-10pm', 'America/New_York'), 'Martes y jueves · 19:00 a 22:00 (hora de New York)');
  assert.equal(scheduleLine('Algo raro', null), 'Algo raro');
  assert.equal(scheduleLine(null, null), null);
});

test('parseCohortMentors tolera claves con otro formato y el rol suelto', async () => {
  const { parseCohortMentors, shortRole } = await import('../src/domain/studentView.js');
  const text = 'notion_id:abc|Last Name:Lence|First Name:Ricardo|Email:r@x.com|Mentor|4Geeks_id:1648,notion_id:def|last_name:Castañeda|first_name:Nataly|email:n@x.com|role:Teaching Assistant|4Geeks_id:11970';
  const mentors = parseCohortMentors(text);
  assert.deepEqual(mentors.map((m) => [m.name, shortRole(m.role)]), [['Ricardo Lence', 'Mentor'], ['Nataly Castañeda', 'TA']]);
});

test('cohortProgress cuenta semanas', async () => {
  const { cohortProgress } = await import('../src/domain/studentView.js');
  assert.equal(cohortProgress('2026-11-09', '2027-05-12', '2026-11-14').week, 1);
  assert.equal(cohortProgress('2026-11-09', '2027-05-12', '2026-11-14').totalWeeks, 27);
  assert.equal(cohortProgress('2026-11-09', '2027-05-12', '2026-11-16').week, 2);
  assert.deepEqual(cohortProgress('2026-11-20', '2027-05-12', '2026-11-14').state, 'upcoming');
  assert.equal(cohortProgress('2026-11-20', '2027-05-12', '2026-11-14').daysToStart, 6);
  assert.equal(cohortProgress('2026-01-01', '2026-06-01', '2026-11-14').state, 'finished');
  assert.equal(cohortProgress(null, '2026-06-01', '2026-11-14'), null);
});

test('recentMentorshipsByStudent cuenta realizadas y ausencias por alumno', async () => {
  const { recentMentorshipsByStudent } = await import('../src/domain/studentView.js');
  const students = [{ id: 1, user_id: 10, email: 'a@x.com' }, { id: 2, user_id: null, email: 'b@x.com' }];
  const bookings = [
    { mentee_id: 10, status: 'completed' },
    { mentee_id: 10, status: 'completed_late' },
    { mentee_id: 10, status: 'student_no_show' },
    { mentee_id: null, mentee_email: 'B@x.com', status: 'both_no_show' },
    { mentee_id: 10, status: 'cancelled_by_student_on_time' },
    { mentee_id: 99, status: 'completed' },
  ];
  const result = recentMentorshipsByStudent(students, bookings);
  assert.deepEqual(result.get(1), { held: 2, absent: 1 });
  assert.deepEqual(result.get(2), { held: 0, absent: 1 });
});
