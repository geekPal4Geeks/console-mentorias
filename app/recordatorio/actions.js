'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { verifyActionToken } from '../../src/application/reminderLinks.js';
import { cancelOpenBooking, afterCancellation } from '../../src/application/cancelBooking.js';
import { validateCancellationReason } from '../../src/domain/cancellationReasons.js';
import { createBookingRepositoryFromEnv } from '../../src/integrations/bookingRepository.js';

/** Cancela desde el link del recordatorio. El link firmado dice de quién es la reserva y si es alumno o mentor. */
export async function cancelWithToken(formData) {
  const token = String(formData.get('token') || '');
  const back = `/recordatorio/${encodeURIComponent(token)}`;
  const data = verifyActionToken(token, process.env.REMINDER_LINK_SECRET);
  if (!data || data.action !== 'cancel') redirect(back);

  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(data.bookingId);
  const reason = validateCancellationReason({ by: data.role, code: formData.get('reason'), detail: formData.get('reasonDetail') });
  if (!reason.ok) redirect(`${back}?error=motivo`);
  const status = await cancelOpenBooking({ repo, booking, by: data.role, now: new Date(), motive: reason.motive, extra: { via: 'reminder' } });
  if (!status) redirect(`${back}?error=cancelar`);
  after(() => afterCancellation({ repo, booking, by: data.role, status, motive: reason.motive }));
  redirect(`${back}?ok=${status === 'cancelled_by_student_late' ? 'cancelada-tarde' : 'cancelada'}`);
}
