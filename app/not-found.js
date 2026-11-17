import Link from 'next/link';

export const metadata = { title: 'No encontrado · Panel de seguimiento 4Geeks' };

export default function NotFound() {
  return (
    <main className="login-page">
      <section className="error-page">
        <div className="error-card">
          <div className="login-top">
            <span className="brand-logo">4Geeks</span>
            <span className="product-badge">Mentorías</span>
          </div>
          <div className="eyebrow"><span className="num-badge">404</span>No encontrado</div>
          <h1 className="page-title">Esta página no existe.</h1>
          <p className="page-subtitle">
            Si llegaste con un link de reservas, revisa que esté completo o pídeselo de nuevo a tu mentor.
          </p>
          <div className="error-actions">
            <Link className="btn-primary" href="/mis-reservas">Ir a mis reservas</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
