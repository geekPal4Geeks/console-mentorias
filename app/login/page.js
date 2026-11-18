import { login } from './actions.js';
import SubmitButton from '../ui/SubmitButton.js';
import GithubLoginButton from '../ui/GithubLoginButton.js';
import { apiUrl, appUrl, safeNextPath } from '../../src/web/currentUser.js';

const ERRORS = {
  faltan: 'Escribe tu email y tu contraseña.',
  credenciales: 'Email o contraseña incorrectos. Usa los mismos datos con los que entras a 4Geeks. Si entras a 4Geeks con GitHub, usa el botón "Entrar con GitHub".',
  github: 'No se pudo entrar con GitHub. Vuelve a intentarlo o entra con tu email y contraseña.',
  'sin-acceso': 'Tu cuenta no tiene acceso al panel de seguimiento. Si eres del equipo, pide acceso a tu Program Manager.',
};

export const metadata = { title: 'Entrar · Panel de seguimiento 4Geeks' };

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const error = ERRORS[params?.error];
  const next = safeNextPath(params?.next);
  // Página de 4Geeks para pedir una contraseña nueva; al terminar vuelve a este login (callback).
  // Se puede cambiar con PASSWORD_RESET_URL.
  const resetUrl = process.env.PASSWORD_RESET_URL
    || `${apiUrl()}/auth/password/reset?callback=${encodeURIComponent(`${appUrl()}/login`)}`;

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-body">
          <div className="login-top">
            <span className="brand-logo">4Geeks</span>
            <span className="product-badge">Seguimiento</span>
          </div>
          <h1 id="login-title" className="login-title">Panel de seguimiento</h1>
          <p className="login-subtitle">Entra con tu cuenta de 4Geeks</p>

          {error && <p className="login-error" role="alert">{error}</p>}

          <form action={login} className="login-form">
            <input type="hidden" name="next" value={next} />
            <label className="field">
              <span className="field-label">Email</span>
              <input className="field-input" type="email" name="email" autoComplete="email" required />
            </label>
            <label className="field">
              <span className="field-label">Contraseña</span>
              <input className="field-input" type="password" name="password" autoComplete="current-password" required />
            </label>
            <SubmitButton pendingLabel="Entrando…">Entrar</SubmitButton>
          </form>

          <p className="login-help">
            <a className="link" href={resetUrl} target="_blank" rel="noopener noreferrer">Olvidé mi contraseña</a>
          </p>
          <div className="login-divider"><span>o</span></div>
          {/* Link común (no next/link): sale de la app hacia 4Geeks y GitHub. */}
          <GithubLoginButton href={`/api/auth/github?next=${encodeURIComponent(next)}`} />
        </div>
        <footer className="login-footer">4Geeks · AI-First</footer>
      </section>
    </main>
  );
}
