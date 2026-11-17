import Link from 'next/link';
import { academyName } from '../../../src/domain/academies.js';
import { requireStudentAccess, studentAcademyIds } from '../../../src/web/studentAccess.js';
import { apiUrl } from '../../../src/web/currentUser.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import { fetchMyCohorts, teachingCohorts } from '../../../src/integrations/fourGeeks/admissions.js';
import { cohortSummary, cohortStatusLabel, groupByCohort } from '../../../src/domain/studentView.js';
import { tooManyToReview } from '../../../src/domain/studentRisk.js';
import { createShortCache } from '../../../src/web/shortCache.js';
import { viewAsTarget } from '../../../src/web/viewAs.js';

// En qué cohortes enseña cada uno cambia muy poco y 4Geeks tarda en responderlo: se recuerda 5 minutos.
const rememberMyCohorts = createShortCache({ ttlMs: 5 * 60 * 1000 });

export const dynamic = 'force-dynamic';

// Cohortes donde enseña el usuario según 4Geeks. Si 4Geeks no responde, se avisa en vez de romper la página.
async function loadMyCohorts(repo, token, academyIds) {
  try {
    const all = await rememberMyCohorts(token, () => fetchMyCohorts({ apiUrl: apiUrl(), token }));
    const mine = teachingCohorts(all, academyIds);
    return { cohorts: await repo.listCohortsByBcIds(mine.map((c) => c.cohortId)), failed: false };
  } catch (error) {
    console.error('[cohortes] no se pudieron leer las cohortes del usuario en 4Geeks:', error.message);
    return { cohorts: [], failed: true };
  }
}

function CohortCards({ cohorts, studentsByCohort }) {
  return (
    <ul className="cohort-grid">
      {cohorts.map((cohort) => {
        const summary = cohortSummary(studentsByCohort[cohort.id] ?? []);
        return (
          <li key={cohort.id}>
            <Link className="card cohort-card" href={`/cohortes/${cohort.id}`}>
              <span className="cohort-card-top">
                <span className="cohort-card-slug">{cohort.slug}</span>
                <span className="status-badge status-neutral">{cohortStatusLabel(cohort.status)}</span>
              </span>
              <span className="text-muted small">
                {[cohort.program, cohort.cohort_type].filter(Boolean).join(' · ') || 'Sin datos del programa'}
              </span>
              {(cohort.current_module_name || Number.isInteger(cohort.current_module)) && (
                <span className="small"><span className="text-muted">Módulo actual:</span> {cohort.current_module_name || `Módulo ${cohort.current_module}`}</span>
              )}
              {cohort.current_project && <span className="small"><span className="text-muted">Proyecto actual:</span> {cohort.current_project}</span>}
              <span className="cohort-card-stats">
                <span><strong>{summary.active}</strong> cursando</span>
                <span className={summary.withAlerts ? 'text-danger' : 'text-muted'}><strong>{summary.withAlerts}</strong> con alertas</span>
                {Number.isInteger(cohort.projects_to_review) && (
                  <span className={tooManyToReview(cohort.projects_to_review) ? 'text-danger' : 'text-muted'}>
                    <strong>{cohort.projects_to_review}</strong> por corregir
                  </span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default async function CohortsPage({ searchParams }) {
  const query = await searchParams;
  const access = await requireStudentAccess('/cohortes');
  const academyIds = studentAcademyIds();
  const repo = createStudentRepositoryFromEnv();
  // "Ver como mentor": solo las cohortes donde esa persona es mentor o TA (según Notion), como las vería ella.
  const viewAs = access.isStaff ? await viewAsTarget() : null;
  const { token } = access;
  const isStaff = access.isStaff && !viewAs;

  const [mine, open] = await Promise.all([
    viewAs
      ? repo.listOpenCohortsForMentorEmail(viewAs.email, academyIds).then((cohorts) => ({ cohorts, failed: false }))
      : loadMyCohorts(repo, token, academyIds),
    isStaff ? repo.listOpenCohorts(academyIds) : [],
  ]);
  // Filtro de sede propio de esta página: por defecto, todas (no usa la sede recordada del panel).
  const sede = academyIds.includes(Number(query?.sede)) ? Number(query.sede) : null;
  const inSede = (c) => !sede || Number(c.academy_id) === sede;
  mine.cohorts = mine.cohorts.filter(inSede);
  const myIds = new Set(mine.cohorts.map((c) => c.id));
  const others = open.filter((c) => !myIds.has(c.id) && inSede(c));
  const students = await repo.listStudentSummariesForCohorts([...mine.cohorts, ...others].map((c) => c.id));
  const studentsByCohort = groupByCohort(students);

  return (
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
        <h1 className="page-title">{isStaff ? 'Cohortes.' : 'Mis cohortes.'}</h1>
        <p className="page-subtitle">
          {isStaff ? 'Las cohortes en curso, con sus alumnos.' : 'Las cohortes en curso donde enseñas, con sus alumnos.'}
        </p>
      </header>

      {academyIds.length > 1 && (
        <section className="card filter-bar" aria-label="Sede">
          <div className="filter-group">
            <span className="filter-label">Sede</span>
            <nav className="segmented" aria-label="Sede">
              <Link href="/cohortes" aria-current={!sede ? 'true' : undefined}>Todas las sedes</Link>
              {academyIds.map((id) => (
                <Link key={id} href={`/cohortes?sede=${id}`} aria-current={sede === id ? 'true' : undefined}>{academyName(id)}</Link>
              ))}
            </nav>
          </div>
        </section>
      )}

      {mine.failed && (
        <div className="notice" role="alert">No pudimos leer tus cohortes en 4Geeks. Prueba de nuevo en unos minutos; mientras tanto puedes buscar al alumno con el buscador de arriba.</div>
      )}

      {(!isStaff || mine.cohorts.length > 0) && (
        <section className="stack" aria-labelledby="mias">
          <h2 className="section-title" id="mias">Donde enseño <span className="count-badge">{mine.cohorts.length}</span></h2>
          {mine.cohorts.length === 0 ? (
            <div className="card text-muted">
              {mine.failed ? 'Sin datos por ahora.' : 'No tienes cohortes en curso asignadas en 4Geeks. Si crees que falta alguna, avísale a tu Program Manager.'}
            </div>
          ) : (
            <CohortCards cohorts={mine.cohorts} studentsByCohort={studentsByCohort} />
          )}
        </section>
      )}

      {isStaff && (
        <section className="stack" aria-labelledby="todas">
          <h2 className="section-title" id="todas">{mine.cohorts.length > 0 ? 'El resto en curso' : 'En curso'} <span className="count-badge">{others.length}</span></h2>
          {others.length === 0
            ? <div className="card text-muted">No hay otras cohortes en curso.</div>
            : <CohortCards cohorts={others} studentsByCohort={studentsByCohort} />}
        </section>
      )}
    </>
  );
}
