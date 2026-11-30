import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudentAccess, studentAcademyIds } from '../../../../src/web/studentAccess.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';
import { cohortSummary, sortStudents, cohortStatusLabel, parseCohortMentors, notableStatus, educationalStatusLabel, readableSchedule, shortRole, cohortProgress, recentMentorshipsByStudent } from '../../../../src/domain/studentView.js';
import { slackTeamId, slackProfileUrl, slackIdForEmail } from '../../../../src/integrations/slackLinks.js';
import SlackButton from '../../../ui/SlackButton.js';
import { EducationalStatus, StudentAlerts } from '../../StudentBits.js';
import { statusTone, hasDebtSplit } from '../../../../src/domain/studentView.js';
import { addAbsence } from '../../alumnos/actions.js';
import SubmitButton from '../../../ui/SubmitButton.js';
import ReadOnlyIf from '../../../ui/ReadOnlyIf.js';
import { viewAsTarget } from '../../../../src/web/viewAs.js';
import { absencesOf } from '../../../../src/domain/attendance.js';
import { riskAlerts, riskLevel, tooManyToReview } from '../../../../src/domain/studentRisk.js';
import { formatDateTime } from '../../../../src/web/currentUser.js';
import { viewerTimezone } from '../../../../src/web/timezone.js';

export const dynamic = 'force-dynamic';

const RISK_CLASS = { warn: 'status-warn', caution: 'status-caution', danger: 'status-bad' };

const formatDate = (value) => (value
  ? new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00Z`))
  : '—');

export default async function CohortPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  await requireStudentAccess(`/cohortes/${id}`);
  const repo = createStudentRepositoryFromEnv();
  const cohort = await repo.getCohort(Number(id));
  if (!cohort || !studentAcademyIds().includes(Number(cohort.academy_id))) notFound();

  const students = sortStudents(await repo.listStudentsForCohorts([cohort.id]));
  const summary = cohortSummary(students);
  const studying = students.filter((s) => statusTone(s.educational_status) === 'ok');
  const gone = students.filter((s) => statusTone(s.educational_status) !== 'ok');
  const isPrework = cohort.status === 'Prework';
  const now = new Date();
  const recent = recentMentorshipsByStudent(
    studying,
    await repo.listBookingsForStudentsBetween(studying, new Date(now.getTime() - 30 * 86400000).toISOString(), now.toISOString()),
  );
  // Alertas automáticas por alumno; los más comprometidos van arriba (el orden anterior se mantiene entre iguales).
  const risks = new Map(studying.map((s) => [s.id, riskAlerts(s, { missedMentorships: recent.get(s.id)?.absent ?? 0 })]));
  studying.sort((a, b) => riskLevel(risks.get(b.id)) - riskLevel(risks.get(a.id)));
  const schedule = readableSchedule(cohort.schedule, cohort.time_zone);
  const today = new Date().toISOString().slice(0, 10);
  const progress = cohortProgress(cohort.content_start, cohort.course_end, today);

  // Mentores con su link de Slack (el id se busca por email con el bot).
  const team = await slackTeamId();
  const mentors = await Promise.all(parseCohortMentors(cohort.mentors_text).map(async (m) => ({
    ...m,
    slackUrl: slackProfileUrl(team, await slackIdForEmail(m.email)),
  })));
  // Proyectos entregados que esperan corrección: lo calcula el proceso programado desde 4Geeks. null = todavía sin calcular.
  const toReview = cohort.projects_to_review ?? null;
  const tz = await viewerTimezone();
  const touched = query?.ok === 'faltas' ? students.find((s) => String(s.id) === String(query.alumno)) : null;

  const viewingAs = Boolean(await viewAsTarget());
  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow"><Link className="link" href="/cohortes">← Cohortes</Link></div>
        <h1 className="page-title">{cohort.slug}</h1>
        <p className="page-subtitle">
          {[cohort.program, cohort.cohort_type, cohortStatusLabel(cohort.status)].filter(Boolean).join(' · ')}
        </p>
      </header>

      {touched && <div className="notice notice-success" role="status">Inasistencia registrada para {touched.name || touched.email}: ahora tiene {touched.absences}.</div>}
      {query?.error === 'prework' && <div className="notice" role="alert">Sumar inasistencias desde aquí solo está disponible mientras la cohorte está en prework.</div>}
      {query?.error === 'notion' && <div className="notice" role="alert">No se guardó: Notion no aceptó el cambio. Prueba de nuevo en un minuto.</div>}

      <section className="kpis" aria-label="Resumen de la cohorte">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Cursando</div>
          <div className="kpi-value">{summary.active}</div>
          <div className="kpi-note">de {summary.total} en la cohorte</div>
        </article>
        <article className={`kpi${summary.withAlerts ? ' kpi-danger' : ''}`}>
          <div className="kpi-label"><span className="dot dot-danger" />Con alertas</div>
          <div className="kpi-value">{summary.withAlerts}</div>
          <div className="kpi-note">pago atrasado o alerta cargada</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />{summary.debt ? 'Obligatorios sin entregar' : 'Proyectos sin entregar'}</div>
          <div className="kpi-value">{summary.debt ? summary.debt.mandatory : summary.undelivered}</div>
          <div className="kpi-note">{summary.debt ? `y ${summary.debt.optional} opcionales · entre los que cursan` : 'entre los que cursan'}</div>
        </article>
        <article className={`kpi${tooManyToReview(toReview) ? ' kpi-danger' : ''}`}>
          <div className="kpi-label"><span className={`dot ${tooManyToReview(toReview) ? 'dot-danger' : 'dot-primary'}`} />Proyectos por corregir</div>
          <div className="kpi-value">{toReview ?? '—'}</div>
          <div className="kpi-note">
            {toReview === null ? 'todavía sin calcular' : `entregados, esperando revisión · al ${formatDateTime(cohort.projects_to_review_at, tz)}`}
          </div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot" />Inasistencias</div>
          <div className="kpi-value">{summary.absences}</div>
          <div className="kpi-note">entre los que cursan</div>
        </article>
      </section>

      <div className="cohort-info">
        <section className="card" aria-labelledby="cuando">
          <h2 className="card-title" id="cuando">Cuándo</h2>
          <dl className="info-list">
            <div>
              <dt>Horario</dt>
              <dd>
                {schedule ? (
                  <>
                    {schedule.days}{schedule.hours && <> · {schedule.hours}</>}
                    {schedule.zone && schedule.hours && <span className="text-muted small"> ({schedule.zone})</span>}
                  </>
                ) : '—'}
              </dd>
            </div>
            <div>
              <dt>Avance</dt>
              <dd>
                {!progress ? '—' : progress.state === 'upcoming' ? (
                  <>Empieza en {progress.daysToStart} {progress.daysToStart === 1 ? 'día' : 'días'}</>
                ) : progress.state === 'finished' ? 'Terminó' : (
                  <>Semana {progress.week} de {progress.totalWeeks}</>
                )}
                {progress && (
                  <progress className="cohort-progress" max="100" value={progress.percent} aria-label={`Avance del curso: ${progress.percent}%`} />
                )}
                <span className="text-muted small">{formatDate(cohort.content_start)} – {formatDate(cohort.course_end)}</span>
              </dd>
            </div>
            {(cohort.current_module_name || Number.isInteger(cohort.current_module)) && (
              <div>
                <dt>Módulo actual</dt>
                <dd>{cohort.current_module_name || `Módulo ${cohort.current_module}`}</dd>
              </div>
            )}
            <div>
              <dt>Proyecto actual</dt>
              <dd>{cohort.current_project || '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="card" aria-labelledby="equipo">
          <h2 className="card-title" id="equipo">Equipo</h2>
          <ul className="people-list">
            <li>
              <span className="people-name">{cohort.program_manager || 'Sin asignar'}</span>
              <span className="text-muted small">Program Manager</span>
            </li>
            {mentors.map((m) => (
              <li key={m.email ?? m.name}>
                <span className="people-name">{m.name}</span>
                <SlackButton href={m.slackUrl} name={m.name} compact />
                {shortRole(m.role) && <span className="text-muted small">{shortRole(m.role)}</span>}
              </li>
            ))}
            {mentors.length === 0 && <li className="text-muted">Sin mentores cargados en Notion.</li>}
          </ul>
        </section>
      </div>

      <section className="card" aria-labelledby="alumnos">
        <h2 className="card-title" id="alumnos">Alumnos cursando <span className="count-badge">{studying.length}</span></h2>
        <p className="card-subtitle">Primero los que tienen alguna alerta. Inasistencias (máximo 15): amarillo desde 5, naranja desde 10, rojo desde 13. Proyectos sin entregar: amarillo desde 10, naranja desde 20, rojo con más de 30.{isPrework && ' Para corregir un número de inasistencias, entra a la ficha.'}</p>
        {studying.length === 0 ? (
          <p className="text-muted">Esta cohorte todavía no tiene alumnos cursando.</p>
        ) : (
          <div className="table-wrap table-scroll">
            <table className="table students-table">
              <thead>
                <tr>
                  <th scope="col">Alumno</th>
                  <th scope="col" className="col-alerts">Alertas</th>
                  <th scope="col" className="col-tight num">Inasistencias</th>
                  {summary.debt ? (
                    <>
                      <th scope="col" className="col-tight num" title="Proyectos obligatorios sin entregar, según 4Geeks">Obligatorios sin entregar</th>
                      <th scope="col" className="col-tight num" title="Proyectos opcionales sin entregar, según 4Geeks">Opcionales</th>
                    </>
                  ) : <th scope="col" className="col-tight num">Sin entregar</th>}
                  <th scope="col" className="col-tight num" title="Mentorías realizadas en los últimos 30 días">Mentorías 30 días</th>
                  <th scope="col" className="col-tight col-slack">Slack</th>
                  {isPrework && <th scope="col" className="col-tight num"><span className="visually-hidden">Sumar inasistencia</span></th>}
                </tr>
              </thead>
              <tbody>
                {studying.map((s) => {
                  const name = s.name || s.email || 'Sin nombre';
                  const extra = notableStatus(s.educational_status);
                  return (
                    <tr key={s.id} id={`alumno-${s.id}`}>
                      <td>
                        <Link className="link" href={`/alumnos/${s.id}`}>{name}</Link>
                        {(extra || s.late_payment || (s.alerts ?? []).length > 0) && (
                          <div className="student-tags">
                            {extra && <EducationalStatus status={extra} />}
                            <StudentAlerts student={s} />
                          </div>
                        )}
                      </td>
                      <td className="col-alerts">
                        {risks.get(s.id).length === 0 ? <span className="text-muted">—</span> : (
                          <span className="alert-chips">
                            {risks.get(s.id).map((alert) => (
                              <span key={alert.key} className={`status-badge ${RISK_CLASS[alert.level]}`}>{alert.label}</span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="num">{absencesOf(s) ?? '—'}</td>
                      {summary.debt ? (
                        <>
                          <td className="num">{hasDebtSplit(s) ? s.projects_pending_mandatory : '—'}</td>
                          <td className="num">{hasDebtSplit(s) ? s.projects_pending_optional : '—'}</td>
                        </>
                      ) : <td className="num">{s.projects_undelivered ?? '—'}</td>}
                      <td className="num">
                        {recent.get(s.id)?.held ?? 0}
                        {recent.get(s.id)?.absent > 0 && (
                          <span className="text-danger small" title="Mentorías a las que no se presentó en los últimos 30 días"> · {recent.get(s.id).absent} sin presentarse</span>
                        )}
                      </td>
                      <td className="col-slack">
                        {slackProfileUrl(team, s.slack_id)
                          ? <SlackButton href={slackProfileUrl(team, s.slack_id)} name={name} compact />
                          : <span className="text-muted" title="Sin ID de Slack en Notion">—</span>}
                      </td>
                      {isPrework && (
                        <td className="num">
                          <form action={addAbsence}>
                            <input type="hidden" name="studentId" value={s.id} />
                            <input type="hidden" name="back" value="cohorte" />
                            <SubmitButton className="copy-button" pendingLabel="Sumando…" aria-label={`Sumar una inasistencia a ${name}`}>+1 inasistencia</SubmitButton>
                          </form>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {gone.length > 0 && (
          <details className="gone-list">
            <summary>Ya no cursan ({gone.length})</summary>
            <ul className="history-list">
              {gone.map((s) => (
                <li key={s.id}>
                  <span className="history-what"><Link className="link" href={`/alumnos/${s.id}`}>{s.name || s.email || 'Sin nombre'}</Link></span>
                  <span className="text-muted small">{educationalStatusLabel(s.educational_status)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
    </ReadOnlyIf>
  );
}
