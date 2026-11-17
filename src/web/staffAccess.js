// Verificación de staff para páginas y rutas del panel. Un usuario es staff de cada sede (academia) donde
// 4Geeks le permite leer las mentorías; puede serlo de varias.
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getSession } from '../session.js';
import { canReadAcademyMentorships } from '../integrations/fourGeeks/access.js';
import { apiUrl } from './currentUser.js';
import { parseAcademyIds, resolveScope } from '../domain/academies.js';
import { rememberStaffAcademies } from './authCache.js';

/** Sedes que maneja la app (ACADEMY_IDS, por ejemplo "6,7"). */
export const appAcademyIds = () => parseAcademyIds(process.env.ACADEMY_IDS);

/** Primera sede configurada. Para lo que todavía necesita una sola (por ejemplo, el rol que se muestra en el menú). */
export const staffAcademyId = () => String(appAcademyIds()[0]);

/**
 * Sedes donde ese token es staff. Una consulta por sede; la respuesta se recuerda AUTH_CACHE_MS (authCache). Si 4Geeks falla en todas, lanza el error
 * (para poder avisar); si falla solo en alguna, esa cuenta como "no".
 */
export const staffAcademiesFor = cache(async (token) => rememberStaffAcademies(token, async () => {
  const results = await Promise.allSettled(
    appAcademyIds().map((academyId) => canReadAcademyMentorships({ apiUrl: apiUrl(), token, academyId })),
  );
  if (results.length && results.every((r) => r.status === 'rejected')) throw results[0].reason;
  const value = appAcademyIds().filter((_, index) => results[index].status === 'fulfilled' && results[index].value === true);
  // Si 4Geeks falló en alguna sede, se usa la respuesta pero no se recuerda: el próximo pedido vuelve a preguntar.
  return { value, keep: results.every((r) => r.status === 'fulfilled') };
}));

/** ¿Es staff de alguna sede? Puede fallar (lo usa el layout para avisar si 4Geeks no responde). */
export const checkStaffToken = async (token) => (await staffAcademiesFor(token)).length > 0;

/** Sedes donde el usuario logueado es staff (vacío si no hay sesión, no es staff o 4Geeks no responde). */
export async function staffAcademies() {
  const session = await getSession();
  if (!session) return [];
  try {
    return await staffAcademiesFor(session.token);
  } catch {
    return [];
  }
}

/** true si hay sesión y el usuario es staff de alguna sede. */
export async function isStaffRequest() {
  return (await staffAcademies()).length > 0;
}

/**
 * Para poner al principio de CADA página del panel. El layout también verifica, pero Next arma la página y el
 * layout en paralelo: sin esta línea, los datos de la página viajan en la respuesta aunque el layout redirija.
 * Devuelve qué sedes mirar: { allowed, selected, value } según el parámetro `sede` de la URL.
 */
// Las páginas con selector de sede pasan el parámetro de la URL (aunque venga vacío): si no trae sede,
// se usa la última que eligió la persona (cookie "sede", la escribe SedeNav). Quien llama sin argumentos
// (detalle de una reserva, acciones) recibe todas sus sedes, para no esconder algo por la preferencia.
async function sedeOrSaved(args) {
  if (args.length === 0) return '';
  if (args[0]) return args[0];
  return (await cookies()).get('sede')?.value ?? '';
}

export async function requireStaff(...args) {
  const allowed = await staffAcademies();
  if (!allowed.length) redirect((await getSession()) ? '/mis-reservas' : '/login');
  return resolveScope(allowed, await sedeOrSaved(args));
}

/** Lo mismo para rutas (descargas): devuelve el alcance o null si no es staff. */
export async function staffScope(...args) {
  const allowed = await staffAcademies();
  return allowed.length ? resolveScope(allowed, await sedeOrSaved(args)) : null;
}
