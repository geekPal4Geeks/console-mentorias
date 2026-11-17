// Sedes (academias de 4Geeks) que usa la app. Funciones puras.

const NAMES = { 6: 'España', 7: 'Latam' };

export function academyName(id) {
  return NAMES[Number(id)] ?? `Sede ${id}`;
}

/** Lista de ids de una variable de entorno tipo "6,7". */
export function parseAcademyIds(value, fallback = '6') {
  const ids = String(value || fallback).split(',').map((id) => Number(id.trim())).filter((id) => Number.isInteger(id) && id > 0);
  return [...new Set(ids)];
}

/**
 * Qué sedes mirar: `allowed` son las que el usuario puede ver; `param` es lo que eligió ('' = todas, o un id).
 * Si elige una que no puede ver, se ignora. Devuelve { allowed, selected, value } (value '' = todas).
 */
export function resolveScope(allowed, param) {
  const wanted = Number(param);
  if (param && allowed.includes(wanted)) return { allowed, selected: [wanted], value: String(wanted) };
  return { allowed, selected: [...allowed], value: '' };
}
