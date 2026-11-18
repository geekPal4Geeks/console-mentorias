'use client';

import { useEffect, useState } from 'react';

// "Entrar con GitHub": sale de la app hacia 4Geeks y GitHub, y eso puede tardar unos segundos.
// Al hacer clic se bloquea y muestra que está conectando, para que nadie lo pulse dos veces.
export default function GithubLoginButton({ href }) {
  const [loading, setLoading] = useState(false);
  // Si la persona vuelve con el botón "atrás" del navegador, el botón tiene que estar usable otra vez.
  useEffect(() => {
    const reset = (event) => { if (event.persisted) setLoading(false); };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  return (
    <a
      className="btn-outline"
      href={href}
      aria-disabled={loading}
      aria-busy={loading}
      onClick={(event) => {
        if (loading) event.preventDefault();
        else setLoading(true);
      }}
    >
      {loading ? <><span className="spinner" aria-hidden="true" /> Conectando con GitHub…</> : 'Entrar con GitHub'}
    </a>
  );
}
