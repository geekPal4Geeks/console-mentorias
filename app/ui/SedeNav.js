import SedeLink from './SedeLink.js';
import { academyName } from '../../src/domain/academies.js';

/**
 * Selector de sede para el staff con rol en más de una. `params`: los demás parámetros de la URL, que se conservan.
 * Con una sola sede no muestra nada. La elección se recuerda para las demás páginas.
 */
export default function SedeNav({ scope, path, params = {} }) {
  if (scope.allowed.length < 2) return null;
  const href = (sede) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, sede })) if (value) query.set(key, value);
    return `${path}${query.size ? `?${query}` : ''}`;
  };
  return (
    <nav className="segmented" aria-label="Sede">
      <SedeLink sede="" href={href('')} current={scope.value === ''}>Todas las sedes</SedeLink>
      {scope.allowed.map((id) => (
        <SedeLink key={id} sede={String(id)} href={href(String(id))} current={scope.value === String(id)}>{academyName(id)}</SedeLink>
      ))}
    </nav>
  );
}
