// El mentor toca "Conectar Google Calendar": lo mandamos a Google a dar permiso.
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { getSession } from '../../../../src/session.js';
import { buildAuthUrl } from '../../../../src/integrations/google/googleCalendar.js';
import { googleConfigFromEnv } from '../../../../src/application/mentorGoogle.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const config = googleConfigFromEnv();
  if (!config) return new Response('Google Calendar no está configurado.', { status: 503 });
  if (!(await getSession())) return Response.redirect(new URL('/login?next=/mi-agenda', request.url));
  // Con "ver como mentor" activo no se conecta nada (es solo lectura).
  if ((await cookies()).get('ver_como')?.value) return Response.redirect(new URL('/mi-agenda?error=ver-como', request.url));

  // "state" evita que alguien conecte su cuenta de Google a la sesión de otro.
  const state = randomBytes(24).toString('hex');
  (await cookies()).set('google_oauth_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 });
  return Response.redirect(buildAuthUrl({ clientId: config.clientId, redirectUri: config.redirectUri, state }));
}
