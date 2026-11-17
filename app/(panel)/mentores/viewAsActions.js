'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { staffAcademies } from '../../../src/web/staffAccess.js';
import { VIEW_AS_COOKIE } from '../../../src/web/viewAs.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';

/** Empieza a ver la plataforma como un mentor (solo staff, y solo mentores de sus sedes). */
export async function startViewAs(formData) {
  const allowed = await staffAcademies();
  if (!allowed.length) redirect('/login');
  const userId = Number(formData.get('userId'));
  const profiles = Number.isInteger(userId) && userId > 0
    ? (await createBookingRepositoryFromEnv().listMentorsForUser({ id: userId })).filter((m) => allowed.includes(Number(m.academy_id)))
    : [];
  if (!profiles.length) redirect(`/mentores?error=${encodeURIComponent('Ese mentor no existe o no es de tus sedes.')}`);
  (await cookies()).set(VIEW_AS_COOKIE, String(userId), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 4 });
  redirect('/mi-agenda');
}

/** Vuelve a la vista propia. */
export async function stopViewAs() {
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect('/mentores');
}
