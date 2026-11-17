import Link from 'next/link';
import { requireStudentAccess, studentAcademyIds } from '../../../src/web/studentAccess.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import StudentSearch from '../StudentSearch.js';
import { EducationalStatus, StudentAlerts } from '../StudentBits.js';

export const dynamic = 'force-dynamic';

export default async function StudentsPage({ searchParams }) {
  const query = await searchParams;
  await requireStudentAccess('/alumnos');
  const term = String(query?.q ?? '').trim();
  const results = term.length >= 3
    ? await createStudentRepositoryFromEnv().searchStudents(term, studentAcademyIds())
    : [];

  return (
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
        <h1 className="page-title">Buscar alumno.</h1>
        <p className="page-subtitle">Por nombre o email. Sirve para ver la ficha antes de una mentoría.</p>
      </header>

      <StudentSearch defaultValue={term} />

      {term.length > 0 && term.length < 3 && <div className="notice" role="alert">Escribe al menos 3 letras.</div>}

      {term.length >= 3 && (
        <section className="card" aria-labelledby="resultados" aria-live="polite">
          <h2 className="card-title" id="resultados">Resultados <span className="count-badge">{results.length}</span></h2>
          {results.length === 0 ? (
            <p className="text-muted">No encontramos a nadie con “{term}”. Prueba con el email o con una parte del apellido.</p>
          ) : (
            <>
              {results.length === 25 && <p className="card-subtitle">Mostramos los primeros 25. Escribe algo más para afinar.</p>}
              <ul className="history-list">
                {results.map((s) => (
                  <li key={s.id}>
                    <span className="history-what">
                      <Link className="link" href={`/alumnos/${s.id}`}>{s.name || s.email}</Link>
                      <span className="text-muted small"> · {s.cohort?.slug ?? 'sin cohorte'}</span>
                    </span>
                    <StudentAlerts student={s} />
                    <EducationalStatus status={s.educational_status} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
