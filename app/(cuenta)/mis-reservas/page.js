import Link from 'next/link';
import { requireUser, mentorProfilesFor, formatDateTime, formatDay, formatTime, meetingTemplate } from '../../../src/web/currentUser.js';
import { meetingUrl, calendarLinks } from '../../../src/domain/calendarLinks.js';
import { viewerTimezone, timezoneLabel } from '../../../src/web/timezone.js';
import { createBookingRepositoryFromEnv } from '../../../src/integrations/bookingRepository.js';
import { canStudentCancel, cancellationDeadline } from '../../../src/domain/booking.js';
import { cancelMyBooking } from '../actions.js';
import ActionsMenu from '../ActionsMenu.js';
import { canJoinNow, CalendarOptions } from '../BookingActions.js';
import CancelBooking from '../../ui/CancelBooking.js';
import { STUDENT_REASONS } from '../../../src/domain/cancellationReasons.js';

export const dynamic = 'force-dynamic';

const STATUS_LABEL = {
  booked: 'Reservada',
  confirmed: 'Confirmada',
  rescheduled: 'Reprogramada',
  cancelled_by_student_on_time: 'Cancelada a tiempo',
  cancelled_by_student_late: 'Cancelada tarde',
  cancelled_by_mentor: 'Cancelada por el mentor',
  completed: 'Realizada',
  completed_late: 'Realizada con retraso',
  student_no_show: 'No te presentaste',
  mentor_no_show: 'El mentor no se presentó',
  both_no_show: 'Nadie se presentó',
};

function statusTone(status) {
  if (status === 'completed' || status === 'completed_late') return 'status-ok';
  if (status.includes('no_show') || status === 'cancelled_by_student_late') return 'status-bad';
  return 'status-neutral';
}

function linksFor(b) {
  const meet = meetingUrl(meetingTemplate(), { slug: b.mentor?.slug ?? '', serviceSlug: b.booking_type?.service_slug });
  const calendars = calendarLinks({
    title: `Mentoría ${b.booking_type?.name ?? ''} con ${b.mentor?.name ?? 'tu mentor'}`,
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    details: `Tema: ${b.topic ?? ''}\nEntrar: ${meet}`,
    location: meet,
  }, `/mis-reservas/ics/${b.id}`);
  return { meet, calendars };
}

const MESSAGES = {
  reprogramada: 'Listo, cambiaste el horario de tu mentoría.',
  reservada: 'Listo, tu mentoría quedó reservada.',
  cancelada: 'Cancelaste la reserva.',
  'cancelada-tarde': 'Cancelaste la reserva con poca anticipación: queda registrada como cancelación tarde.',
};

export default async function MyBookingsPage({ searchParams }) {
  const query = await searchParams;
  const { user } = await requireUser('/mis-reservas');
  const repo = createBookingRepositoryFromEnv();
  const bookings = await repo.listBookingsForMentee(user.id);
  const tz = await viewerTimezone();
  const isMentor = (await mentorProfilesFor(user)).length > 0;
  const now = new Date();

  // Próximas: abiertas y que todavía no terminaron, de la más cercana a la más lejana.
  const upcoming = bookings
    .filter((b) => (b.status === 'booked' || b.status === 'confirmed') && new Date(b.ends_at).getTime() >= now.getTime())
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const upcomingIds = new Set(upcoming.map((b) => b.id));
  const history = bookings.filter((b) => !upcomingIds.has(b.id));
  const justBooked = (query?.ok === 'reservada' || query?.ok === 'reprogramada') ? bookings.find((b) => b.id === query.id) : null;

  return (
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">01</span>Mis reservas</div>
        <h1 className="page-title">Hola, {user.name.split(' ')[0]}.</h1>
        <p className="page-subtitle">
          {isMentor ? 'Las mentorías que reservaste como alumno.' : 'Tus mentorías reservadas.'} Horas en tu zona: {timezoneLabel(tz)}.
        </p>
        {isMentor && (
          <p className="page-subtitle">Las mentorías que te reservaron a ti están en <Link className="link" href="/mi-agenda">Mi agenda</Link>.</p>
        )}
      </header>

      {query?.ok && MESSAGES[query.ok] && (
        <div className="notice notice-success" role="status">
          {MESSAGES[query.ok]}
          {query.mock && (query.ok === 'cancelada' || query.ok === 'cancelada-tarde') && <> Recuerda reservar otra fecha para tu mock interview: la necesitas para seguir con tu proceso de carreras.</>}
          {justBooked && (query.invitacion || justBooked.google_event_id) && (
            <> Te va a llegar la invitación de calendario a {justBooked.mentee_email}.</>
          )}
          {justBooked && !query.invitacion && !justBooked.google_event_id && (
            <>
              {' '}Agrégala a tu calendario para recibir un recordatorio:{' '}
              <a className="link" href={linksFor(justBooked).calendars.google} target="_blank" rel="noopener noreferrer">Google</a>{' · '}
              <a className="link" href={linksFor(justBooked).calendars.outlook} target="_blank" rel="noopener noreferrer">Outlook</a>{' · '}
              <a className="link" href={linksFor(justBooked).calendars.ics}>Apple u otro</a>
            </>
          )}
        </div>
      )}
      {query?.error && (
        <div className="notice" role="alert">
          {query.error === 'reprogramar' ? 'Esa reserva ya no se puede reprogramar.'
            : query.error === 'motivo' ? 'Para cancelar, elige el motivo. Si es "Otro motivo", cuéntanos cuál.'
              : 'No se pudo cancelar esa reserva.'}
        </div>
      )}

      <section aria-labelledby="proximas" className="stack">
        <h2 className="section-title" id="proximas">Próximas <span className="count-badge">{upcoming.length}</span></h2>
        {upcoming.length === 0 ? (
          <div className="card text-muted">
            No tienes mentorías próximas. Para reservar una, entra con el link de reservas que te pasó tu mentor.
          </div>
        ) : (
          <ul className="booking-cards">
            {upcoming.map((b) => {
              const { meet, calendars } = linksFor(b);
              const joinable = canJoinNow(b.starts_at, b.ends_at, now);
              const cancellable = canStudentCancel(b, now);
              const deadline = cancellationDeadline(b, now, b.booking_type);
              return (
                <li key={b.id} className={`card booking-item${joinable ? ' is-now' : ''}`}>
                  <div className="booking-item-when">
                    <span className="booking-item-day capitalize">{formatDay(b.starts_at, tz)}</span>
                    <span className="booking-item-time">{formatTime(b.starts_at, tz)}</span>
                  </div>
                  <div className="booking-item-body">
                    <h3 className="booking-item-title">{b.booking_type?.name} con {b.mentor?.name ?? 'tu mentor'}</h3>
                    <p className="text-muted booking-item-meta">
                      {b.booking_type?.duration_minutes ? `${b.booking_type.duration_minutes} min · ` : ''}
                      {b.google_event_id ? 'Invitación enviada a tu email' : 'Todavía no está en tu calendario'}
                    </p>
                    {b.topic && <p className="booking-item-topic"><span className="text-muted">Tema:</span> {b.topic}</p>}
                    {(b.student_confirmed_at || b.mentor_confirmed_at) && (
                      <p className="booking-item-confirm">
                        {b.student_confirmed_at && <span className="status-badge status-ok">✓ Confirmaste que vas</span>}
                        {b.mentor_confirmed_at && <span className="status-badge status-ok">✓ Tu mentor confirmó</span>}
                      </p>
                    )}
                  </div>
                  <div className="booking-item-actions">
                    {joinable ? (
                      <a className="btn-join btn-join-large" href={meet} target="_blank" rel="noopener noreferrer">Entrar ahora</a>
                    ) : (
                      <span className="text-muted small">El botón para entrar aparece 15 min antes.</span>
                    )}
                    <div className="booking-item-links">
                      {cancellable && (
                        <Link className="link" href={`/reservar/${b.mentor?.slug}?tipo=${b.booking_type_id}&reprogramar=${b.id}`}>Reprogramar</Link>
                      )}
                      {cancellable && (
                        <CancelBooking
                          bookingId={b.id}
                          action={cancelMyBooking}
                          reasons={STUDENT_REASONS}
                          triggerLabel="Cancelar"
                          triggerClassName="link-button link-danger"
                          summary={`${b.booking_type?.name ?? 'Mentoría'} con ${b.mentor?.name ?? 'tu mentor'}, ${formatDateTime(b.starts_at, tz)}.`}
                          deadlineIso={deadline.deadline}
                          deadlineLabel={formatDateTime(deadline.deadline, tz)}
                          lateHours={deadline.hours}
                          note="Le avisamos a tu mentor y el horario vuelve a quedar libre."
                        />
                      )}
                      <ActionsMenu label="Calendario y link">
                        <a role="menuitem" href={meet} target="_blank" rel="noopener noreferrer">Link para entrar</a>
                        <CalendarOptions calendars={calendars} inCalendarNote={b.google_event_id ? 'Te enviamos la invitación a tu email' : null} />
                      </ActionsMenu>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className="card collapsible" open={upcoming.length === 0 && history.length > 0}>
        <summary className="collapsible-summary">
          <h2 className="card-title">Historial</h2>
          <span className="count-badge">{history.length}</span>
        </summary>
        {history.length === 0 ? (
          <p className="text-muted">Todavía no tienes mentorías pasadas.</p>
        ) : (
          <ul className="history-list">
            {history.map((b) => (
              <li key={b.id}>
                <span className="history-when">{formatDateTime(b.starts_at, tz)}</span>
                <span className="history-what">{b.booking_type?.name} con {b.mentor?.name ?? 'tu mentor'}</span>
                <span className={`status-badge ${statusTone(b.status)}`}>{STATUS_LABEL[b.status] ?? b.status}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </>
  );
}
