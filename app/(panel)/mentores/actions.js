'use server';

import { redirect } from 'next/navigation';
import { getSession } from '../../../src/session.js';
import { isStaffRequest, staffAcademyId } from '../../../src/web/staffAccess.js';
import { apiUrl, appUrl } from '../../../src/web/currentUser.js';
import { bookingLink, normalizeSlug } from '../../../src/domain/booking.js';
import { buildMentorProfilePayload, createMentorProfile, createMentorshipClient } from '../../../src/integrations/fourGeeks/mentorship.js';
import { createStaffTokenProvider } from '../../../src/integrations/fourGeeks/auth.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { createSupabase, createMentorshipRepository } from '../../../src/integrations/supabaseRepository.js';
import { syncMentorsOnly } from '../../../src/application/syncMentorship.js';

/**
 * Crea en 4Geeks una agenda (perfil de mentor) nueva para alguien que ya es mentor,
 * con el booking_url apuntando a esta app. Se crea con el token del PM que lo pide.
 */
export async function createAgenda(formData) {
  const session = await getSession();
  if (!session || !(await isStaffRequest())) redirect('/login');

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

  const academyId = staffAcademyId();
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
    const env = process.env;
    const tokenProvider = createStaffTokenProvider({
      apiUrl: apiUrl(), email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined,
    });
    await syncMentorsOnly({
      client: createMentorshipClient({ apiUrl: apiUrl(), tokenProvider, academyId }),
      repo: createMentorshipRepository(createSupabase({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY })),
      academyId,
      now: new Date(),
    });
  } catch (error) {
    errorMessage = error.message;
  }
  if (errorMessage) fail(errorMessage);
  redirect(`/mentores?creado=${encodeURIComponent(slug)}`);
}
