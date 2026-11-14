import { logout } from './login/actions.js';
import NavLink from './(panel)/NavLink.js';
import { SidebarToggle } from './ui/AppShell.js';

// Barra lateral del staff. Se usa en el panel y, para el staff, también en Mi agenda y Mis reservas.
export default function Sidebar({ user, role, isMentor }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="brand-logo">4Geeks</div>
          <div className="brand-product">Mentorías</div>
          <div className="brand-sub">Reservas, sesiones y ausencias</div>
        </div>
        <SidebarToggle />
      </div>
      <div className="sidebar-body">
        <nav className="nav-group" aria-label="Seguimiento">
          <div className="nav-group-title"><span className="num-badge">01</span>Seguimiento</div>
          <NavLink href="/">Resumen de sesiones</NavLink>
          <NavLink href="/reservas">Reservas</NavLink>
          <NavLink href="/mentores">Mentores</NavLink>
        </nav>
        <nav className="nav-group" aria-label="Mi cuenta">
          <div className="nav-group-title"><span className="num-badge">02</span>Mi cuenta</div>
          {isMentor && <NavLink href="/mi-agenda">Mi agenda de mentor</NavLink>}
          <NavLink href="/mis-reservas">Mis reservas</NavLink>
        </nav>
        <div className="sidebar-footer">
          <div className="user-box">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{role ? role.replaceAll('_', ' ') : 'staff'}</span>
          </div>
          <form action={logout}>
            <button type="submit" className="nav-item nav-button">Cerrar sesión</button>
          </form>
        </div>
      </div>
    </aside>
  );
}
