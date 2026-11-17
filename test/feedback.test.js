import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isMockType, canGiveFeedback, validateFeedback, feedbackComment, geekforceAfterMock, mockChannelMessage, pendingFeedback, chunkText,
} from '../src/domain/feedback.js';
import { saveFeedback, afterFeedback, feedbackConfig } from '../src/application/saveFeedback.js';
import { createNotionClient } from '../src/integrations/notion/notionClient.js';

const now = new Date('2026-11-20T12:00:00Z');
const booking = (overrides = {}) => ({
  id: 'b1', mentor_id: 1, mentee_id: 20, mentee_email: 'alumno@example.com', mentee_name: 'Alumno Ejemplo',
  starts_at: '2026-11-20T10:00:00Z', status: 'completed', booking_type: { name: 'GeekPal', service_slug: 'geekpal' }, ...overrides,
});
const mock = (overrides = {}) => booking({ booking_type: { name: 'Mock Interview', service_slug: 'mock-interview' }, ...overrides });

test('una mock se reconoce por el servicio', () => {
  assert.equal(isMockType({ service_slug: 'Mock-Interview' }), true);
  assert.equal(isMockType({ service_slug: 'geekpal' }), false);
  assert.equal(isMockType(null), false);
});

test('el feedback se carga cuando la mentoría ya empezó y no fue cancelada ni reprogramada', () => {
  assert.equal(canGiveFeedback(booking(), now), true);
  assert.equal(canGiveFeedback(booking({ status: 'booked' }), now), true);
  assert.equal(canGiveFeedback(booking({ starts_at: '2026-11-20T13:00:00Z', status: 'booked' }), now), false);
  assert.equal(canGiveFeedback(booking({ status: 'cancelled_by_mentor' }), now), false);
  assert.equal(canGiveFeedback(booking({ status: 'rescheduled' }), now), false);
});

test('una mentoría común solo pide el texto; una mock pide además el resultado', () => {
  assert.deepEqual(validateFeedback({ isMock: false, body: '  Avanzó bien.  ' }),
    { ok: true, kind: 'mentorship_feedback', result: null, body: 'Avanzó bien.' });
  assert.deepEqual(validateFeedback({ isMock: false, body: '   ' }), { ok: false, error: 'texto' });
  assert.deepEqual(validateFeedback({ isMock: false, body: 'x'.repeat(4001) }), { ok: false, error: 'largo' });
  assert.deepEqual(validateFeedback({ isMock: true, body: 'Bien', result: '' }), { ok: false, error: 'resultado' });
  assert.deepEqual(validateFeedback({ isMock: true, body: 'Bien', result: 'inventado' }), { ok: false, error: 'resultado' });
  assert.deepEqual(validateFeedback({ isMock: true, body: 'Bien', result: 'approved' }),
    { ok: true, kind: 'mock_result', result: 'approved', body: 'Bien' });
});

test('el comentario para Notion mantiene el formato del dashboard de mentores', () => {
  assert.equal(feedbackComment({ kind: 'mentorship_feedback', body: 'Avanzó bien.' }), 'Sobre la mentoría:\nAvanzó bien.');
  assert.equal(feedbackComment({ kind: 'mock_result', result: 'approved', body: 'Sólido.' }), '🟢 Aprueba Mock Interview\nSólido.');
  assert.equal(feedbackComment({ kind: 'mock_result', result: 'repeat', body: 'Falta SQL.' }), '🔵 Repetir sesión Mock Interview\nFalta SQL.');
});

test('GeekFORCE después de una mock: agrega la sesión técnica y sube a Stage 3 solo si corresponde', () => {
  assert.deepEqual(geekforceAfterMock({ result: 'approved', sessions: ['Behavioral interview'], stage: 'Stage 2' }),
    { sessions: ['Behavioral interview', 'Technical interview'], stage: 'Stage 3' });
  assert.deepEqual(geekforceAfterMock({ result: 'repeat', sessions: ['Behavioral interview'], stage: 'Stage 2' }),
    { sessions: ['Behavioral interview', 'Technical interview'], stage: null });
  assert.deepEqual(geekforceAfterMock({ result: 'approved', sessions: [], stage: 'Stage 2' }),
    { sessions: ['Technical interview'], stage: null });
  assert.deepEqual(geekforceAfterMock({ result: 'approved', sessions: ['Behavioral interview', 'Technical interview'], stage: 'Stage 1' }),
    { sessions: null, stage: null });
});

test('el aviso al canal menciona al alumno y pone en copia a su coach si se conoce', () => {
  assert.equal(mockChannelMessage({ comment: 'C', studentSlackId: 'U1', coachSlackId: 'U2' }), '<@U1> C cc <@U2>');
  assert.equal(mockChannelMessage({ comment: 'C', studentName: 'Alumno Ejemplo' }), 'Alumno Ejemplo C');
});

test('pendientes de feedback: las que ya empezaron, sin feedback, sin ausencias ni cancelaciones', () => {
  const list = [
    booking({ id: 'a' }), booking({ id: 'b' }), booking({ id: 'c', status: 'student_no_show' }),
    booking({ id: 'd', status: 'cancelled_by_student_late' }), booking({ id: 'e', starts_at: '2026-11-21T10:00:00Z', status: 'booked' }),
  ];
  assert.deepEqual(pendingFeedback(list, ['b'], now).map((b) => b.id), ['a']);
});

test('un texto largo se parte en trozos de 2000 caracteres', () => {
  assert.deepEqual(chunkText('x'.repeat(4500)).map((c) => c.length), [2000, 2000, 500]);
});

function fakes({ student = { id: 7, name: 'Alumno Ejemplo', slack_id: 'U1', notion_page_id: 'page-1', geekforce_coach: 'Coach Ejemplo' }, existing = false } = {}) {
  const calls = [];
  const record = (name, value) => async (...args) => { calls.push([name, ...args]); return value; };
  return {
    calls,
    studentRepo: {
      findStudentForBooking: async () => student,
      addNote: async (row) => { calls.push(['addNote', row]); return existing ? null : { id: 99, ...row }; },
      setNoteNotionComment: record('setNoteNotionComment'),
      updateStudentGeekforce: record('updateStudentGeekforce'),
    },
    bookingRepo: { addEvent: record('addEvent') },
    notion: {
      createComment: record('createComment', { id: 'comment-1' }),
      getGeekforce: async () => ({ sessions: ['Behavioral interview'], stage: 'Stage 2', stageType: 'status' }),
      updateGeekforce: record('updateGeekforce'),
    },
    slack: { postToChannel: record('postToChannel') },
  };
}
const author = { id: 10, name: 'Mentora Ejemplo', email: 'mentora@example.com' };

test('guardar: solo el mentor de la reserva, una sola vez, y con lo escrito revisado', async () => {
  const f = fakes();
  const base = { studentRepo: f.studentRepo, mentorIds: [1], author, now };
  assert.deepEqual(await saveFeedback({ ...base, booking: booking({ mentor_id: 2 }), input: { body: 'x' } }), { ok: false, error: 'permiso' });
  assert.deepEqual(await saveFeedback({ ...base, booking: booking({ status: 'cancelled_by_mentor' }), input: { body: 'x' } }), { ok: false, error: 'momento' });
  assert.deepEqual(await saveFeedback({ ...base, booking: mock(), input: { body: 'x' } }), { ok: false, error: 'resultado' });
  assert.equal(f.calls.length, 0);

  const saved = await saveFeedback({ ...base, booking: mock(), input: { body: ' Sólido. ', result: 'approved' } });
  assert.equal(saved.ok, true);
  assert.deepEqual(f.calls[0][1], {
    student_id: 7, booking_id: 'b1', kind: 'mock_result', result: 'approved', body: 'Sólido.',
    author_user_id: 10, author_name: 'Mentora Ejemplo', author_email: 'mentora@example.com',
  });

  const again = fakes({ existing: true });
  assert.deepEqual(await saveFeedback({ ...base, studentRepo: again.studentRepo, booking: booking(), input: { body: 'x' } }), { ok: false, error: 'repetido' });
});

test('guardar sin ficha del alumno: el feedback queda unido solo a la reserva', async () => {
  const f = fakes({ student: null });
  const saved = await saveFeedback({ studentRepo: f.studentRepo, mentorIds: [1], author, now, booking: booking(), input: { body: 'Bien.' } });
  assert.equal(saved.note.student_id, null);
});

test('después de una mock: comentario en Notion, GeekFORCE, aviso al canal y registro en el historial', async () => {
  const f = fakes();
  const note = { id: 99, kind: 'mock_result', result: 'approved', body: 'Sólido.', author_name: 'Mentora Ejemplo', author_email: 'mentora@example.com' };
  const results = await afterFeedback({
    ...f, booking: mock(), note, student: { id: 7, name: 'Alumno Ejemplo', slack_id: 'U1', notion_page_id: 'page-1', geekforce_coach: 'Coach Ejemplo' },
    config: { careersChannel: 'C1', coachSlackIds: { 'Coach Ejemplo': 'U2' } },
  });
  assert.deepEqual(results.map((r) => [r.step, r.status]), [['notion', 'hecho'], ['geekforce', 'pasa a Stage 3'], ['canal de carreras', 'hecho']]);
  const call = (name) => f.calls.find((c) => c[0] === name);
  assert.deepEqual(call('createComment').slice(1), ['page-1', ['🟢 Aprueba Mock Interview\nSólido.\n\n- Mentora Ejemplo']]);
  assert.deepEqual(call('setNoteNotionComment').slice(1), [99, 'comment-1']);
  assert.deepEqual(call('updateGeekforce').slice(1), ['page-1', { sessions: ['Behavioral interview', 'Technical interview'], stage: 'Stage 3', stageType: 'status' }]);
  assert.deepEqual(call('updateStudentGeekforce').slice(1), [7, { sessions: ['Behavioral interview', 'Technical interview'], stage: 'Stage 3' }]);
  assert.deepEqual(call('postToChannel').slice(1), ['C1', '<@U1> 🟢 Aprueba Mock Interview\nSólido. cc <@U2>']);
  assert.equal(call('addEvent')[2], 'feedback_saved');
});

test('después de una mentoría común: solo el comentario; y si Notion falla, queda anotado sin romper', async () => {
  const f = fakes();
  f.notion.createComment = async () => { throw new Error('sin permiso'); };
  const note = { id: 99, kind: 'mentorship_feedback', result: null, body: 'Bien.', author_name: null, author_email: 'mentora@example.com' };
  const results = await afterFeedback({ ...f, booking: booking(), note, student: { id: 7, notion_page_id: 'page-1' }, config: feedbackConfig({}), log: () => {} });
  assert.deepEqual(results, [{ step: 'notion', status: 'error', error: 'sin permiso' }]);
  assert.equal(f.calls.some((c) => c[0] === 'postToChannel'), false);

  const noStudent = await afterFeedback({ ...fakes(), booking: booking(), note, student: null, config: feedbackConfig({}) });
  assert.deepEqual(noStudent, [{ step: 'notion', status: 'sin ficha' }]);
});

test('la lista de coaches llega por variable de entorno; si está mal escrita, se ignora', () => {
  assert.deepEqual(feedbackConfig({ COACH_SLACK_IDS: '{"Coach Ejemplo":"U2"}', SLACK_CAREERS_CHANNEL_ID: 'C1' }), { careersChannel: 'C1', coachSlackIds: { 'Coach Ejemplo': 'U2' } });
  assert.deepEqual(feedbackConfig({ COACH_SLACK_IDS: 'no es json' }), { careersChannel: null, coachSlackIds: {} });
});

test('cliente de Notion: el comentario va a la página y GeekFORCE cambia solo lo pedido', async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : null });
    const data = url.includes('/pages/') && options.method === 'GET'
      ? { properties: { 'GeekFORCE Sessions': { multi_select: [{ name: 'Behavioral interview' }] }, 'GeekFORCE Stage': { type: 'status', status: { name: 'Stage 2' } } } }
      : { id: 'comment-1' };
    return { ok: true, status: 200, json: async () => data, headers: { get: () => null } };
  };
  const notion = createNotionClient({ token: 't', fetchImpl });
  await notion.createComment('page-1', ['hola']);
  assert.deepEqual(requests[0].body, { parent: { page_id: 'page-1' }, rich_text: [{ text: { content: 'hola' } }] });
  assert.deepEqual(await notion.getGeekforce('page-1'), { sessions: ['Behavioral interview'], stage: 'Stage 2', stageType: 'status' });
  await notion.updateGeekforce('page-1', { stage: 'Stage 3' });
  assert.deepEqual(requests[2], { url: 'https://api.notion.com/v1/pages/page-1', method: 'PATCH', body: { properties: { 'GeekFORCE Stage': { status: { name: 'Stage 3' } } } } });
});
