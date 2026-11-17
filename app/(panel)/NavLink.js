'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Link de la barra lateral que se marca cuando es la página actual.
export default function NavLink({ href, children, className = '' }) {
  const pathname = usePathname();
  const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
  return (
    <Link className={`nav-item ${className}`.trim()} href={href} aria-current={active ? 'page' : undefined}>{children}</Link>
  );
}
