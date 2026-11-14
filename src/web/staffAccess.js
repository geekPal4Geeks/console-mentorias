// Verificación de staff para páginas y rutas del panel.
import { getSession } from '../session.js';
import { canReadAcademyMentorships } from '../integrations/fourGeeks/access.js';
import { apiUrl } from './currentUser.js';

export const staffAcademyId = () => (process.env.ACADEMY_IDS || '6').split(',')[0].trim();

/** true si hay sesión y 4Geeks le permite al usuario leer las mentorías de la academia. */
export async function isStaffRequest() {
  const session = await getSession();
  if (!session) return false;
  try {
    return await canReadAcademyMentorships({ apiUrl: apiUrl(), token: session.token, academyId: staffAcademyId() });
  } catch {
    return false;
  }
}
