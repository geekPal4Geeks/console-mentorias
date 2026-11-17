// Con "ver como mentor" activo, desactiva todos los botones y campos de la página (los links siguen andando).
export default function ReadOnlyIf({ on, children }) {
  if (!on) return children;
  return <fieldset disabled className="readonly-scope" aria-label="Vista de solo lectura">{children}</fieldset>;
}
