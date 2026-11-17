import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { bookingLink, normalizeSlug } from '../../../src/domain/booking.js';
import { appUrl, publicMentorTemplate } from '../../../src/web/currentUser.js';
import { meetingUrl } from '../../../src/domain/calendarLinks.js';
import { createAgenda } from './actions.js';
import { startViewAs } from './viewAsActions.js';
import CopyButton from '../../ui/CopyButton.js';
import SubmitButton from '../../ui/SubmitButton.js';
import { requireStaff } from '../../../src/web/staffAccess.js';
import { academyName } from '../../../src/domain/academies.js';
import SedeNav from '../../ui/SedeNav.js';
import Link from 'next/link';
import { createMentorRequestRepositoryFromEnv } from '../../../src/integrations/mentorRequestRepository.js';

export const dynamic = 'force-dynamic';

// Para el PM: link de reservas de cada mentor (va en su booking_url de 4Geeks) y estado de la migración.
export default async function MentorsPage({ searchParams }) {
  const params = await searchParams;
  const scope = await requireStaff(params?.sede);
  const newSlug = normalizeSlug(params?.slug);
  const repo = createBookingRepositoryFromEnv();
  const [allMentors, people, services, pendingRequests] = await Promise.all([
    repo.listMentorsOverview(),
    repo.listMentorPeople(),
    repo.listKnownServices(),
    createMentorRequestRepositoryFromEnv().listRequests({ status: 'pendiente' }).catch(() => []),
  ]);
  const requestsHere = pendingRequests.filter((r) => !r.academy_id || scope.allowed.includes(Number(r.academy_id))).length;
  const inScope = allMentors.filter((m) => scope.selected.includes(Number(m.academy_id)));
  // Búsqueda por nombre, slug o email (sin distinguir mayúsculas ni acentos).
  const plain = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = String(params?.q ?? '').trim().slice(0, 100);
  const mentors = q ? inScope.filter((m) => [m.name, m.slug, m.email].some((v) => plain(v).includes(plain(q)))) : inScope;
  const created = params?.creado ? normalizeSlug(params.creado) : null;
  const base = appUrl();

  const migrated = inScope.filter((m) => m.booking_url?.startsWith(base)).length;
  const configured = inScope.filter((m) => m.configured).length;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">02</span>Mentorías</div>
          <h1 className="page-title">Mentores.</h1>
          <p className="page-subtitle">Link de reservas de cada mentor y quién ya lo usa en lugar de Calendly.</p>
        </div>
        <div className="header-actions">
          <Link className={requestsHere ? 'btn-primary' : 'btn-secondary'} href="/mentores/solicitudes">
            Solicitudes{requestsHere ? ` (${requestsHere})` : ''}
          </Link>
        </div>
      </header>

      {scope.allowed.length > 1 && (
        <section className="card filters" aria-label="Sede"><SedeNav scope={scope} path="/mentores" /></section>
      )}

      {created && (
        <div className="notice notice-success" role="status">
          Agenda creada en 4Geeks. Link para los alumnos:{' '}
          <a className="link" href={meetingUrl(publicMentorTemplate(), { slug: created })} target="_blank" rel="noopener noreferrer">
            {meetingUrl(publicMentorTemplate(), { slug: created })}
          </a>. El mentor ya puede cargar sus horarios en Mi agenda.
        </div>
      )}
      {params?.error && <div className="notice" role="alert">{params.error}</div>}

      <section className="kpis" aria-label="Estado">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Perfiles de mentor</div>
          <div className="kpi-value">{inScope.length}</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-success" />Con link de esta app en 4Geeks</div>
          <div className="kpi-value">{migrated}</div>
          <div className="kpi-note">el resto sigue en Calendly u otro</div>
        </article>
        <article className="kpi">
          <div className="kpi-label"><span className="dot dot-warning" />Con horarios cargados</div>
          <div className="kpi-value">{configured}</div>
          <div className="kpi-note">pueden recibir reservas</div>
        </article>
      </section>

      <details className="card add-panel" id="agregar" open={Boolean(newSlug || params?.error)}>
        <summary className="add-panel-summary">
          <span className="add-panel-icon" aria-hidden="true">+</span>
          <span>
            <span className="add-panel-title">Agregar un mentor o una agenda</span>
            <span className="text-muted small">Para un mentor nuevo o para darle otra agenda (por ejemplo, de Mock Interview) a alguien que ya es mentor.</span>
          </span>
        </summary>

        <div className="choice-grid">
          <section className="choice-card" aria-labelledby="crear">
            <p className="choice-kicker">¿Ya es mentor en 4Geeks?</p>
            <h2 className="card-title" id="crear">Crear otra agenda</h2>
            <p className="card-subtitle">Se crea un perfil nuevo en 4Geeks con el link de reservas de esta plataforma ya puesto.</p>
            <form action={createAgenda} className="form-grid">
              {scope.allowed.length > 1 && (
                <label className="field">
                  <span className="field-label">Sede</span>
                  <select className="field-input" name="academyId" required defaultValue={scope.value || String(scope.allowed[0])}>
                    {scope.allowed.map((id) => <option key={id} value={id}>{academyName(id)}</option>)}
                  </select>
                </label>
              )}
              <label className="field">
                <span className="field-label">Mentor</span>
                <select className="field-input" name="userId" required defaultValue="">
                  <option value="" disabled>Elige a la persona…</option>
                  {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name || p.email}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tipo de mentoría</span>
                <select className="field-input" name="serviceId" required defaultValue="">
                  <option value="" disabled>Elige el servicio…</option>
                  {services.map((sv) => <option key={sv.service_id} value={sv.service_id}>{sv.name} · {sv.duration_minutes} min</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Slug de la agenda</span>
                <input className="field-input" name="slug" required placeholder="nombre-apellido-mock" />
                <span className="field-hint">Será parte del link. Sin espacios ni acentos.</span>
              </label>
              <label className="field">
                <span className="field-label">Precio por hora</span>
                <input className="field-input" type="number" min="0" step="0.5" name="pricePerHour" required defaultValue="5" />
              </label>
              <label className="field">
                <span className="field-label">Syllabus (opcional)</span>
                <input className="field-input" name="syllabus" placeholder="338" />
                <span className="field-hint">Números de syllabus de 4Geeks, separados por coma.</span>
              </label>
              <div className="form-grid-actions">
                <SubmitButton className="btn-primary btn-inline" pendingLabel="Creando…">Crear en 4Geeks</SubmitButton>
              </div>
            </form>
          </section>

          <section className="choice-card" aria-labelledby="nuevo">
            <p className="choice-kicker">¿Es la primera vez en 4Geeks?</p>
            <h2 className="card-title" id="nuevo">Generar su link de reservas</h2>
            <ol className="mini-steps">
              <li>Escribe el slug que va a tener.</li>
              <li>Copia el link que aparece.</li>
              <li>Pégalo en <strong>Booking Url</strong> al crear el mentor en la plataforma de 4Geeks.</li>
            </ol>
            <form method="get" action="/mentores#agregar" className="form-inline">
              {scope.value && <input type="hidden" name="sede" value={scope.value} />}
              <label className="field field-grow">
                <span className="field-label">Slug</span>
                <input className="field-input" name="slug" defaultValue={newSlug} placeholder="nombre-apellido" required />
              </label>
              <button type="submit" className="btn-secondary btn-inline">Generar link</button>
            </form>
            {newSlug && (
              <div className="copy-box" aria-live="polite">
                <span>{bookingLink(base, newSlug)}</span>
                <CopyButton text={bookingLink(base, newSlug)} />
              </div>
            )}
          </section>
        </div>
      </details>

      <section className="card">
        <form method="get" action="/mentores" className="form-inline table-search" role="search">
          {scope.value && <input type="hidden" name="sede" value={scope.value} />}
          <label className="field field-grow">
            <span className="field-label">Buscar mentor</span>
            <input className="field-input" type="search" name="q" defaultValue={q} placeholder="Nombre, slug o email" />
          </label>
          <button type="submit" className="btn-secondary btn-inline">Buscar</button>
          {q && <a className="link" href={scope.value ? `/mentores?sede=${scope.value}` : '/mentores'}>Ver todos</a>}
        </form>
        {q && <p className="text-muted small">{mentors.length} {mentors.length === 1 ? 'resultado' : 'resultados'} para “{q}”.</p>}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mentor</th>
                <th scope="col">Link de reservas (para 4Geeks)</th>
                <th scope="col">En 4Geeks hoy</th>
                <th scope="col">Horarios</th>
                <th scope="col"><span className="visually-hidden">Ver como</span></th>
              </tr>
            </thead>
            <tbody>
              {mentors.map((m) => {
                const link = bookingLink(base, m.slug);
                const usesApp = m.booking_url?.startsWith(base);
                return (
                  <tr key={m.id}>
                    <td>{m.name || m.slug}<div className="text-muted small">{m.slug}</div></td>
                    <td className="small"><span className="copy-cell"><span>{link}</span><CopyButton text={link} /></span></td>
                    <td className={usesApp ? 'badge-ok' : 'badge-no'}>{usesApp ? 'Esta app' : (m.booking_url ? 'Otro (Calendly)' : 'Sin link')}</td>
                    <td className={m.configured ? 'badge-ok' : 'badge-no'}>{m.configured ? 'Cargados' : 'Sin cargar'}</td>
                    <td className="num">
                      {m.user_id && (
                        <form action={startViewAs}>
                          <input type="hidden" name="userId" value={m.user_id} />
                          <button type="submit" className="copy-button" title={`Ver la agenda, el pago y el NPS de ${m.name || m.slug} como los ve él o ella (solo lectura)`}>Ver como</button>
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
    </>
  );
}
