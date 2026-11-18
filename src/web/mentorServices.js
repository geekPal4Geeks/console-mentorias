// Servicios de mentoría de una persona: estado de cada uno y su enlace reservado. Solo servidor.
import { createMentorRequestRepositoryFromEnv } from '../integrations/mentorRequestRepository.js';
import { ensureLinks } from '../application/mentorRequests.js';
import { serviceStatuses, servicesWithHours } from '../domain/mentorLinks.js';
import { createBookingRepositoryFromEnv } from '../integrations/bookingRepository.js';
import { parseAcademyIds } from '../domain/academies.js';
import { appUrl } from './currentUser.js';

/**
 * `eligible`: tiene algún perfil de mentor o está en el directorio de mentores de Notion.
 * `reserve`: si es false no se reservan enlaces nuevos (por ejemplo, al "ver como" otro mentor).
 */
export async function loadMentorServices(user, { reserve = true } = {}) {
  const repo = createMentorRequestRepositoryFromEnv();
  const email = String(user.email || '').toLowerCase();
  const [profiles, notion, services] = await Promise.all([
    repo.profilesFor({ userId: user.id, email }),
    repo.notionMentorByEmail(email),
    repo.listServices(),
  ]);
  const eligible = profiles.length > 0 || Boolean(notion);
  if (!eligible) return { eligible, repo, profiles, services: [], sedes: [], rows: [] };

  // Sedes del mentor: las de sus agendas y las del directorio de Notion (solo las que maneja la app).
  // Solo se le muestran los servicios de esas sedes; si no se sabe ninguna, todos.
  const appSedes = parseAcademyIds(process.env.ACADEMY_IDS);
  const sedes = [...new Set([...profiles.map((p) => Number(p.academy_id)), ...(notion?.academy_ids ?? []).map(Number)])]
    .filter((id) => appSedes.includes(id))
    .sort((a, b) => a - b);
  const mine = sedes.length ? services.filter((s) => s.academy_id == null || sedes.includes(s.academy_id)) : services;

  const person = { email, userId: user.id, firstName: user.firstName, lastName: user.lastName, name: user.name || notion?.name };
  const [links, requests, withHours] = await Promise.all([
    reserve ? ensureLinks({ repo, person, services: mine, profiles }) : repo.linksFor(email),
    repo.pendingRequestsFor(email),
    hoursByService(profiles),
  ]);
  return { eligible, repo, person, profiles, services: mine, sedes, rows: serviceStatuses({ services: mine, profiles, links, requests, bookingBase: appUrl(), withHours }) };
}

/** Servicios con horarios cargados en Mi agenda. Si la consulta falla, null: la página no se rompe por esto. */
async function hoursByService(profiles) {
  if (!profiles.length) return new Set();
  try {
    const booking = createBookingRepositoryFromEnv();
    const types = await booking.listBookingTypes(profiles.map((p) => p.id));
    return servicesWithHours(types, await booking.listRules(types.map((t) => t.id)));
  } catch {
    return null;
  }
}
