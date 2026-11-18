import Link from 'next/link';
import { requireStaff } from '../../../../src/web/staffAccess.js';
import { academyName } from '../../../../src/domain/academies.js';
import { createMentorRequestRepositoryFromEnv } from '../../../../src/integrations/mentorRequestRepository.js';
import { abbrevMap } from '../../../../src/application/mentorRequests.js';
import { meetingUrl } from '../../../../src/domain/calendarLinks.js';
import { publicMentorTemplate } from '../../../../src/web/currentUser.js';
import SubmitButton from '../../../ui/SubmitButton.js';
import { approveRequest, rejectRequest, saveAbbrev } from './actions.js';

export const dynamic = 'force-dynamic';

const KIND = { activar: 'Activar su agenda', nuevo: 'Dar un servicio nuevo', enlace: 'Enlace propio' };
const STATUS = { aprobada: 'pill pill-success', rechazada: 'pill pill-muted', pendiente: 'pill pill-warning' };
const formatDate = (iso) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: process.env.APP_TIMEZONE || 'Europe/Madrid' }).format(new Date(iso));

export default async function RequestsPage({ searchParams }) {
  const params = await searchParams;
  const scope = await requireStaff();
  const repo = createMentorRequestRepositoryFromEnv();
  const [pending, recent, services, saved] = await Promise.all([
    repo.listRequests({ status: 'pendiente' }),
    repo.listRequests({ status: null, limit: 30 }),
    repo.listServices(),
    repo.listAbbrevs(),
  ]);
  const inScope = (r) => !r.academy_id || scope.allowed.includes(Number(r.academy_id));
  const mine = pending.filter(inScope);
  const history = recent.filter((r) => r.status !== 'pendiente' && inScope(r)).slice(0, 15);
  const abbrevs = abbrevMap(services, saved);
  const servicesHere = services.filter((s) => s.academy_id == null || scope.allowed.includes(s.academy_id));
  const savedIds = new Set(saved.map((a) => a.service_id));
  const template = publicMentorTemplate();

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">02</span>Mentorías</div>
          <h1 className="page-title">Solicitudes de mentores.</h1>
          <p className="page-subtitle">Pedidos para activar una agenda, dar un servicio nuevo o tener un enlace propio para un servicio. Al aprobar, la agenda se crea o se activa en 4Geeks con el enlace que ya tenía reservado el mentor.</p>
        </div>
        <div className="header-actions"><Link className="btn-secondary" href="/mentores">Volver a Mentores</Link></div>
      </header>

      {params?.aprobada && <div className="notice notice-success" role="status">Solicitud aprobada. Le avisamos al mentor por Slack.</div>}
      {params?.rechazada && <div className="notice notice-success" role="status">Solicitud rechazada. Le avisamos al mentor por Slack.</div>}
      {params?.abreviatura && <div className="notice notice-success" role="status">Abreviatura guardada. Se usa en los enlaces que se reserven desde ahora.</div>}
      {params?.error && <div className="notice" role="alert">{params.error}</div>}

      <section className="card" aria-labelledby="pendientes">
        <h2 className="card-title" id="pendientes">Pendientes ({mine.length})</h2>
        {mine.length === 0 ? (
          <p className="text-muted">No hay solicitudes pendientes.</p>
        ) : (
          <div className="request-list">
            {mine.map((r) => (
              <article key={r.id} className="request-item">
                <div>
                  <strong>{r.name || r.email}</strong> · {KIND[r.kind]}: <strong>{r.service_name}</strong>
                  {r.kind === 'activar' && r.listing && <span className={r.listing === 'UNLISTED' ? 'pill pill-info' : 'pill pill-success'}>{r.listing === 'UNLISTED' ? 'Solo sus alumnos' : 'Para todos'}</span>}
                  <div className="text-muted">
                    {r.academy_id ? `${academyName(r.academy_id)} · ` : ''}{formatDate(r.created_at)} · enlace: <code>{meetingUrl(template, { slug: r.slug }).replace(/^https?:\/\//, '')}</code>
                  </div>
                </div>
                <form action={approveRequest} className="form-inline">
                  <input type="hidden" name="id" value={r.id} />
                  {r.kind === 'nuevo' && (
                    <>
                      {scope.allowed.length > 1 && (
                        <label className="field">
                          <span className="field-label">Sede</span>
                          <select className="field-input" name="academyId" defaultValue={String(r.academy_id ?? scope.allowed[0])}>
                            {scope.allowed.map((id) => <option key={id} value={id}>{academyName(id)}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="field">
                        <span className="field-label">Precio por hora</span>
                        <input className="field-input" type="number" min="0" step="0.5" name="pricePerHour" required defaultValue="5" />
                      </label>
                      <label className="field">
                        <span className="field-label">Syllabus (opcional)</span>
                        <input className="field-input" name="syllabus" placeholder="338" />
                      </label>
                    </>
                  )}
                  {r.kind === 'enlace' && (
                    <p className="cell-hint">
                      Si su agenda tiene otros servicios, se crea una agenda nueva solo para este (mismo precio y programas) y se saca de la vieja.
                      Si es solo de este servicio, se cambia su enlace en 4Geeks para que lleve a esta plataforma.
                    </p>
                  )}
                  <SubmitButton className="btn-primary btn-inline" pendingLabel="Aprobando…">
                    {r.kind === 'activar' ? 'Aprobar y activar' : r.kind === 'enlace' ? 'Aprobar y crear enlace' : 'Aprobar y crear agenda'}
                  </SubmitButton>
                </form>
                <details className="request-reject">
                  <summary className="link-button">Rechazar</summary>
                  <form action={rejectRequest} className="form-inline">
                    <input type="hidden" name="id" value={r.id} />
                    <label className="field">
                      <span className="field-label">Comentario para el mentor (opcional)</span>
                      <input className="field-input" name="note" maxLength={500} />
                    </label>
                    <SubmitButton className="btn-secondary btn-inline" pendingLabel="Enviando…">Rechazar solicitud</SubmitButton>
                  </form>
                </details>
              </article>
            ))}
          </div>
        )}
      </section>

      <details className="card collapsible" id="abreviaturas">
        <summary className="collapsible-summary"><h2 className="card-title">Abreviaturas de los servicios</h2></summary>
        <p className="text-muted">Cada enlace se arma como <code>nombre-apellido-abreviatura</code>. Cambiarla no modifica los enlaces ya reservados ni las agendas que ya existen.</p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th scope="col">Servicio</th>{scope.allowed.length > 1 && <th scope="col">Sede</th>}<th scope="col">Abreviatura</th></tr></thead>
            <tbody>
              {servicesHere.map((s) => (
                <tr key={s.service_id}>
                  <td>{s.name}{!savedIds.has(s.service_id) && <div className="text-muted">Sugerida automáticamente</div>}</td>
                  {scope.allowed.length > 1 && <td>{s.academy_id ? academyName(s.academy_id) : '—'}</td>}
                  <td>
                    <form action={saveAbbrev} className="inline-actions">
                      <input type="hidden" name="serviceId" value={s.service_id} />
                      <input className="field-input abbrev-input" name="abbrev" defaultValue={abbrevs.get(s.service_id)} aria-label={`Abreviatura de ${s.name}`} pattern="[A-Za-z0-9]+" required />
                      <SubmitButton className="btn-secondary btn-inline" pendingLabel="Guardando…">Guardar</SubmitButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {history.length > 0 && (
        <details className="card collapsible">
          <summary className="collapsible-summary"><h2 className="card-title">Últimas resueltas</h2></summary>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Mentor</th><th scope="col">Servicio</th><th scope="col">Estado</th><th scope="col">Resuelta</th></tr></thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name || r.email}</td>
                    <td>{r.service_name}</td>
                    <td><span className={STATUS[r.status]}>{r.status === 'aprobada' ? 'Aprobada' : 'Rechazada'}</span>{r.note && <div className="text-muted">{r.note}</div>}</td>
                    <td className="text-muted">{r.resolved_at ? `${formatDate(r.resolved_at)} · ${r.resolved_by ?? ''}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}
