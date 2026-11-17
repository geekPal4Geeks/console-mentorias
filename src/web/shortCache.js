// Memoria corta en el servidor para respuestas lentas de otros servicios que casi no cambian
// (por ejemplo, en qué cohortes enseña un mentor según 4Geeks). No es para permisos ni sesiones: eso va en authCache.js, que no guarda errores ni respuestas incompletas.

/**
 * Devuelve `remember(key, load)`: si hay un valor guardado hace menos de `ttlMs`, lo devuelve; si no, llama a `load()`.
 * Los errores no se guardan. `now` se puede inyectar para probar.
 */
export function createShortCache({ ttlMs, maxEntries = 500, now = () => Date.now() }) {
  const entries = new Map();
  return async function remember(key, load) {
    const hit = entries.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = await load();
    if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
    entries.set(key, { at: now(), value });
    return value;
  };
}
