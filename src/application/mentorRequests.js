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
export function requestMessage({ name, email, sede, serviceName, kind, link, panelUrl }) {
  const what = kind === 'activar' ? `activar su agenda de *${serviceName}*` : `dar mentorías de *${serviceName}*`;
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
