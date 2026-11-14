// Vuelta del login con GitHub de 4Geeks: llega con ?token=…; se valida contra 4Geeks y se abre la sesión.
import { cookies } from 'next/headers';
import { apiUrl, safeNextPath } from '../../../../src/web/currentUser.js';
import { getCurrentUser } from '../../../../src/integrations/fourGeeks/access.js';
import { startSession } from '../../../../src/session.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const store = await cookies();
  const started = store.get('auth_flow')?.value;
  const next = safeNextPath(store.get('auth_next')?.value);
  store.delete('auth_flow');
  store.delete('auth_next');
  const fail = () => Response.redirect(new URL(`/login?error=github&next=${encodeURIComponent(next)}`, request.url));

  const token = url.searchParams.get('token');
  if (!started || !token) return fail();

  let user = null;
  try {
    user = await getCurrentUser({ apiUrl: apiUrl(), token });
  } catch {
    return fail();
  }
  if (!user) return fail();

  await startSession(token);
  // Redirección a una ruta interna limpia: el token no queda en la barra de direcciones ni en el historial.
  return Response.redirect(new URL(next, request.url));
}
