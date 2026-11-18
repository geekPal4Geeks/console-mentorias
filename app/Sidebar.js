import { logout } from './login/actions.js';
import NavLink from './(panel)/NavLink.js';
import { SidebarToggle } from './ui/AppShell.js';

// Barra lateral del staff. Se usa en el panel y, para el staff, también en Mi agenda y Mis reservas.
const badge = (n) => String(n).padStart(2, '0');

export default function Sidebar({ user, role, isMentor, canSeeStudents, viewingAs = false, pendingRequests = 0 }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="brand-logo">4Geeks</div>
          <div className="brand-product">Panel de seguimiento</div>
          <div className="brand-sub">Alumnos, cohortes y mentorías</div>
        </div>
        <SidebarToggle />
      </div>
      <div className="sidebar-body">
        {canSeeStudents && (
          <nav className="nav-group" aria-label="Seguimiento">
            <div className="nav-group-title"><span className="num-badge">01</span>Seguimiento</div>
            <NavLink href="/cohortes">{viewingAs ? 'Mis cohortes' : 'Cohortes'}</NavLink>
            {!viewingAs && <NavLink href="/nps">NPS</NavLink>}
          </nav>
        )}
        {!viewingAs && (
        <nav className="nav-group" aria-label="Mentorías">
          <div className="nav-group-title"><span className="num-badge">{badge(canSeeStudents ? 2 : 1)}</span>Mentorías</div>
          <NavLink href="/">Resumen de sesiones</NavLink>
          <NavLink href="/reservas">Reservas</NavLink>
          <NavLink href="/mentores" exclude={['/mentores/solicitudes']}>Mentores</NavLink>
          <NavLink href="/mentores/solicitudes">
            <span>Solicitudes</span>
            {pendingRequests > 0 && (
              <span className="count-badge" aria-label={`${pendingRequests} por aprobar`}>{pendingRequests}</span>
            )}
          </NavLink>
          <NavLink href="/liquidacion">Liquidación</NavLink>
          {!canSeeStudents && <NavLink href="/nps">NPS</NavLink>}
          {!isMentor && <NavLink href="/guia">Guía de mentorías</NavLink>}
        </nav>
        )}
        {isMentor && (
          <nav className="nav-group" aria-label="Como mentor">
            <div className="nav-group-title"><span className="num-badge">{badge(viewingAs ? (canSeeStudents ? 2 : 1) : (canSeeStudents ? 3 : 2))}</span>Como mentor</div>
            <NavLink href="/mi-agenda">Mi agenda</NavLink>
            <NavLink href="/mis-servicios">Mis servicios</NavLink>
            <NavLink href="/mis-mentorias">Mis mentorías y pago</NavLink>
            <NavLink href="/mi-nps">Mi NPS</NavLink>
            <NavLink href="/guia">Guía de mentorías</NavLink>
          </nav>
        )}
        <div className="sidebar-footer">
          <div className="user-box">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{role ? role.replaceAll('_', ' ') : 'staff'}</span>
          </div>
          {!viewingAs && <NavLink href="/mis-reservas" className="nav-item-small">Mis reservas como alumno</NavLink>}
          <form action={logout}>
            <button type="submit" className="nav-item nav-button">Cerrar sesión</button>
          </form>
        </div>
      </div>
    </aside>
  );
}
