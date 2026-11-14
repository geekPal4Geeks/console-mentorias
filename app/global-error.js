'use client';

import './globals.css';
import ErrorView from './ui/ErrorView.js';

// Último recurso: si falla el layout principal, esta página reemplaza a toda la app.
export default function GlobalError({ error, retry }) {
  return (
    <html lang="es">
      <body>
        <main className="login-page">
          <ErrorView error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
