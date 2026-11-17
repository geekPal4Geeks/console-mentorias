import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cohortFromNotionPage, studentFromNotionPage, academyIdFromOption, invalidSkillCount } from '../src/domain/notionMapping.js';
import { syncNotion } from '../src/application/syncNotion.js';
import { createNotionClient } from '../src/integrations/notion/notionClient.js';

const title = (value) => ({ type: 'title', title: [{ plain_text: value }] });
const rich = (value) => ({ type: 'rich_text', rich_text: value ? [{ plain_text: value }] : [] });
const select = (name) => ({ type: 'select', select: name ? { name } : null });
const multi = (...list) => ({ type: 'multi_select', multi_select: list.map((name) => ({ name })) });
const num = (value) => ({ type: 'number', number: value });
const check = (value) => ({ type: 'checkbox', checkbox: value });
const relation = (...ids) => ({ type: 'relation', relation: ids.map((id) => ({ id })) });
const day = (start) => ({ type: 'date', date: start ? { start } : null });

const cohortPage = (overrides = {}) => ({
  id: 'cohort-page-1', last_edited_time: '2026-11-10T10:00:00.000Z',
  properties: {
    Cohort: title('spain-fs-pt-999'), '4Geeks ID': rich('1234'), Academy: select('6-Spain'), Program: select('Full Stack (Python)'),
    Status: select('Active'), 'Start Date (content)': day('2026-09-01T18:30:00.000+02:00'), 'End Date (course)': day('2027-02-01'),
    'Projects in review': num(3), Teacher: relation('mentor-a'), 'T.A.': relation('mentor-b', 'mentor-c'),
    'Mentors in this cohort': { type: 'formula', formula: { type: 'string', string: 'Ana y Luis' } },
    ...overrides,
  },
});

const studentPage = (overrides = {}) => ({
  id: 'student-page-1', last_edited_time: '2026-11-12T09:00:00.000Z',
  properties: {
    Student: title('Ana Pérez'), Email: { type: 'email', email: 'Ana.Perez@Example.com' }, 'Slack ID': rich('U123'),
    '4Geeks Student ID': num(555), Academy: select('6-Spain'), Cohort: relation('cohort-page-1'),
    'Educational Status': select('Active'), Absences: num(2), 'Late payment': check(true), Alerts: multi('Proyectos atrasados'),
    'GeekFORCE Stage': { type: 'status', status: { name: 'Stage 1' } }, 'Technical specialties': multi('DS - Machine Learning'),
    'Responsabilidad (Skill review)': num(4), 'Trabajo en equipo (Skill review)': num(3.5), 'Recomendado para TA': check(false),
    // Propiedades sensibles que existen en Notion y NO deben copiarse:
    Disability: multi('Visual'), Ethnic: multi('Otro'), DOB: day('1990-01-01'), 'Amount Paid': num(5000), 'Phone number': { type: 'phone_number', phone_number: '600000000' },
    ...overrides,
  },
});

test('"6-Spain" es la academia 6; una opción sin número no es ninguna', () => {
  assert.equal(academyIdFromOption('6-Spain'), 6);
  assert.equal(academyIdFromOption('10-Europe'), 10);
  assert.equal(academyIdFromOption('Spain'), null);
});

test('cohorte de Notion → fila: id de 4Geeks, fechas sin hora, mentores por relación', () => {
  const row = cohortFromNotionPage(cohortPage());
  assert.equal(row.bc_cohort_id, 1234);
  assert.equal(row.slug, 'spain-fs-pt-999');
  assert.equal(row.academy_id, 6);
  assert.equal(row.content_start, '2026-09-01');
  assert.deepEqual(row.ta_notion_ids, ['mentor-b', 'mentor-c']);
  assert.equal(row.mentors_text, 'Ana y Luis');
  assert.equal(cohortFromNotionPage(cohortPage({ Cohort: title('') })), null);
  assert.equal(cohortFromNotionPage(cohortPage({ '4Geeks ID': rich('') })).bc_cohort_id, null);
});

test('alumno de Notion → fila: email en minúsculas, id de 4Geeks y skill review', () => {
  const row = studentFromNotionPage(studentPage());
  assert.equal(row.email, 'ana.perez@example.com');
  assert.equal(row.user_id, 555);
  assert.equal(row.cohort_notion_page_id, 'cohort-page-1');
  assert.equal(row.late_payment, true);
  assert.deepEqual(row.alerts, ['Proyectos atrasados']);
  assert.equal(row.geekforce_stage, 'Stage 1');
  assert.equal(row.skill_teamwork, 3.5);
  assert.equal(row.skill_organization, null);
});

test('no se copia ninguna propiedad sensible de la base de alumnos', () => {
  const dump = JSON.stringify(studentFromNotionPage(studentPage()));
  for (const leaked of ['Visual', 'Otro', '1990-01-01', '5000', '600000000']) assert.equal(dump.includes(leaked), false, leaked);
});

function fakeRepo({ lastEdit = null } = {}) {
  const saved = { cohorts: [], students: [] };
  return {
    saved,
    async upsertCohorts(rows) { saved.cohorts.push(...rows); },
    async upsertStudents(rows) { saved.students.push(...rows); },
    async cohortIdsByNotionPage() { return new Map(saved.cohorts.map((c, i) => [c.notion_page_id, i + 1])); },
    lastEditArgs: [],
    async lastStudentEdit(ids) { this.lastEditArgs.push(ids); return lastEdit; },
  };
}

test('sincroniza solo las academias pedidas y une cada alumno con su cohorte', async () => {
  const calls = [];
  const notion = {
    async queryAll(databaseId, options = {}) {
      calls.push([databaseId, options.editedSince ?? null]);
      return databaseId === 'cohorts-db'
        ? [cohortPage(), { ...cohortPage({ Academy: select('4-Miami') }), id: 'cohort-page-2' }]
        : [studentPage(), { ...studentPage({ Academy: select('4-Miami') }), id: 'student-page-2' }, { ...studentPage({ '4Geeks Student ID': num(null), Cohort: relation() }), id: 'student-page-3' }];
    },
  };
  const repo = fakeRepo();
  const result = await syncNotion({ notion, repo, cohortsDatabaseId: 'cohorts-db', studentsDatabaseId: 'students-db', academyIds: [6], now: '2026-11-14T12:00:00Z' });
  assert.deepEqual(result, { cohorts: 1, students: 2, studentsWithoutUserId: 1, invalidSkills: 0, incremental: false });
  assert.equal(repo.saved.students[0].cohort_id, 1);
  assert.equal(repo.saved.students[1].cohort_id, null);
  assert.deepEqual(calls[1], ['students-db', null]);
});

test('después de la primera vez, pide a Notion solo lo editado desde la última copia (con 1 h de margen)', async () => {
  const calls = [];
  const notion = { async queryAll(databaseId, options = {}) { calls.push(options.editedSince ?? null); return []; } };
  const repo = fakeRepo({ lastEdit: '2026-11-14T10:00:00.000Z' });
  await syncNotion({ notion, repo, cohortsDatabaseId: 'c', studentsDatabaseId: 's', academyIds: [6] });
  assert.deepEqual(calls, [null, '2026-11-14T09:00:00.000Z']);
  calls.length = 0;
  await syncNotion({ notion, repo, cohortsDatabaseId: 'c', studentsDatabaseId: 's', academyIds: [6], full: true });
  assert.deepEqual(calls, [null, null]);
});

test('el cliente de Notion recorre todas las páginas y reintenta si Notion lo frena', async () => {
  const bodies = [];
  let first = true;
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (first) { first = false; return { ok: false, status: 429, headers: { get: () => '0' }, json: async () => ({}) }; }
    bodies.push(body);
    return body.start_cursor
      ? { ok: true, status: 200, json: async () => ({ results: [{ id: 'b' }], has_more: false }) }
      : { ok: true, status: 200, json: async () => ({ results: [{ id: 'a' }], has_more: true, next_cursor: 'cur' }) };
  };
  const pages = await createNotionClient({ token: 't', fetchImpl, wait: async () => {} }).queryAll('db', { editedSince: '2026-11-01T00:00:00.000Z' });
  assert.deepEqual(pages.map((p) => p.id), ['a', 'b']);
  assert.equal(bodies[1].start_cursor, 'cur');
  assert.equal(bodies[0].filter.last_edited_time.on_or_after, '2026-11-01T00:00:00.000Z');
});

test('un puntaje de skill review fuera de 0–5 no se copia y se cuenta; una cantidad absurda tampoco rompe', () => {
  const page = studentPage({ 'Responsabilidad (Skill review)': num(45), 'Organización (Skill review)': num(-1), 'Trabajo en equipo (Skill review)': num(4.26), Absences: num(99999999999) });
  const row = studentFromNotionPage(page);
  assert.equal(row.skill_responsibility, null);
  assert.equal(row.skill_organization, null);
  assert.equal(row.skill_teamwork, 4.3);
  assert.equal(row.absences, null);
  assert.equal(invalidSkillCount(page), 2);
});

test('pide a Notion solo las propiedades que se copian y, si no llega a responder, achica la página y reintenta', async () => {
  const requests = [];
  let failures = 2;
  const fetchImpl = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === 'GET') {
      return { ok: true, status: 200, json: async () => ({ properties: { Email: { id: 'em%3Al' }, Student: { id: 'title' } } }) };
    }
    if (failures > 0) { failures -= 1; return { ok: false, status: 504, json: async () => ({}) }; }
    return { ok: true, status: 200, json: async () => ({ results: [{ id: 'a' }], has_more: false }) };
  };
  const pages = await createNotionClient({ token: 't', fetchImpl, wait: async () => {} })
    .queryAll('db', { properties: ['Email', 'Student', 'No existe'] });
  assert.equal(pages.length, 1);
  const posts = requests.filter((r) => r.method === 'POST');
  assert.match(posts[0].url, /query\?filter_properties=em%253Al&filter_properties=title$/);
  assert.deepEqual(posts.map((r) => r.body.page_size), [100, 50, 25]);
});

test('las listas de propiedades cubren lo que usa cada conversión, incluido el skill review', async () => {
  const { COHORT_PROPERTIES, STUDENT_PROPERTIES } = await import('../src/domain/notionMapping.js');
  assert.ok(COHORT_PROPERTIES.includes('4Geeks ID') && COHORT_PROPERTIES.includes('T.A.'));
  for (const name of ['Email', '4Geeks Student ID', 'Cohort', 'Trabajo en equipo (Skill review)', 'Late payment']) assert.ok(STUDENT_PROPERTIES.includes(name), name);
  for (const sensitive of ['Disability', 'Ethnic', 'DOB', 'Amount Paid', 'Phone number']) assert.equal(STUDENT_PROPERTIES.includes(sensitive), false);
});

test('mentorFromNotionPage copia solo identificación y estado', async () => {
  const { mentorFromNotionPage } = await import('../src/domain/notionMapping.js');
  const page = {
    id: 'p1',
    properties: {
      Name: { type: 'title', title: [{ plain_text: 'Ana Pérez' }] },
      Correo: { type: 'email', email: 'Ana@Example.com' },
      Estado: { type: 'select', select: { name: '🔋' } },
      Rol: { type: 'multi_select', multi_select: [{ name: 'Teacher' }] },
      Academy: { type: 'multi_select', multi_select: [{ name: '6-Spain' }, { name: '7-Latam' }] },
      '4Geeks ID': { type: 'number', number: 1648 },
      'Slack ID': { type: 'rich_text', rich_text: [{ plain_text: 'U123' }] },
      Address: { type: 'rich_text', rich_text: [{ plain_text: 'no se copia' }] },
    },
  };
  const row = mentorFromNotionPage(page);
  assert.deepEqual(row, { notion_page_id: 'p1', name: 'Ana Pérez', email: 'ana@example.com', status: '🔋', roles: ['Teacher'], academy_ids: [6, 7], bc_user_id: 1648, slack_id: 'U123' });
  assert.equal(mentorFromNotionPage({ id: 'x', properties: {} }), null);
});

test('el corte incremental se calcula por sede', async () => {
  const repo = fakeRepo({ lastEdit: '2026-01-01T00:00:00.000Z' });
  const notion = { async queryAll() { return []; } };
  await syncNotion({ notion, repo, cohortsDatabaseId: 'cohorts-db', studentsDatabaseId: 'students-db', academyIds: [6, 7] });
  assert.deepEqual(repo.lastEditArgs, [[6, 7]]);
});
