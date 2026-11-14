import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { STATUS_LABELS, CORRECTABLE_STATUSES } from '../../../../src/domain/bookingReport.js';
import { formatDateTime, displayTimezone } from '../../../../src/web/currentUser.js';
import { correctStatus } from '../actions.js';
import SubmitButton from '../../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERRORS = {
  estado: 'Elige un estado final de la lista.',
  igual: 'La reserva ya tiene ese estado.',
  motivo: 'Escribe el motivo de la corrección (al menos 5 caracteres): queda en el historial.',
};

const WHO = { student: 'el alumno', mentor: 'el mentor' };

/** Texto de cada evento del historial, en lenguaje llano. */
function describeEvent(event) {
  const d = event.detail ?? {};
  switch (event.event_type) {
    case 'created':
      return d.rescheduled_from ? 'Reserva creada al reprogramar otra.' : 'Reserva creada por el alumno.';
    case 'cancelled':
      return `Cancelada por ${WHO[d.by] ?? d.by ?? 'alguien'}: ${STATUS_LABELS[d.status] ?? d.status ?? ''}${d.reason === 'blocked_dates' ? ' (el mentor bloqueó ese tiempo)' : ''}${d.via === 'reminder' ? ' (desde el recordatorio de Slack)' : ''}.`;
    case 'rescheduled':
      return 'Reprogramada: el alumno eligió otro horario.';
    case 'closed':
      return `Cerrada sola al unirla con las sesiones de 4Geeks: ${STATUS_LABELS[d.status] ?? d.status}${d.sessionIds?.length ? ` (sesiones ${d.sessionIds.join(', ')})` : ' (sin sesiones)'}.`;
    case 'slack_notified': {
      const results = (d.results ?? []).map((r) => `${r.role}: ${r.status?.replaceAll('_', ' ')}${r.via ? ` por ${r.via}` : ''}`).join('; ');
      return `Aviso por Slack${d.reason === 'cancelled' ? ' de la cancelación' : ''}${results ? ` — ${results}` : ''}.`;
    }
    case 'reminder_sent': {
      const results = (d.results ?? []).map((r) => `${r.role}: ${r.status?.replaceAll('_', ' ')}${r.via ? ` por ${r.via}` : ''}`).join('; ');
      return `Recordatorio por Slack${d.hoursBefore ? ` (${d.hoursBefore} h antes)` : ''}${results ? ` — ${results}` : ''}.`;
    }
    case 'confirmed':
      return `${d.by === 'mentor' ? 'El mentor' : 'El alumno'} confirmó que va.`;
    case 'status_corrected':
      return `Estado corregido por ${d.by ?? 'staff'}: de "${STATUS_LABELS[d.from] ?? d.from}" a "${STATUS_LABELS[d.to] ?? d.to}". Motivo: ${d.note ?? '—'}`;
    default:
      return event.event_type;
  }
}

function yesNo(value) {
  return value ? 'Sí' : 'No';
}

// Detalle de una reserva para staff: datos, historial completo y corrección del estado.
export default async function BookingDetailPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  if (!UUID.test(id)) notFound();

  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(id);
  if (!booking) notFound();
  const [events, sessions] = await Promise.all([repo.listBookingEvents(id), repo.listSessionsForBooking(id)]);
  const tz = displayTimezone();
  const isOpen = booking.status === 'booked' || booking.status === 'confirmed';

  return (
    <>
      <header className="page-header">
        <div>
          <div className="eyebrow"><span className="num-badge">01</span>Seguimiento</div>
          <h1 className="page-title">Reserva.</h1>
          <p className="page-subtitle">
            {booking.booking_type?.name} · {booking.mentee_name || booking.mentee_email} con {booking.mentor?.name || booking.mentor?.slug}. Horas de España.
          </p>
        </div>
        <Link className="chip" href="/reservas">← Volver a Reservas</Link>
      </header>

      {query?.ok === 'corregida' && <div className="notice notice-success" role="status">Estado corregido. Quedó anotado en el historial.</div>}
      {query?.error && <div className="notice" role="alert">{ERRORS[query.error] ?? 'No se pudo corregir.'}</div>}

      <section className="card" aria-labelledby="datos">
        <h2 className="card-title" id="datos">Datos</h2>
        <dl className="summary">
          <div><dt>Estado</dt><dd className={booking.status.includes('no_show') ? 'text-danger' : ''}>{STATUS_LABELS[booking.status] ?? booking.status}</dd></div>
          <div><dt>Cuándo</dt><dd>{formatDateTime(booking.starts_at, tz)}</dd></div>
          <div><dt>Alumno</dt><dd>{booking.mentee_name || '—'}<div className="text-muted small">{booking.mentee_email}</div></dd></div>
          <div><dt>Mentor</dt><dd>{booking.mentor?.name || booking.mentor?.slug}<div className="text-muted small">{booking.mentor?.email}</div></dd></div>
          <div><dt>Reservada el</dt><dd>{formatDateTime(booking.created_at, tz)}</dd></div>
          <div>
            <dt>Recordatorio</dt>
            <dd>
              {booking.reminder_sent_at ? `Enviado ${formatDateTime(booking.reminder_sent_at, tz)}` : 'No enviado'}
              <div className="text-muted small">
                Alumno: {booking.student_confirmed_at ? 'confirmó' : 'sin confirmar'} · Mentor: {booking.mentor_confirmed_at ? 'confirmó' : 'sin confirmar'}
              </div>
            </dd>
          </div>
          {booking.cancelled_at && <div><dt>Cancelada el</dt><dd>{formatDateTime(booking.cancelled_at, tz)}</dd></div>}
          {booking.rescheduled_to && (
            <div><dt>Reprogramada a</dt><dd><Link className="link" href={`/reservas/${booking.rescheduled_to}`}>Ver la reserva nueva</Link></dd></div>
          )}
        </dl>
        {booking.topic && <p><span className="text-muted">Tema:</span> {booking.topic}</p>}
      </section>

      <section className="card" aria-labelledby="historial">
        <h2 className="card-title" id="historial">Historial</h2>
        <p className="card-subtitle">Todo lo que pasó con esta reserva, de lo más viejo a lo más nuevo.</p>
        {events.length === 0 ? (
          <p className="text-muted">No hay eventos registrados.</p>
        ) : (
          <ol className="timeline">
            {events.map((event) => (
              <li key={event.id} className={event.event_type === 'status_corrected' ? 'is-correction' : ''}>
                <span className="timeline-when">{formatDateTime(event.occurred_at, tz)}</span>
                <span>{describeEvent(event)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card" aria-labelledby="sesiones">
        <h2 className="card-title" id="sesiones">Sesiones de 4Geeks unidas a esta reserva</h2>
        <p className="card-subtitle">La evidencia con la que se decidió el estado. Si falta una sesión que sí ocurrió, corrige el estado abajo.</p>
        {sessions.length === 0 ? (
          <p className="text-muted">Ninguna sesión unida{isOpen ? ' todavía: la reserva sigue abierta.' : '.'}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Sesión</th><th scope="col">Cuándo</th><th scope="col">Mentor presente</th><th scope="col">Alumno presente</th><th scope="col">Estado en 4Geeks</th></tr></thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>{s.id}</td>
                    <td>{s.occurred_at ? formatDateTime(s.occurred_at, tz) : '—'}</td>
                    <td>{yesNo(s.mentor_present)}</td>
                    <td>{yesNo(s.mentee_present)}</td>
                    <td className="text-muted">{s.bc_status ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="corregir">
        <h2 className="card-title" id="corregir">Corregir el estado</h2>
        {isOpen ? (
          <p className="text-muted">La reserva todavía está abierta: se cierra sola cuando termina. Se puede corregir después.</p>
        ) : (
          <>
            <p className="card-subtitle">Para cuando el cierre automático se equivocó (por ejemplo, una ausencia que en realidad se hizo por otro link). La sincronización no vuelve a tocar una reserva corregida.</p>
            <form action={correctStatus} className="form-row">
              <input type="hidden" name="bookingId" value={booking.id} />
              <label className="field">
                <span className="field-label">Estado correcto</span>
                <select className="field-input" name="status" defaultValue="" required>
                  <option value="" disabled>Elegir…</option>
                  {CORRECTABLE_STATUSES.filter((s) => s !== booking.status).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                </select>
              </label>
              <label className="field field-grow">
                <span className="field-label">Motivo</span>
                <input className="field-input" name="note" required minLength={5} maxLength={500} placeholder="El mentor confirmó que la hicieron por Zoom." />
              </label>
              <SubmitButton className="btn-primary btn-inline" pendingLabel="Guardando…">Corregir</SubmitButton>
            </form>
          </>
        )}
      </section>
    </>
  );
}
