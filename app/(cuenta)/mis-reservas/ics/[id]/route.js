// Descarga del .ics de una reserva (Apple Calendar y otros). Solo para el alumno o el mentor de esa reserva.
import { getSession } from '../../../../../src/session.js';
import { apiUrl, meetingTemplate } from '../../../../../src/web/currentUser.js';
import { getCurrentUser } from '../../../../../src/integrations/fourGeeks/access.js';
import { createBookingRepositoryFromEnv } from '../../../../../src/integrations/bookingRepository.js';
import { icsContent, meetingUrl } from '../../../../../src/domain/calendarLinks.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { id } = await params;
  const session = await getSession();
  const user = session ? await getCurrentUser({ apiUrl: apiUrl(), token: session.token }) : null;
  if (!user) return new Response('No autorizado', { status: 401 });

  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(id);
  if (!booking) return new Response('No encontrada', { status: 404 });

  const isStudent = booking.mentee_id === user.id;
  const isMentor = (await repo.listMentorsForUser(user)).some((m) => m.id === booking.mentor_id);
  if (!isStudent && !isMentor) return new Response('No autorizado', { status: 403 });

  const meet = meetingUrl(meetingTemplate(), { slug: booking.mentor?.slug ?? '', serviceSlug: booking.booking_type?.service_slug });
  const title = isStudent
    ? `Mentoría ${booking.booking_type?.name ?? ''} con ${booking.mentor?.name ?? 'tu mentor'}`
    : `Mentoría ${booking.booking_type?.name ?? ''} con ${booking.mentee_name || booking.mentee_email}`;

  const ics = icsContent({
    uid: booking.id,
    title,
    startsAt: booking.starts_at,
    endsAt: booking.ends_at,
    details: `Tema: ${booking.topic ?? ''}\nEntrar: ${meet}`,
    location: meet,
  });
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="mentoria-${booking.starts_at.slice(0, 10)}.ics"`,
    },
  });
}
