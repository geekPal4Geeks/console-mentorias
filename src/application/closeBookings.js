// Cierra las reservas que ya empezaron: las une con las sesiones reales de BreatheCode
// y les pone su estado final (realizada, con retraso o ausencia).
import { resolveBookingOutcome } from '../domain/reconciliation.js';

const MINUTE = 60 * 1000;
const SEARCH_MARGIN = 3 * 60 * MINUTE; // margen para traer sesiones alrededor de la reserva

/** Fila de `mentorship_sessions` al formato de la conciliación. */
export function sessionFromRow(row) {
  return {
    id: row.id,
    mentorId: row.mentor_id,
    menteeId: row.mentee_id,
    serviceId: row.service_id,
    occurredAt: row.occurred_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    mentorJoinedAt: row.mentor_joined_at,
    menteeJoinedAt: row.mentee_present ? row.started_at : null,
    mentorPresent: row.mentor_present,
    menteePresent: row.mentee_present,
  };
}

/** Fila de `bookings` al formato de la conciliación. */
export function bookingFromRow(row) {
  return {
    id: row.id,
    status: row.status,
    mentorId: row.mentor_id,
    menteeId: row.mentee_id,
    serviceId: row.booking_type?.service_id ?? null,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  };
}

/**
 * `repo` necesita: listBookingsToClose(nowIso), listSessionsAround(mentorId, fromIso, toIso),
 * closeBooking(id, status, sessionIds).
 */
export async function closeDueBookings({ repo, now, log = () => {} }) {
  const nowIso = new Date(now).toISOString();
  const rows = await repo.listBookingsToClose(nowIso);
  const closed = {};
  let pending = 0;

  for (const row of rows) {
    const booking = bookingFromRow(row);
    const from = new Date(new Date(booking.startsAt).getTime() - SEARCH_MARGIN).toISOString();
    const to = new Date(new Date(booking.endsAt).getTime() + SEARCH_MARGIN).toISOString();
    const sessions = (await repo.listSessionsAround(booking.mentorId, from, to)).map(sessionFromRow);

    const outcome = resolveBookingOutcome(booking, sessions, now, {
      toleranceMinutes: row.booking_type?.tolerance_minutes ?? 10,
    });
    if (!outcome) {
      pending += 1;
      continue;
    }

    // Sesiones del alumno con ese mentor alrededor de la reserva: quedan unidas a ella.
    const sessionIds = sessions
      .filter((s) => s.menteeId === booking.menteeId)
      .map((s) => s.id);
    await repo.closeBooking(booking.id, outcome, sessionIds);
    closed[outcome] = (closed[outcome] ?? 0) + 1;
  }

  const total = Object.values(closed).reduce((a, b) => a + b, 0);
  log(`Reservas cerradas: ${total}${total ? ` (${Object.entries(closed).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''}. Pendientes de decidir: ${pending}.`);
  return { closed, pending };
}
