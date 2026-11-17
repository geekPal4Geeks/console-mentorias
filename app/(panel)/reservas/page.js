import Link from 'next/link';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { STATUS_LABELS, summarizeBookings, absencesByStudent, ratesByMentor, weeklyTrend, rate } from '../../../src/domain/bookingReport.js';
import { readBookingFilters, filtersToQuery, paginate } from '../../../src/web/bookingFilters.js';
import { formatDateTime, displayTimezone } from '../../../src/web/currentUser.js';
import { requireStaff } from '../../../src/web/staffAccess.js';
import SedeNav from '../../ui/SedeNav.js';

export const dynamic = 'force-dynamic';

function weekLabel(week) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${week}T00:00:00Z`));
}

/** Porcentaje con barra. La barra es un <progress>: el número siempre va escrito al lado. */
function RateCell({ value, tone }) {
  return (
    <span className="rate">
      <progress className={`rate-bar rate-${tone}`} max="100" value={value} aria-hidden="true" />
      <span>{value}%</span>
    </span>
  );
}

export default async function StaffBookingsPage({ searchParams }) {
  const params = await searchParams;
  const scope = await requireStaff(params?.sede);
  const inScope = (b) => scope.selected.includes(Number(b.mentor?.academy_id));
  const now = new Date();
  const tz = displayTimezone();
  const filters = readBookingFilters(params, now, tz);
  const repo = createBookingRepositoryFromEnv();

  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [allBookings, allMentors, allLast30] = await Promise.all([
    repo.listBookingsForStaff(filters),
    repo.listMentorsWithBookings(),
    repo.listBookingsForStaff({ fromIso: thirtyDaysAgo, toIso: now.toISOString() }),
  ]);
  // Solo lo de las sedes que el usuario puede ver y eligió.
  const bookings = allBookings.filter(inScope);
  const last30 = allLast30.filter(inScope);
  const mentors = allMentors.filter((m) => scope.selected.includes(Number(m.academy_id)));
  const totals = summarizeBookings(bookings);
  const due = totals.completed + bookings.filter((b) => b.status.includes('no_show')).length;
  const absentees = absencesByStudent(last30, now, 30);
  const byMentor = ratesByMentor(bookings);
  const weeks = weeklyTrend(bookings, tz);
  const list = paginate(bookings, filters.page);
  const pageHref = (page) => `/reservas?${filtersToQuery(filters, { page, sede: scope.value })}#listado`;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">02</span>Mentorías</div>
          <h1 className="page-title">Reservas.</h1>
          <p className="page-subtitle">Todas las reservas con su resultado. Fechas y horas de España.</p>
        </div>
        <div className="header-actions">
          <a className="btn-primary btn-inline" href={`/reservas/excel?${filtersToQuery(filters, { sede: scope.value })}`} download>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
            Descargar Excel
          </a>
          <a className="btn-secondary btn-inline" href={`/reservas/csv?${filtersToQuery(filters, { sede: scope.value })}`} download title="Para importar en otro sistema">CSV</a>
        </div>
      </header>

      {scope.allowed.length > 1 && (
        <section className="card filters" aria-label="Sede">
          <SedeNav scope={scope} path="/reservas" params={Object.fromEntries(new URLSearchParams(filtersToQuery(filters)))} />
        </section>
      )}

      <form className="card filters" method="get" aria-label="Filtros">
        {scope.value && <input type="hidden" name="sede" value={scope.value} />}
        <label className="field">
          <span className="field-label">Desde</span>
          <input className="field-input" type="date" name="desde" defaultValue={filters.from} />
        </label>
        <label className="field">
          <span className="field-label">Hasta</span>
          <input className="field-input" type="date" name="hasta" defaultValue={filters.to} />
        </label>
        <label className="field">
          <span className="field-label">Mentor</span>
          <select className="field-input" name="mentor" defaultValue={filters.mentorId ?? ''}>
            <option value="">Todos</option>
            {mentors.map((m) => <option key={m.id} value={m.id}>{m.name || m.slug}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Estado</span>
          <select className="field-input" name="estado" defaultValue={filters.status}>
            <option value="">Todos</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Alumno</span>
          <input className="field-input" type="search" name="alumno" defaultValue={filters.student} placeholder="Nombre o email" />
        </label>
        <button type="submit" className="btn-primary btn-inline">Filtrar</button>
      </form>

      <section className="kpis" aria-label="Indicadores">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Reservas</div>
          <div className="kpi-value">{totals.total}</div>
          <div className="kpi-note">{totals.open} todavía abiertas</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />Realizadas</div>
          <div className="kpi-value">{totals.completed}</div>
          <div className="kpi-note">{rate(totals.completed, due)}% de las que debían hacerse</div>
        </article>
        <article className="kpi kpi-danger">
          <div className="kpi-label"><span className="dot dot-danger" />Ausencias de alumnos</div>
          <div className="kpi-value">{totals.studentNoShow}</div>
          <div className="kpi-note">{rate(totals.studentNoShow, due)}% · incluye cuando no fue nadie</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />Ausencias de mentores</div>
          <div className="kpi-value">{totals.mentorNoShow}</div>
          <div className="kpi-note">{rate(totals.mentorNoShow, due)}% · incluye cuando no fue nadie</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot" />Canceladas tarde</div>
          <div className="kpi-value">{totals.lateCancel}</div>
          <div className="kpi-note">por el alumno</div>
        </article>
      </section>

      <section className="card" aria-labelledby="tendencia">
        <h2 className="card-title" id="tendencia">Ausencias por semana</h2>
        <p className="card-subtitle">Porcentaje sobre las mentorías que debían hacerse esa semana (realizadas más ausencias). Las canceladas y las abiertas no cuentan.</p>
        {weeks.length === 0 ? (
          <p className="text-muted">Todavía no hay mentorías cerradas en este periodo.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Semana del</th><th scope="col" className="num">Debían hacerse</th><th scope="col" className="num">Realizadas</th><th scope="col">Ausencia de alumnos</th><th scope="col">Ausencia de mentores</th><th scope="col" className="num">Canceladas tarde</th></tr></thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week}>
                    <td>{weekLabel(w.week)}</td>
                    <td className="num">{w.due}</td>
                    <td className="num">{w.completed}</td>
                    <td><RateCell value={w.studentNoShowRate} tone="danger" /> <span className="text-muted small">({w.studentNoShow})</span></td>
                    <td><RateCell value={w.mentorNoShowRate} tone="warning" /> <span className="text-muted small">({w.mentorNoShow})</span></td>
                    <td className="num">{w.lateCancel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="por-mentor">
        <h2 className="card-title" id="por-mentor">Ausencias por mentor</h2>
        <p className="card-subtitle">Con los filtros de arriba. Ordenado por mayor porcentaje de ausencias del mentor.</p>
        {byMentor.length === 0 ? (
          <p className="text-muted">Todavía no hay mentorías cerradas en este periodo.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Mentor</th><th scope="col" className="num">Debían hacerse</th><th scope="col" className="num">Realizadas</th><th scope="col">Ausencia del mentor</th><th scope="col">Ausencia de alumnos</th><th scope="col" className="num">Canceladas tarde</th></tr></thead>
              <tbody>
                {byMentor.map((m) => (
                  <tr key={m.mentorId}>
                    <td><Link className="link" href={`/reservas?${filtersToQuery({ ...filters, mentorId: m.mentorId })}`}>{m.name}</Link></td>
                    <td className="num">{m.due}</td>
                    <td className="num">{m.completed}</td>
                    <td><RateCell value={m.mentorNoShowRate} tone="warning" /> <span className="text-muted small">({m.mentorNoShow})</span></td>
                    <td><RateCell value={m.studentNoShowRate} tone="danger" /> <span className="text-muted small">({m.studentNoShow})</span></td>
                    <td className="num">{m.lateCancel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="ausencias">
        <h2 className="card-title" id="ausencias">Alumnos con ausencias · últimos 30 días</h2>
        <p className="card-subtitle">Para hacer seguimiento. No depende de los filtros de arriba.</p>
        {absentees.length === 0 ? (
          <p className="text-muted">Ningún alumno con ausencias ni cancelaciones tarde.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Alumno</th><th scope="col" className="num">Ausencias</th><th scope="col" className="num">Canceladas tarde</th><th scope="col" className="num">Realizadas</th></tr></thead>
              <tbody>
                {absentees.map((s) => (
                  <tr key={s.menteeId}>
                    <td>
                      <Link className="link" href={`/reservas?${filtersToQuery({ ...filters, student: s.email })}#listado`}>{s.name}</Link>
                      <div className="text-muted small">{s.email}</div>
                    </td>
                    <td className={`num ${s.noShows > 0 ? 'text-danger' : ''}`}>{s.noShows}</td>
                    <td className="num">{s.lateCancels}</td>
                    <td className="num text-muted">{s.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" id="listado" aria-labelledby="listado-titulo">
        <h2 className="card-title" id="listado-titulo">Listado</h2>
        <p className="card-subtitle">
          {list.total === 0 ? 'Sin resultados.' : `${list.total} ${list.total === 1 ? 'reserva' : 'reservas'} · página ${list.page} de ${list.pages}. Entra a una para ver su historial o corregir el estado.`}
        </p>
        {list.total === 0 ? (
          <p className="text-muted">No hay reservas con estos filtros.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Cuándo</th><th scope="col">Alumno</th><th scope="col">Mentor</th><th scope="col">Tipo</th><th scope="col">Estado</th><th scope="col"><span className="visually-hidden">Detalle</span></th></tr></thead>
              <tbody>
                {list.rows.map((b) => (
                  <tr key={b.id}>
                    <td>{formatDateTime(b.starts_at, tz)}</td>
                    <td>{b.mentee_name || b.mentee_email}<div className="text-muted small">{b.mentee_email}</div></td>
                    <td>{b.mentor?.name || b.mentor?.slug}</td>
                    <td>{b.booking_type?.name}</td>
                    <td className={b.status.includes('no_show') ? 'text-danger' : ''}>{STATUS_LABELS[b.status] ?? b.status}</td>
                    <td className="num"><Link className="link" href={`/reservas/${b.id}`} prefetch={false}>Ver</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.pages > 1 && (
          <nav className="pagination" aria-label="Páginas del listado">
            {list.page > 1 ? <Link className="chip" href={pageHref(list.page - 1)}>← Anterior</Link> : <span className="chip chip-muted" aria-disabled="true">← Anterior</span>}
            <span className="text-muted">Página {list.page} de {list.pages}</span>
            {list.page < list.pages ? <Link className="chip" href={pageHref(list.page + 1)}>Siguiente →</Link> : <span className="chip chip-muted" aria-disabled="true">Siguiente →</span>}
          </nav>
        )}
      </section>
    </>
  );
}
