// Buscador de alumnos (por nombre o email). Lleva a /alumnos con el texto buscado.
export default function StudentSearch({ defaultValue = '' }) {
  return (
    <form className="card filters" method="get" action="/alumnos" role="search" aria-label="Buscar alumno">
      <label className="field field-grow">
        <span className="field-label">Buscar alumno</span>
        <input className="field-input" type="search" name="q" defaultValue={defaultValue} placeholder="Nombre o email (mínimo 3 letras)" minLength={3} required />
      </label>
      <button type="submit" className="btn-primary btn-inline">Buscar</button>
    </form>
  );
}
