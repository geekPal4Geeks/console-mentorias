'use client';

import { useState } from 'react';

const OPTIONS = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'auto', label: 'Auto' },
];

// Selector manual de tema. "Auto" sigue al sistema. La elección se guarda en una cookie
// para que el servidor ya mande la página con el tema correcto (sin parpadeo).
export default function ThemeToggle({ initial = 'auto' }) {
  const [theme, setTheme] = useState(initial);

  function choose(value) {
    setTheme(value);
    if (value === 'auto') {
      delete document.documentElement.dataset.theme;
      document.cookie = 'theme=; path=/; max-age=0; samesite=lax';
    } else {
      document.documentElement.dataset.theme = value;
      document.cookie = `theme=${value}; path=/; max-age=31536000; samesite=lax`;
    }
  }

  return (
    <div className="theme-toggle" role="group" aria-label="Tema">
      {OPTIONS.map((o) => (
        <button key={o.value} type="button" aria-pressed={theme === o.value} onClick={() => choose(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
