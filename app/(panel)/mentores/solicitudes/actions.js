'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getSession } from '../../../../src/session.js';
import { staffAcademies } from '../../../../src/web/staffAccess.js';
import { apiUrl, appUrl, optionalUser } from '../../../../src/web/currentUser.js';
import { bookingLink, isLocalAppUrl } from '../../../../src/domain/booking.js';
import { cleanAbbrev, activationChanges } from '../../../../src/domain/mentorLinks.js';
import { buildMentorProfilePayload, createMentorProfile, getMentorProfile, updateMentorProfile } from '../../../../src/integrations/fourGeeks/mentorship.js';
import { approveOwnLink, findBackupMeetingUrl, approvalMessage } from '../../../../src/application/mentorRequests.js';
import { createMentorRequestRepositoryFromEnv } from '../../../../src/integrations/mentorRequestRepository.js';
import { createSlackClient } from '../../../../src/integrations/slackClient.js';
import { syncAcademyMentors } from '../../../../src/web/mentorSync.js';

const BACK = '/mentores/solicitudes';

async function staffOrLogin() {
  const session = await getSession();
  const allowed = await staffAcademies();
  if (!session || !allowed.length) redirect('/login');
  const user = await optionalUser();
  return { session, allowed, by: user?.name || user?.email || 'staff' };
}

/** Mensaje privado al mentor por Slack; si falla, no frena nada. */
async function tellMentor(email, text) {
  if (!process.env.SLACK_BOT_TOKEN || !email) return;
  try {
    const slack = createSlackClient({ token: process.env.SLACK_BOT_TOKEN });
    const userId = await slack.lookupUserIdByEmail(email);
    if (userId) await slack.sendDirectMessage(userId, text);
  } catch (error) {
    console.error('[solicitudes] no se pudo avisar al mentor:', error.message);
  }
}

const NO_MEETING = 'El mentor no tiene sala de videollamada de respaldo (online_meeting_url) en ninguna de sus agendas de 4Geeks, y 4Geeks no deja activar sin ella. Agrégala en su perfil de 4Geeks y vuelve a aprobar.';

/** Aprueba: crea la agenda en 4Geeks con el enlace reservado, activa la que ya existe o da un enlace propio a un servicio. */
export async function approveRequest(formData) {
  const { session, allowed, by } = await staffOrLogin();
  const repo = createMentorRequestRepositoryFromEnv();
  const request = await repo.getRequest(String(formData.get('id')));
  if (!request || request.status !== 'pendiente') redirect(`${BACK}?error=${encodeURIComponent('La solicitud ya no está pendiente.')}`);
  // Crear o cambiar agendas guarda en 4Geeks el enlace de esta app: desde una copia local quedaría un enlace a localhost.
  if (request.kind !== 'activar' && isLocalAppUrl(appUrl())) {
    redirect(`${BACK}?error=${encodeURIComponent(`Esta copia de la app corre en ${appUrl()}: aprobar crearía en 4Geeks un enlace que los alumnos no pueden abrir. Apruébala desde la plataforma publicada.`)}`);
  }

  const wanted = Number(formData.get('academyId') || request.academy_id);
  const academyId = String(allowed.includes(wanted) ? wanted : allowed[0]);
  const pricePerHour = Number(formData.get('pricePerHour'));
  const syllabusIds = String(formData.get('syllabus') || '').split(',').map((v) => v.trim()).filter(Boolean);

  let errorMessage = null;
  let linkMode = null;
  try {
    if (request.kind === 'enlace') {
      const profiles = await repo.profilesFor({ userId: request.user_id, email: request.email });
      const profile = profiles.find((p) => (p.service_ids ?? []).includes(Number(request.service_id)));
      if (!profile) throw new Error('No encontramos la agenda de ese servicio. Revisa el perfil en 4Geeks.');
      const sede = String(profile.academy_id);
      const call = { apiUrl: apiUrl(), token: session.token, academyId: sede };
      linkMode = await approveOwnLink({
        request,
        oldProfile: await getMentorProfile({ ...call, mentorId: profile.id }),
        academyId: sede,
        link: (slug) => bookingLink(appUrl(), slug),
        buildPayload: buildMentorProfilePayload,
        create: (payload) => createMentorProfile({ ...call, payload }),
        update: (mentorId, changes) => updateMentorProfile({ ...call, mentorId, changes }),
      });
      await syncAcademyMentors(sede);
    } else if (request.kind === 'activar') {
      const profiles = await repo.profilesFor({ userId: request.user_id, email: request.email });
      const profile = profiles.find((p) => (p.service_ids ?? []).includes(Number(request.service_id)));
      if (!profile) throw new Error('No encontramos la agenda que hay que activar. Revisa el perfil en 4Geeks.');
      const changes = activationChanges({ profile, appUrl: appUrl(), listing: request.listing });
      const meetingUrl = await findBackupMeetingUrl({ profiles, preferId: profile.id, getProfile: (p) => getMentorProfile({ apiUrl: apiUrl(), token: session.token, academyId: String(p.academy_id), mentorId: p.id }) });
      if (!meetingUrl) throw new Error(NO_MEETING);
      changes.online_meeting_url = meetingUrl;
      await updateMentorProfile({ apiUrl: apiUrl(), token: session.token, academyId: String(profile.academy_id), mentorId: profile.id, changes });
      if (changes.booking_url) linkMode = changes.booking_url;
      await syncAcademyMentors(profile.academy_id);
    } else {
      if (!Number.isFinite(pricePerHour)) throw new Error('Indica el precio por hora.');
      const others = await repo.profilesFor({ userId: request.user_id, email: request.email });
      const onlineMeetingUrl = await findBackupMeetingUrl({ profiles: others, getProfile: (p) => getMentorProfile({ apiUrl: apiUrl(), token: session.token, academyId: String(p.academy_id), mentorId: p.id }) });
      await createMentorProfile({
        apiUrl: apiUrl(),
        token: session.token,
        academyId,
        payload: buildMentorProfilePayload({
          academyId, userId: request.user_id, email: request.email, slug: request.slug,
          bookingUrl: bookingLink(appUrl(), request.slug), serviceIds: [request.service_id], syllabusIds, pricePerHour, onlineMeetingUrl,
        }),
      });
      await syncAcademyMentors(academyId);
    }
    await repo.resolveRequest(request.id, { status: 'aprobada', by });
  } catch (error) {
    errorMessage = error.message;
  }
  if (errorMessage) redirect(`${BACK}?error=${encodeURIComponent(errorMessage)}`);

  if (request.kind === 'enlace') {
    const link = bookingLink(appUrl(), request.slug);
    await tellMentor(request.email, linkMode === 'separada'
      ? `:white_check_mark: Ya tienes un enlace propio para *${request.service_name}*: ${link}\nEs una agenda nueva: carga tus horarios para ese servicio en ${appUrl()}/mi-agenda para empezar a recibir reservas.`
      : `:white_check_mark: Tu enlace de *${request.service_name}* ahora lleva a la plataforma: ${link}\nSi antes usabas Calendly, tus horarios no se pasan solos: cárgalos en ${appUrl()}/mi-agenda para que tus alumnos puedan reservar.`);
  } else {
    await tellMentor(request.email, approvalMessage({ request, appUrl: appUrl(), link: bookingLink(appUrl(), request.slug), newLink: request.kind === 'activar' ? linkMode : null }));
  }
  // El contador de Solicitudes del menú está en el layout: sin esto queda con el número viejo.
  revalidatePath('/', 'layout');
  redirect(`${BACK}?aprobada=1`);
}

export async function rejectRequest(formData) {
  const { by } = await staffOrLogin();
  const repo = createMentorRequestRepositoryFromEnv();
  const request = await repo.getRequest(String(formData.get('id')));
  const note = String(formData.get('note') || '').trim().slice(0, 500) || null;
  if (!request || !(await repo.resolveRequest(request.id, { status: 'rechazada', by, note }))) {
    redirect(`${BACK}?error=${encodeURIComponent('La solicitud ya no está pendiente.')}`);
  }
  await tellMentor(request.email, `Tu solicitud para *${request.service_name}* no fue aprobada por ahora.${note ? `\nComentario: ${note}` : ''}\nSi tienes dudas, escríbele a tu Program Manager.`);
  // El contador de Solicitudes del menú está en el layout: sin esto queda con el número viejo.
  revalidatePath('/', 'layout');
  redirect(`${BACK}?rechazada=1`);
}

/** Guarda la abreviatura de un servicio. Solo afecta a los enlaces que se reserven desde ahora. */
export async function saveAbbrev(formData) {
  await staffOrLogin();
  const serviceId = Number(formData.get('serviceId'));
  const abbrev = cleanAbbrev(formData.get('abbrev'));
  if (!serviceId || !abbrev) redirect(`${BACK}?error=${encodeURIComponent('La abreviatura solo puede tener letras y números.')}`);
  try {
    await createMentorRequestRepositoryFromEnv().saveAbbrev(serviceId, abbrev);
  } catch {
    redirect(`${BACK}?error=${encodeURIComponent(`La abreviatura "${abbrev}" ya la usa otro servicio.`)}`);
  }
  redirect(`${BACK}?abreviatura=1#abreviaturas`);
}
