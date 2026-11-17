'use server';

import { redirect } from 'next/navigation';
import { getSession } from '../../../src/session.js';
import { staffAcademies } from '../../../src/web/staffAccess.js';
import { apiUrl, appUrl } from '../../../src/web/currentUser.js';
import { bookingLink, normalizeSlug } from '../../../src/domain/booking.js';
import { buildMentorProfilePayload, createMentorProfile } from '../../../src/integrations/fourGeeks/mentorship.js';
import { syncAcademyMentors } from '../../../src/web/mentorSync.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';

/**
 * Crea en 4Geeks una agenda (perfil de mentor) nueva para alguien que ya es mentor,
 * con el booking_url apuntando a esta app. Se crea con el token del PM que lo pide.
 */
export async function createAgenda(formData) {
  const session = await getSession();
  const allowed = await staffAcademies();
  if (!session || !allowed.length) redirect('/login');

  const userId = Number(formData.get('userId'));
  const serviceId = Number(formData.get('serviceId'));
  const slug = normalizeSlug(formData.get('slug'));
  const pricePerHour = Number(formData.get('pricePerHour'));
  const syllabusIds = String(formData.get('syllabus') || '').split(',').map((v) => v.trim()).filter(Boolean);
  const fail = (message) => redirect(`/mentores?error=${encodeURIComponent(message)}`);

  if (!userId || !serviceId || !slug || !Number.isFinite(pricePerHour)) fail('Completa mentor, servicio, slug y precio por hora.');

  const repo = createBookingRepositoryFromEnv();
  if (await repo.slugExists(slug)) fail(`El slug "${slug}" ya existe. Elige otro.`);

  const person = (await repo.listMentorPeople()).find((p) => p.user_id === userId);
  if (!person) fail('No encontramos a ese mentor.');

  // La sede la elige el staff en el formulario, entre las suyas; si tiene una sola, es esa.
  const wanted = Number(formData.get('academyId'));
  const academyId = String(allowed.includes(wanted) ? wanted : allowed[0]);
  let errorMessage = null;
  try {
    await createMentorProfile({
      apiUrl: apiUrl(),
      token: session.token,
      academyId,
      payload: buildMentorProfilePayload({
        academyId, userId, email: person.email, slug,
        bookingUrl: bookingLink(appUrl(), slug), serviceIds: [serviceId], syllabusIds, pricePerHour,
      }),
    });

    // Trae el perfil nuevo a la base para que el mentor pueda cargar sus horarios ya mismo.
    await syncAcademyMentors(academyId);
  } catch (error) {
    errorMessage = error.message;
  }
  if (errorMessage) fail(errorMessage);
  redirect(`/mentores?creado=${encodeURIComponent(slug)}`);
}
