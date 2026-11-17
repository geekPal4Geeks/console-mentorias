/** Convierte la respuesta de `/auth/user/me` al formato propio. */
export function normalizeCurrentUser(raw) {
  return {
    id: raw.id,
    email: raw.email,
    name: [raw.first_name, raw.last_name].filter(Boolean).join(' ') || raw.email,
    firstName: raw.first_name ?? null,
    lastName: raw.last_name ?? null,
    avatarUrl: raw.profile?.avatar_url ?? raw.github?.avatar_url ?? null,
    roles: (raw.roles ?? []).map((r) => ({ academyId: r.academy?.id, academySlug: r.academy?.slug, role: r.role })),
  };
}

// Un usuario puede tener varios roles en la misma academia. De mayor a menor nivel;
// los roles que no están en la lista quedan entre staff y alumno.
const ROLE_PRIORITY = ['admin', 'country_manager', 'academy_coordinator', 'staff', 'teacher', 'assistant'];
const LOWEST_ROLES = ['student'];

function rank(role) {
  const index = ROLE_PRIORITY.indexOf(role);
  if (index !== -1) return index;
  if (LOWEST_ROLES.includes(role)) return ROLE_PRIORITY.length + 1;
  return ROLE_PRIORITY.length;
}

/** Todos los roles del usuario en una academia, del de mayor nivel al de menor. */
export function rolesInAcademy(user, academyId) {
  const roles = user.roles
    .filter((r) => String(r.academyId) === String(academyId) && r.role)
    .map((r) => r.role);
  return [...new Set(roles)].sort((a, b) => rank(a) - rank(b));
}

/** Rol de mayor nivel del usuario en una academia, o `null` si no tiene ninguno ahí. */
export function roleInAcademy(user, academyId) {
  return rolesInAcademy(user, academyId)[0] ?? null;
}

// Roles con los que se puede ver la información de alumnos y cohortes (los mismos que usaba el dashboard de mentores).
const STUDENT_DATA_ROLES = ['teacher', 'assistant', 'academy_coordinator', 'country_manager', 'career_support', 'admin'];

/**
 * Rol de mayor nivel con el que el usuario puede ver alumnos y cohortes en alguna de las academias dadas,
 * o null si no tiene ninguno (por ejemplo, un alumno).
 */
export function studentDataRole(user, academyIds) {
  const roles = academyIds.flatMap((id) => rolesInAcademy(user, id)).filter((role) => STUDENT_DATA_ROLES.includes(role));
  return [...new Set(roles)].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export async function getCurrentUser({ apiUrl, token, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/auth/user/me`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}` },
    cache: 'no-store',
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`[getCurrentUser] error ${response.status} de la API de 4Geeks`);
  return normalizeCurrentUser(await response.json());
}

// Permisos del usuario logueado, preguntándole a 4Geeks qué puede hacer con su propio token.
// Staff = puede leer las sesiones de mentoría de la academia (lo mismo que necesita el Resumen).

export async function canReadAcademyMentorships({ apiUrl, token, academyId, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/mentorship/academy/session?limit=1&offset=0`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId) },
    cache: 'no-store',
  });
  if (response.ok) return true;
  if (response.status === 401 || response.status === 403) return false;
  throw new Error(`[canReadAcademyMentorships] error ${response.status} de la API de 4Geeks`);
}
