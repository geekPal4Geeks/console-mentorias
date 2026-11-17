// Usuario logueado para las páginas del servidor.
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '../session.js';
import { getCurrentUser } from '../integrations/fourGeeks/access.js';
import { createBookingRepositoryFromEnv } from '../integrations/bookingRepository.js';
import { rememberUser } from './authCache.js';

export const apiUrl = () => process.env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
export const displayTimezone = () => process.env.APP_TIMEZONE || 'Europe/Madrid';
/** URL pública de esta app, para armar links completos (p. ej. el de reservas de cada mentor). */
export const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
/** Link público del mentor en 4Geeks (el que se comparte con los alumnos); redirige al booking_url. */
export const publicMentorTemplate = () => process.env.PUBLIC_MENTOR_URL_TEMPLATE || 'https://s.4geeks.com/mentor/{slug}';
/** Plantilla del link del meet de 4Geeks; {slug} = perfil del mentor, {service} = servicio. */
export const meetingTemplate = () => process.env.MEETING_URL_TEMPLATE || 'https://s.4geeks.com/mentor/meet/{slug}';

// Una sola consulta a 4Geeks y a la base por pedido, aunque la usen el layout y la página.
// Además se recuerda unos segundos entre pedidos (authCache), para no consultar 4Geeks en cada página.
const loadUser = cache(async (token) => rememberUser(token, async () => {
  const user = await getCurrentUser({ apiUrl: apiUrl(), token });
  return { value: user, keep: Boolean(user) };
}));
const loadMentorProfiles = cache(async (id, email) => createBookingRepositoryFromEnv().listMentorsForUser({ id, email }));

/** Devuelve { token, user } o manda al login, con vuelta a `nextPath` después de entrar. */
export async function requireUser(nextPath = '/') {
  const session = await getSession();
  const loginUrl = `/login?next=${encodeURIComponent(nextPath)}`;
  if (!session) redirect(loginUrl);
  const user = await loadUser(session.token);
  if (!user) redirect(loginUrl);
  return { token: session.token, user };
}

/** Usuario logueado o null, sin redirigir (para layouts). */
export async function optionalUser() {
  const session = await getSession();
  return session ? loadUser(session.token) : null;
}

/** Perfiles de mentor del usuario (vacío si no es mentor). */
export async function mentorProfilesFor(user) {
  return user ? loadMentorProfiles(user.id, user.email) : [];
}

/** Solo rutas internas: evita redirecciones a otros sitios. */
export function safeNextPath(value) {
  const path = String(value || '');
  return path.startsWith('/') && !path.startsWith('//') ? path : '/';
}

export function formatDateTime(iso, timeZone) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

export function formatDay(iso, timeZone) {
  return new Intl.DateTimeFormat('es-ES', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
}

export function formatTime(iso, timeZone) {
  return new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
