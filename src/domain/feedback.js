// Feedback de una mentoría, cargado por el mentor desde la reserva. Funciones puras: `now` llega como parámetro.

export const FEEDBACK_MAX_LENGTH = 4000;
export const FEEDBACK_KINDS = Object.freeze(['mentorship_feedback', 'mock_result']);

export const MOCK_RESULTS = Object.freeze([
  { value: 'approved', label: 'Aprueba', icon: '🟢' },
  { value: 'repeat', label: 'Repetir sesión', icon: '🔵' },
]);

/** ¿El tipo de mentoría es una mock interview? */
export function isMockType(bookingType) {
  return String(bookingType?.service_slug || '').toLowerCase().includes('mock');
}

export function mockResultLabel(result) {
  return MOCK_RESULTS.find((r) => r.value === result)?.label ?? null;
}

const NOT_HELD = ['cancelled_by_student_on_time', 'cancelled_by_student_late', 'cancelled_by_mentor', 'rescheduled'];

/** Se puede cargar feedback cuando la mentoría ya empezó y no fue cancelada ni reprogramada. */
export function canGiveFeedback(booking, now) {
  return !NOT_HELD.includes(booking.status) && new Date(booking.starts_at).getTime() <= now.getTime();
}

/**
 * Revisa lo que escribió el mentor. Devuelve { ok: true, kind, result, body } o { ok: false, error }
 * con error 'texto' (falta el feedback), 'largo' o 'resultado' (mock sin resultado).
 */
export function validateFeedback({ isMock, result, body }) {
  const text = String(body ?? '').trim();
  if (!text) return { ok: false, error: 'texto' };
  if (text.length > FEEDBACK_MAX_LENGTH) return { ok: false, error: 'largo' };
  if (!isMock) return { ok: true, kind: 'mentorship_feedback', result: null, body: text };
  if (!mockResultLabel(result)) return { ok: false, error: 'resultado' };
  return { ok: true, kind: 'mock_result', result, body: text };
}

/**
 * Texto del comentario en la ficha de Notion. Mantiene el formato del dashboard de mentores,
 * porque el equipo de carreras y las automatizaciones lo reconocen así.
 */
export function feedbackComment({ kind, result, body }) {
  if (kind !== 'mock_result') return `Sobre la mentoría:\n${body}`;
  const option = MOCK_RESULTS.find((r) => r.value === result);
  return `${option.icon} ${option.label} Mock Interview\n${body}`;
}

/**
 * Cambios en GeekFORCE después de una mock (misma regla que el dashboard de mentores):
 * se agrega la sesión "Technical interview" si falta y, si aprueba, ya hizo la "Behavioral interview"
 * y está en Stage 2, pasa a Stage 3. Devuelve { sessions, stage }; null en lo que no cambia.
 */
export function geekforceAfterMock({ result, sessions = [], stage = '' }) {
  const hasTechnical = sessions.includes('Technical interview');
  const promote = result === 'approved' && sessions.includes('Behavioral interview') && stage === 'Stage 2';
  return {
    sessions: hasTechnical ? null : [...sessions, 'Technical interview'],
    stage: promote ? 'Stage 3' : null,
  };
}

/** Aviso al canal de carreras por una mock: menciona al alumno (o lo nombra) y pone en copia a su coach. */
export function mockChannelMessage({ comment, studentSlackId, studentName, coachSlackId }) {
  const who = studentSlackId ? `<@${studentSlackId}>` : (studentName || 'Alumno');
  return `${who} ${comment}${coachSlackId ? ` cc <@${coachSlackId}>` : ''}`;
}

/** Reservas ya realizadas (o que debieron hacerse) que todavía no tienen feedback. */
export function pendingFeedback(bookings, feedbackBookingIds, now) {
  const done = new Set(feedbackBookingIds);
  return bookings.filter((b) => !done.has(b.id) && canGiveFeedback(b, now) && !String(b.status).includes('no_show'));
}

/** Parte un texto largo en trozos (Notion acepta hasta 2000 caracteres por bloque de texto). */
export function chunkText(text, size = 2000) {
  const chunks = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}
