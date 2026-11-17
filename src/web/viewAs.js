// "Ver como mentor": el staff abre las páginas de un mentor tal como las ve él, en modo solo lectura.
// La elección vive en la cookie httpOnly "ver_como" (id de usuario de 4Geeks del mentor). En cada pedido se
// vuelve a comprobar que quien mira es staff y que el mentor es de una de sus sedes: la cookie sola no da acceso.
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireUser } from './currentUser.js';
import { staffAcademies } from './staffAccess.js';
import { createBookingRepositoryFromEnv } from '../integrations/bookingRepository.js';

export const VIEW_AS_COOKIE = 'ver_como';

/** Mentor que se está mirando ({ id, email, name }) o null si no hay "ver como" válido. */
export const viewAsTarget = cache(async () => {
  const raw = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  const userId = Number(raw);
  if (!raw || !Number.isInteger(userId) || userId <= 0) return null;
  const allowed = await staffAcademies();
  if (!allowed.length) return null;
  const profiles = (await createBookingRepositoryFromEnv().listMentorsForUser({ id: userId }))
    .filter((m) => allowed.includes(Number(m.academy_id)));
  if (!profiles.length) return null;
  const main = profiles[0];
  const [firstName, ...rest] = String(main.name || '').split(' ');
  return { id: userId, email: main.email, name: main.name || main.email, first_name: firstName, last_name: rest.join(' '), roles: [] };
});

/**
 * Para las páginas del mentor (Mi agenda, Mis mentorías y pago, Mi NPS, feedback).
 * Devuelve { user, actor, token, viewingAs }: `user` es el mentor mirado (o uno mismo) y `actor`, quien está logueado.
 */
export async function requireViewer(nextPath) {
  const { user, token } = await requireUser(nextPath);
  const target = await viewAsTarget();
  return target ? { user: target, actor: user, token, viewingAs: true } : { user, actor: user, token, viewingAs: false };
}

/** En las acciones que cambian algo: con "ver como" activo no se guarda nada (es solo lectura). */
export async function refuseWhileViewingAs(back) {
  if ((await cookies()).get(VIEW_AS_COOKIE)?.value) {
    redirect(`${back}${back.includes('?') ? '&' : '?'}error=ver-como`);
  }
}
