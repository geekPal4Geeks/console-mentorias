// Vuelta de Google: guardamos el permiso (cifrado) y creamos el calendario "Mentorías 4Geeks".
import { cookies } from 'next/headers';
import { getSession } from '../../../../src/session.js';
import { apiUrl } from '../../../../src/web/currentUser.js';
import { getCurrentUser } from '../../../../src/integrations/fourGeeks/access.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { createGoogleClient } from '../../../../src/integrations/google/googleCalendar.js';
import { encryptToken } from '../../../../src/integrations/google/tokenCrypto.js';
import { googleConfigFromEnv } from '../../../../src/application/mentorGoogle.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const back = (status) => Response.redirect(new URL(`/mi-agenda?google=${status}#google`, request.url));

  const config = googleConfigFromEnv();
  const store = await cookies();
  const expectedState = store.get('google_oauth_state')?.value;
  store.delete('google_oauth_state');
  if (!config) return back('sin-configurar');
  if (url.searchParams.get('error')) return back('cancelado');
  if (!expectedState || url.searchParams.get('state') !== expectedState) return back('error');

  const session = await getSession();
  const user = session ? await getCurrentUser({ apiUrl: apiUrl(), token: session.token }) : null;
  if (!user) return Response.redirect(new URL('/login?next=/mi-agenda', request.url));

  const repo = createBookingRepositoryFromEnv();
  const mentors = await repo.listMentorsForUser(user);
  if (!mentors.length) return back('no-mentor');

  try {
    const google = createGoogleClient(config);
    const tokens = await google.exchangeCode(url.searchParams.get('code'));
    if (!tokens.refresh_token) return back('sin-permiso');

    // Si ya estaba conectado, se reutiliza el calendario que la app creó antes.
    const previous = await repo.getGoogleConnection(user.id);
    const timeZone = mentors.find((m) => m.timezone)?.timezone || 'Europe/Madrid';
    const calendarId = previous?.calendar_id
      ?? await google.createAppCalendar(tokens.access_token, { summary: 'Mentorías 4Geeks', timeZone });

    await repo.saveGoogleConnection({
      user_id: user.id,
      google_email: await google.getUserEmail(tokens.access_token),
      refresh_token_enc: encryptToken(tokens.refresh_token, config.secret),
      calendar_id: calendarId,
      connected_at: new Date().toISOString(),
    });
    return back('conectado');
  } catch (error) {
    console.warn(`Google: no se pudo conectar: ${error.message}`);
    return back('error');
  }
}
