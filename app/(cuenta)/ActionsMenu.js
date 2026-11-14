'use client';

import { useEffect, useRef, useState } from 'react';

const MENU_WIDTH = 240;
const GAP = 6;

// Menú "⋯" que flota sobre la página (no lo recorta la tabla) y se cierra al hacer clic afuera,
// con Escape, al hacer scroll o al elegir una opción.
export default function ActionsMenu({ children, label = 'Más acciones' }) {
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const open = position !== null;

  function toggle() {
    if (open) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 220 && rect.top > spaceBelow;
    setPosition({
      right: Math.max(8, window.innerWidth - rect.right),
      ...(openUp ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    });
  }

  useEffect(() => {
    if (!open) return undefined;
    // Mientras hay un diálogo abierto (confirmar la cancelación), el menú no se cierra por debajo.
    const close = () => {
      if (document.querySelector('dialog[open]')) return;
      setPosition(null);
    };
    const onPointerDown = (event) => {
      if (menuRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      close();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    menuRef.current?.querySelector('a, button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`menu-button${open ? ' is-open' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        ⋯
      </button>
      {open && (
        <div
          ref={menuRef}
          className="menu-list"
          role="menu"
          style={{ position: 'fixed', width: MENU_WIDTH, ...position }}
          onClick={(event) => {
            if (event.target.closest('a')) setPosition(null);
          }}
        >
          {children}
        </div>
      )}
    </>
  );
}
