import { siGithub } from 'simple-icons';

// Botón al perfil de GitHub del alumno, con el logo oficial (paquete simple-icons). Solo links http(s).
export default function GithubButton({ href, name }) {
  if (!/^https?:\/\//i.test(String(href || ''))) return null;
  return (
    <a className="profile-button" href={href} target="_blank" rel="noopener noreferrer" title={`Abrir el GitHub de ${name}`} aria-label={`Abrir el GitHub de ${name} (se abre en otra pestaña)`}>
      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d={siGithub.path} /></svg>
      <span>GitHub</span>
    </a>
  );
}
