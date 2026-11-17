// Convierte páginas de Notion (bases de cohortes y de alumnos) a filas de Supabase. Funciones puras.
// Solo se copia una lista cerrada de propiedades: la base de alumnos tiene muchas otras
// (salud, origen, datos de pago) que no deben salir de Notion.

function field(page, name) {
  return page?.properties?.[name] ?? null;
}

function text(prop) {
  if (!prop) return null;
  const value = prop[prop.type];
  switch (prop.type) {
    case 'title':
    case 'rich_text':
      return (value ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('').trim() || null;
    case 'select':
    case 'status':
      return value?.name?.trim() || null;
    case 'email':
    case 'url':
    case 'phone_number':
      return value?.trim() || null;
    case 'formula':
      return value?.type === 'string' ? (value.string?.trim() || null) : null;
    default:
      return null;
  }
}

function number(prop) {
  if (!prop) return null;
  const value = prop.type === 'formula' ? prop.formula?.number : prop.number;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const MAX_INT = 2147483647;

function integer(prop) {
  const value = number(prop);
  if (value === null) return null;
  const rounded = Math.round(value);
  return Math.abs(rounded) <= MAX_INT ? rounded : null;
}

export const SKILL_PROPERTIES = {
  skill_responsibility: 'Responsabilidad (Skill review)',
  skill_organization: 'Organización (Skill review)',
  skill_attention: 'Capacidad de atención (Skill review)',
  skill_concepts: 'Dominio de conceptos (Skill review)',
  skill_technical: 'Habilidad técnica (Skill review)',
  skill_problem_solving: 'Capacidad resolutiva (Skill review)',
  skill_teamwork: 'Trabajo en equipo (Skill review)',
};

/** Puntaje de skill review: va de 0 a 5. Un valor fuera de ese rango es un error de carga en Notion y no se copia. */
function skill(prop) {
  const value = number(prop);
  return value !== null && value >= 0 && value <= 5 ? Math.round(value * 10) / 10 : null;
}

/** Cuántos puntajes de skill review de la página están fuera de 0–5 (no se copian). */
export function invalidSkillCount(page) {
  return Object.values(SKILL_PROPERTIES).filter((name) => {
    const value = number(field(page, name));
    return value !== null && (value < 0 || value > 5);
  }).length;
}

function checkbox(prop) {
  return prop?.type === 'checkbox' ? Boolean(prop.checkbox) : false;
}

function names(prop) {
  return prop?.type === 'multi_select' ? (prop.multi_select ?? []).map((o) => o.name).filter(Boolean) : [];
}

function relationIds(prop) {
  return prop?.type === 'relation' ? (prop.relation ?? []).map((r) => r.id).filter(Boolean) : [];
}

/** Fecha 'YYYY-MM-DD' de una propiedad de fecha (sin la hora). */
function date(prop) {
  const start = prop?.type === 'date' ? prop.date?.start : null;
  return start ? String(start).slice(0, 10) : null;
}

/** "6-Spain" → 6. null si la opción no empieza con un número. */
export function academyIdFromOption(name) {
  const match = /^(\d+)\s*-/.exec(String(name ?? '').trim());
  return match ? Number(match[1]) : null;
}

function isArchived(page) {
  return Boolean(page.archived || page.in_trash);
}

/** Página de la base "Iberoamerican Cohorts" → fila de `cohorts`. null si no tiene título. */
export function cohortFromNotionPage(page) {
  const slug = text(field(page, 'Cohort'));
  if (!slug || isArchived(page)) return null;
  const bcId = Number(text(field(page, '4Geeks ID')));
  return {
    notion_page_id: page.id,
    bc_cohort_id: Number.isInteger(bcId) && bcId > 0 ? bcId : null,
    slug,
    code: text(field(page, 'Cohort Code')),
    academy_id: academyIdFromOption(text(field(page, 'Academy'))),
    program: text(field(page, 'Program')),
    status: text(field(page, 'Status')),
    cohort_type: text(field(page, 'Cohort type')),
    schedule: text(field(page, 'Schedule')),
    time_zone: text(field(page, 'Time Zone')),
    program_manager: text(field(page, 'Program Manager')),
    prework_start: date(field(page, 'Start date (prework)')),
    content_start: date(field(page, 'Start Date (content)')),
    course_end: date(field(page, 'End Date (course)')),
    projects_in_review: integer(field(page, 'Projects in review')),
    current_project: text(field(page, 'Cohort Current Project')),
    slack_channel_id: text(field(page, 'Slack ID - Class')),
    mentors_text: text(field(page, 'Mentors in this cohort')),
    teacher_notion_ids: relationIds(field(page, 'Teacher')),
    ta_notion_ids: relationIds(field(page, 'T.A.')),
    notion_last_edited: page.last_edited_time ?? null,
  };
}

/** Página de la base de alumnos → fila de `students` (sin `cohort_id`, que se resuelve al sincronizar). */
export function studentFromNotionPage(page) {
  const userId = number(field(page, '4Geeks Student ID'));
  const email = text(field(page, 'Email'));
  return {
    notion_page_id: page.id,
    user_id: userId !== null && Number.isInteger(userId) && userId > 0 ? userId : null,
    email: email ? email.toLowerCase() : null,
    name: text(field(page, 'Student')),
    slack_id: text(field(page, 'Slack ID')),
    github_url: text(field(page, 'Github profile')),
    academy_id: academyIdFromOption(text(field(page, 'Academy'))),
    cohort_notion_page_id: relationIds(field(page, 'Cohort'))[0] ?? null,
    educational_status: text(field(page, 'Educational Status')),
    prework_status: text(field(page, 'Prework Status')),
    prework_advisor: text(field(page, 'Prework Advisor')),
    absences: integer(field(page, 'Absences')),
    projects_undelivered: integer(field(page, 'Projects undelivered')),
    late_payment: checkbox(field(page, 'Late payment')),
    alerts: names(field(page, 'Alerts')),
    geekforce_stage: text(field(page, 'GeekFORCE Stage')),
    geekforce_coach: text(field(page, 'GeekFORCE Coach')),
    geekforce_sessions: names(field(page, 'GeekFORCE Sessions')),
    ...Object.fromEntries(Object.entries(SKILL_PROPERTIES).map(([column, name]) => [column, skill(field(page, name))])),
    technical_specialties: names(field(page, 'Technical specialties')),
    recommended_for_ta: checkbox(field(page, 'Recomendado para TA')),
    why_course: text(field(page, 'Why do this course?')),
    studies_area: text(field(page, 'Studies area')),
    programming_experience: text(field(page, 'Programming Experience or Knowledge')),
    dashboard_info: text(field(page, 'Información para Dashboard')),
    archived: isArchived(page),
    notion_last_edited: page.last_edited_time ?? null,
  };
}

/** Propiedades de Notion que usa cada conversión: al sincronizar se le piden a Notion solo estas. */
export const COHORT_PROPERTIES = Object.freeze([
  '4Geeks ID',
  'Academy',
  'Cohort',
  'Cohort Code',
  'Cohort Current Project',
  'Cohort type',
  'End Date (course)',
  'Mentors in this cohort',
  'Program',
  'Program Manager',
  'Projects in review',
  'Schedule',
  'Slack ID - Class',
  'Start Date (content)',
  'Start date (prework)',
  'Status',
  'T.A.',
  'Teacher',
  'Time Zone',
]);
export const STUDENT_PROPERTIES = Object.freeze([
  ...[
  '4Geeks Student ID',
  'Absences',
  'Academy',
  'Alerts',
  'Cohort',
  'Educational Status',
  'Email',
  'GeekFORCE Coach',
  'GeekFORCE Sessions',
  'GeekFORCE Stage',
  'Github profile',
  'Información para Dashboard',
  'Late payment',
  'Prework Advisor',
  'Prework Status',
  'Programming Experience or Knowledge',
  'Projects undelivered',
  'Recomendado para TA',
  'Slack ID',
  'Student',
  'Studies area',
  'Technical specialties',
  'Why do this course?',
],
  ...Object.values(SKILL_PROPERTIES),
]);

/** Estado de la base de mentores que cuenta como activo (la pila verde). */
export const ACTIVE_MENTOR_STATUS = '🔋';

/** Propiedades que se piden de la base "Iberoamerican Mentors": solo identificación y estado. */
export const MENTOR_PROPERTIES = Object.freeze(['Name', 'Correo', 'Estado', 'Rol', 'Academy', '4Geeks ID', 'Slack ID']);

/** Página de "Iberoamerican Mentors" → fila de `notion_mentors`. null si no tiene nombre. */
export function mentorFromNotionPage(page) {
  const name = text(field(page, 'Name'));
  if (!name || isArchived(page)) return null;
  const email = text(field(page, 'Correo'));
  const userId = number(field(page, '4Geeks ID'));
  return {
    notion_page_id: page.id,
    name,
    email: email ? email.toLowerCase() : null,
    status: text(field(page, 'Estado')),
    roles: names(field(page, 'Rol')),
    academy_ids: names(field(page, 'Academy')).map(academyIdFromOption).filter(Boolean),
    bc_user_id: userId !== null && Number.isInteger(userId) && userId > 0 ? userId : null,
    slack_id: text(field(page, 'Slack ID')),
  };
}
