// Quién puede ver alumnos y cohortes: staff y mentores (teacher o assistant) de las academias configuradas.
import { redirect } from 'next/navigation';
import { requireUser } from './currentUser.js';
import { studentDataRole } from '../integrations/fourGeeks/access.js';

const STAFF_ROLES = ['academy_coordinator', 'country_manager', 'career_support', 'admin'];

/** Academias cuyos alumnos están en la app (las mismas que se copian desde Notion). */
export function studentAcademyIds() {
  return (process.env.ACADEMY_IDS_NOTION || process.env.ACADEMY_IDS || '6')
    .split(',').map((id) => Number(id.trim())).filter(Boolean);
}

/** Rol para ver alumnos del usuario, o null. No redirige (para layouts). */
export function studentRoleOf(user) {
  return user ? studentDataRole(user, studentAcademyIds()) : null;
}

/**
 * Exige sesión y un rol que pueda ver alumnos. Un alumno (o cualquiera sin ese rol) va a sus reservas.
 * Devuelve { user, token, role, isStaff }.
 */
export async function requireStudentAccess(nextPath) {
  const { user, token } = await requireUser(nextPath);
  const role = studentRoleOf(user);
  if (!role) redirect('/mis-reservas');
  return { user, token, role, isStaff: STAFF_ROLES.includes(role) };
}
