'use server';

import { redirect } from 'next/navigation';
import { getSession } from '../../../src/session.js';
import { staffAcademies } from '../../../src/web/staffAccess.js';
import { apiUrl } from '../../../src/web/currentUser.js';
import { refuseWhileViewingAs } from '../../../src/web/viewAs.js';
import { getCurrentUser } from '../../../src/integrations/fourGeeks/access.js';
import { createNpsRepositoryFromEnv } from '../../../src/integrations/npsRepository.js';
import { CONTACT_ACTIONS, CONTACT_NOTE_MAX } from '../../../src/domain/npsContacts.js';

// Solo se vuelve a la lista de alumnos por contactar o al detalle de una encuesta.
const safeBack = (value) => (/^\/nps\/(contactar(\?[\w=&%.*+-]*)?|\d+)$/.test(String(value || '')) ? String(value) : '/nps/contactar');

/** Deja registrado que se contactó (o que vuelve a estar pendiente) a un alumno con nota baja, con quién y cuándo. */
export async function saveContact(formData) {
  const back = safeBack(formData.get('back'));
  const go = (param) => redirect(`${back}${back.includes('?') ? '&' : '?'}${param}`);
  await refuseWhileViewingAs(back);
  const session = await getSession();
  const allowed = await staffAcademies();
  if (!session || !allowed.length) redirect('/login');
  const user = await getCurrentUser({ apiUrl: apiUrl(), token: session.token });
  if (!user) redirect('/login');

  const surveyId = Number(formData.get('surveyId'));
  const studentUserId = Number(formData.get('studentUserId'));
  const action = String(formData.get('action') || '');
  const valid = [surveyId, studentUserId].every((n) => Number.isInteger(n) && n > 0) && CONTACT_ACTIONS.includes(action);
  if (!valid) go('error=guardar');

  let saved = false;
  try {
    const repo = createNpsRepositoryFromEnv();
    const [survey] = await repo.listSurveysByIds([surveyId]);
    const canSee = survey && (!survey.academy_id || allowed.includes(Number(survey.academy_id)));
    // El alumno tiene que ser de esa encuesta.
    if (canSee && (await repo.listAnswersForStaff(surveyId)).some((a) => Number(a.student_user_id) === studentUserId)) {
      await repo.addContactEvent({
        survey_id: surveyId,
        student_user_id: studentUserId,
        action,
        note: String(formData.get('note') || '').trim().slice(0, CONTACT_NOTE_MAX) || null,
        author_name: user.name ?? null,
        author_email: user.email ?? null,
      });
      saved = true;
    }
  } catch (error) {
    console.error('[saveContact]', error.message);
  }
  go(saved ? 'ok=1' : 'error=guardar');
}
