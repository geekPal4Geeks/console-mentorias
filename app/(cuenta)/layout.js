import Link from 'next/link';
import { logout } from '../login/actions.js';
import TimezoneSync from './TimezoneSync.js';
import Sidebar from '../Sidebar.js';
import { AppShell } from '../ui/AppShell.js';
import ViewAsBanner from '../ui/ViewAsBanner.js';
import { viewAsTarget } from '../../src/web/viewAs.js';
import { pendingRequestCount } from '../../src/web/pendingRequests.js';
import ThemeToggle from '../ui/ThemeToggle.js';
import GlobalStudentSearch from '../ui/GlobalStudentSearch.js';
import { optionalUser, mentorProfilesFor } from '../../src/web/currentUser.js';
import { isStaffRequest, staffAcademyId } from '../../src/web/staffAccess.js';
import { roleInAcademy } from '../../src/integrations/fourGeeks/access.js';
import { uiPrefs } from '../../src/web/uiPrefs.js';
import { studentRoleOf } from '../../src/web/studentAccess.js';
import { createMentorRequestRepositoryFromEnv } from '../../src/integrations/mentorRequestRepository.js';

// Páginas para alumnos y mentores.
// El staff las ve con la misma barra lateral que el panel; el resto, con una barra superior simple.
export default async function AccountLayout({ children }) {
  // Quién es y si es staff se consultan a 4Geeks a la vez (antes iban uno detrás del otro). Sin sesión,
  // isStaffRequest no consulta nada. La página reutiliza las dos respuestas (cache por pedido).
  const [user, staffCheck, prefs] = await Promise.all([optionalUser(), isStaffRequest(), uiPrefs()]);
  const isMentor = (await mentorProfilesFor(user)).length > 0;
  const isStaff = Boolean(user) && staffCheck;

  const canSeeStudents = Boolean(studentRoleOf(user));
  // Mentores del directorio de Notion que aún no tienen agenda: pueden ver "Mis servicios" para pedir una.
  const inMentorDirectory = !isMentor && !isStaff && user
    ? Boolean(await createMentorRequestRepositoryFromEnv().notionMentorByEmail(user.email).catch(() => null))
    : false;
  // "Ver como mentor": el menú muestra el grupo "Como mentor" aunque quien mira no sea mentor.
  const viewAs = isStaff ? await viewAsTarget() : null;
  const pendingRequests = isStaff && !viewAs ? await pendingRequestCount() : 0;

  if (isStaff) {
    return (
      <>
        <TimezoneSync />
        <AppShell
          initialCollapsed={prefs.sidebarCollapsed}
          sidebar={<Sidebar user={user} role={roleInAcademy(user, staffAcademyId())} isMentor={isMentor || Boolean(viewAs)} canSeeStudents={canSeeStudents} viewingAs={Boolean(viewAs)} pendingRequests={pendingRequests} />}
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
      </>
    );
  }

  return (
    <div className="account">
      <TimezoneSync />
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-logo">4Geeks</span>
          <span className="brand-product">{canSeeStudents ? 'Panel de seguimiento' : 'Mentorías'}</span>
        </div>
        <nav className="topbar-nav" aria-label="Cuenta">
          <Link href="/mis-reservas">{isMentor ? 'Mis reservas (alumno)' : 'Mis reservas'}</Link>
          {isMentor && <Link href="/mi-agenda">Mi agenda (mentor)</Link>}
          {(isMentor || inMentorDirectory) && <Link href="/mis-servicios">Mis servicios</Link>}
          {isMentor && <Link href="/mis-mentorias">Mis mentorías y pago</Link>}
          {isMentor && <Link href="/mi-nps">Mi NPS</Link>}
          {isMentor && <Link href="/guia">Guía</Link>}
          {canSeeStudents && <Link href="/cohortes">Mis cohortes</Link>}
          {canSeeStudents && <GlobalStudentSearch />}
          <ThemeToggle initial={prefs.theme} />
          <form action={logout}><button type="submit" className="link-button">Cerrar sesión</button></form>
        </nav>
      </header>
      <main className="account-main">{children}</main>
    </div>
  );
}
