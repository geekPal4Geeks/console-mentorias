'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUser, appUrl, apiUrl, publicMentorTemplate } from '../../../src/web/currentUser.js';
import { refuseWhileViewingAs } from '../../../src/web/viewAs.js';
import { loadMentorServices } from '../../../src/web/mentorServices.js';
import { requestMessage, deactivationMessage, reserveOwnLink } from '../../../src/application/mentorRequests.js';
import { updateMentorStatus } from '../../../src/integrations/fourGeeks/mentorship.js';
import { createStaffTokenProvider } from '../../../src/integrations/fourGeeks/auth.js';
import { syncAcademyMentors } from '../../../src/web/mentorSync.js';
import { meetingUrl } from '../../../src/domain/calendarLinks.js';
import { academyName } from '../../../src/domain/academies.js';
import { readListing } from '../../../src/domain/mentorLinks.js';
import { createSlackClient } from '../../../src/integrations/slackClient.js';

/** El mentor pide activar un servicio, empezar a darlo o un enlace propio para él. Avisa al canal académico de Slack. */
export async function requestService(formData) {
  await refuseWhileViewingAs('/mis-servicios');
  const { user } = await requireUser('/mis-servicios');
  const serviceId = Number(formData.get('serviceId'));
  const { eligible, repo, rows, person, profiles } = await loadMentorServices(user);
  const row = rows.find((r) => r.service.service_id === serviceId);
  if (!eligible || !row) redirect('/mis-servicios?error=servicio');
  // "Enlace propio": para un servicio que ya funciona pero comparte agenda o lleva a otro sitio (Calendly…).
  const wantsLink = formData.get('kind') === 'enlace';
  if (wantsLink ? !row.canRequestLink : !row.canRequest) redirect('/mis-servicios?error=no-disponible');
  // Activar: elige si queda listada para todos o solo para sus alumnos, y antes tiene que cargar sus horarios.
  const activating = !wantsLink && row.kind === 'activar';
  const listing = activating ? readListing(formData.get('listing')) : null;
  if (activating && !listing) redirect('/mis-servicios?error=visibilidad');
  if (activating && row.hasHours === false) redirect('/mis-servicios?error=sin-horarios');
  const academyId = row.service.academy_id ?? null;
  let slug = row.slug;
  if (wantsLink) {
    try {
      slug = await reserveOwnLink({ repo, person, service: row.service, profile: profiles.find((p) => p.id === row.profileId) });
    } catch {
      redirect('/mis-servicios?error=no-enviada');
    }
  }

  let created;
  try {
    created = await repo.createRequest({
      user_id: user.id,
      email: String(user.email).toLowerCase(),
      name: user.name,
      academy_id: academyId,
      service_id: serviceId,
      service_name: row.service.name,
      slug,
      kind: wantsLink ? 'enlace' : row.kind,
      ...(listing ? { listing } : {}),
    });
  } catch {
    redirect('/mis-servicios?error=no-enviada');
  }

  // El aviso no debe impedir la solicitud: si Slack falla, la solicitud igual queda en el panel.
  const channel = process.env.SLACK_ACADEMIC_CHANNEL_ID;
  if (process.env.SLACK_BOT_TOKEN && channel) {
    try {
      await createSlackClient({ token: process.env.SLACK_BOT_TOKEN }).postToChannel(channel, requestMessage({
        name: created.name, email: created.email, sede: academyId ? academyName(academyId) : null,
        serviceName: created.service_name, kind: created.kind, listing: created.listing,
        link: created.slug ? meetingUrl(publicMentorTemplate(), { slug: created.slug }) : null,
        panelUrl: `${appUrl()}/mentores/solicitudes`,
      }));
    } catch (error) {
      console.error('[requestService] no se pudo avisar por Slack:', error.message);
    }
  } else {
    console.warn('[requestService] sin aviso por Slack: falta SLACK_BOT_TOKEN o SLACK_ACADEMIC_CHANNEL_ID');
  }
  // El contador de Solicitudes del menú está en el layout: sin esto queda con el número viejo.
  revalidatePath('/', 'layout');
  redirect('/mis-servicios?enviada=1');
}

/**
 * El mentor deja de dar un servicio: su agenda pasa a INNACTIVE en 4Geeks (con la cuenta de staff de la app,
 * porque el mentor no tiene permiso para editar perfiles) y se avisa al canal académico.
 */
export async function deactivateService(formData) {
  await refuseWhileViewingAs('/mis-servicios');
  const { user } = await requireUser('/mis-servicios');
  const serviceId = Number(formData.get('serviceId'));
  const reason = String(formData.get('reason') || '').trim().slice(0, 500) || null;
  const { eligible, rows, profiles, services } = await loadMentorServices(user);
  const row = rows.find((r) => r.service.service_id === serviceId);
  const working = row && (row.status === 'ACTIVE' || row.status === 'UNLISTED');
  const profile = row?.profileId ? profiles.find((p) => p.id === row.profileId) : null;
  if (!eligible || !working || !profile) redirect('/mis-servicios?error=no-disponible');

  let failed = false;
  try {
    const env = process.env;
    const token = await createStaffTokenProvider({
      apiUrl: apiUrl(), email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
    }).get();
    await updateMentorStatus({ apiUrl: apiUrl(), token, academyId: String(profile.academy_id), mentorId: profile.id, status: 'INNACTIVE' });
    await syncAcademyMentors(profile.academy_id);
  } catch (error) {
    console.error('[deactivateService]', error.message);
    failed = true;
  }
  if (failed) redirect('/mis-servicios?error=no-desactivada');

  // Una agenda puede tener más de un servicio: se desactivan todos los suyos.
  const names = services.filter((s) => (profile.service_ids ?? []).includes(s.service_id)).map((s) => s.name);
  const channel = process.env.SLACK_ACADEMIC_CHANNEL_ID;
  if (process.env.SLACK_BOT_TOKEN && channel) {
    try {
      await createSlackClient({ token: process.env.SLACK_BOT_TOKEN }).postToChannel(channel, deactivationMessage({
        name: user.name, email: user.email, sede: academyName(profile.academy_id),
        serviceNames: names.length ? names : [row.service.name], reason,
      }));
    } catch (error) {
      console.error('[deactivateService] no se pudo avisar por Slack:', error.message);
    }
  }
  redirect('/mis-servicios?desactivada=1');
}
