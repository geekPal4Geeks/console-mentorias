'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getSession } from '../../../src/session.js';
import { staffAcademies } from '../../../src/web/staffAccess.js';
import { apiUrl } from '../../../src/web/currentUser.js';
import { getCurrentUser } from '../../../src/integrations/fourGeeks/access.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { CORRECTABLE_STATUSES } from '../../../src/domain/bookingReport.js';

const MIN_NOTE_LENGTH = 5;

/**
 * Staff corrige a mano el estado final de una reserva (por ejemplo, una ausencia mal registrada).
 * Pide un motivo y deja en el historial quién la cambió, de qué estado a cuál y por qué.
 */
export async function correctStatus(formData) {
  const session = await getSession();
  const allowed = await staffAcademies();
  if (!session || !allowed.length) redirect('/login');
  const user = await getCurrentUser({ apiUrl: apiUrl(), token: session.token });
  if (!user) redirect('/login');

  const id = String(formData.get('bookingId') || '');
  const to = String(formData.get('status') || '');
  const note = String(formData.get('note') || '').trim().slice(0, 500);
  const back = `/reservas/${encodeURIComponent(id)}`;

  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(id);
  if (!booking || !allowed.includes(Number(booking.mentor?.academy_id))) redirect('/reservas');
  if (!CORRECTABLE_STATUSES.includes(to)) redirect(`${back}?error=estado`);
  if (to === booking.status) redirect(`${back}?error=igual`);
  if (note.length < MIN_NOTE_LENGTH) redirect(`${back}?error=motivo`);

  await repo.correctBookingStatus(id, { from: booking.status, to, by: user.email, note });
  revalidatePath(back);
  redirect(`${back}?ok=corregida`);
}
