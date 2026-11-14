'use server';

import { redirect } from 'next/navigation';
import { loginStaff } from '../../src/integrations/fourGeeks/auth.js';
import { startSession, endSession } from '../../src/session.js';
import { apiUrl, safeNextPath } from '../../src/web/currentUser.js';

// El email y la contraseña solo se reenvían a 4Geeks; no se guardan ni se registran en logs.
export async function login(formData) {
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const next = safeNextPath(formData.get('next'));
  const back = `/login?next=${encodeURIComponent(next)}`;
  if (!email || !password) redirect(`${back}&error=faltan`);

  let token;
  try {
    ({ token } = await loginStaff({ apiUrl: apiUrl(), email, password }));
  } catch {
    redirect(`${back}&error=credenciales`);
  }
  await startSession(token);
  redirect(next);
}

export async function logout() {
  await endSession();
  redirect('/login');
}
