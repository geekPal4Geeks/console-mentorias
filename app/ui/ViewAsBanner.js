import { stopViewAs } from '../(panel)/mentores/viewAsActions.js';

// Aviso fijo arriba mientras el staff ve la plataforma como un mentor.
export default function ViewAsBanner({ name }) {
  return (
    <div className="view-as-banner" role="status">
      <span>
        Estás viendo la plataforma como <strong>{name}</strong>. Es solo lectura: no se puede guardar ni cambiar nada.
      </span>
      <form action={stopViewAs}>
        <button type="submit" className="btn-secondary btn-inline">Volver a mi vista</button>
      </form>
    </div>
  );
}
