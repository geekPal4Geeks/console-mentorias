import { redirect } from 'next/navigation';
import { getSession } from '../../src/session.js';
import { canReadAcademyMentorships, getCurrentUser, roleInAcademy } from '../../src/integrations/fourGeeks/access.js';
import { mentorProfilesFor } from '../../src/web/currentUser.js';
import { uiPrefs } from '../../src/web/uiPrefs.js';
import Sidebar from '../Sidebar.js';
import { AppShell } from '../ui/AppShell.js';
import ThemeToggle from '../ui/ThemeToggle.js';

const apiUrl = () => process.env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
const academyId = () => (process.env.ACADEMY_IDS || '6').split(',')[0].trim();

// Todo lo que está dentro de (panel) es solo para staff: requiere sesión
// y que 4Geeks le permita al usuario leer las mentorías de la academia.
export default async function PanelLayout({ children }) {
  const session = await getSession();
  if (!session) redirect('/login');

  let isStaff = false;
  let user = null;
  try {
    [isStaff, user] = await Promise.all([
      canReadAcademyMentorships({ apiUrl: apiUrl(), token: session.token, academyId: academyId() }),
      getCurrentUser({ apiUrl: apiUrl(), token: session.token }),
    ]);
  } catch (error) {
    return <main className="main"><div className="notice" role="alert">No se pudo verificar tu acceso con 4Geeks: {error.message}</div></main>;
  }
  if (!user) redirect('/login');
  // Quien no es staff (alumnos, mentores) va a sus reservas.
  if (!isStaff) redirect('/mis-reservas');
  const [isMentor, prefs] = await Promise.all([
    mentorProfilesFor(user).then((profiles) => profiles.length > 0),
    uiPrefs(),
  ]);

  return (
    <AppShell
      initialCollapsed={prefs.sidebarCollapsed}
      sidebar={<Sidebar user={user} role={roleInAcademy(user, academyId())} isMentor={isMentor} />}
          toolbar={<ThemeToggle initial={prefs.theme} />}
    >
      {children}
    </AppShell>
  );
}
