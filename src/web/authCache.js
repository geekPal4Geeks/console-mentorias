// Memoria corta de quién es el usuario y en qué sedes es staff, para no preguntarle a 4Geeks en cada página.
// Lucía lo aprobó (17/11): a cambio, si se le quita el acceso a alguien, lo conserva hasta AUTH_CACHE_MS.
// Se guarda por huella del token (no el token), solo en la memoria del servidor, y nunca se guardan los errores,
// las respuestas incompletas ni "no hay usuario" (un token inválido se vuelve a consultar siempre).
import { createHash } from 'node:crypto';

export const AUTH_CACHE_MS = 90 * 1000;

/** Huella del token: la memoria no guarda el token en sí. */
export const tokenKey = (token) => createHash('sha256').update(String(token)).digest('hex');

/**
 * `load()` devuelve { value, keep }: `keep: false` = usar el valor pero no guardarlo.
 * `now` se puede inyectar para probar.
 */
export function createAuthMemory({ ttlMs = AUTH_CACHE_MS, maxEntries = 1000, now = () => Date.now() } = {}) {
  const entries = new Map();
  async function remember(token, load) {
    const key = tokenKey(token);
    const hit = entries.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const { value, keep } = await load();
    if (keep) {
      entries.delete(key);
      if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
      entries.set(key, { at: now(), value });
    }
    return value;
  }
  remember.forget = (token) => entries.delete(tokenKey(token));
  return remember;
}

export const rememberUser = createAuthMemory();
export const rememberStaffAcademies = createAuthMemory();

/** Al cerrar sesión: olvidar lo guardado de ese token. */
export function forgetToken(token) {
  rememberUser.forget(token);
  rememberStaffAcademies.forget(token);
}
