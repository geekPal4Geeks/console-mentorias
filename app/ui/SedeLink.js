'use client';

import Link from 'next/link';

// Link del selector de sede que además recuerda la elección (cookie "sede") para las demás páginas.
// "Todas las sedes" borra la preferencia.
export default function SedeLink({ sede, href, current, children }) {
  function remember() {
    document.cookie = sede
      ? `sede=${sede}; path=/; max-age=31536000; samesite=lax`
      : 'sede=; path=/; max-age=0; samesite=lax';
  }
  return <Link href={href} onClick={remember} aria-current={current ? 'true' : undefined}>{children}</Link>;
}
