import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isCohortSurvey, surveyDay, surveyScores, answerFromBreathecode, participantCount, teamFromCohortUsers, peopleFromAnswers, teacherScore, answersByStudent,
} from '../src/domain/npsSurveys.js';
import { npsAlerts } from '../src/domain/nps.js';
import { fetchSurveys, fetchSurveyAnswers } from '../src/integrations/fourGeeks/feedback.js';
import { syncNpsSurveys, templatesFor } from '../src/application/syncNpsSurveys.js';

const bcSurvey = (overrides = {}) => ({
  id: 100, status: 'PARTIAL', template_slug: 'default-cohort', cohort: { id: 900, slug: 'ficticia-1' }, response_rate: 66.6667,
  scores: { total: 8.456, cohort: 9, academy: 7.5, mentors: [] }, created_at: '2026-11-19T23:00:00Z', sent_at: '2026-11-20T08:00:00Z', ...overrides,
});
const student = (id) => ({ id, first_name: 'Alumno', last_name: `Ficticio ${id}` });
const marta = { id: 1, first_name: 'Marta', last_name: 'Mentora' };
const ana = { id: 2, first_name: 'Ana ', last_name: 'Uno' };
const bcAnswer = (id, user, score, extra = {}) => ({
  id, user: student(user), score, status: score === null ? 'SENT' : 'ANSWERED', title: '¿Pregunta?', comment: null, question_by_slug: null,
  mentor: null, cohort: null, academy: null, created_at: '2026-11-20T10:00:00Z', ...extra,
});

test('solo cuentan encuestas de cohorte enviadas; las de clases en vivo y las que no salieron, no', () => {
  assert.equal(isCohortSurvey(bcSurvey()), true);
  assert.equal(isCohortSurvey(bcSurvey({ template_slug: 'default-template', status: 'SENT' })), true);
  assert.equal(isCohortSurvey(bcSurvey({ template_slug: 'default-live-class' })), false);
  assert.equal(isCohortSurvey(bcSurvey({ status: 'FATAL' })), false);
  assert.equal(isCohortSurvey(bcSurvey({ status: 'PENDING' })), false);
  assert.equal(isCohortSurvey(bcSurvey({ cohort: null })), false);
});

test('puntajes y participación salen de 4Geeks; sin responder quedan vacíos, y la fecha es la de envío', () => {
  assert.deepEqual(surveyScores(bcSurvey()), { total_score: 8.46, cohort_score: 9, academy_score: 7.5, participation: 66.67 });
  assert.deepEqual(surveyScores(bcSurvey({ scores: null, response_rate: null })), { total_score: null, cohort_score: null, academy_score: null, participation: null });
  assert.equal(surveyScores(bcSurvey({ scores: { total: 14 } })).total_score, null);
  assert.equal(surveyDay(bcSurvey()), '2026-11-20');
  assert.equal(surveyDay(bcSurvey({ sent_at: null })), '2026-11-19');
});

test('respuestas: tipo de pregunta, y sin puntaje ni comentario si no se respondió', () => {
  const kind = (extra) => answerFromBreathecode(bcAnswer(1, 5, 9, extra)).kind;
  assert.equal(kind({ mentor: marta, academy: { id: 6 } }), 'mentor');
  assert.equal(kind({ cohort: { id: 900 } }), 'cohort');
  assert.equal(kind({ academy: { id: 6 }, question_by_slug: 'PLATFORM' }), 'platform');
  assert.equal(kind({ academy: { id: 6 } }), 'academy');
  assert.equal(kind({}), 'other');
  const row = answerFromBreathecode(bcAnswer(7, 5, 0, { mentor: ana, comment: '  Bien.  ' }));
  assert.deepEqual([row.score, row.comment, row.mentor_name, row.student_name, row.answered], [0, 'Bien.', 'Ana Uno', 'Alumno Ficticio 5', true]);
  const pending = answerFromBreathecode(bcAnswer(8, 6, null, { comment: 'borrador' }));
  assert.deepEqual([pending.score, pending.comment, pending.answered], [null, null, false]);
  assert.equal(participantCount([row, pending, row]), 2);
  assert.equal(participantCount([]), null);
});

test('el rol y el email salen del equipo de la cohorte; con los dos roles, es mentor', () => {
  const user = (id, role, slug = 'ficticia-1') => ({ role, user: { id, email: `P${id}@Example.com` }, cohort: { slug } });
  const team = teamFromCohortUsers([user(1, 'ASSISTANT'), user(1, 'TEACHER'), user(1, 'ASSISTANT'), user(2, 'ASSISTANT'), user(3, 'STUDENT'), user(4, 'TEACHER', 'otra')], 'ficticia-1');
  assert.deepEqual(Object.fromEntries(team), { 1: { role: 'teacher', email: 'p1@example.com' }, 2: { role: 'ta', email: 'p2@example.com' } });
});

test('personas: promedio de sus respuestas; sin rol conocido no se adivina', () => {
  const answers = [
    bcAnswer(1, 5, 9, { mentor: marta }), bcAnswer(2, 6, 8, { mentor: marta }), bcAnswer(3, 7, null, { mentor: marta }),
    bcAnswer(4, 5, 7, { mentor: ana }), bcAnswer(5, 5, 3, { mentor: { id: 3, first_name: 'Sin', last_name: 'Rol' } }), bcAnswer(6, 5, 10, { cohort: { id: 900 } }),
  ].map(answerFromBreathecode);
  const team = new Map([[1, { role: 'teacher', email: 'marta@example.com' }]]);
  const { people, withoutRole } = peopleFromAnswers(answers, { team, roleOf: (name) => (name === 'Ana Uno' ? 'ta' : null), emailOf: () => 'ana@example.com' });
  assert.deepEqual(people, [
    { role: 'teacher', name: 'Marta Mentora', email: 'marta@example.com', user_id: 1, score: 8.5 },
    { role: 'ta', name: 'Ana Uno', email: 'ana@example.com', user_id: 2, score: 7 },
  ]);
  assert.equal(withoutRole, 1);
  assert.equal(teacherScore(answers, people), 8.5);
  assert.equal(teacherScore(answers, []), null);
});

test('dos personas con el mismo nombre y rol no se pisan', () => {
  const answers = [bcAnswer(1, 5, 9, { mentor: marta }), bcAnswer(2, 5, 6, { mentor: { ...marta, id: 9 } })].map(answerFromBreathecode);
  assert.deepEqual(peopleFromAnswers(answers, { roleOf: () => 'ta' }).people.map((p) => [p.name, p.score]), [['Marta Mentora', 9], ['Marta Mentora (9)', 6]]);
});

test('detalle por alumno: primero la nota más baja, al final quienes no respondieron', () => {
  const groups = answersByStudent([bcAnswer(1, 5, 9), bcAnswer(2, 5, 4), bcAnswer(3, 6, 8), bcAnswer(4, 7, null)].map(answerFromBreathecode));
  assert.deepEqual(groups.map((g) => [g.key, g.answered, g.lowest, g.answers.length]), [[5, true, 4, 2], [6, true, 8, 1], [7, false, null, 0]]);
});

test('alertas: sin página de Notion no hay marca de "contactados", así que no se reclama; la caída se compara igual', () => {
  const s = (id, date, total, extra = {}) => ({ id, notion_page_id: null, cohort_id: 1, survey_date: date, total_score: total, teacher_score: 9, cohort_score: 9, academy_score: 9, participation: 80, contacted_low: false, ...extra });
  const alerts = npsAlerts([s(1, '2026-10-01', 9.5), s(2, '2026-11-01', 7.5), s(3, '2026-11-02', 9.5, { cohort_id: 2 })]);
  assert.deepEqual(alerts.map((a) => [a.survey.id, a.reasons]), [[2, ['Puntaje bajo (total 7.5)', 'Bajó 2 respecto a la anterior']]]);
});

test('encuestas de 4Geeks: filtra por plantilla y deja de pedir al pasar la fecha', async () => {
  const offsets = [];
  const row = (id, created) => ({ id, template_slug: 'default-cohort', created_at: created });
  const fetchImpl = async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('template_slug'), 'default-cohort');
    offsets.push(Number(params.get('offset')));
    const results = offsets.length === 1
      ? [{ id: 999, template_slug: 'otra', created_at: '2026-11-20' }, ...Array.from({ length: 199 }, (_, i) => row(i, '2026-11-20T10:00:00Z'))]
      : Array.from({ length: 200 }, (_, i) => row(1000 + i, i < 10 ? '2026-11-02T10:00:00Z' : '2026-10-01T10:00:00Z'));
    return { ok: true, json: async () => ({ count: 5000, results }) };
  };
  const base = { apiUrl: 'https://api.test', token: 't', academyId: 7 };
  assert.equal((await fetchSurveys({ ...base, templateSlug: 'default-cohort', since: '2026-11-01', fetchImpl })).length, 209);
  assert.deepEqual(offsets, [0, 200]);
  await assert.rejects(fetchSurveyAnswers({ ...base, surveyId: 1, fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /no trae la lista/);
  await assert.rejects(fetchSurveyAnswers({ ...base, surveyId: 1, fetchImpl: async () => ({ ok: false, status: 403 }) }), /error 403/);
});

test('la copia guarda encuestas conocidas con su cohorte, y si fallan las respuestas no toca lo anterior', async () => {
  const saved = { surveys: [], answers: [], people: [] };
  const repo = {
    listCohortsForNps: async () => [{ id: 5, bc_cohort_id: 900, notion_page_id: 'c', slug: 'ficticia-1', program: 'AI', program_manager: 'PM Uno', academy_id: 6,
      mentors_text: 'notion_id:b|first_name:Ana|last_name:Uno|email:ana@example.com|role:Teaching Assistant' }],
    listSurveyRefs: async () => [{ id: 10, nps_id: '100', cohort_id: 5 }, { id: 11, nps_id: '101', cohort_id: null, cohort_slug: 'vieja', academy_id: 6 }],
    listPeople: async () => [],
    saveSurvey: async (row) => { saved.surveys.push(row); return Number(row.nps_id) - 90; },
    replaceAnswers: async (id, rows) => saved.answers.push([id, rows.length]),
    replacePeople: async (ids, rows) => saved.people.push(...rows),
  };
  const asked = [];
  const lines = [];
  const client = {
    surveys: async (template, since) => {
      asked.push([template, since]);
      return template === 'default-cohort' ? [bcSurvey(), bcSurvey({ id: 101, cohort: { id: 1, slug: 'vieja' } }), bcSurvey({ id: 102, cohort: { id: 2, slug: 'ajena' } }), bcSurvey({ id: 103 })] : [];
    },
    answers: async (id) => {
      if (id === 103) throw new Error('error 500');
      return id === 100 ? [bcAnswer(1, 5, 9, { mentor: marta }), bcAnswer(2, 5, 7, { mentor: ana }), bcAnswer(3, 6, null, { mentor: marta })] : [];
    },
    team: async () => [{ role: 'TEACHER', user: { id: 1, email: 'marta@example.com' }, cohort: { slug: 'ficticia-1' } }],
  };
  const run = (full) => syncNpsSurveys({ academyIds: [6], clientFor: () => client, repo, full, now: new Date('2026-11-30T10:00:00Z'), log: (m) => lines.push(m) });
  const result = await run(false);

  assert.deepEqual(asked, [['default-cohort', '2026-10-16'], ['default-template', '2026-10-16']]);
  assert.deepEqual(saved.surveys.map((s) => [s.nps_id, s.cohort_id, s.cohort_slug, s.teacher_score, s.participants, s.source]), [['100', 5, 'ficticia-1', 9, 2, '4geeks'], ['101', null, 'vieja', null, null, '4geeks']]);
  // El resumen y las marcas que vinieron de Notion no se envían: quedan como estaban.
  for (const key of ['summary', 'contacted_low', 'mentor_bonus', 'notion_page_id', 'report_data']) assert.equal(key in saved.surveys[0], false);
  assert.deepEqual(saved.answers, [[10, 3], [11, 0]]);
  assert.deepEqual(saved.people.map((p) => [p.survey_id, p.role, p.email, p.score]), [[10, 'teacher', 'marta@example.com', 9], [10, 'ta', 'ana@example.com', 7]]);
  assert.deepEqual(result, { surveys: 2, created: 0, failed: 1, answers: 2, people: 2, peopleWithoutEmail: 0, peopleWithoutRole: 0 });
  assert.match(lines[0], /no se pudo copiar la encuesta 103: error 500/);

  asked.length = 0;
  await run(true);
  assert.equal(asked[0][1], '2021-01-01');
  assert.deepEqual(templatesFor(7), ['default-cohort']);
});
