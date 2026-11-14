// Conciliación entre reservas propias y sesiones reales de BreatheCode.
// Funciones puras: el reloj (`now`) siempre llega como parámetro.

export const BOOKING_STATUS = Object.freeze({
  BOOKED: 'booked',
  CONFIRMED: 'confirmed',
  RESCHEDULED: 'rescheduled',
  CANCELLED_BY_STUDENT_ON_TIME: 'cancelled_by_student_on_time',
  CANCELLED_BY_STUDENT_LATE: 'cancelled_by_student_late',
  CANCELLED_BY_MENTOR: 'cancelled_by_mentor',
  COMPLETED: 'completed',
  COMPLETED_LATE: 'completed_late',
  STUDENT_NO_SHOW: 'student_no_show',
  MENTOR_NO_SHOW: 'mentor_no_show',
  BOTH_NO_SHOW: 'both_no_show',
});

export const OPEN_STATUSES = new Set([BOOKING_STATUS.BOOKED, BOOKING_STATUS.CONFIRMED]);

const MINUTE = 60 * 1000;

function toMs(value) {
  if (value === null || value === undefined) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Ventana en la que una sesión cuenta para una reserva:
 * desde `earlyMinutes` antes del inicio hasta el final de la reserva.
 */
function sessionWindow(booking, earlyMinutes) {
  return {
    from: toMs(booking.startsAt) - earlyMinutes * MINUTE,
    to: toMs(booking.endsAt),
  };
}

/**
 * Intervalo de una sesión. Muchas sesiones no traen `started_at`; en ese caso se usa
 * la primera marca disponible y, si solo hay hora de fin, el intervalo es ese instante.
 */
function sessionInterval(session) {
  const start = toMs(session.startedAt) ?? toMs(session.mentorJoinedAt) ?? toMs(session.occurredAt) ?? toMs(session.endedAt);
  const end = toMs(session.endedAt) ?? start;
  return { start, end: Math.max(end ?? start, start ?? end) };
}

function overlaps(session, window) {
  const { start, end } = sessionInterval(session);
  return start !== null && start <= window.to && end >= window.from;
}

// Compatibles con sesiones creadas a mano en los tests sin los indicadores de presencia.
function mentorPresent(session) {
  return session.mentorPresent ?? Boolean(session.mentorJoinedAt);
}

function menteePresent(session) {
  return session.menteePresent ?? Boolean(session.menteeJoinedAt);
}

/**
 * Busca la reserva abierta a la que corresponde una sesión.
 * Coinciden mentor y alumno, y la sesión se cruza con la ventana de la reserva
 * (desde 10 min antes del inicio hasta el final).
 * Si hay varias, gana la del mismo servicio y luego la de inicio más cercano.
 */
export function matchSessionToBooking(session, bookings, { earlyMinutes = 10 } = {}) {
  if (session.menteeId === null || session.menteeId === undefined) return null;
  const start = sessionInterval(session).start;

  const candidates = bookings.filter((booking) =>
    OPEN_STATUSES.has(booking.status) &&
    booking.mentorId === session.mentorId &&
    booking.menteeId === session.menteeId &&
    overlaps(session, sessionWindow(booking, earlyMinutes)),
  );

  candidates.sort((a, b) => {
    const sameServiceA = a.serviceId === session.serviceId ? 0 : 1;
    const sameServiceB = b.serviceId === session.serviceId ? 0 : 1;
    if (sameServiceA !== sameServiceB) return sameServiceA - sameServiceB;
    return Math.abs(toMs(a.startsAt) - start) - Math.abs(toMs(b.startsAt) - start);
  });

  return candidates[0] ?? null;
}

/**
 * Decide el estado final de una reserva abierta a partir de las sesiones del mentor.
 * Devuelve `null` mientras no se pueda decidir todavía.
 *
 * - Si mentor y alumno ya entraron a tiempo, se cierra como realizada sin esperar al final.
 * - En cualquier otro caso se decide al terminar el horario reservado, para no marcar
 *   ausencia a un alumno que llega tarde.
 * - Una sesión del mentor sin alumno (`menteeId` vacío) cuenta como que el mentor entró.
 * - No se usa el `status` de BreatheCode: la presencia sale de las marcas de tiempo y del resumen.
 * - Si el alumno estuvo pero no hay hora de entrada, se considera que llegó a tiempo.
 */
export function resolveBookingOutcome(booking, mentorSessions, now, { toleranceMinutes = 10, earlyMinutes = 10 } = {}) {
  if (!OPEN_STATUSES.has(booking.status)) return null;

  const nowMs = toMs(now);
  const startMs = toMs(booking.startsAt);
  const endMs = toMs(booking.endsAt);
  const toleranceLimit = startMs + toleranceMinutes * MINUTE;
  const window = sessionWindow(booking, earlyMinutes);

  const relevant = mentorSessions.filter((session) =>
    session.mentorId === booking.mentorId && overlaps(session, window),
  );

  const joinedBeforeEnd = (value) => {
    const ms = toMs(value);
    return ms === null || ms <= endMs;
  };

  const mentorJoined = relevant.some((session) => mentorPresent(session) && joinedBeforeEnd(session.mentorJoinedAt));
  const menteeSessions = relevant.filter((session) =>
    session.menteeId === booking.menteeId && menteePresent(session) && joinedBeforeEnd(session.menteeJoinedAt),
  );
  const menteeJoined = menteeSessions.length > 0;
  const menteeOnTime = menteeSessions.some((session) => {
    const joinedMs = toMs(session.menteeJoinedAt);
    return joinedMs === null || joinedMs <= toleranceLimit;
  });

  if (mentorJoined && menteeOnTime) return BOOKING_STATUS.COMPLETED;
  if (nowMs < endMs) return null;

  if (mentorJoined && menteeJoined) return BOOKING_STATUS.COMPLETED_LATE;
  if (mentorJoined) return BOOKING_STATUS.STUDENT_NO_SHOW;
  if (menteeJoined) return BOOKING_STATUS.MENTOR_NO_SHOW;
  return BOOKING_STATUS.BOTH_NO_SHOW;
}

/**
 * Estado de una cancelación del alumno según la anticipación.
 */
export function studentCancellationStatus(booking, cancelledAt, { minNoticeHours }) {
  const noticeMs = toMs(booking.startsAt) - toMs(cancelledAt);
  return noticeMs >= minNoticeHours * 60 * MINUTE
    ? BOOKING_STATUS.CANCELLED_BY_STUDENT_ON_TIME
    : BOOKING_STATUS.CANCELLED_BY_STUDENT_LATE;
}

/**
 * Separa las sesiones en tres grupos:
 * - `matched`: corresponden a una reserva.
 * - `unbooked`: tienen alumno pero ninguna reserva (sesiones inmediatas).
 * - `mentorOnly`: el mentor entró y nadie más; sirven como prueba de que el mentor estuvo.
 */
export function partitionSessions(sessions, bookings, options) {
  const matched = [];
  const unbooked = [];
  const mentorOnly = [];
  for (const session of sessions) {
    if (session.menteeId === null || session.menteeId === undefined) {
      mentorOnly.push(session);
      continue;
    }
    const booking = matchSessionToBooking(session, bookings, options);
    if (booking) matched.push({ session, bookingId: booking.id });
    else unbooked.push(session);
  }
  return { matched, unbooked, mentorOnly };
}
