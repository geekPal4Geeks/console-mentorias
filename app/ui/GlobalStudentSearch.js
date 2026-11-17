'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

// Buscador de alumnos de la barra superior: sugiere mientras se escribe y lleva directo a la ficha.
// Enter sin elegir una sugerencia abre la lista completa en /alumnos.
export default function GlobalStudentSearch() {
  const router = useRouter();
  const listId = useId();
  const boxRef = useRef(null);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const clean = term.trim();
    if (clean.length < 3) {
      setResults([]);
      setMore(false);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/alumnos/buscar?q=${encodeURIComponent(clean)}`, { signal: controller.signal });
        const data = response.ok ? await response.json() : { results: [] };
        setResults(data.results ?? []);
        setMore(Boolean(data.more));
        setActive(-1);
      } catch (error) {
        if (error.name !== 'AbortError') setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term]);

  // Se cierra al hacer clic afuera.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!boxRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function go(href) {
    setOpen(false);
    setTerm('');
    router.push(href);
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (event.key === 'Escape') {
      setOpen(false);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0 && results[active]) go(`/alumnos/${results[active].id}`);
      else if (term.trim().length >= 3) go(`/alumnos?q=${encodeURIComponent(term.trim())}`);
    }
  }

  const clean = term.trim();
  const showPanel = open && clean.length > 0;

  return (
    <div className="global-search" ref={boxRef} role="search">
      <span className="global-search-icon" aria-hidden="true">⌕</span>
      <input
        type="search"
        className="global-search-input"
        placeholder="Buscar alumno por nombre o email"
        aria-label="Buscar alumno por nombre o email"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        value={term}
        onChange={(event) => { setTerm(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showPanel && (
        <div className="global-search-panel">
          {clean.length < 3 ? (
            <p className="global-search-hint">Escribe al menos 3 letras.</p>
          ) : loading && results.length === 0 ? (
            <p className="global-search-hint">Buscando…</p>
          ) : results.length === 0 ? (
            <p className="global-search-hint">No encontramos a nadie con “{clean}”.</p>
          ) : (
            <ul id={listId} role="listbox" className="global-search-list">
              {results.map((s, i) => (
                <li
                  key={s.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'is-active' : undefined}
                  onPointerDown={(event) => { event.preventDefault(); go(`/alumnos/${s.id}`); }}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="global-search-name">{s.name}</span>
                  <span className="global-search-meta">{s.cohort ?? 'sin cohorte'} · {s.email}</span>
                </li>
              ))}
            </ul>
          )}
          {clean.length >= 3 && (results.length > 0 || more) && (
            <button type="button" className="global-search-all" onPointerDown={(event) => { event.preventDefault(); go(`/alumnos?q=${encodeURIComponent(clean)}`); }}>
              Ver todos los resultados
            </button>
          )}
        </div>
      )}
    </div>
  );
}
