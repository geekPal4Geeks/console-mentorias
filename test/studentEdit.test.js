import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAbsences, validateSkillReview, validateComment, signedComment, changedFields, notionPropertiesFor } from '../src/domain/studentEdit.js';
import { updateStudentFields, addStudentComment, copyCommentToNotion } from '../src/application/editStudent.js';

test('faltas: solo enteros de 0 a 999', () => {
  assert.deepEqual(validateAbsences('3'), { ok: true, value: 3 });
  assert.deepEqual(validateAbsences(' 0 '), { ok: true, value: 0 });
  for (const bad of ['', '-1', '2.5', 'tres', '1000', null]) assert.equal(validateAbsences(bad).ok, false);
});

test('skill review: puntajes de 0 a 5 o vacíos; las especialidades, solo las conocidas', () => {
  const result = validateSkillReview({
    scores: { skill_responsibility: '4', skill_technical: '0', skill_teamwork: '' },
    specialties: ['Frontend', 'Inventada', 'Frontend'],
    recommendedForTa: 'on',
  }, ['Frontend', 'Backend']);
  assert.equal(result.ok, true);
  assert.equal(result.changes.skill_responsibility, 4);
  assert.equal(result.changes.skill_technical, 0);
  assert.equal(result.changes.skill_teamwork, null);
  assert.equal(result.changes.skill_concepts, null);
  assert.deepEqual(result.changes.technical_specialties, ['Frontend']);
  assert.equal(result.changes.recommended_for_ta, true);
  assert.equal(validateSkillReview({ scores: { skill_responsibility: '6' } }).ok, false);
  assert.equal(validateSkillReview({ scores: { skill_responsibility: '3.5' } }).changes.skill_responsibility, 3.5);
  assert.equal(validateSkillReview({ scores: { skill_responsibility: '5.5' } }).ok, false);
  assert.equal(validateSkillReview({ scores: { skill_responsibility: '3.55' } }).ok, false);
});

test('comentario: con texto y hasta 4000 caracteres; se firma como en el dashboard', () => {
  assert.deepEqual(validateComment('  Va bien.  '), { ok: true, body: 'Va bien.' });
  assert.deepEqual(validateComment('   '), { ok: false, error: 'texto' });
  assert.deepEqual(validateComment('x'.repeat(4001)), { ok: false, error: 'largo' });
  assert.equal(signedComment('Va bien.', 'Mentora Ejemplo'), 'Va bien.\n\n- Mentora Ejemplo');
  assert.equal(signedComment('Va bien.', null), 'Va bien.');
});

test('solo cuenta como cambio lo que de verdad cambia', () => {
  const student = { absences: 2, skill_technical: '3.0', skill_teamwork: null, technical_specialties: ['Backend', 'Frontend'], recommended_for_ta: false };
  assert.deepEqual(changedFields(student, { absences: 2, skill_technical: 3, skill_teamwork: null, technical_specialties: ['Frontend', 'Backend'], recommended_for_ta: false }), {});
  assert.deepEqual(changedFields(student, { absences: 3, skill_teamwork: 4, technical_specialties: ['Frontend'], recommended_for_ta: true }), {
    absences: [2, 3], skill_teamwork: [null, 4], technical_specialties: [['Backend', 'Frontend'], ['Frontend']], recommended_for_ta: [false, true],
  });
});

test('los cambios se traducen a las propiedades de Notion', () => {
  assert.deepEqual(notionPropertiesFor({ absences: 3, skill_technical: null, technical_specialties: ['Frontend'], recommended_for_ta: true }), {
    Absences: { number: 3 },
    'Habilidad técnica (Skill review)': { number: null },
    'Technical specialties': { multi_select: [{ name: 'Frontend' }] },
    'Recomendado para TA': { checkbox: true },
  });
});

function fakes() {
  const calls = [];
  const record = (name, value) => async (...args) => { calls.push([name, ...args]); return value; };
  return {
    calls,
    studentRepo: {
      updateStudent: record('updateStudent'), addStudentEvent: record('addStudentEvent'),
      addNote: async (row) => { calls.push(['addNote', row]); return { id: 5, ...row }; },
      setNoteNotionComment: record('setNoteNotionComment'),
    },
    notion: { updatePage: record('updatePage'), createComment: record('createComment', { id: 'comment-9' }) },
  };
}
const author = { id: 10, name: 'Mentora Ejemplo', email: 'mentora@example.com' };
const student = { id: 7, notion_page_id: 'page-1', absences: 2 };

test('faltas: primero Notion, después Supabase, y queda registrado quién lo cambió', async () => {
  const f = fakes();
  const result = await updateStudentFields({ ...f, student, changes: { absences: 3 }, author, eventType: 'absences_changed' });
  assert.deepEqual(result, { ok: true, changed: ['absences'] });
  assert.deepEqual(f.calls.map((c) => c[0]), ['updatePage', 'updateStudent', 'addStudentEvent']);
  assert.deepEqual(f.calls[0].slice(1), ['page-1', { Absences: { number: 3 } }]);
  assert.deepEqual(f.calls[1].slice(1), [7, { absences: 3 }]);
  assert.deepEqual(f.calls[2][1].detail, { changes: { absences: [2, 3] }, notion: 'hecho' });
  assert.equal(f.calls[2][1].author_email, 'mentora@example.com');
});

test('si Notion no acepta el cambio, no se guarda nada', async () => {
  const f = fakes();
  f.notion.updatePage = async () => { throw new Error('sin permiso'); };
  const result = await updateStudentFields({ ...f, student, changes: { absences: 3 }, author, eventType: 'absences_changed', log: () => {} });
  assert.deepEqual(result, { ok: false, error: 'notion' });
  assert.equal(f.calls.length, 0);
});

test('sin cambios reales no se toca nada; sin token de Notion se guarda solo acá', async () => {
  const f = fakes();
  assert.deepEqual(await updateStudentFields({ ...f, student, changes: { absences: 2 }, author, eventType: 'absences_changed' }), { ok: true, changed: [] });
  assert.equal(f.calls.length, 0);
  await updateStudentFields({ ...f, notion: null, student, changes: { absences: 5 }, author, eventType: 'absences_changed' });
  assert.deepEqual(f.calls.map((c) => c[0]), ['updateStudent', 'addStudentEvent']);
  assert.equal(f.calls[1][1].detail.notion, 'sin token');
});

test('comentario: se guarda como nota y se copia firmado a Notion; si la copia falla, la nota queda', async () => {
  const f = fakes();
  const note = await addStudentComment({ studentRepo: f.studentRepo, student, body: 'Va bien.', author });
  assert.deepEqual(f.calls[0][1], { student_id: 7, kind: 'note', body: 'Va bien.', images: [], author_user_id: 10, author_name: 'Mentora Ejemplo', author_email: 'mentora@example.com' });
  assert.equal(await copyCommentToNotion({ ...f, student, note }), 'hecho');
  assert.deepEqual(f.calls[1].slice(1), ['page-1', ['Va bien.\n\n- Mentora Ejemplo']]);
  assert.deepEqual(f.calls[2].slice(1), [5, 'comment-9']);
  assert.equal(await copyCommentToNotion({ ...f, notion: null, student, note }), 'sin token');
  f.notion.createComment = async () => { throw new Error('x'); };
  assert.equal(await copyCommentToNotion({ ...f, student, note, log: () => {} }), 'error');
});

test('comentario con imágenes: el texto es opcional y se validan cantidad, tipo y peso', async () => {
  const { validateImages, IMAGE_MAX_COUNT } = await import('../src/domain/studentEdit.js');
  assert.deepEqual(validateComment('  ', { hasImages: true }), { ok: true, body: '' });
  const img = (type = 'image/png', size = 1000) => ({ name: 'a.png', type, size });
  assert.equal(validateImages([img(), { size: 0 }]).files.length, 1);
  assert.equal(validateImages(Array.from({ length: IMAGE_MAX_COUNT + 1 }, () => img())).error, 'imagenes-muchas');
  assert.equal(validateImages([img('application/pdf')]).error, 'imagenes-tipo');
  assert.equal(validateImages([img('image/png', 6 * 1024 * 1024)]).error, 'imagenes-peso');
  assert.equal(validateImages([img('image/png', 3 * 1024 * 1024), img('image/jpeg', 2 * 1024 * 1024)]).error, 'imagenes-total');
});

test('si falla guardar el comentario, se borran las imágenes ya subidas', async () => {
  const { addStudentComment, noteImageLinks, copyCommentToNotion } = await import('../src/application/editStudent.js');
  const removed = [];
  let n = 0;
  const repo = {
    async uploadNoteImage() {},
    async removeNoteImages(paths) { removed.push(...paths); },
    async addNote() { throw new Error('caída'); },
  };
  const files = [{ name: 'a.png', type: 'image/png', bytes: Buffer.from('x') }, { name: 'b.jpg', type: 'image/jpeg', bytes: Buffer.from('y') }];
  await assert.rejects(addStudentComment({ studentRepo: repo, student: { id: 7 }, body: '', author: {}, files, newId: () => `f${++n}` }));
  assert.deepEqual(removed, ['7/f1.png', '7/f2.jpg']);

  const note = { id: 3, body: 'Mira esto', author_name: 'Ana', images: [{ path: '7/f1.png' }] };
  assert.deepEqual(noteImageLinks('https://app/', 7, note), ['https://app/alumnos/7/imagen?nota=3&i=0']);
  let sent = '';
  const notion = { async createComment(_page, chunks) { sent = chunks.join(''); return { id: 'c1' }; } };
  await copyCommentToNotion({ studentRepo: { async setNoteNotionComment() {} }, notion, student: { id: 7, notion_page_id: 'p' }, note, appUrl: 'https://app' });
  assert.match(sent, /Mira esto\n\nImágenes:\nhttps:\/\/app\/alumnos\/7\/imagen\?nota=3&i=0\n\n- Ana/);
});
