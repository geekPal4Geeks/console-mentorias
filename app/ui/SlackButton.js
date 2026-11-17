// Botón que abre el perfil de la persona en la app de Slack. No se muestra si no hay link.
// El logo oficial de Slack no se distribuye en librerías de íconos, así que se usa un ícono de mensaje.
export default function SlackButton({ href, name, compact = false }) {
  if (!href) return null;
  return (
    <a className={`profile-button${compact ? ' is-compact' : ''}`} href={href} title={`Abrir el perfil de ${name} en Slack`} aria-label={`Abrir el perfil de ${name} en Slack`}>
      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
        <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
      </svg>
      {!compact && <span>Slack</span>}
    </a>
  );
}
