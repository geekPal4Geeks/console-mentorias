import { requireViewer } from '../../../src/web/viewAs.js';
import ReadOnlyIf from '../../ui/ReadOnlyIf.js';
import CopyButton from '../../ui/CopyButton.js';
import SubmitButton from '../../ui/SubmitButton.js';
import { loadMentorServices } from '../../../src/web/mentorServices.js';
import { SERVICE_STATUS } from '../../../src/domain/mentorLinks.js';
import { meetingUrl } from '../../../src/domain/calendarLinks.js';
import { publicMentorTemplate } from '../../../src/web/currentUser.js';
import { requestService, deactivateService } from './actions.js';
import Link from 'next/link';
import { academyName } from '../../../src/domain/academies.js';
import VideoGuide from '../../ui/VideoGuide.js';

export const dynamic = 'force-dynamic';

const TONE_CLASS = { success: 'pill pill-success', info: 'pill pill-info', warning: 'pill pill-warning', neutral: 'pill pill-muted' };
const ERRORS = {
  servicio: 'No encontramos ese servicio.',
  'no-disponible': 'Ese servicio ya está activo o ya tiene una solicitud pendiente.',
  'no-enviada': 'No se pudo enviar la solicitud. Inténtalo de nuevo en unos minutos.',
  'no-desactivada': 'No se pudo desactivar el servicio en 4Geeks. Avísale a tu Program Manager.',
  'ver-como': 'Estás viendo la página como otro mentor: no se pueden enviar solicitudes.',
  visibilidad: 'Elige si el servicio es solo para tus alumnos o para todos.',
  'sin-horarios': 'Antes de pedir que se active, carga tus días y horarios para ese servicio en Mi agenda.',
};

export default async function MyServicesPage({ searchParams }) {
  const params = await searchParams;
  const { user, viewingAs } = await requireViewer('/mis-servicios');
  const { eligible, rows: allRows, sedes, profiles } = await loadMentorServices(user, { reserve: !viewingAs });
  const servicesInProfile = (id) => profiles.find((p) => p.id === id)?.service_ids?.length ?? 1;
  // Filtro de sede para quien trabaja en más de una: por defecto, todas.
  const sede = sedes.includes(Number(params?.sede)) ? Number(params.sede) : null;
  const rows = sede ? allRows.filter((r) => r.service.academy_id === sede) : allRows;
  const showSede = sedes.length > 1 && !sede;
  const template = publicMentorTemplate();

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow">Como mentor</div>
        <h1 className="page-title">Mis servicios.</h1>
        <p className="page-subtitle">
          En qué tipos de mentoría estás activo y tu enlace para cada uno. Si quieres dar un servicio nuevo, volver a activar uno o tener un enlace propio para un servicio, envía una solicitud y el equipo académico la revisa.
        </p>
      </header>

      {params?.desactivada && <div className="notice notice-success" role="status">Listo: desactivaste el servicio y ya no recibirás reservas nuevas. Avisamos al equipo académico. Si quieres volver, puedes solicitar activarlo de nuevo.</div>}
      {params?.enviada && <div className="notice notice-success" role="status">Solicitud enviada. Te avisaremos por Slack cuando el equipo académico la revise.</div>}
      {params?.error && <div className="notice" role="alert">{ERRORS[params.error] ?? 'Algo salió mal. Inténtalo de nuevo.'}</div>}

      {eligible && rows.some((r) => r.canRequestLink) && (
        <details className="card video-details">
          <summary className="link-button">¿Cómo pedir un enlace propio? Ver el video (1 min)</summary>
          <VideoGuide video="enlace" />
        </details>
      )}

      {eligible && sedes.length > 1 && (
        <section className="card filter-bar" aria-label="Sede">
          <div className="filter-group">
            <span className="filter-label">Sede</span>
            <nav className="segmented" aria-label="Sede">
              <Link href="/mis-servicios" aria-current={!sede ? 'true' : undefined}>Todas las sedes</Link>
              {sedes.map((id) => (
                <Link key={id} href={`/mis-servicios?sede=${id}`} aria-current={sede === id ? 'true' : undefined}>{academyName(id)}</Link>
              ))}
            </nav>
          </div>
        </section>
      )}

      {!eligible ? (
        <div className="card text-muted">
          Esta página es para mentores de 4Geeks. Si eres mentor y no ves tus servicios, avísale a tu Program Manager para que te agregue al directorio de mentores.
        </div>
      ) : rows.length === 0 ? (
        <div className="card text-muted">Todavía no hay tipos de mentoría cargados. Avísale a tu Program Manager.</div>
      ) : (
        <section className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">Servicio</th><th scope="col">Estado</th><th scope="col">Tu enlace</th><th scope="col"><span className="visually-hidden">Acción</span></th></tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const status = SERVICE_STATUS[row.status];
                  const link = row.slug ? meetingUrl(template, { slug: row.slug }) : null;
                  const working = row.status === 'ACTIVE' || row.status === 'UNLISTED';
                  return (
                    <tr key={row.service.service_id}>
                      <td>
                        <strong>{row.service.name}</strong>
                        <div className="cell-hint">
                          {[showSede && row.service.academy_id ? academyName(row.service.academy_id) : null, row.service.duration_minutes ? `${row.service.duration_minutes} min` : null].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td>
                        <span className={TONE_CLASS[status.tone]}>{row.pending && row.pendingKind !== 'enlace' ? 'Solicitud pendiente' : status.label}</span>
                        {(row.pending || row.status !== 'NONE') && (
                          <div className="cell-hint">
                            {row.pendingKind === 'enlace' ? 'Pediste un enlace propio: el equipo académico lo está revisando.'
                              : row.pending ? 'El equipo académico la está revisando.' : status.hint}
                          </div>
                        )}
                      </td>
                      <td>
                        {link ? (
                          <div className="inline-actions">
                            <code className="text-muted">{link.replace(/^https?:\/\//, '')}</code>
                            {working && <CopyButton text={link} label="Copiar" />}
                          </div>
                        ) : '—'}
                        {link && !working && <div className="cell-hint">Reservado para ti: funcionará cuando se active.</div>}
                        {row.external && (
                          <div className="cell-hint hint-danger">
                            En 4Geeks este enlace todavía lleva a otro sitio (por ejemplo, Calendly), no a esta plataforma.
                            {!working && row.fixedOnActivate && ' Al activar el servicio pasará a llevar aquí.'}
                            {' '}Tus horarios de Calendly no se pasan solos: cárgalos en <Link className="link" href="/mi-agenda">Mi agenda</Link>.{working && !row.shared && ' Si lo haces antes de pedir el enlace propio, tus alumnos podrán reservar desde el primer momento.'}
                          </div>
                        )}
                        {working && row.shared && !row.external && <div className="cell-hint hint-danger">Este enlace lo comparte con otros servicios tuyos.</div>}
                      </td>
                      <td>
                        {working && row.profileId && (
                          <details className="request-reject">
                            <summary className="link-button">Desactivar el servicio</summary>
                            <form action={deactivateService} className="form-inline">
                              <input type="hidden" name="serviceId" value={row.service.service_id} />
                              <p className="cell-hint">
                                Tu agenda quedará inactiva y no recibirás reservas nuevas. Las que ya tienes siguen en pie: cancélalas en Mi agenda si no vas a darlas.
                                {servicesInProfile(row.profileId) > 1 && ' Esta agenda incluye otros servicios: también se desactivan.'}
                              </p>
                              <label className="field">
                                <span className="field-label">Motivo (opcional)</span>
                                <input className="field-input" name="reason" maxLength={500} />
                              </label>
                              <SubmitButton className="btn-secondary btn-inline" pendingLabel="Desactivando…">Confirmar y desactivar</SubmitButton>
                            </form>
                          </details>
                        )}
                        {row.canRequestLink && (
                          <form action={requestService} className="request-form">
                            <input type="hidden" name="serviceId" value={row.service.service_id} />
                            <input type="hidden" name="kind" value="enlace" />
                            <SubmitButton className="btn-request" pendingLabel="Enviando…">Solicitar enlace propio</SubmitButton>
                          </form>
                        )}
                        {row.canRequest && row.kind === 'activar' && (
                          row.hasHours === false ? (
                            <div className="cell-hint">
                              Para activarlo, primero carga tus días y horarios para este servicio en <Link className="link" href="/mi-agenda">Mi agenda</Link>. Puedes copiarlos de otro servicio.
                            </div>
                          ) : (
                            <form action={requestService} className="request-form activate-form">
                              <input type="hidden" name="serviceId" value={row.service.service_id} />
                              <fieldset className="choice-group">
                                <legend className="field-label">¿Quién puede reservarlo?</legend>
                                <label className="choice">
                                  <input type="radio" name="listing" value="UNLISTED" required />
                                  <span>Solo mis alumnos <span className="cell-hint">Reservan con tu enlace; no aparece en el listado.</span></span>
                                </label>
                                <label className="choice">
                                  <input type="radio" name="listing" value="ACTIVE" required />
                                  <span>Todos <span className="cell-hint">También alumnos de otras cohortes, desde el listado.</span></span>
                                </label>
                              </fieldset>
                              <SubmitButton className="btn-request" pendingLabel="Enviando…">Solicitar activar</SubmitButton>
                            </form>
                          )
                        )}
                        {row.canRequest && row.kind !== 'activar' && (
                          <form action={requestService} className="request-form">
                            <input type="hidden" name="serviceId" value={row.service.service_id} />
                            <SubmitButton className="btn-request" pendingLabel="Enviando…">Solicitar dar este servicio</SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
    </ReadOnlyIf>
  );
}
