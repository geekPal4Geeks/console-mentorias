import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { bookingLink, normalizeSlug } from '../../../src/domain/booking.js';
import { appUrl, publicMentorTemplate } from '../../../src/web/currentUser.js';
import { meetingUrl } from '../../../src/domain/calendarLinks.js';
import { createAgenda } from './actions.js';
import CopyButton from '../../ui/CopyButton.js';
import SubmitButton from '../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';

// Para el PM: link de reservas de cada mentor (va en su booking_url de 4Geeks) y estado de la migración.
export default async function MentorsPage({ searchParams }) {
  const params = await searchParams;
  const newSlug = normalizeSlug(params?.slug);
  const repo = createBookingRepositoryFromEnv();
  const [mentors, people, services] = await Promise.all([
    repo.listMentorsOverview(),
    repo.listMentorPeople(),
    repo.listKnownServices(),
  ]);
  const created = params?.creado ? normalizeSlug(params.creado) : null;
  const base = appUrl();

  const migrated = mentors.filter((m) => m.booking_url?.startsWith(base)).length;
  const configured = mentors.filter((m) => m.configured).length;

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
          <h1 className="page-title">Mentores.</h1>
          <p className="page-subtitle">Link de reservas de cada mentor y quién ya lo usa en lugar de Calendly.</p>
        </div>
      </header>

      {created && (
        <div className="notice notice-success" role="status">
          Agenda creada en 4Geeks. Link para los alumnos:{' '}
          <a className="link" href={meetingUrl(publicMentorTemplate(), { slug: created })} target="_blank" rel="noopener noreferrer">
            {meetingUrl(publicMentorTemplate(), { slug: created })}
          </a>. El mentor ya puede cargar sus horarios en Mi agenda.
        </div>
      )}
      {params?.error && <div className="notice" role="alert">{params.error}</div>}

      <section className="card" aria-labelledby="crear">
        <h2 className="card-title" id="crear">Nueva agenda para un mentor</h2>
        <p className="card-subtitle">
          Crea en 4Geeks otro perfil para alguien que ya es mentor (por ejemplo, una agenda de Mock Interview). El Booking Url se completa solo.
          Para un mentor nuevo en 4Geeks, la primera vez usa el formulario de la plataforma con el link de abajo.
        </p>
        <form action={createAgenda} className="form-row">
          <label className="field">
            <span className="field-label">Mentor</span>
            <select className="field-input" name="userId" required defaultValue="">
              <option value="" disabled>Elegir…</option>
              {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name || p.email}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Servicio</span>
            <select className="field-input" name="serviceId" required defaultValue="">
              <option value="" disabled>Elegir…</option>
              {services.map((s) => <option key={s.service_id} value={s.service_id}>{s.name} · {s.duration_minutes} min</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Slug</span>
            <input className="field-input" name="slug" required placeholder="nombre-apellido-mock" />
          </label>
          <label className="field">
            <span className="field-label">Precio por hora</span>
            <input className="field-input" type="number" min="0" step="0.5" name="pricePerHour" required defaultValue="5" />
          </label>
          <label className="field">
            <span className="field-label">Syllabus (ids, opcional)</span>
            <input className="field-input" name="syllabus" placeholder="338" />
          </label>
          <SubmitButton className="btn-primary btn-inline" pendingLabel="Creando…">Crear en 4Geeks</SubmitButton>
        </form>
      </section>

      <section className="card" aria-labelledby="nuevo">
        <h2 className="card-title" id="nuevo">Link para un mentor nuevo</h2>
        <p className="card-subtitle">
          Escribe el slug que va a tener en 4Geeks. Pega el link en <strong>Booking Url</strong> al crearlo: la plataforma sugiere el slug a partir de él.
        </p>
        <form method="get" className="form-row">
          <label className="field">
            <span className="field-label">Slug</span>
            <input className="field-input" name="slug" defaultValue={newSlug} placeholder="nombre-apellido-mock" required />
          </label>
          <button type="submit" className="btn-primary btn-inline">Generar link</button>
        </form>
        {newSlug && (
          <div className="copy-box" aria-live="polite">
            <span>{bookingLink(base, newSlug)}</span>
            <CopyButton text={bookingLink(base, newSlug)} />
          </div>
        )}
      </section>

      <section className="kpis" aria-label="Estado">
        <article className="kpi kpi-primary">
          <div className="kpi-label"><span className="dot dot-primary" />Perfiles de mentor</div>
          <div className="kpi-value">{mentors.length}</div>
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

      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Mentor</th>
                <th scope="col">Link de reservas (para 4Geeks)</th>
                <th scope="col">En 4Geeks hoy</th>
                <th scope="col">Horarios</th>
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
