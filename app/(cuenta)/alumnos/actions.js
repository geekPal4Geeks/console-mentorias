'use server';

import { refuseWhileViewingAs } from '../../../src/web/viewAs.js';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { requireStudentAccess, studentAcademyIds } from '../../../src/web/studentAccess.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import { createNotionClient } from '../../../src/integrations/notion/notionClient.js';
import { validateAbsences, validateSkillReview, validateComment, validateImages } from '../../../src/domain/studentEdit.js';
import { appUrl } from '../../../src/web/currentUser.js';
import { SKILLS } from '../../../src/domain/studentView.js';
import { updateStudentFields, addStudentComment, copyCommentToNotion } from '../../../src/application/editStudent.js';

const notionFromEnv = () => (process.env.NOTION_API_TOKEN ? createNotionClient({ token: process.env.NOTION_API_TOKEN }) : null);

// Sesión con rol para ver alumnos + el alumno del formulario, que tiene que ser de las academias de la app.
async function context(formData) {
  const id = String(formData.get('studentId') || '');
  if (!/^\d+$/.test(id)) redirect('/cohortes');
  const { user } = await requireStudentAccess(`/alumnos/${id}`);
  const repo = createStudentRepositoryFromEnv();
  const student = await repo.getStudent(Number(id));
  if (!student || student.archived || !studentAcademyIds().includes(Number(student.academy_id))) redirect('/cohortes');
  return { repo, student, author: { id: user.id, name: user.name, email: user.email }, page: `/alumnos/${id}` };
}

/** Comentario del mentor en la ficha. Se copia a la ficha de Notion después de responder. */
export async function addComment(formData) {
  await refuseWhileViewingAs(`/alumnos/${String(formData.get('studentId') || '')}`);
  const { repo, student, author, page } = await context(formData);
  const images = validateImages(formData.getAll('images'));
  if (!images.ok) redirect(`${page}?error=comentario-${images.error}#notas`);
  const checked = validateComment(formData.get('body'), { hasImages: images.files.length > 0 });
  if (!checked.ok) redirect(`${page}?error=comentario-${checked.error}#notas`);
  let note = null;
  try {
    const files = await Promise.all(images.files.map(async (f) => ({ name: f.name, type: f.type, bytes: Buffer.from(await f.arrayBuffer()) })));
    note = await addStudentComment({ studentRepo: repo, student, body: checked.body, author, files });
  } catch (error) {
    console.error('[addComment]', error.message);
  }
  if (!note) redirect(`${page}?error=comentario-guardar#notas`);
  after(() => copyCommentToNotion({ studentRepo: repo, notion: notionFromEnv(), student, note, appUrl: appUrl() }));
  redirect(`${page}?ok=comentario#notas`);
}

// A dónde volver después de tocar las faltas: al listado de la cohorte o a la ficha.
function absencesBack(formData, student, page, result) {
  const toCohort = formData.get('back') === 'cohorte' && student.cohort_id;
  const base = toCohort ? `/cohortes/${student.cohort_id}` : page;
  const query = result.ok ? `ok=faltas&alumno=${student.id}` : `error=${result.error}`;
  return `${base}?${query}${toCohort ? `#alumno-${student.id}` : ''}`;
}

/** Corrige el número de faltas. */
export async function saveAbsences(formData) {
  await refuseWhileViewingAs(`/alumnos/${String(formData.get('studentId') || '')}`);
  const { repo, student, author, page } = await context(formData);
  if (student.cohort?.status !== 'Prework') redirect(`${page}?error=prework`);
  const checked = validateAbsences(formData.get('absences'));
  if (!checked.ok) redirect(`${page}?error=faltas`);
  const result = await updateStudentFields({
    studentRepo: repo, notion: notionFromEnv(), student, changes: { absences: checked.value }, author, eventType: 'absences_changed',
  });
  redirect(absencesBack(formData, student, page, result));
}

/** Suma una falta (botón rápido del listado de la cohorte). */
export async function addAbsence(formData) {
  await refuseWhileViewingAs(`/alumnos/${String(formData.get('studentId') || '')}`);
  const { repo, student, author, page } = await context(formData);
  // Solo durante el prework: con la cohorte en curso las faltas se registran por otra vía.
  if (student.cohort?.status !== 'Prework') {
    redirect(student.cohort_id ? `/cohortes/${student.cohort_id}?error=prework` : `${page}?error=prework`);
  }
  const result = await updateStudentFields({
    studentRepo: repo, notion: notionFromEnv(), student, changes: { absences: (student.absences ?? 0) + 1 }, author, eventType: 'absences_changed',
  });
  redirect(absencesBack(formData, student, page, result));
}

/** Guarda el skill review: puntajes, especialidades técnicas y si se lo recomienda para TA. */
export async function saveSkillReview(formData) {
  await refuseWhileViewingAs(`/alumnos/${String(formData.get('studentId') || '')}`);
  const { repo, student, author, page } = await context(formData);
  const allowed = [...new Set([...(await repo.listKnownSpecialties()), ...(student.technical_specialties ?? [])])];
  const checked = validateSkillReview({
    scores: Object.fromEntries(SKILLS.map((s) => [s.key, formData.get(s.key)])),
    specialties: formData.getAll('specialties'),
    recommendedForTa: formData.get('recommendedForTa') === 'on',
  }, allowed);
  if (!checked.ok) redirect(`${page}?error=skills#skills`);
  const result = await updateStudentFields({
    studentRepo: repo, notion: notionFromEnv(), student, changes: checked.changes, author, eventType: 'skill_review_changed',
  });
  redirect(result.ok ? `${page}?ok=skills#skills` : `${page}?error=${result.error}#skills`);
}
