// Sesión del usuario: el token de 4Geeks en una cookie httpOnly. La contraseña nunca se guarda.
import { cookies } from 'next/headers';
import { forgetToken } from './web/authCache.js';

export const SESSION_COOKIE = 'mentorias_token';
const MAX_AGE_SECONDS = 60 * 60 * 12;

export async function getSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return token ? { token } : null;
}

export async function startSession(token) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) forgetToken(token);
  store.delete(SESSION_COOKIE);
}
