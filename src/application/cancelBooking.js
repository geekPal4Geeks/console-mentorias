// Cancelar una reserva, venga de la web (con sesión) o del link del recordatorio de Slack.
import { canStudentCancel, studentCancellation, lateCancellationHoursFor } from '../domain/booking.js';
import { createMentorGoogleFromEnv } from './mentorGoogle.js';
import { notifyCancellation } from './bookingNotices.js';
import { isMockType } from '../domain/feedback.js';
import { reasonText } from '../domain/cancellationReasons.js';
import { copyMockCancellation, mockCancellationDepsFromEnv } from './mockCancellation.js';

/**
 * Cancela una reserva abierta que todavía no empezó. `by`: 'student' | 'mentor'.
 * Devuelve el estado final ('cancelled_by_…') o null si ya no se podía cancelar.
 * No verifica quién la pide: eso lo hace quien llama (sesión o link firmado).
 */
export async function cancelOpenBooking({ repo, booking, by, now, motive = null, extra = {} }) {
  if (!booking || !canStudentCancel(booking, now)) return null;
  const status = by === 'mentor'
    ? 'cancelled_by_mentor'
    : studentCancellation(booking, now, lateCancellationHoursFor(booking.booking_type));
  // El motivo queda en el historial de la reserva.
  const detail = motive ? { ...extra, motive: motive.code, motive_detail: motive.detail } : extra;
  const cancelled = await repo.cancelBooking(booking.id, status, new Date(now).toISOString(), by, detail);
  return cancelled ? status : null;
}

/** Lo que sigue a una cancelación y no tiene por qué esperar el usuario: borrar el evento de Google y avisar por Slack. */
export async function afterCancellation({ repo, booking, by, status, motive = null }) {
  const late = status === 'cancelled_by_student_late';
  await createMentorGoogleFromEnv(repo)?.deleteEventForBooking(booking.mentor?.user_id, booking);
  await notifyCancellation({ repo, booking, cancelledBy: by, late, reason: reasonText(motive) });
  // Mock cancelada por el alumno: carreras se entera (comentario en Notion y aviso al canal).
  if (by === 'student' && isMockType(booking.booking_type)) {
    await copyMockCancellation({ ...mockCancellationDepsFromEnv(), bookingRepo: repo, booking, motive, late });
  }
}
