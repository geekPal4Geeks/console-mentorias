// Enlaces reservados (nombre-apellido-abrev) y pedidos de los mentores para dar un servicio.
import { personSlug, suggestAbbrev, uniqueSlug } from '../domain/mentorLinks.js';

/** Abreviatura de cada servicio: la guardada por el staff o la sugerida. Map service_id → abrev. */
export function abbrevMap(services, saved) {
  const map = new Map(saved.map((a) => [a.service_id, a.abbrev]));
  const used = new Set(map.values());
  for (const s of services) {
    if (map.has(s.service_id)) continue;
    let abbrev = suggestAbbrev(s.name);
    for (let n = 2; used.has(abbrev); n += 1) abbrev = `${suggestAbbrev(s.name)}${n}`;
    map.set(s.service_id, abbrev);
    used.add(abbrev);
  }
  return map;
}

/**
 * Reserva el enlace de la persona para cada servicio que todavía no tenga perfil ni enlace.
 * Los perfiles que ya existen en 4Geeks conservan su slug (no se rompen enlaces compartidos).
 */
export async function ensureLinks({ repo, person, services, profiles }) {
  const email = String(person.email || '').toLowerCase();
  if (!email) return [];
  const [links, saved] = await Promise.all([repo.linksFor(email), repo.listAbbrevs()]);
  const covered = new Set([...links.map((l) => l.service_id), ...profiles.flatMap((p) => p.service_ids ?? [])]);
  const missing = services.filter((s) => !covered.has(s.service_id));
  if (!missing.length) return links;
  const abbrevs = abbrevMap(services, saved);
  const taken = await repo.takenSlugs();
  const base = personSlug(person);
  const rows = missing.map((s) => {
    const slug = uniqueSlug(base, abbrevs.get(s.service_id), taken);
    taken.add(slug);
    return { email, user_id: person.userId ?? null, service_id: s.service_id, slug };
  });
  await repo.insertLinks(rows);
  return repo.linksFor(email);
}

/** Texto del aviso de Slack al canal académico. */
export const LISTING_LABEL = { ACTIVE: 'para todos los alumnos (aparece en el listado)', UNLISTED: 'solo para sus alumnos (no aparece en el listado)' };

export function requestMessage({ name, email, sede, serviceName, kind, link, panelUrl, listing = null }) {
  const what = kind === 'activar' ? `activar su agenda de *${serviceName}*${LISTING_LABEL[listing] ? ` ${LISTING_LABEL[listing]}` : ''}`
    : kind === 'enlace' ? `un enlace de reservas propio para *${serviceName}* (hoy comparte agenda o lleva a otro sitio, como Calendly)`
      : `dar mentorías de *${serviceName}*`;
  return [
    `:mega: *${name || email}*${sede ? ` (${sede})` : ''} solicita ${what}.`,
    link ? `Enlace para los alumnos: ${link}` : null,
    `Revisar y aprobar: ${panelUrl}`,
  ].filter(Boolean).join('\n');
}

/** Aviso al canal académico cuando un mentor deja de dar un servicio. */
export function deactivationMessage({ name, email, sede, serviceNames, reason }) {
  return [
    `:no_entry: *${name || email}*${sede ? ` (${sede})` : ''} dejó de dar mentorías de *${serviceNames.join('*, *')}*. Su agenda quedó inactiva en 4Geeks.`,
    reason ? `Motivo: ${reason}` : null,
  ].filter(Boolean).join('\n');
}

/**
 * Enlace propio para un servicio que hoy comparte agenda o lleva a otro sitio.
 * - Si la agenda es solo de ese servicio, se conserva su slug (solo cambia a dónde lleva).
 * - Si la comparte, se usa el enlace ya reservado para ese servicio o se reserva uno nuevo (nombre-apellido-abrev).
 * Devuelve el slug.
 */
export async function reserveOwnLink({ repo, person, service, profile }) {
  if ((profile?.service_ids ?? []).length <= 1 && profile?.slug) return profile.slug;
  const email = String(person.email || '').toLowerCase();
  const existing = (await repo.linksFor(email)).find((l) => l.service_id === service.service_id && l.slug !== profile?.slug);
  if (existing) return existing.slug;
  const [saved, taken] = await Promise.all([repo.listAbbrevs(), repo.takenSlugs()]);
  const slug = uniqueSlug(personSlug(person), abbrevMap([service], saved).get(service.service_id), taken);
  await repo.insertLinks([{ email, user_id: person.userId ?? null, service_id: service.service_id, slug }]);
  return slug;
}

/**
 * Aprueba un pedido de enlace propio (kind 'enlace') en 4Geeks.
 * - Si la agenda vieja es solo de ese servicio: se le cambia el enlace de reservas al de la plataforma.
 * - Si la comparte: se crea una agenda nueva para ese servicio (mismo precio, programas y bio que la vieja)
 *   con el enlace reservado, y después se saca el servicio de la vieja.
 * `oldProfile`: el perfil de 4Geeks tal como lo devuelve getMentorProfile. `link(slug)`: enlace de la plataforma.
 * `create(payload)` y `update(mentorId, changes)`: llamadas a 4Geeks. Devuelve 'enlace' o 'separada'.
 */
export async function approveOwnLink({ request, oldProfile, academyId, link, buildPayload, create, update }) {
  const serviceId = Number(request.service_id);
  const services = (oldProfile.services ?? []).map((s) => Number(typeof s === 'object' && s !== null ? s.id : s)).filter(Boolean);
  if (services.length <= 1) {
    await update(oldProfile.id, { booking_url: link(oldProfile.slug) });
    return 'enlace';
  }
  await create(buildPayload({
    academyId,
    userId: request.user_id,
    email: request.email,
    slug: request.slug,
    bookingUrl: link(request.slug),
    serviceIds: [serviceId],
    syllabusIds: (oldProfile.syllabus ?? []).map((s) => Number(typeof s === 'object' && s !== null ? s.id : s)).filter(Boolean),
    pricePerHour: oldProfile.price_per_hour,
    oneLineBio: oldProfile.one_line_bio || '',
    onlineMeetingUrl: oldProfile.online_meeting_url || null,
  }));
  await update(oldProfile.id, { services: services.filter((id) => id !== serviceId) });
  return 'separada';
}

/**
 * Sala de videollamada de respaldo (online_meeting_url) del mentor: la primera que tenga alguna de sus agendas.
 * 4Geeks no deja activar una agenda sin ella. `getProfile(profile)` trae el perfil completo de 4Geeks.
 * Si una agenda no se puede leer, se prueba con la siguiente. Devuelve null si ninguna la tiene.
 */
export async function findBackupMeetingUrl({ profiles, getProfile, preferId = null }) {
  const ordered = [...profiles].sort((a, b) => (a.id === preferId ? -1 : b.id === preferId ? 1 : 0));
  for (const profile of ordered) {
    try {
      const full = await getProfile(profile);
      if (full?.online_meeting_url) return full.online_meeting_url;
    } catch {
      // Sigue con la próxima agenda.
    }
  }
  return null;
}

/**
 * Mensaje de Slack al mentor cuando se aprueba "activar" o "dar un servicio nuevo".
 * Una agenda nueva queda sin activar: el mentor carga sus horarios y después pide activarla eligiendo quién reserva.
 */
export function approvalMessage({ request, appUrl, link, newLink = null }) {
  const base = String(appUrl).replace(/\/$/, '');
  if (request.kind === 'activar') {
    const who = request.listing === 'UNLISTED'
      ? 'Solo tus alumnos pueden reservarlo, con tu enlace: no aparece en el listado.'
      : 'Aparece en el listado: pueden reservarlo todos los alumnos, también de otras cohortes.';
    return [
      `:white_check_mark: Tu servicio *${request.service_name}* ya está activo. ${who}`,
      newLink ? `Tu enlace ahora lleva a la plataforma: ${newLink}` : null,
      `Revisa tus horarios en ${base}/mi-agenda cuando quieras.`,
    ].filter(Boolean).join('\n');
  }
  return [
    `:white_check_mark: Ya tienes agenda para *${request.service_name}*. Tu enlace será ${link}`,
    'Todavía no está activa. Para activarla:',
    `1. Carga tus días y horarios para ese servicio en ${base}/mi-agenda (puedes copiarlos de otro servicio).`,
    `2. En ${base}/mis-servicios pulsa «Solicitar activar» y elige si es solo para tus alumnos (no aparece en el listado) o para todos, también alumnos de otras cohortes.`,
  ].join('\n');
}
