import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowScoreStudents, filterLowScores, pendingBySurvey, surveysOfStudent } from '../src/domain/npsContacts.js';
import { answerFromBreathecode, splitAcademyScores } from '../src/domain/npsSurveys.js';
import { summarizeNps } from '../src/domain/nps.js';

const surveysById = new Map([
  [1, { id: 1, survey_date: '2026-11-01', program_manager: 'PM Uno', contacted_low: true }],
  [2, { id: 2, survey_date: '2026-11-20', program_manager: 'PM Dos', contacted_low: false }],
]);
const answer = (survey_id, student_user_id, score, extra = {}) => ({
  survey_id, student_user_id, student_name: `Alumno Ficticio ${student_user_id}`, kind: 'cohort', answered: true, score, comment: null, ...extra,
});
const event = (id, survey_id, student_user_id, action, extra = {}) => ({
  id, survey_id, student_user_id, action, author_name: 'PM Uno', created_at: `2026-11-2${id}T10:00:00Z`, ...extra,
});

test('por contactar: 6 o menos en alguna pregunta, uno por alumno y encuesta, primero lo más nuevo y lo más bajo', () => {
  const rows = lowScoreStudents([
    answer(1, 10, 5), answer(2, 10, 6), answer(2, 10, '2.00', { kind: 'platform' }), answer(2, 11, 7), answer(2, 12, 0),
    answer(2, 13, null, { answered: false }), answer(2, null, 1), answer(99, 10, 1),
  ], { surveysById });
  assert.deepEqual(rows.map((r) => [r.key, r.lowest, r.answers.map((a) => a.score)]), [['2:12', 0, [0]], ['2:10', 2, [2, 6]], ['1:10', 5, [5]]]);
});

test('contacto: vale el último movimiento; si nadie lo tocó, la marca de Notion; si se reabrió, la marca no cuenta', () => {
  const answers = [answer(1, 10, 5), answer(1, 11, 5), answer(2, 10, 5), answer(2, 11, 5)];
  const rows = lowScoreStudents(answers, {
    surveysById,
    // Desordenados y con ids como texto, como pueden venir de la base.
    events: [event('3', 2, 10, 'contacted', { note: 'Llamada' }), event('2', 2, 10, 'reopened'), event('1', 2, 10, 'contacted'), event('4', 1, 11, 'reopened')],
  });
  const contact = Object.fromEntries(rows.map((r) => [r.key, r.contact]));
  assert.deepEqual(contact['2:10'], { source: 'app', by: 'PM Uno', at: '2026-11-23T10:00:00Z', note: 'Llamada' });
  assert.equal(contact['2:11'], null);
  assert.equal(contact['1:10'].source, 'notion');
  assert.equal(contact['1:11'], null);
  assert.deepEqual([...pendingBySurvey(rows)], [[2, 1], [1, 1]]);
  assert.equal(filterLowScores(rows, { status: 'pending' }).length, 2);
  assert.equal(filterLowScores(rows, { status: 'contacted', pm: 'PM Dos' }).length, 1);
  assert.equal(filterLowScores(rows, { kind: 'mentor' }).length, 0);
  assert.equal(filterLowScores(rows).length, 4);
});

test('ficha del alumno: una entrada por encuesta, la más nueva primero, también las que no respondió', () => {
  const list = surveysOfStudent([
    { ...answer(1, 10, '9.00'), survey: surveysById.get(1) }, { ...answer(1, 10, 4), survey: surveysById.get(1) },
    { ...answer(2, 10, null, { answered: false }), survey: surveysById.get(2) }, { ...answer(3, 10, 8), survey: null },
  ]);
  assert.deepEqual(list.map((g) => [g.survey.id, g.answered, g.lowest, g.answers.length]), [[2, false, null, 0], [1, true, 4, 2]]);
});

test('academia y plataforma se separan con las respuestas; sin respuestas de academia queda lo que da 4Geeks', () => {
  const bc = (id, score, extra) => answerFromBreathecode({ id, score, status: score === null ? 'SENT' : 'ANSWERED', user: { id: 5 }, academy: { id: 6 }, ...extra });
  const platform = { question_by_slug: 'PLATFORM' };
  assert.deepEqual(splitAcademyScores([bc(1, 9), bc(2, 8), bc(3, 5, platform), bc(4, null, platform)], 7.33), { academy_score: 8.5, platform_score: 5 });
  assert.deepEqual(splitAcademyScores([bc(1, 9)], 9), { academy_score: 9, platform_score: null });
  assert.deepEqual(splitAcademyScores([], 8), { academy_score: 8, platform_score: null });
  assert.equal(summarizeNps([{ total_score: 9, platform_score: '7.00' }, { total_score: 8, platform_score: null }]).platform, 7);
});
