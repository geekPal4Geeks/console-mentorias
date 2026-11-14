'use client';

import { useEffect } from 'react';

// Pantalla de error con el estilo de la app. La usan los error.js de cada sección.
export default function ErrorView({ error, retry, homeHref = '/' }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="error-page" role="alert">
      <div className="error-card">
        <div className="eyebrow"><span className="num-badge">!</span>Algo falló</div>
        <h1 className="page-title">No pudimos cargar esto.</h1>
        <p className="page-subtitle">
          Puede ser un corte momentáneo con 4Geeks o con la base de datos. Tus reservas no se pierden: vuelve a intentarlo en unos segundos.
        </p>
        {error?.digest && <p className="text-muted small">Código para soporte: {error.digest}</p>}
        <div className="error-actions">
          <button type="button" className="btn-primary" onClick={() => retry?.()}>Volver a intentar</button>
          <a className="btn-secondary" href={homeHref}>Ir al inicio</a>
        </div>
      </div>
    </section>
  );
}
