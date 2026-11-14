// Botón "Confirmar asistencia" del recordatorio de Slack: confirma al abrir el link y muestra el resultado.
// No pide sesión: el link va firmado y solo sirve para esa reserva y esa persona.
import { verifyActionToken } from '../../../../src/application/reminderLinks.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { token } = await params;
  const page = (query = '') => Response.redirect(new URL(`/recordatorio/${encodeURIComponent(token)}${query}`, request.url));

  const data = verifyActionToken(token, process.env.REMINDER_LINK_SECRET);
  // Link vencido, roto o de cancelar: la página explica qué pasa (y la de cancelar pide confirmación).
  if (!data || data.action !== 'confirm') return page();

  const repo = createBookingRepositoryFromEnv();
  const confirmed = await repo.confirmBooking(data.bookingId, data.role, new Date().toISOString());
  return page(confirmed ? '?ok=confirmada' : '');
}
