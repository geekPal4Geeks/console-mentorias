import Link from 'next/link';
import { requireStaff } from '../../../src/web/staffAccess.js';
import { readNpsFilters, npsFiltersToQuery, loadNps, loadLowScores } from '../../../src/web/npsView.js';
import { paginate } from '../../../src/web/bookingFilters.js';
import { summarizeNps, monthlyNps, rankPeople, npsByCohort, npsAlerts, isAnswered, normalizeName, NPS_GOOD, NPS_ALERT, LOW_PARTICIPATION } from '../../../src/domain/nps.js';
import { pendingBySurvey, LOW_SCORE } from '../../../src/domain/npsContacts.js';
import { academyName } from '../../../src/domain/academies.js';
import SedeNav from '../../ui/SedeNav.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import NpsScore, { NpsChange } from '../../ui/NpsScore.js';

const REVIEW_DAYS = 30;
const OPEN_STATUSES = ['Active', 'Final Project'];

export const dynamic = 'force-dynamic';

const formatDay = (date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`));
const monthName = (month) => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short', year: 'numeric' }).format(new Date(`${month}-01T00:00:00Z`));
const percent = (value) => (value === null || value === undefined ? '—' : `${Math.round(Number(value))} %`);
const SHOWN = 15;

function PeopleTable({ id, title, subtitle, people, filters, sede }) {
  return (
    <details className="card collapsible" open>
      <summary className="collapsible-summary">
        <h2 className="card-title" id={id}>{title}</h2>
        <span className="count-badge">{people.length}</span>
      </summary>
      <p className="card-subtitle">{subtitle}</p>
      {people.length === 0 ? <p className="text-muted">Sin datos para estos filtros.</p> : (
        <div className="table-wrap table-scroll">
          <table className="table">
            <thead>
              <tr><th scope="col">Persona</th><th scope="col" className="num">Encuestas</th><th scope="col" className="num">Promedio</th><th scope="col" className="num">Última</th><th scope="col" className="num">Cambio</th></tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.key}>
                  <td>
                    <Link className="link" href={`/nps?${npsFiltersToQuery({ ...filters, person: p.key }, { sede })}`}>{p.name}</Link>
                    {!p.email && <div className="text-muted small" title="Sin email no se puede saber qué usuario es, y esa persona no ve este NPS en Mi NPS.">No encontrado en la base de mentores de Notion</div>}
                  </td>
                  <td className="num">{p.surveys}</td>
                  <td className="num"><NpsScore value={p.average} /></td>
                  <td className="num"><NpsScore value={p.last} /><div className="text-muted small">{formatDay(p.lastDate)}</div></td>
                  <td className="num"><NpsChange value={p.change} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

export default async function NpsPage({ searchParams }) {
  const params = await searchParams;
  const scope = await requireStaff(params?.sede);
  const filters = readNpsFilters(params);
  const { surveys, people, options, lastSyncedAt, directory } = await loadNps({ filters, academyIds: scope.selected });

  const stats = summarizeNps(surveys);
  const byId = new Map(surveys.map((s) => [s.id, s]));
  // Nombres y emails completados con la base de mentores de Notion; en los promedios, solo los activos (🔋).
  const resolved = people;
  // Clave de cada persona igual que la usa rankPeople (email o nombre).
  const keyOf = (r) => r.email || `n:${normalizeName(r.name)}`;
  const activeKeys = new Set(resolved.filter((r) => r.mentor?.status === '🔋').map(keyOf));
  const onlyActive = (list) => (directory ? list.filter((p) => activeKeys.has(p.key)) : list);
  const teachers = onlyActive(rankPeople(resolved, byId, 'teacher'));
  const tas = onlyActive(rankPeople(resolved, byId, 'ta'));
  const unknown = directory ? [...new Set(resolved.filter((r) => !r.mentor).map((r) => r.name))].sort((a, b) => a.localeCompare(b, 'es')) : [];
  const taScores = people.filter((p) => p.role === 'ta' && p.score !== null && byId.get(p.survey_id) && isAnswered(byId.get(p.survey_id))).map((p) => Number(p.score));
  const taAverage = taScores.length ? Math.round((taScores.reduce((sum, v) => sum + v, 0) / taScores.length) * 100) / 100 : null;
  const months = monthlyNps(surveys);
  // "Por cohorte" muestra solo las cohortes en curso o en proyecto final.
  const allCohorts = npsByCohort(surveys);
  const statuses = await createStudentRepositoryFromEnv().cohortStatuses(allCohorts.map((c) => c.cohortId));
  const cohorts = allCohorts.filter((c) => c.cohortId && OPEN_STATUSES.includes(statuses.get(Number(c.cohortId))));
  // "Para revisar" mira solo el último mes: lo anterior ya no es accionable. La comparación con la
  // encuesta anterior de la cohorte sigue usando todas las del periodo.
  const reviewSince = new Date(Date.now() - REVIEW_DAYS * 86400000).toISOString().slice(0, 10);
  const lowScores = await loadLowScores({ since: reviewSince, academyIds: scope.selected });
  const toContact = lowScores.filter((r) => !r.contact).length;
  const alerts = npsAlerts(surveys, { pending: pendingBySurvey(lowScores) }).filter(({ survey }) => String(survey.survey_date) >= reviewSince);
  const list = paginate(surveys, filters.page);
  const query = (extra = {}) => npsFiltersToQuery(filters, { sede: scope.value, ...extra });
  const teacherOf = new Map(people.filter((p) => p.role === 'teacher').map((p) => [p.survey_id, p.name]));
  const manySedes = scope.selected.length > 1;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
          <h1 className="page-title">NPS.</h1>
          <p className="page-subtitle">
            Encuestas de las cohortes, del {formatDay(filters.from)} al {formatDay(filters.to)}. Puntajes de 0 a 10: verde desde {NPS_GOOD}, rojo por debajo de {NPS_ALERT}.
          </p>
        </div>
        <div className="filters">
          <Link className="chip" href={`/nps/contactar${scope.value ? `?sede=${scope.value}` : ''}`}>Alumnos por contactar <span className="count-badge">{toContact}</span></Link>
          <a className="chip" href={`/nps/csv?${query()}`}>Descargar CSV</a>
        </div>
      </header>

      {!lastSyncedAt && (
        <div className="notice" role="alert">Todavía no hay encuestas copiadas. Aplica las migraciones 0019 y 0029 y corre <code>npm run sync:nps -- --full</code>.</div>
      )}

      {scope.allowed.length > 1 && (
        <section className="card filters" aria-label="Sede">
          <SedeNav scope={scope} path="/nps" params={Object.fromEntries(new URLSearchParams(npsFiltersToQuery(filters)))} />
        </section>
      )}

      <form className="card filters" method="get" aria-label="Filtros">
        {scope.value && <input type="hidden" name="sede" value={scope.value} />}
        <label className="field"><span className="field-label">Desde</span><input className="field-input" type="date" name="desde" defaultValue={filters.from} /></label>
        <label className="field"><span className="field-label">Hasta</span><input className="field-input" type="date" name="hasta" defaultValue={filters.to} /></label>
        <label className="field">
          <span className="field-label">Mentor o TA</span>
          <select className="field-input" name="mentor" defaultValue={filters.person}>
            <option value="">Todos</option>
            {options.persons.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Cohorte</span>
          <select className="field-input" name="cohorte" defaultValue={filters.cohortId ?? ''}>
            <option value="">Todas</option>
            {options.cohorts.map(([id, slug]) => <option key={id} value={id}>{slug}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Programa</span>
          <select className="field-input" name="programa" defaultValue={filters.program}>
            <option value="">Todos</option>
            {options.programs.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Program Manager</span>
          <select className="field-input" name="pm" defaultValue={filters.pm}>
            <option value="">Todos</option>
            {options.pms.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn-primary btn-inline">Filtrar</button>
        <Link className="link" href={`/nps${scope.value ? `?sede=${scope.value}` : ''}`}>Quitar filtros</Link>
      </form>

      <section className="kpis" aria-label="Promedios">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Total</div>
          <div className="kpi-value">{stats.total?.toLocaleString('es-ES') ?? '—'}</div>
          <div className="kpi-note">{stats.goodShare === null ? 'sin encuestas respondidas' : `${stats.goodShare} % de las encuestas llega a ${NPS_GOOD}`}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />Mentores</div>
          <div className="kpi-value">{stats.teacher?.toLocaleString('es-ES') ?? '—'}</div>
          <div className="kpi-note">TA: {taAverage?.toLocaleString('es-ES') ?? '—'}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />Cohorte</div>
          <div className="kpi-value">{stats.cohort?.toLocaleString('es-ES') ?? '—'}</div>
          <div className="kpi-note">academia: {stats.academy?.toLocaleString('es-ES') ?? '—'} · plataforma: {stats.platform?.toLocaleString('es-ES') ?? '—'}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot" />Participación</div>
          <div className="kpi-value">{percent(stats.participation)}</div>
          <div className="kpi-note">{stats.answered} encuestas respondidas · {stats.unanswered} sin respuestas</div>
        </article>
        <article className={`kpi${alerts.length ? ' kpi-danger' : ''}`}>
          <div className="kpi-label"><span className="dot dot-danger" />Para revisar</div>
          <div className="kpi-value">{alerts.length}</div>
          <div className="kpi-note">últimos {REVIEW_DAYS} días · <a className="link" href="#alertas">ver las alertas</a></div>
        </article>
      </section>

      <details className="card collapsible" aria-labelledby="evolucion" open>
        <summary className="collapsible-summary">
          <h2 className="card-title" id="evolucion">Evolución por mes</h2>
        </summary>
        <p className="card-subtitle">Promedio de las encuestas respondidas de cada mes.</p>
        {months.length === 0 ? <p className="text-muted">Sin encuestas en este periodo.</p> : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr><th scope="col">Mes</th><th scope="col" className="num">Encuestas</th><th scope="col">Total</th><th scope="col" className="num">Mentor</th><th scope="col" className="num">Cohorte</th><th scope="col" className="num">Academia</th><th scope="col" className="num">Plataforma</th><th scope="col" className="num">Participación</th><th scope="col" className="num">Llegan a {NPS_GOOD}</th></tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <td className="capitalize">{monthName(m.month)}</td>
                    <td className="num">{m.answered}</td>
                    <td><NpsScore value={m.total} /> {m.total !== null && <progress className="nps-bar" max="10" value={m.total} aria-hidden="true" />}</td>
                    <td className="num"><NpsScore value={m.teacher} /></td>
                    <td className="num"><NpsScore value={m.cohort} /></td>
                    <td className="num"><NpsScore value={m.academy} /></td>
                    <td className="num"><NpsScore value={m.platform} /></td>
                    <td className="num">{percent(m.participation)}</td>
                    <td className="num">{m.goodShare === null ? '—' : `${m.goodShare} %`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <details className="card collapsible" id="alertas" aria-labelledby="alertas-titulo" open>
        <summary className="collapsible-summary">
          <h2 className="card-title" id="alertas-titulo">Para revisar</h2>
          <span className="count-badge">{alerts.length}</span>
        </summary>
        <p className="card-subtitle">Encuestas de los últimos {REVIEW_DAYS} días con puntaje por debajo de {NPS_ALERT}, caída de 1 punto o más respecto a la encuesta anterior de la cohorte, participación menor a {LOW_PARTICIPATION} % o sin respuestas. Si el puntaje es bajo, también cuántos alumnos con {LOW_SCORE} o menos faltan contactar.</p>
        {alerts.length === 0 ? <p className="text-muted">Nada para revisar en los últimos {REVIEW_DAYS} días.</p> : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead><tr><th scope="col">Fecha</th><th scope="col">Cohorte</th><th scope="col">Mentor</th><th scope="col" className="num">Total</th><th scope="col">Motivos</th></tr></thead>
              <tbody>
                {alerts.slice(0, SHOWN).map(({ survey, reasons }) => (
                  <tr key={survey.id}>
                    <td>{formatDay(survey.survey_date)}</td>
                    <td><Link className="link" href={`/nps/${survey.id}`}>{survey.cohort_slug ?? `Encuesta ${survey.nps_id ?? ''}`}</Link></td>
                    <td>{teacherOf.get(survey.id) ?? '—'}</td>
                    <td className="num">{isAnswered(survey) ? <NpsScore value={survey.total_score} /> : '—'}</td>
                    <td><ul className="alert-reasons small">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {alerts.length > SHOWN && <p className="text-muted small">Se muestran las {SHOWN} más recientes de {alerts.length}. Acota las fechas o usa los filtros para ver el resto.</p>}
      </details>

      {unknown.length > 0 && (
        <div className="notice" role="note">
          Estas personas aparecen en las encuestas pero no se encontraron en la base de mentores de Notion (por nombre o email), así que no se incluyen en los promedios:{' '}
          {unknown.join(', ')}. Suele pasar cuando la encuesta trae solo el nombre de pila y hay más de un mentor con ese nombre, o cuando el nombre está escrito distinto.
        </div>
      )}
      <PeopleTable id="mentores" title="Mentores" subtitle="Mentores activos (🔋 en Notion): promedio del puntaje como mentor, del más bajo al más alto. Haz clic en un nombre para ver solo sus encuestas." people={teachers} filters={filters} sede={scope.value} />
      <PeopleTable id="tas" title="TA" subtitle="TA activos (🔋 en Notion): promedio del puntaje como TA, del más bajo al más alto." people={tas} filters={filters} sede={scope.value} />

      <details className="card collapsible" aria-labelledby="cohortes" open>
        <summary className="collapsible-summary">
          <h2 className="card-title" id="cohortes">Por cohorte</h2>
          <span className="count-badge">{cohorts.length}</span>
        </summary>
        <p className="card-subtitle">Cohortes en curso o en proyecto final: su última encuesta y cuánto cambió respecto a la anterior. Primero las más bajas.</p>
        {cohorts.length === 0 ? <p className="text-muted">Ninguna cohorte en curso o en proyecto final tiene encuestas en estas fechas.</p> : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead><tr><th scope="col">Cohorte</th><th scope="col">Programa</th><th scope="col" className="num">Encuestas</th><th scope="col" className="num">Promedio</th><th scope="col" className="num">Última</th><th scope="col" className="num">Cambio</th></tr></thead>
              <tbody>
                {cohorts.map((c) => (
                  <tr key={c.key}>
                    <td>{c.cohortId ? <Link className="link" href={`/nps?${npsFiltersToQuery({ ...filters, cohortId: c.cohortId }, { sede: scope.value })}`}>{c.slug}</Link> : c.slug}</td>
                    <td>{c.program ?? '—'}</td>
                    <td className="num">{c.surveys}</td>
                    <td className="num"><NpsScore value={c.average} /></td>
                    <td className="num"><NpsScore value={c.last} /><div className="text-muted small">{formatDay(c.lastDate)}</div></td>
                    <td className="num"><NpsChange value={c.change} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <details className="card collapsible" id="listado" aria-labelledby="listado-titulo" open>
        <summary className="collapsible-summary">
          <h2 className="card-title" id="listado-titulo">Encuestas</h2>
          <span className="count-badge">{list.total}</span>
        </summary>
        {list.total === 0 ? <p className="text-muted">Sin encuestas para estos filtros.</p> : (
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th><th scope="col">Cohorte</th>{manySedes && <th scope="col">Sede</th>}<th scope="col">Mentor</th>
                  <th scope="col" className="num">Mentor</th><th scope="col" className="num">Cohorte</th><th scope="col" className="num">Academia</th><th scope="col" className="num">Plataforma</th><th scope="col" className="num">Total</th>
                  <th scope="col" className="num">Participación</th><th scope="col"><span className="visually-hidden">Detalle</span></th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((s) => (
                  <tr key={s.id}>
                    <td>{formatDay(s.survey_date)}</td>
                    <td>{s.cohort_slug ?? '—'}</td>
                    {manySedes && <td>{s.academy_id ? academyName(s.academy_id) : '—'}</td>}
                    <td>{teacherOf.get(s.id) ?? '—'}</td>
                    {isAnswered(s) ? (
                      <>
                        <td className="num"><NpsScore value={s.teacher_score} /></td>
                        <td className="num"><NpsScore value={s.cohort_score} /></td>
                        <td className="num"><NpsScore value={s.academy_score} /></td>
                        <td className="num"><NpsScore value={s.platform_score} /></td>
                        <td className="num"><NpsScore value={s.total_score} /></td>
                      </>
                    ) : <td className="text-muted" colSpan={5}>Sin respuestas</td>}
                    <td className="num">{percent(s.participation)}</td>
                    <td className="num"><Link className="link" href={`/nps/${s.id}`}>Ver</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.pages > 1 && (
          <nav className="pagination" aria-label="Páginas">
            {list.page > 1 ? <Link className="chip" href={`/nps?${query({ pagina: list.page - 1 })}#listado`}>← Anterior</Link> : <span className="chip" aria-disabled="true">← Anterior</span>}
            <span className="text-muted">Página {list.page} de {list.pages}</span>
            {list.page < list.pages ? <Link className="chip" href={`/nps?${query({ pagina: list.page + 1 })}#listado`}>Siguiente →</Link> : <span className="chip" aria-disabled="true">Siguiente →</span>}
          </nav>
        )}
      </details>
    </>
  );
}
