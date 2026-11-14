'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { verifyActionToken } from '../../src/application/reminderLinks.js';
import { cancelOpenBooking, afterCancellation } from '../../src/application/cancelBooking.js';
import { createBookingRepositoryFromEnv } from '../../src/integrations/bookingRepository.js';

/** Cancela desde el link del recordatorio. El link firmado dice de quién es la reserva y si es alumno o mentor. */
export async function cancelWithToken(formData) {
  const token = String(formData.get('token') || '');
  const back = `/recordatorio/${encodeURIComponent(token)}`;
  const data = verifyActionToken(token, process.env.REMINDER_LINK_SECRET);
  if (!data || data.action !== 'cancel') redirect(back);

  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(data.bookingId);
  const status = await cancelOpenBooking({ repo, booking, by: data.role, now: new Date(), extra: { via: 'reminder' } });
  if (!status) redirect(`${back}?error=cancelar`);
  after(() => afterCancellation({ repo, booking, by: data.role, status }));
  redirect(`${back}?ok=${status === 'cancelled_by_student_late' ? 'cancelada-tarde' : 'cancelada'}`);
}
