import Link from 'next/link';
import { verifyActionToken } from '../../../src/application/reminderLinks.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { cancellationDeadline } from '../../../src/domain/booking.js';
import { meetUrlForBooking, noticeConfig } from '../../../src/application/bookingNotices.js';
import { STATUS_LABELS } from '../../../src/domain/bookingReport.js';
import { cancelWithToken } from '../actions.js';
import { STUDENT_REASONS, REASON_DETAIL_MAX } from '../../../src/domain/cancellationReasons.js';
import SubmitButton from '../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recordatorio · Panel de seguimiento 4Geeks', robots: { index: false } };

function when(iso, timeZone) {
  return new Intl.DateTimeFormat('es-ES', { timeZone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

function Shell({ badge, title, children }) {
  return (
    <main className="login-page">
      <section className="error-page">
        <div className="error-card">
          <div className="login-top">
            <span className="brand-logo">4Geeks</span>
            <span className="product-badge">Mentorías</span>
          </div>
          <div className="eyebrow"><span className="num-badge">{badge}</span>Recordatorio</div>
          <h1 className="page-title">{title}</h1>
          {children}
        </div>
      </section>
    </main>
  );
}

// Página a la que llevan los botones del recordatorio de Slack. No pide sesión: el link va firmado.
export default async function ReminderPage({ params, searchParams }) {
  const { token } = await params;
  const query = await searchParams;
  const data = verifyActionToken(token, process.env.REMINDER_LINK_SECRET);
  const booking = data ? await createBookingRepositoryFromEnv().getBooking(data.bookingId) : null;

  if (!data || !booking) {
    return (
      <Shell badge="!" title="Este link ya no sirve.">
        <p className="page-subtitle">Venció o está incompleto. Puedes ver y cancelar tus mentorías entrando a la app.</p>
        <div className="error-actions"><Link className="btn-primary" href="/mis-reservas">Ir a mis reservas</Link></div>
      </Shell>
    );
  }

  const config = noticeConfig();
  const isMentor = data.role === 'mentor';
  const timezone = isMentor ? (booking.mentor?.timezone || 'Europe/Madrid') : (booking.mentee_timezone || config.appTimezone);
  const other = isMentor ? (booking.mentee_name || booking.mentee_email) : (booking.mentor?.name || 'tu mentor');
  const summary = (
    <dl className="summary">
      <div><dt>Mentoría</dt><dd>{booking.booking_type?.name} con {other}</dd></div>
      <div><dt>Cuándo</dt><dd className="capitalize">{when(booking.starts_at, timezone)} ({timezone.split('/').pop().replaceAll('_', ' ')})</dd></div>
    </dl>
  );
  const home = isMentor ? '/mi-agenda' : '/mis-reservas';
  const isOpen = booking.status === 'booked' || booking.status === 'confirmed';
  const notStarted = new Date(booking.starts_at).getTime() > Date.now();

  // La reserva ya se canceló o se cerró (aquí o en otro lugar).
  if (!isOpen) {
    const cancelledHere = query?.ok === 'cancelada' || query?.ok === 'cancelada-tarde';
    return (
      <Shell badge={cancelledHere ? '✓' : '!'} title={cancelledHere ? 'Mentoría cancelada.' : 'Esta mentoría ya no está activa.'}>
        {summary}
        <p className="page-subtitle">
          {query?.ok === 'cancelada-tarde' && 'Quedó registrada como cancelación tarde. '}
          {cancelledHere
            ? `Le avisamos a ${other}${isMentor ? ' para que elija otro horario' : ' y el horario volvió a quedar libre'}.`
            : `Estado: ${STATUS_LABELS[booking.status] ?? booking.status}.`}
        </p>
        <div className="error-actions"><Link className="btn-secondary" href={home}>Abrir la app</Link></div>
      </Shell>
    );
  }

  if (data.action === 'confirm') {
    const confirmed = Boolean(isMentor ? booking.mentor_confirmed_at : booking.student_confirmed_at);
    return (
      <Shell badge={confirmed ? '✓' : '!'} title={confirmed ? 'Asistencia confirmada.' : 'No se pudo confirmar.'}>
        {summary}
        <p className="page-subtitle">
          {confirmed ? `Listo: ${other} va a ver que confirmaste.` : 'Vuelve a tocar el botón del recordatorio o entra a la app.'}
        </p>
        <div className="error-actions">
          {confirmed && <a className="btn-primary" href={meetUrlForBooking(booking, config)} target="_blank" rel="noopener noreferrer">Link para entrar</a>}
          <Link className="btn-secondary" href={home}>Abrir la app</Link>
        </div>
      </Shell>
    );
  }

  // Cancelar: se pide confirmación y se avisa si va a contar como tarde.
  const deadline = cancellationDeadline(booking, new Date(), booking.booking_type);
  return (
    <Shell badge="?" title="¿Cancelar esta mentoría?">
      {summary}
      {query?.error === 'motivo' && <p className="notice" role="alert">Elige el motivo de la cancelación. Si es "Otro motivo", cuéntanos cuál.</p>}
      {query?.error && query.error !== 'motivo' && <p className="notice" role="alert">No se pudo cancelar: la mentoría ya empezó o ya estaba cancelada.</p>}
      {!notStarted && <p className="notice" role="alert">La mentoría ya empezó: no se puede cancelar.</p>}
      {notStarted && !isMentor && deadline.late && (
        <p className="notice" role="alert">Faltan menos de {deadline.hours} h para que empiece: va a quedar registrada como <strong>cancelación tarde</strong>.</p>
      )}
      {notStarted && !isMentor && !deadline.late && (
        <p className="page-subtitle">Estás a tiempo: no cuenta como cancelación tarde.</p>
      )}
      {notStarted && isMentor && (
        <p className="page-subtitle">Queda registrada como cancelada por el mentor y le avisamos al alumno para que elija otro horario.</p>
      )}
      {notStarted ? (
        <form action={cancelWithToken} className="stack reason-form">
          <input type="hidden" name="token" value={token} />
          {!isMentor && (
            <label className="field">
              <span className="field-label">¿Por qué la cancelas?</span>
              <select className="field-input" name="reason" required defaultValue="">
                <option value="" disabled>Elige un motivo</option>
                {STUDENT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field-label">{isMentor ? 'Motivo (opcional, se lo contamos al alumno)' : 'Algo más que quieras contar (opcional)'}</span>
            <textarea className="field-input" name="reasonDetail" rows={2} maxLength={REASON_DETAIL_MAX} />
          </label>
          <div className="error-actions">
            <SubmitButton className="btn-danger" pendingLabel="Cancelando…">Sí, cancelar</SubmitButton>
            <Link className="btn-secondary" href={home}>No, mantenerla</Link>
          </div>
        </form>
      ) : (
        <div className="error-actions"><Link className="btn-secondary" href={home}>Volver</Link></div>
      )}
    </Shell>
  );
}
