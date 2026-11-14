import Link from 'next/link';
import { logout } from '../login/actions.js';
import TimezoneSync from './TimezoneSync.js';
import Sidebar from '../Sidebar.js';
import { AppShell } from '../ui/AppShell.js';
import ThemeToggle from '../ui/ThemeToggle.js';
import { optionalUser, mentorProfilesFor } from '../../src/web/currentUser.js';
import { isStaffRequest, staffAcademyId } from '../../src/web/staffAccess.js';
import { roleInAcademy } from '../../src/integrations/fourGeeks/access.js';
import { uiPrefs } from '../../src/web/uiPrefs.js';

// Páginas para alumnos y mentores.
// El staff las ve con la misma barra lateral que el panel; el resto, con una barra superior simple.
export default async function AccountLayout({ children }) {
  const user = await optionalUser();
  const [isMentor, isStaff, prefs] = await Promise.all([
    mentorProfilesFor(user).then((profiles) => profiles.length > 0),
    user ? isStaffRequest() : false,
    uiPrefs(),
  ]);

  if (isStaff) {
    return (
      <>
        <TimezoneSync />
        <AppShell
          initialCollapsed={prefs.sidebarCollapsed}
          sidebar={<Sidebar user={user} role={roleInAcademy(user, staffAcademyId())} isMentor={isMentor} />}
          toolbar={<ThemeToggle initial={prefs.theme} />}
        >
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
          <span className="brand-product">Mentorías</span>
        </div>
        <nav className="topbar-nav" aria-label="Cuenta">
          <Link href="/mis-reservas">{isMentor ? 'Mis reservas (alumno)' : 'Mis reservas'}</Link>
          {isMentor && <Link href="/mi-agenda">Mi agenda (mentor)</Link>}
          <ThemeToggle initial={prefs.theme} />
          <form action={logout}><button type="submit" className="link-button">Cerrar sesión</button></form>
        </nav>
      </header>
      <main className="account-main">{children}</main>
    </div>
  );
}
