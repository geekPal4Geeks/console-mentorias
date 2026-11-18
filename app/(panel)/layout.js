import { redirect } from 'next/navigation';
import { getSession } from '../../src/session.js';
import { roleInAcademy } from '../../src/integrations/fourGeeks/access.js';
import { mentorProfilesFor, optionalUser } from '../../src/web/currentUser.js';
import { uiPrefs } from '../../src/web/uiPrefs.js';
import { checkStaffToken } from '../../src/web/staffAccess.js';
import { studentRoleOf } from '../../src/web/studentAccess.js';
import Sidebar from '../Sidebar.js';
import { AppShell } from '../ui/AppShell.js';
import ViewAsBanner from '../ui/ViewAsBanner.js';
import { viewAsTarget } from '../../src/web/viewAs.js';
import { pendingRequestCount } from '../../src/web/pendingRequests.js';
import ThemeToggle from '../ui/ThemeToggle.js';
import GlobalStudentSearch from '../ui/GlobalStudentSearch.js';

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
      checkStaffToken(session.token),
      optionalUser(),
    ]);
  } catch (error) {
    return <main className="main"><div className="notice" role="alert">No se pudo verificar tu acceso con 4Geeks: {error.message}</div></main>;
  }
  if (!user) redirect('/login');
  // Quien no es staff (alumnos, mentores) va a sus reservas.
  if (!isStaff) redirect('/mis-reservas');
  const [isMentor, prefs, pendingRequests] = await Promise.all([
    mentorProfilesFor(user).then((profiles) => profiles.length > 0),
    uiPrefs(),
    pendingRequestCount(),
  ]);

  const canSeeStudents = Boolean(studentRoleOf(user));
  const viewAs = await viewAsTarget();
  // Mientras se ve como mentor, las páginas del staff no se muestran: un mentor no las ve.
  if (viewAs) redirect('/mi-agenda');

  return (
    <AppShell
      initialCollapsed={prefs.sidebarCollapsed}
      sidebar={<Sidebar user={user} role={roleInAcademy(user, academyId())} isMentor={isMentor || Boolean(viewAs)} canSeeStudents={canSeeStudents} pendingRequests={pendingRequests} />}
      toolbar={(
        <>
          {canSeeStudents && <GlobalStudentSearch />}
          <ThemeToggle initial={prefs.theme} />
        </>
      )}
    >
      {viewAs && <ViewAsBanner name={viewAs.name} />}
      {children}
    </AppShell>
  );
}
