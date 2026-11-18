// Sincroniza mentores, tipos de mentoría y sesiones de una academia de BreatheCode a la base.
// `client` es el de mentorship.js y `repo` el de supabaseRepository.js; ambos se inyectan.

const DAY = 24 * 60 * 60 * 1000;

// En 4Geeks un perfil puede estar ACTIVE, UNLISTED (activo pero no aparece en el listado público),
// INVITED o INNACTIVE. Solo los dos primeros atienden mentorías.
const WORKING_STATUSES = new Set(['ACTIVE', 'UNLISTED']);

export function isWorkingMentor(mentor) {
  return WORKING_STATUSES.has(String(mentor.status ?? '').toUpperCase());
}

export function toMentorRow(mentor, academyId, syncedAt) {
  return {
    id: mentor.id,
    user_id: mentor.userId ?? null,
    academy_id: Number(academyId),
    slug: mentor.slug,
    email: mentor.email,
    name: mentor.name,
    booking_url: mentor.bookingUrl ?? null,
    active: isWorkingMentor(mentor),
    bc_status: mentor.status ? String(mentor.status).toUpperCase() : null,
    synced_at: syncedAt,
  };
}

// Solo columnas que vienen de BreatheCode: `active` y `counts_for_monthly_limit` son configuración propia.
export function toBookingTypeRows(mentor) {
  return mentor.services
    .filter((service) => service.status === 'ACTIVE')
    .map((service) => ({
      mentor_id: mentor.id,
      service_id: service.id,
      service_slug: service.slug,
      name: service.name,
      duration_minutes: service.durationMinutes,
      tolerance_minutes: service.toleranceMinutes,
    }));
}

/**
 * Tipos de mentoría guardados que ya no están (o vuelven a estar) en la agenda de 4Geeks de su mentor.
 * `mentors`: los que trajo la sincronización; `stored`: [{ id, mentor_id, service_id, in_4geeks }].
 * Solo mira los mentores sincronizados. Devuelve { removed: [ids], restored: [ids] }.
 */
export function bookingTypeChanges(mentors, stored) {
  const current = new Map(mentors.map((m) => [m.id, new Set(toBookingTypeRows(m).map((r) => r.service_id))]));
  const removed = [];
  const restored = [];
  for (const row of stored) {
    const services = current.get(row.mentor_id);
    if (!services) continue;
    const present = services.has(row.service_id);
    if (!present && row.in_4geeks !== false) removed.push(row.id);
    if (present && row.in_4geeks === false) restored.push(row.id);
  }
  return { removed, restored };
}

/** Aplica bookingTypeChanges. Si la columna todavía no existe (falta la migración 0026), solo lo anota. */
async function markBookingTypes(repo, mentors, log = () => {}) {
  if (!repo.listBookingTypeFlags) return;
  try {
    const { removed, restored } = bookingTypeChanges(mentors, await repo.listBookingTypeFlags(mentors.map((m) => m.id)));
    await repo.setBookingTypesIn4Geeks(removed, false);
    await repo.setBookingTypesIn4Geeks(restored, true);
    if (removed.length || restored.length) log(`Tipos de mentoría: ${removed.length} ya no están en 4Geeks, ${restored.length} volvieron.`);
  } catch (error) {
    log(`Tipos de mentoría: no se pudo marcar los que ya no están en 4Geeks (${error.message}).`);
  }
}

// `booking_id` no se toca: lo asigna la conciliación.
export function toSessionRow(session, syncedAt) {
  return {
    id: session.id,
    mentor_id: session.mentorId,
    service_id: session.serviceId,
    mentee_id: session.menteeId,
    bc_status: session.status,
    occurred_at: session.occurredAt,
    started_at: session.startedAt,
    ended_at: session.endedAt,
    mentor_joined_at: session.mentorJoinedAt,
    mentor_left_at: session.mentorLeftAt,
    mentee_left_at: session.menteeLeftAt,
    has_summary: session.hasSummary,
    mentor_present: session.mentorPresent,
    mentee_present: session.menteePresent,
    synced_at: syncedAt,
  };
}

/**
 * Desde cuándo pedir sesiones de un mentor: un día antes de la última guardada
 * (para recoger sesiones que seguían abiertas) o `lookbackDays` atrás si no hay ninguna.
 */
export function sessionsSince(lastStartedAt, now, lookbackDays) {
  const nowMs = new Date(now).getTime();
  if (!lastStartedAt) return new Date(nowMs - lookbackDays * DAY).toISOString();
  return new Date(new Date(lastStartedAt).getTime() - DAY).toISOString();
}

export async function syncAcademy({ client, repo, academyId, now, lookbackDays = 60, log = () => {} }) {
  const syncedAt = new Date(now).toISOString();
  const mentors = await client.listMentors();
  log(`Academia ${academyId}: ${mentors.length} mentores`);

  await repo.upsertMentors(mentors.map((mentor) => toMentorRow(mentor, academyId, syncedAt)));
  await repo.upsertBookingTypes(mentors.flatMap(toBookingTypeRows));
  await markBookingTypes(repo, mentors, log);

  let totalSessions = 0;
  const failures = [];
  for (const mentor of mentors) {
    if (!mentor.email) continue;
    try {
      const since = sessionsSince(await repo.lastSessionStart(mentor.id), now, lookbackDays);
      const sessions = await client.listSessions({ mentorEmail: mentor.email, startedAfter: since });
      // Por si la API ignora el filtro de fecha: se filtra también aquí.
      // Las sesiones sin ninguna marca de tiempo son links abiertos donde nadie entró: no se guardan.
      const sinceMs = new Date(since).getTime();
      const recent = sessions.filter((s) => s.occurredAt && new Date(s.occurredAt).getTime() >= sinceMs);
      await repo.upsertSessions(recent.map((s) => toSessionRow(s, syncedAt)));
      totalSessions += recent.length;
    } catch (error) {
      failures.push({ mentor: mentor.slug, error: error.message });
      log(`No se pudieron sincronizar las sesiones de ${mentor.slug}: ${error.message}`);
    }
  }

  log(`Academia ${academyId}: ${totalSessions} sesiones guardadas, ${failures.length} mentores con error`);
  return { mentors: mentors.length, sessions: totalSessions, failures };
}

/** Solo mentores y tipos de mentoría (sin sesiones): rápido, para después de crear un perfil. */
export async function syncMentorsOnly({ client, repo, academyId, now }) {
  const syncedAt = new Date(now).toISOString();
  const mentors = await client.listMentors();
  await repo.upsertMentors(mentors.map((mentor) => toMentorRow(mentor, academyId, syncedAt)));
  await repo.upsertBookingTypes(mentors.flatMap(toBookingTypeRows));
  await markBookingTypes(repo, mentors);
  return mentors.length;
}
