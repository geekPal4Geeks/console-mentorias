// Enlaces de mentoría reservados por persona y servicio (nombre-apellido-abrev) y estado de cada servicio.
import { normalizeSlug, bookingLink, isLocalAppUrl } from './booking.js';

const STOP = new Set(['de', 'del', 'la', 'el', 'y', 'con', 'en', 'para', 'a', 'the', 'of', 'and', 'with', 'for']);

/** Abreviatura sugerida para un servicio: iniciales de sus palabras ("Mentoría técnica" → "mt"). */
export function suggestAbbrev(serviceName) {
  const words = normalizeSlug(serviceName).split('-').filter((w) => w && !STOP.has(w));
  if (!words.length) return 'srv';
  if (words.length === 1) return words[0].slice(0, 4);
  return words.map((w) => (/^\d+$/.test(w) ? w : w[0])).join('').slice(0, 6);
}

/** Abreviatura válida (solo minúsculas y números) o null. */
export function cleanAbbrev(value) {
  const abbrev = normalizeSlug(value).replace(/-/g, '');
  return abbrev ? abbrev.slice(0, 12) : null;
}

/** "nombre-apellido" a partir de la primera palabra del nombre y la del apellido. */
export function personSlug({ firstName, lastName, name }) {
  const first = normalizeSlug(firstName).split('-')[0];
  const last = normalizeSlug(lastName).split('-')[0];
  if (first || last) return [first, last].filter(Boolean).join('-');
  const parts = normalizeSlug(name).split('-').filter(Boolean);
  return parts.length > 1 ? `${parts[0]}-${parts[parts.length - 1]}` : parts[0] || 'mentor';
}

/** Slug libre: base-abrev, y si ya existe, base-abrev-2, -3… */
export function uniqueSlug(base, abbrev, taken) {
  const root = normalizeSlug(`${base}-${abbrev}`);
  if (!taken.has(root)) return root;
  for (let n = 2; ; n += 1) {
    const candidate = `${root}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export const SERVICE_STATUS = {
  ACTIVE: { label: 'Activo', tone: 'success', hint: 'Los alumnos pueden reservar.' },
  UNLISTED: { label: 'Activo, no listado', tone: 'info', hint: 'Se puede reservar con el enlace, pero no aparece en el listado público.' },
  INVITED: { label: 'Invitado', tone: 'warning', hint: 'La agenda existe pero aún no está activa.' },
  INNACTIVE: { label: 'Inactivo', tone: 'neutral', hint: 'La agenda existe pero está desactivada.' },
  NONE: { label: 'Sin agenda', tone: 'neutral', hint: 'Todavía no tienes agenda para este servicio.' },
};

/**
 * Estado de cada servicio para una persona.
 * `profiles`: perfiles de mentor de la persona ({ id, slug, bc_status, active, service_ids, booking_url }).
 * `links`: enlaces reservados ({ service_id, slug }). `requests`: pedidos pendientes ({ service_id, kind }).
 * `bookingBase`: dirección de la app (APP_URL); un booking_url que no empieza así lleva a otro sitio (Calendly…).
 * Devuelve [{ service, status, slug, profileId, pending, pendingKind, canRequest, kind, canRequestLink, linkReason }].
 * - canRequestLink: el servicio funciona, pero comparte agenda con otros servicios ('compartida') o su enlace en
 *   4Geeks lleva a otro sitio ('externo'): se puede pedir un enlace propio.
 */
export function serviceStatuses({ services, profiles, links, requests, bookingBase = null, withHours = null }) {
  const base = bookingBase ? String(bookingBase).replace(/\/$/, '').toLowerCase() : null;
  return services.map((service) => {
    const profile = profiles.find((p) => (p.service_ids ?? []).includes(service.service_id));
    const status = profile ? String(profile.bc_status || (profile.active ? 'ACTIVE' : 'INNACTIVE')).toUpperCase() : 'NONE';
    const link = links.find((l) => l.service_id === service.service_id);
    const request = requests.find((r) => r.service_id === service.service_id);
    const pending = Boolean(request);
    const working = status === 'ACTIVE' || status === 'UNLISTED';
    const shared = Boolean(profile) && (profile.service_ids ?? []).length > 1;
    const external = Boolean(profile && base && profile.booking_url && !String(profile.booking_url).toLowerCase().startsWith(base));
    const linkReason = shared ? 'compartida' : external ? 'externo' : null;
    // Al activar una agenda de un solo servicio, su enlace pasa a esta plataforma (ver activationChanges).
    const fixedOnActivate = external && !shared;
    return {
      service,
      status: SERVICE_STATUS[status] ? status : 'INNACTIVE',
      slug: profile?.slug ?? link?.slug ?? null,
      profileId: profile?.id ?? null,
      pending,
      pendingKind: request?.kind ?? null,
      canRequest: !working && !pending,
      kind: profile ? 'activar' : 'nuevo',
      canRequestLink: working && !pending && Boolean(linkReason),
      linkReason,
      shared,
      external,
      fixedOnActivate,
      // null: no se sabe (no se consultaron los horarios).
      hasHours: withHours ? withHours.has(service.service_id) : null,
    };
  });
}

/**
 * Cambios para activar una agenda en 4Geeks, listada (ACTIVE) o solo con el enlace (UNLISTED), según eligió el mentor. Si es de un solo servicio y su enlace lleva a otro sitio
 * (por ejemplo, Calendly), también pasa a esta plataforma. Desde una copia local no se toca el enlace.
 */
export function activationChanges({ profile, appUrl, listing = null }) {
  const changes = { status: listing === 'UNLISTED' ? 'UNLISTED' : 'ACTIVE' };
  if (!profile?.booking_url || !profile.slug || !appUrl || isLocalAppUrl(appUrl)) return changes;
  const base = String(appUrl).replace(/\/$/, '').toLowerCase();
  const single = (profile.service_ids ?? []).length <= 1;
  if (single && !String(profile.booking_url).toLowerCase().startsWith(base)) changes.booking_url = bookingLink(appUrl, profile.slug);
  return changes;
}

/** Una solicitud sin sede la ve cualquier staff; con sede, solo quien tiene esa sede. */
export function requestInScope(request, allowed) {
  return !request.academy_id || allowed.includes(Number(request.academy_id));
}

/** Cuántas solicitudes pendientes le tocan a este staff. */
export function pendingInScope(requests, allowed) {
  return requests.filter((r) => r.status === 'pendiente' && requestInScope(r, allowed)).length;
}

/** Lo que el mentor elige al pedir activar: 'UNLISTED' (solo sus alumnos, con el enlace) o 'ACTIVE' (listado para todos). */
export function readListing(value) {
  return value === 'UNLISTED' || value === 'ACTIVE' ? value : null;
}

/** Ids de servicio que tienen días y horarios cargados en alguna agenda de la persona. */
export function servicesWithHours(bookingTypes, rules) {
  const withRules = new Set(rules.map((r) => r.booking_type_id));
  return new Set(bookingTypes.filter((t) => withRules.has(t.id)).map((t) => Number(t.service_id)));
}
