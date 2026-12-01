import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeName, parseTaScores, parseReportNames, teacherNameFromSummary, npsFromNotionPage, surveyPeople, isAnswered, npsTone,
  summarizeNps, monthlyNps, rankPeople, npsByCohort, npsAlerts, filterSurveys, personalSummary,
} from '../src/domain/nps.js';

const title = (value) => ({ type: 'title', title: [{ plain_text: value }] });
const rich = (value) => ({ type: 'rich_text', rich_text: value ? [{ plain_text: value }] : [] });
const number = (value) => ({ type: 'number', number: value });
const check = (value) => ({ type: 'checkbox', checkbox: value });

const page = (overrides = {}) => ({
  id: 'page-1', created_time: '2026-10-11T14:51:22.983Z', last_edited_time: '2026-10-26T08:45:00.000Z',
  properties: {
    'NPS ID': title('14806'), Academy: { type: 'select', select: { name: '6-Spain' } },
    Cohorts: { type: 'relation', relation: [{ id: 'cohort-page-1' }] },
    'Date of Creation': { type: 'date', date: { start: '2026-10-09' } },
    'Teacher Score': number(9.54), 'Cohort Score': number(9.46), 'Academy Score': number(8.46), Total: number(9.05),
    'TAs Scores': rich('Ana Uno: 9.31,Luis Dos Tres: 9.08'), 'Numero de Participantes': number(24), 'Participación': number(54.17),
    'Mentor Bonus': check(false), 'Group Bonus': check(true), Visto: check(false), 'Contacted students with low nps': check(false),
    'Report Data': rich(''),
    ...overrides,
  },
});

test('los nombres se comparan sin acentos, mayúsculas ni espacios de más', () => {
  assert.equal(normalizeName('  Simón  Alejandro CERVANTES '), 'simon alejandro cervantes');
});

test('los puntajes de los TA salen del texto "Nombre: puntaje"', () => {
  assert.deepEqual(parseTaScores('Ana Uno: 9.31,Luis Dos Tres: 9.08'), [{ name: 'Ana Uno', score: 9.31 }, { name: 'Luis Dos Tres', score: 9.08 }]);
  assert.deepEqual(parseTaScores('Ana Uno: 9.29'), [{ name: 'Ana Uno', score: 9.29 }]);
  assert.deepEqual(parseTaScores(null), []);
  assert.deepEqual(parseTaScores('Sin puntaje: abc'), []);
});

test('del reporte salen los nombres del mentor y de los TA de ese momento', () => {
  const report = 'Cohort : ficticia-fs-pt-1,\nTeacher_Score : 9.00,\nTeacher_Name :Marta Mentora\nTA_Score : 9.50 ,\nTA_Name : Ana Uno,\nTA_2Score : ,\nTA_2Name : ,\nResponse_Rate : 76.92,';
  assert.deepEqual(parseReportNames(report), { teacherName: 'Marta Mentora', taNames: ['Ana Uno'] });
  assert.deepEqual(parseReportNames(null), { teacherName: null, taNames: [] });
});

test('sin reporte, el mentor es la persona del resumen cuyo puntaje coincide y que no es TA', () => {
  const summary = 'Participación: 54.17%\n\nSobre Marta Mentora: 9.54\n\nReconocimientos:\n- Muy clara.\n\nSobre Ana Uno: 9.31\n\nSobre Luis Dos Tres: 9.08';
  assert.equal(teacherNameFromSummary(summary, 9.54, ['Ana Uno', 'Luis Dos Tres']), 'Marta Mentora');
  assert.equal(teacherNameFromSummary(summary, 9.31, ['Ana Uno']), null);
  assert.equal(teacherNameFromSummary(null, 9.54), null);
});

test('una fila de Notion se convierte en encuesta; sin fecha cargada usa la de creación', () => {
  const { survey, taScores } = npsFromNotionPage(page());
  assert.equal(survey.nps_id, '14806');
  assert.equal(survey.academy_id, 6);
  assert.equal(survey.cohort_notion_page_id, 'cohort-page-1');
  assert.equal(survey.survey_date, '2026-10-09');
  assert.deepEqual([survey.teacher_score, survey.cohort_score, survey.academy_score, survey.total_score], [9.54, 9.46, 8.46, 9.05]);
  assert.deepEqual([survey.participants, survey.participation, survey.group_bonus, survey.report_data], [24, 54.17, true, null]);
  assert.equal(taScores.length, 2);
  const undated = npsFromNotionPage(page({ 'Date of Creation': { type: 'date', date: null }, Academy: { type: 'select', select: null }, 'Teacher Score': number(15) }));
  assert.equal(undated.survey.survey_date, '2026-10-11');
  assert.equal(undated.survey.academy_id, null);
  assert.equal(undated.survey.teacher_score, null);
  assert.equal(npsFromNotionPage({ ...page(), archived: true }), null);
});

test('personas de una encuesta: TA con su puntaje y el mentor según reporte, resumen o cohorte', () => {
  const parsed = npsFromNotionPage(page());
  const emails = { 'ana uno': 'ana@example.com', 'marta mentora': 'marta@example.com' };
  const emailOf = (name) => emails[normalizeName(name)] ?? null;
  const cohortMentors = [{ name: 'Otro Mentor', email: 'otro@example.com', role: 'Mentor' }, { name: 'Ana Uno', email: 'ana@example.com', role: 'Teaching Assistant' }];

  const fromSummary = surveyPeople({ ...parsed, summary: 'Sobre Marta Mentora: 9.54\nSobre Ana Uno: 9.31', cohortMentors, emailOf });
  assert.deepEqual(fromSummary, [
    { role: 'ta', name: 'Ana Uno', email: 'ana@example.com', score: 9.31 },
    { role: 'ta', name: 'Luis Dos Tres', email: null, score: 9.08 },
    { role: 'teacher', name: 'Marta Mentora', email: 'marta@example.com', score: 9.54 },
  ]);
  const fromCohort = surveyPeople({ ...parsed, cohortMentors, emailOf });
  assert.deepEqual(fromCohort[2], { role: 'teacher', name: 'Otro Mentor', email: 'otro@example.com', score: 9.54 });
  const fromReport = surveyPeople({ ...parsed, reportNames: { teacherName: 'Marta Mentora', taNames: [] }, cohortMentors, emailOf });
  assert.equal(fromReport[2].name, 'Marta Mentora');
  assert.equal(surveyPeople({ ...parsed, cohortMentors: [], emailOf }).length, 2);
});

const survey = (overrides = {}) => ({
  notion_page_id: 'p1', cohort_id: 1, cohort_slug: 'ficticia-1', program: 'Full Stack', program_manager: 'PM Uno', academy_id: 6, survey_date: '2026-10-09',
  teacher_score: 9.5, cohort_score: 9, academy_score: 8.5, total_score: 9, participation: 80, contacted_low: false, ...overrides,
});

test('una encuesta sin respuestas no cuenta; los tonos son 9 bueno y menos de 8 alerta', () => {
  assert.equal(isAnswered(survey()), true);
  assert.equal(isAnswered(survey({ teacher_score: 0, cohort_score: 0, academy_score: 0, total_score: 0, participation: 0 })), false);
  assert.deepEqual([npsTone(9), npsTone(8.99), npsTone(8), npsTone(7.99), npsTone(null)], ['good', 'warn', 'warn', 'bad', null]);
});

test('promedios: solo las respondidas, y qué porcentaje llega a 9', () => {
  const stats = summarizeNps([
    survey(), survey({ notion_page_id: 'p2', teacher_score: 8.5, total_score: 8, participation: 60 }),
    survey({ notion_page_id: 'p3', teacher_score: 0, cohort_score: 0, academy_score: 0, total_score: 0, participation: 0 }),
  ]);
  assert.deepEqual(stats, { surveys: 3, answered: 2, unanswered: 1, teacher: 9, cohort: 9, academy: 8.5, platform: null, total: 8.5, participation: 70, goodShare: 50 });
  assert.equal(summarizeNps([]).total, null);
});

test('evolución por mes, del más viejo al más nuevo', () => {
  const months = monthlyNps([survey(), survey({ notion_page_id: 'p2', survey_date: '2026-09-15', total_score: 7 }), survey({ notion_page_id: 'p3', survey_date: '2026-10-20', total_score: 8 })]);
  assert.deepEqual(months.map((m) => [m.month, m.answered, m.total]), [['2026-09', 1, 7], ['2026-10', 2, 8.5]]);
});

test('ranking de personas: junta por email, calcula promedio, último y cambio; lo más bajo primero', () => {
  const surveys = new Map([[1, survey()], [2, survey({ notion_page_id: 'p2', survey_date: '2026-11-09' })], [3, survey({ notion_page_id: 'p3', teacher_score: 0, cohort_score: 0, academy_score: 0, total_score: 0, participation: 0 })]]);
  const people = [
    { survey_id: 1, role: 'teacher', name: 'Marta Mentora', email: 'marta@example.com', score: 9.5 },
    { survey_id: 2, role: 'teacher', name: 'Marta M.', email: 'marta@example.com', score: 8.5 },
    { survey_id: 3, role: 'teacher', name: 'Marta Mentora', email: 'marta@example.com', score: 0 },
    { survey_id: 1, role: 'teacher', name: 'Bruno Mentor', email: null, score: 7 },
    { survey_id: 1, role: 'ta', name: 'Ana Uno', email: 'ana@example.com', score: 9.3 },
  ];
  const ranking = rankPeople(people, surveys, 'teacher');
  assert.deepEqual(ranking.map((p) => [p.name, p.surveys, p.average, p.last, p.change]), [['Bruno Mentor', 1, 7, 7, null], ['Marta Mentora', 2, 9, 8.5, -1]]);
  assert.equal(rankPeople(people, surveys, 'ta').length, 1);
});

test('por cohorte: última encuesta y cuánto cambió respecto a la anterior', () => {
  const cohorts = npsByCohort([
    survey(), survey({ notion_page_id: 'p2', survey_date: '2026-11-09', total_score: 7.5 }),
    survey({ notion_page_id: 'p3', cohort_id: 2, cohort_slug: 'ficticia-2', total_score: 9.5 }),
  ]);
  assert.deepEqual(cohorts.map((c) => [c.slug, c.surveys, c.average, c.last, c.change]), [['ficticia-1', 2, 8.25, 7.5, -1.5], ['ficticia-2', 1, 9.5, 9.5, null]]);
});

test('alertas: puntaje bajo, caída, poca participación, sin respuestas y alumnos sin contactar', () => {
  const alerts = npsAlerts([
    survey(),
    survey({ id: 2, notion_page_id: 'p2', survey_date: '2026-11-09', total_score: 7.5, teacher_score: 9.2, participation: 40 }),
    survey({ notion_page_id: 'p3', cohort_id: 2, survey_date: '2026-11-01', teacher_score: 0, cohort_score: 0, academy_score: 0, total_score: 0, participation: 0 }),
    survey({ notion_page_id: 'p4', cohort_id: 3, survey_date: '2026-10-01', total_score: 7, teacher_score: 6.5 }),
  ], { pending: new Map([[2, 3]]) });
  assert.deepEqual(alerts.map((a) => [a.survey.notion_page_id, a.reasons]), [
    ['p2', ['Puntaje bajo (total 7.5)', 'Bajó 1.5 respecto a la anterior', 'Participación baja (40 %)', '3 alumnos con nota baja sin contactar']],
    ['p3', ['Sin respuestas']],
    ['p4', ['Puntaje bajo (total 7, mentor 6.5)']],
  ]);
});

test('filtros: fechas, cohorte, programa, PM y sede (las que no tienen sede se ven siempre)', () => {
  const list = [survey(), survey({ notion_page_id: 'p2', survey_date: '2026-09-01', cohort_id: 2, program: 'Data Science', program_manager: 'PM Dos', academy_id: 7 }), survey({ notion_page_id: 'p3', academy_id: null })];
  assert.deepEqual(filterSurveys(list, { from: '2026-10-01' }).map((s) => s.notion_page_id), ['p1', 'p3']);
  assert.deepEqual(filterSurveys(list, { cohortId: 2 }).map((s) => s.notion_page_id), ['p2']);
  assert.deepEqual(filterSurveys(list, { program: 'Data Science', pm: 'PM Dos' }).map((s) => s.notion_page_id), ['p2']);
  assert.deepEqual(filterSurveys(list, { academyIds: [6] }).map((s) => s.notion_page_id), ['p1', 'p3']);
  assert.equal(filterSurveys(list, {}).length, 3);
});

import { syncNps } from '../src/application/syncNps.js';

test('la copia guarda las encuestas con los datos de su cohorte, trae los resúmenes que faltan y arma las personas', async () => {
  const saved = { surveys: [], summaries: [], people: null };
  const repo = {
    listCohortsForNps: async () => [{ id: 5, notion_page_id: 'cohort-page-1', slug: 'ficticia-ai-pt-1', program: 'AI Engineering', program_manager: 'PM Uno', academy_id: 6,
      mentors_text: 'notion_id:a|first_name:Marta|last_name:Mentora|email:Marta@Example.com|role:Mentor,notion_id:b|first_name:Ana|last_name:Uno|email:ana@example.com|role:Teaching Assistant' }],
    upsertSurveys: async (rows) => { saved.surveys = rows; },
    listSurveyIndex: async () => [
      { id: 10, notion_page_id: 'page-1', summary: null, survey_date: '2026-10-09' },
      { id: 11, notion_page_id: 'page-old', summary: null, survey_date: '2025-01-01' },
    ],
    setSummary: async (id, text) => { saved.summaries.push([id, text]); },
    replacePeople: async (ids, rows) => { saved.people = { ids, rows }; },
  };
  const asked = [];
  const notion = {
    queryAll: async () => [page(), { ...page({ 'NPS ID': title('1') }), id: 'page-old', archived: true }],
    listComments: async (id) => { asked.push(id); return ['¡Hola! Aquí está el reporte.', 'Sobre Marta Mentora: 9.54']; },
  };
  const lines = [];
  const result = await syncNps({ notion, repo, databaseId: 'db', mentors: [{ name: 'Luis Dos Tres', email: 'luis@example.com' }], now: new Date('2026-11-16T10:00:00Z'), log: (m) => lines.push(m) });

  assert.equal(saved.surveys.length, 1);
  assert.deepEqual([saved.surveys[0].cohort_id, saved.surveys[0].cohort_slug, saved.surveys[0].program, saved.surveys[0].academy_id], [5, 'ficticia-ai-pt-1', 'AI Engineering', 6]);
  assert.equal('summary' in saved.surveys[0], false);
  assert.deepEqual(asked, ['page-1']);
  assert.deepEqual(saved.summaries, [[10, '¡Hola! Aquí está el reporte.\n\nSobre Marta Mentora: 9.54']]);
  assert.deepEqual(saved.people.ids, [10]);
  assert.deepEqual(saved.people.rows, [
    { survey_id: 10, role: 'ta', name: 'Ana Uno', email: 'ana@example.com', score: 9.31 },
    { survey_id: 10, role: 'ta', name: 'Luis Dos Tres', email: 'luis@example.com', score: 9.08 },
    { survey_id: 10, role: 'teacher', name: 'Marta Mentora', email: 'marta@example.com', score: 9.54 },
  ]);
  assert.deepEqual(result, { surveys: 1, summaries: 1, people: 3, peopleWithoutEmail: 0, surveysWithoutCohort: 0, commentErrors: 0 });
});

test('si Notion no deja leer comentarios, las encuestas se copian igual y se avisa', async () => {
  const lines = [];
  const repo = {
    listCohortsForNps: async () => [], upsertSurveys: async () => {}, setSummary: async () => {}, replacePeople: async () => {},
    listSurveyIndex: async () => [{ id: 10, notion_page_id: 'page-1', summary: null, survey_date: '2026-10-09' }],
  };
  const notion = { queryAll: async () => [page()], listComments: async () => { throw new Error('error 403'); } };
  const result = await syncNps({ notion, repo, databaseId: 'db', now: new Date('2026-11-16T10:00:00Z'), log: (m) => lines.push(m) });
  assert.equal(result.surveys, 1);
  assert.equal(result.commentErrors, 1);
  assert.match(lines[0], /permiso para leer comentarios/);
  await assert.rejects(syncNps({ notion, repo, databaseId: '' }), /NOTION_DATABASE_NPS_ID/);
});

test('del resumen, cada persona ve la introducción, su sección y las observaciones generales, no la de sus compañeros', () => {
  const summary = [
    '¡Hola! Aquí está el reporte de la última encuesta.', '', 'Participación: 54.17%', '',
    'Sobre Marta Mentora: 9.54', '', 'Reconocimientos:', '- Muy clara.', '', 'Para mejorar:', '- Más interacción.', '',
    'Sobre Ana Uno: 9.31', '', 'Reconocimientos:', '- Siempre disponible.', '',
    'Observaciones adicionales:', '', 'La plataforma tiene problemas de navegación.', '', '¡Muchas gracias!',
  ].join('\n');
  const forMarta = personalSummary(summary, 'marta  mentora');
  assert.match(forMarta, /Participación: 54.17%/);
  assert.match(forMarta, /Sobre Marta Mentora: 9.54/);
  assert.match(forMarta, /Más interacción/);
  assert.match(forMarta, /Observaciones adicionales/);
  assert.doesNotMatch(forMarta, /Ana Uno|9\.31|Siempre disponible/);
  const forAna = personalSummary(summary, 'Ana Uno');
  assert.match(forAna, /Siempre disponible/);
  assert.doesNotMatch(forAna, /Marta|9\.54|Más interacción/);
  assert.match(forAna, /problemas de navegación/);
  const forOther = personalSummary(summary, 'Otra Persona');
  assert.doesNotMatch(forOther, /Marta|Ana Uno/);
  assert.equal(personalSummary('Un resumen sin secciones.', 'Marta'), 'Un resumen sin secciones.');
  assert.equal(personalSummary(null, 'Marta'), null);
});

test('resolvePeople completa nombre y email desde la base de mentores', async () => {
  const { resolvePeople } = await import('../src/domain/nps.js');
  const directory = [
    { name: 'Ricardo Lence', email: 'r@x.com', status: '🔋' },
    { name: 'Daniela Maissi', email: 'dm@x.com', status: '🔋' },
    { name: 'Daniela Pérez', email: 'dp@x.com', status: '⛔️' },
    { name: 'Hans Aparicio', email: 'h@x.com', status: '🔋' },
  ];
  const [ricardo, daniela, hans, nadie] = resolvePeople([
    { name: '@Ricardo Lence', email: null },
    { name: 'Daniela', email: null },
    { name: 'Hans', email: null },
    { name: 'Nadie', email: null },
  ], directory);
  assert.equal(ricardo.name, 'Ricardo Lence');
  assert.equal(ricardo.email, 'r@x.com');
  assert.equal(daniela.mentor, null); // dos Danielas: no se adivina
  assert.equal(daniela.name, 'Daniela');
  assert.equal(hans.name, 'Hans Aparicio');
  assert.equal(nadie.mentor, null);
});
