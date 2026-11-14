'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

const ShellContext = createContext({ collapsed: false, mobileOpen: false, toggle: () => {} });

// Estructura del panel: barra lateral + contenido. Guarda si el menú está contraído (cookie)
// y, en pantallas chicas, si está desplegado.
export function AppShell({ initialCollapsed = false, sidebar, toolbar, children }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  // Al cambiar de página en el celular, el menú se cierra solo.
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  function toggle() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      setMobileOpen((open) => !open);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `sidebar=${next ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <ShellContext.Provider value={{ collapsed, mobileOpen, toggle }}>
      <div className={`app${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}>
        {sidebar}
        <main className="main">
          {toolbar && <div className="main-toolbar">{toolbar}</div>}
          {children}
        </main>
      </div>
    </ShellContext.Provider>
  );
}

/**
 * Botón junto al logo. En escritorio es una flecha que contrae («) o despliega (») el menú;
 * en el celular es el ☰ que abre y cierra el menú.
 */
export function SidebarToggle() {
  const { collapsed, mobileOpen, toggle } = useContext(ShellContext);
  return (
    <button
      type="button"
      className="sidebar-toggle"
      onClick={toggle}
      aria-label={collapsed ? 'Desplegar el menú' : 'Contraer el menú'}
      title={collapsed ? 'Desplegar el menú' : 'Contraer el menú'}
      aria-expanded={!collapsed || mobileOpen}
    >
      <svg className="toggle-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d={collapsed ? 'M6 3l5 5-5 5' : 'M10 3L5 8l5 5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="toggle-burger" aria-hidden="true">☰</span>
    </button>
  );
}
