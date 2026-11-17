// "Entrar con GitHub": 4Geeks hace el login con GitHub y devuelve al usuario a /api/auth/callback con su token.
// Sirve para quien entra a 4Geeks con GitHub y no tiene contraseña.
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { apiUrl, appUrl, safeNextPath } from '../../../../src/web/currentUser.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const next = safeNextPath(new URL(request.url).searchParams.get('next'));
  const store = await cookies();
  const options = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 };
  // Marca de que el login se empezó desde aquí: la vuelta solo se acepta si está (evita que un link ajeno inicie sesión con otra cuenta).
  store.set('auth_flow', randomBytes(16).toString('hex'), options);
  store.set('auth_next', next, options);
  const callback = `${appUrl()}/api/auth/callback`;
  return Response.redirect(`${apiUrl()}/auth/github/?url=${encodeURIComponent(callback)}`);
}
