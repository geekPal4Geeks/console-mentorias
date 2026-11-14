// Acciones de una reserva: "Entrar" a la vista solo cuando sirve, el resto en un menú "⋯".
import Link from 'next/link';
import ActionsMenu from './ActionsMenu.js';
import CancelBooking from '../ui/CancelBooking.js';

const JOIN_BEFORE_MINUTES = 15;

export function canJoinNow(startsAt, endsAt, now = new Date()) {
  const nowMs = new Date(now).getTime();
  return nowMs >= new Date(startsAt).getTime() - JOIN_BEFORE_MINUTES * 60 * 1000 && nowMs <= new Date(endsAt).getTime();
}

/** Opciones para agregar la mentoría a un calendario (o el aviso de que ya está). */
export function CalendarOptions({ calendars, inCalendarNote }) {
  if (inCalendarNote) return <span className="menu-note">✓ {inCalendarNote}</span>;
  return (
    <>
      <span className="menu-label">Agregar a mi calendario</span>
      <a role="menuitem" href={calendars.google} target="_blank" rel="noopener noreferrer">Google Calendar</a>
      <a role="menuitem" href={calendars.outlook} target="_blank" rel="noopener noreferrer">Outlook</a>
      <a role="menuitem" href={calendars.ics}>Apple u otro (.ics)</a>
    </>
  );
}

/**
 * `inCalendarNote`: si la reserva ya tiene su evento en Google (el mentor lo tiene en su calendario
 * y el alumno recibió la invitación), se muestra ese aviso en lugar de las opciones de calendario.
 * `cancel`: datos del diálogo de confirmación (ver CancelBooking).
 */
export default function BookingActions({ bookingId, startsAt, endsAt, meetUrl, calendars, inCalendarNote, rescheduleUrl, cancelAction, cancel = {}, now }) {
  const joinable = canJoinNow(startsAt, endsAt, now);
  return (
    <div className="row-actions">
      {joinable && (
        <a className="btn-join" href={meetUrl} target="_blank" rel="noopener noreferrer">Entrar</a>
      )}
      <ActionsMenu>
        {!joinable && (
          <a role="menuitem" href={meetUrl} target="_blank" rel="noopener noreferrer">Link para entrar</a>
        )}
        <CalendarOptions calendars={calendars} inCalendarNote={inCalendarNote} />
        <span className="menu-separator" />
        {rescheduleUrl && <Link role="menuitem" href={rescheduleUrl}>Reprogramar</Link>}
        <CancelBooking bookingId={bookingId} action={cancelAction} triggerRole="menuitem" {...cancel} />
      </ActionsMenu>
    </div>
  );
}
