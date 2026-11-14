// Login de staff contra la API de 4Geeks para obtener el token del servidor.
// Si hay un token fijo (FOURGEEKS_STAFF_TOKEN) se usa ese; si no, se loguea con email y contraseña.
// `fetchImpl` y `now` se inyectan para poder probar sin red ni reloj real.

export async function loginStaff({ apiUrl, email, password, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) {
    throw new Error(`[loginStaff] no se pudo iniciar sesión en 4Geeks (status ${response.status})`);
  }
  return { token: data.token, expiresAt: data.expires_at ?? null };
}

/**
 * Devuelve un proveedor de token con caché.
 * - `get()` devuelve el token vigente o hace login si no hay o venció.
 * - `invalidate()` lo descarta (por ejemplo, tras un 401) para que el próximo `get()` vuelva a loguear.
 */
export function createStaffTokenProvider({
  apiUrl,
  email,
  password,
  fixedToken,
  fetchImpl = fetch,
  now = () => new Date(),
  renewMarginMinutes = 5,
}) {
  let cached = null;

  return {
    async get() {
      if (fixedToken) return fixedToken;
      if (!email || !password) {
        throw new Error('[staffToken] faltan FOURGEEKS_EMAIL y FOURGEEKS_PASSWORD (o FOURGEEKS_STAFF_TOKEN)');
      }
      const expired = cached?.expiresAt &&
        new Date(cached.expiresAt).getTime() - renewMarginMinutes * 60_000 <= now().getTime();
      if (!cached || expired) {
        cached = await loginStaff({ apiUrl, email, password, fetchImpl });
      }
      return cached.token;
    },
    invalidate() {
      cached = null;
    },
  };
}
