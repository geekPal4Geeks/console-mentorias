'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Link de la barra lateral que se marca cuando es la página actual.
// `exclude`: rutas hijas que tienen su propio enlace y no deben marcar este.
export default function NavLink({ href, children, className = '', exclude = [] }) {
  const pathname = usePathname();
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href) && !exclude.some((e) => pathname.startsWith(e));
  return (
    <Link className={`nav-item ${className}`.trim()} href={href} aria-current={active ? 'page' : undefined}>{children}</Link>
  );
}
