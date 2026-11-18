import Link from 'next/link';
import { requireUser, mentorProfilesFor, formatDateTime, meetingTemplate, publicMentorTemplate } from '../../../src/web/currentUser.js';
import { requireViewer } from '../../../src/web/viewAs.js';
import ReadOnlyIf from '../../ui/ReadOnlyIf.js';
import { meetingUrl, calendarLinks } from '../../../src/domain/calendarLinks.js';
import { scheduleSummary } from '../../../src/domain/booking.js';
import { STATUS_LABELS } from '../../../src/domain/bookingReport.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { saveAvailability, saveTimezone, cancelAsMentor, blockDates, unblockDate, cancelBlockedBookings, disconnectGoogle } from '../actions.js';
import AvailabilityEditor from './AvailabilityEditor.js';
import TimezoneSelect from './TimezoneSelect.js';
import SubmitButton from '../../ui/SubmitButton.js';
import { googleConfigFromEnv } from '../../../src/application/mentorGoogle.js';
import BookingActions from '../BookingActions.js';
import { localDate } from '../../../src/domain/availability.js';
import { createStudentRepositoryFromEnv } from '../../../src/integrations/studentRepository.js';
import { canGiveFeedback, pendingFeedback } from '../../../src/domain/feedback.js';

export const dynamic = 'force-dynamic';


const MESSAGES = {
  guardado: 'Disponibilidad guardada.',
  'guardado-todos': 'Disponibilidad guardada y aplicada a todos tus tipos de mentoría.',
  bloqueado: 'Bloqueo guardado: nadie podrá reservarte en ese tiempo.',
  zona: 'Zona horaria guardada.',
  desbloqueado: 'Bloqueo quitado.',
  cancelada: 'Cancelaste la reserva. Queda registrada como cancelada por el mentor.',
};
const GOOGLE_MESSAGES = {
  conectado: { ok: true, text: 'Google Calendar conectado. Lo que tengas ocupado ya no se ofrece, y cada reserva se agrega a tu calendario "Mentorías 4Geeks" con el alumno invitado.' },
  desconectado: { ok: true, text: 'Google Calendar desconectado.' },
  cancelado: { ok: false, text: 'No se conectó Google Calendar: cancelaste el permiso.' },
  'sin-permiso': { ok: false, text: 'Google no dio acceso permanente. Vuelve a intentarlo y acepta todos los permisos.' },
  'no-mentor': { ok: false, text: 'Solo los mentores pueden conectar Google Calendar.' },
  error: { ok: false, text: 'No se pudo conectar Google Calendar. Vuelve a intentarlo.' },
};

const ERRORS = {
  'ver-como': 'Estás viendo como otro mentor: no se puede guardar ni cambiar nada.',
  horario: 'Revisa los horarios: cada bloque necesita inicio y fin, y el fin tiene que ser después del inicio.',
  bloques: 'Hay bloques del mismo día que se pisan. Corrígelos y vuelve a guardar.',
  zona: 'Elige una zona horaria de la lista.',
  tipo: 'Ese tipo de mentoría no es tuyo.',
  cancelar: 'No se pudo cancelar esa reserva.',
  fecha: 'Revisa el bloqueo: elige una fecha válida y, si pones horas, que el fin sea después del inicio.',
};

export default async function MyAgendaPage({ searchParams }) {
  const query = await searchParams;
  const { user, viewingAs } = await requireViewer('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentors = await mentorProfilesFor(user);

  if (mentors.length === 0) {
    return (
      <>
        <h1 className="page-title">Mi agenda.</h1>
        <div className="card text-muted">Tu usuario ({user.email}) no figura como mentor en 4Geeks. Si deberías serlo, avisa a tu program manager.</div>
      </>
    );
  }

  const mentorIds = mentors.map((m) => m.id);
  const slugById = Object.fromEntries(mentors.map((m) => [m.id, m.slug]));
  const savedTimezone = mentors.find((m) => m.timezone)?.timezone ?? null;
  const timezone = savedTimezone || 'Europe/Madrid';
  const zones = Intl.supportedValuesOf('timeZone');
  const nowIso = new Date().toISOString();
  const today = localDate(Date.now(), timezone);
  const [types, upcoming, past, blocked, google] = await Promise.all([
    repo.listBookingTypes(mentorIds),
    repo.listUpcomingBookingsForMentors(mentorIds, nowIso),
    repo.listPastBookingsForMentors(mentorIds, nowIso),
    repo.listBlockedDates(user.id, today),
    repo.getGoogleConnection(user.id),
  ]);
  // Feedback ya cargado: para marcar en el historial cuáles faltan. Las que están por empezar o en curso también cuentan.
  const now = new Date();
  const feedbackIds = new Set(
    (await createStudentRepositoryFromEnv().listFeedbackForBookings([...past, ...upcoming].map((b) => b.id))).map((f) => f.booking_id),
  );
  const pending = pendingFeedback(past, [...feedbackIds], now);
  const googleEnabled = Boolean(googleConfigFromEnv());
  const rules = await repo.listRules(types.map((t) => t.id));
  const editingTypeId = query?.error ? Number(query?.tipo) : null;
  // Días y horarios de cada tipo, como los usa el editor: { día: [{ start, end }] }.
  const blocksByType = new Map();
  for (const r of rules) {
    const days = blocksByType.get(r.booking_type_id) ?? {};
    (days[r.weekday] ??= []).push({ start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5) });
    blocksByType.set(r.booking_type_id, days);
  }
  for (const days of blocksByType.values()) for (const blocks of Object.values(days)) blocks.sort((x, y) => x.start.localeCompare(y.start));

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">03</span>Como mentor</div>
          <h1 className="page-title">Mi agenda.</h1>
          <p className="page-subtitle">Tus mentorías y cuándo pueden reservarte. Horas en tu zona: {timezone.replaceAll('_', ' ')}.</p>
        </div>
        {googleEnabled && (
          google ? (
            <details className="google-chip">
              <summary title="Lo ocupado en tu calendario no se ofrece como turno y cada reserva se agrega a tu calendario «Mentorías 4Geeks».">
                <span className={`dot ${google.last_error ? 'dot-danger' : 'dot-success'}`} aria-hidden="true" />
                Google Calendar
              </summary>
              <div className="google-chip-panel">
                <p>Conectado con <strong>{google.google_email}</strong>.</p>
                <p className="text-muted">Lo ocupado no se ofrece como turno y cada reserva va a tu calendario «Mentorías 4Geeks».</p>
                <form action={disconnectGoogle}><button type="submit" className="link-button">Desconectar</button></form>
              </div>
            </details>
          ) : (
            <a className="google-chip google-chip-connect" href="/api/google/connect"
              title="Para que no te reserven cuando estás ocupado y cada mentoría aparezca en tu calendario. Solo vemos libre u ocupado.">
              + Conectar Google Calendar
            </a>
          )
        )}
      </header>
      {googleEnabled && google?.last_error && (
        <div className="notice" role="alert">
          Google Calendar: {google.last_error} <a href="/api/google/connect">Volver a conectar</a>
        </div>
      )}

      {query?.ok && MESSAGES[query.ok] && <div className="notice notice-success" role="status">{MESSAGES[query.ok]}</div>}
      {query?.google && GOOGLE_MESSAGES[query.google] && (
        <div className={`notice${GOOGLE_MESSAGES[query.google].ok ? ' notice-success' : ''}`} role="status">{GOOGLE_MESSAGES[query.google].text}</div>
      )}
      {query?.ok === 'canceladas' && (
        <div className="notice notice-success" role="status">
          {Number(query.n) === 1 ? 'Se canceló 1 reserva' : `Se cancelaron ${Number(query.n) || 0} reservas`} y se avisó a cada alumno para que elija otro horario.
        </div>
      )}
      {query?.afectadas && (
        <div className="notice notice-row" role="alert">
          <span>
            Atención: ya tenías {query.afectadas} {Number(query.afectadas) === 1 ? 'reserva' : 'reservas'} en ese tiempo. No se cancelan solas.
          </span>
          <form action={cancelBlockedBookings}>
            <input type="hidden" name="from" value={query.desde ?? ''} />
            <input type="hidden" name="to" value={query.hasta ?? ''} />
            <input type="hidden" name="startTime" value={query.hi ?? ''} />
            <input type="hidden" name="endTime" value={query.hf ?? ''} />
            <SubmitButton className="btn-danger" pendingLabel="Cancelando…">
              Cancelar {Number(query.afectadas) === 1 ? 'esa reserva' : `esas ${query.afectadas} reservas`} y avisar a los alumnos
            </SubmitButton>
          </form>
        </div>
      )}
      {query?.error && <div className="notice" role="alert">{ERRORS[query.error] ?? 'No se pudo guardar.'}</div>}

      {!savedTimezone && (
        <div className="notice notice-info" role="status">
          Todavía no guardaste tu zona horaria. Revisa la que detectamos abajo y guárdala antes de cargar tus horarios.
        </div>
      )}
      {pending.length > 0 && (
        <div className="notice notice-info notice-row" role="status">
          <span>{pending.length === 1 ? 'Tienes 1 mentoría sin feedback.' : `Tienes ${pending.length} mentorías sin feedback.`}</span>
          <Link className="link" href={`/mi-agenda/feedback/${pending[0].id}`}>Cargar {pending.length === 1 ? 'el feedback' : 'el más reciente'}</Link>
        </div>
      )}

      <section className="card" aria-labelledby="zona-titulo">
        <h2 className="card-title" id="zona-titulo">Zona horaria</h2>
        <p className="card-subtitle">Tus horarios se cargan y se muestran en esta zona. Vale para todos tus tipos de mentoría; cada alumno ve los turnos en la suya.</p>
        <form action={saveTimezone} className="form-row">
          <TimezoneSelect zones={zones} saved={savedTimezone} fallback={timezone} />
          <SubmitButton className="btn-primary btn-inline" pendingLabel="Guardando…">Guardar zona</SubmitButton>
        </form>
      </section>

      <details className="card collapsible" open>
        <summary className="collapsible-summary">
          <h2 className="card-title">Próximas mentorías</h2>
          <span className="count-badge">{upcoming.length}</span>
        </summary>
        {upcoming.length === 0 ? (
          <p className="text-muted">No tienes reservas próximas.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Cuándo</th><th scope="col">Alumno</th><th scope="col">Tipo</th><th scope="col">Tema</th><th scope="col"><span className="visually-hidden">Acciones</span></th></tr></thead>
              <tbody>
                {upcoming.map((b) => {
                  const meet = meetingUrl(meetingTemplate(), { slug: b.mentor?.slug ?? '', serviceSlug: b.booking_type?.service_slug });
                  const calendars = calendarLinks({
                    title: `Mentoría ${b.booking_type?.name ?? ''} con ${b.mentee_name || b.mentee_email}`,
                    startsAt: b.starts_at, endsAt: b.ends_at,
                    details: `Tema: ${b.topic ?? ''}\nEntrar: ${meet}`, location: meet,
                  }, `/mis-reservas/ics/${b.id}`);
                  return (
                    <tr key={b.id}>
                      <td>{formatDateTime(b.starts_at, timezone)}</td>
                      <td>
                        {b.mentee_name || b.mentee_email}{b.mentee_name && <div className="text-muted small">{b.mentee_email}</div>}
                        {b.student_confirmed_at && <div><span className="status-badge status-ok">✓ Confirmó que va</span></div>}
                        {!b.student_confirmed_at && b.reminder_sent_at && <div><span className="status-badge status-neutral">Sin confirmar</span></div>}
                      </td>
                      <td>{b.booking_type?.name}</td>
                      <td>{b.topic}</td>
                      <td className="num">
                        <BookingActions
                          bookingId={b.id}
                          startsAt={b.starts_at}
                          endsAt={b.ends_at}
                          meetUrl={meet}
                          calendars={calendars}
                          inCalendarNote={b.google_event_id ? 'Ya está en tu Google Calendar' : null}
                          cancelAction={cancelAsMentor}
                          cancel={{
                            summary: `${b.booking_type?.name ?? 'Mentoría'} con ${b.mentee_name || b.mentee_email}, ${formatDateTime(b.starts_at, timezone)}.`,
                            note: 'Queda registrada como cancelada por el mentor y le avisamos al alumno para que elija otro horario.',
                            detailLabel: 'Motivo (opcional, se lo contamos al alumno)',
                          }}
                          now={new Date()}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <section aria-labelledby="tipos" className="stack">
        <h2 className="section-title" id="tipos">Mis tipos de mentoría</h2>
        {types.length === 0 && <div className="card text-muted">No tienes tipos de mentoría asignados en 4Geeks.</div>}
        <div className="service-grid">

        {types.map((type) => {
          const typeRules = rules.filter((r) => r.booking_type_id === type.id);
          const initialBlocks = blocksByType.get(type.id) ?? {};
          // Otros tipos con horarios cargados: se pueden copiar a este.
          const copyFrom = types
            .filter((t) => t.id !== type.id && blocksByType.has(t.id))
            .map((t) => ({ id: t.id, name: `${t.name} · ${t.duration_minutes} min`, blocks: blocksByType.get(t.id) }));
          const slug = slugById[type.mentor_id];
          const minNotice = typeRules[0]?.min_notice_hours ?? 12;
          const link = meetingUrl(publicMentorTemplate(), { slug });
          const details = [
            scheduleSummary(typeRules),
            type.buffer_minutes ? `margen ${type.buffer_minutes} min` : null,
            type.max_per_day ? `máx. ${type.max_per_day} por día` : null,
          ].filter(Boolean).join(' · ');

          return (
            <article key={type.id} className="card service-card">
              <h3 className="card-title">
                {type.name} · {type.duration_minutes} min{' '}
                {!type.active && <span className="tag-soon">no se ofrece</span>}
              </h3>
              <p className="text-muted service-summary">{details}</p>
              <p className="service-link">
                Link para tus alumnos: <a className="link" href={link} target="_blank" rel="noopener noreferrer">{link}</a>
              </p>

              <div className="service-actions">
                <Link className="btn-secondary" href={`/reservar/${slug}?tipo=${type.id}`}>Ver como alumno</Link>
              </div>
              <details open={editingTypeId === type.id}>
                <summary className="btn-secondary">Editar</summary>
                <form action={saveAvailability} className="availability-form">
                  <input type="hidden" name="bookingTypeId" value={type.id} />
                  <div className="form-row">
                    <label className="field">
                      <span className="field-label">Anticipación mínima (horas)</span>
                      <input className="field-input" type="number" min="0" name="minNoticeHours" defaultValue={minNotice} />
                    </label>
                    <label className="field">
                      <span className="field-label">Margen entre turnos (min)</span>
                      <input className="field-input" type="number" min="0" step="5" name="bufferMinutes" defaultValue={type.buffer_minutes ?? 0} />
                    </label>
                    <label className="field">
                      <span className="field-label">Máximo por día</span>
                      <input className="field-input" type="number" min="1" name="maxPerDay" defaultValue={type.max_per_day ?? ''} placeholder="Sin límite" />
                    </label>
                    <label className="checkbox">
                      <input type="checkbox" name="active" defaultChecked={type.active} /> Ofrecer este tipo de mentoría
                    </label>
                  </div>
                  <AvailabilityEditor initial={initialBlocks} copyFrom={copyFrom} />
                  <p className="text-muted">
                    Horas en tu zona ({timezone.replaceAll('_', ' ')}). Puedes cargar varios bloques por día, por ejemplo mañana y tarde. Los turnos se arman según la duración de la mentoría.
                  </p>
                  {types.length > 1 && (
                    <label className="checkbox">
                      <input type="checkbox" name="applyToAll" /> Usar estos días y horarios en todos mis tipos de mentoría
                    </label>
                  )}
                  <SubmitButton pendingLabel="Guardando…">Guardar disponibilidad</SubmitButton>
                </form>
              </details>
            </article>
          );
        })}
        </div>
      </section>

      <section className="card" id="bloqueos" aria-labelledby="bloqueos-titulo">
        <h2 className="card-title" id="bloqueos-titulo">Días y horas bloqueados</h2>
        <p className="card-subtitle">Vacaciones, un día libre o solo unas horas. Valen para todos tus tipos de mentoría. Sin horas, se bloquea el día entero.</p>
        <form action={blockDates} className="form-row">
          <label className="field">
            <span className="field-label">Desde</span>
            <input className="field-input" type="date" name="from" min={today} required />
          </label>
          <label className="field">
            <span className="field-label">Hasta (opcional)</span>
            <input className="field-input" type="date" name="to" min={today} />
          </label>
          <label className="field">
            <span className="field-label">Desde la hora (opcional)</span>
            <input className="field-input" type="time" name="startTime" />
          </label>
          <label className="field">
            <span className="field-label">Hasta la hora</span>
            <input className="field-input" type="time" name="endTime" />
          </label>
          <label className="field">
            <span className="field-label">Motivo (opcional)</span>
            <input className="field-input" name="note" maxLength={200} placeholder="Vacaciones" />
          </label>
          <SubmitButton className="btn-primary btn-inline" pendingLabel="Bloqueando…">Bloquear</SubmitButton>
        </form>
        {blocked.length > 0 && (
          <ul className="blocked-list">
            {blocked.map((d) => (
              <li key={d.id}>
                <span className="capitalize">{new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d.blocked_on}T00:00:00Z`))}</span>
                <span className="text-muted">
                  {d.start_time ? ` · ${String(d.start_time).slice(0, 5)}–${String(d.end_time).slice(0, 5)}` : ' · todo el día'}
                  {d.note ? ` · ${d.note}` : ''}
                </span>
                <form action={unblockDate}>
                  <input type="hidden" name="id" value={d.id} />
                  <button type="submit" className="link-button">Quitar</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card collapsible" id="historial" open={pending.length > 0}>
        <summary className="collapsible-summary">
          <h2 className="card-title">Historial</h2>
          <span className="count-badge">{past.length}</span>
        </summary>
        <p className="card-subtitle">Tus últimas 50 mentorías reservadas y cómo terminaron. Carga el feedback de cada una: queda en la ficha del alumno.</p>
        {past.length === 0 ? (
          <p className="text-muted">Todavía no hay mentorías pasadas.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Cuándo</th><th scope="col">Alumno</th><th scope="col">Tipo</th><th scope="col">Tema</th><th scope="col">Resultado</th><th scope="col">Feedback</th></tr></thead>
              <tbody>
                {past.map((b) => (
                  <tr key={b.id}>
                    <td>{formatDateTime(b.starts_at, timezone)}</td>
                    <td>{b.mentee_name || b.mentee_email}</td>
                    <td>{b.booking_type?.name}</td>
                    <td className="text-muted">{b.topic}</td>
                    <td className={b.status.includes('no_show') ? 'text-danger' : ''}>{STATUS_LABELS[b.status] ?? b.status}</td>
                    <td>
                      {feedbackIds.has(b.id)
                        ? <Link className="link" href={`/mi-agenda/feedback/${b.id}`}>✓ Ver</Link>
                        : canGiveFeedback(b, now)
                          ? <Link className={pending.some((p) => p.id === b.id) ? 'copy-button' : 'link'} href={`/mi-agenda/feedback/${b.id}`}>Cargar</Link>
                          : <span className="text-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </>
    </ReadOnlyIf>
  );
}
