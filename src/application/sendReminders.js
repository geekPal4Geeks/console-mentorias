// Manda el recordatorio por Slack de las mentorías que están por empezar, al alumno y al mentor,
// con los botones Confirmar / Cancelar. Lo corre el proceso programado después de cada sincronización.
import { reminderDueHours, reminderHoursFor, DEFAULT_REMINDER_HOURS, MOCK_REMINDER_HOURS } from '../domain/reminders.js';
import { bookingReminderMessage } from '../domain/notifications.js';
import { cancellationDeadline } from '../domain/booking.js';
import { reminderLinks } from './reminderLinks.js';

const HOUR = 60 * 60 * 1000;

/**
 * `repo` necesita: listBookingsForReminder(fromIso, toIso), claimReminder(id, nowIso), addEvent(id, type, detail).
 * `send(recipients)` manda por Slack (ver bookingNotices); `meetUrlFor(booking)` arma el link del meet.
 * `hoursBefore`: anticipación general (2 h); `mockHoursBefore`: la de las mock interviews (el día antes).
 */
export async function sendDueReminders({
  repo, now, send, secret, appUrl, appTimezone = 'Europe/Madrid', meetUrlFor,
  hoursBefore = DEFAULT_REMINDER_HOURS, mockHoursBefore = MOCK_REMINDER_HOURS, log = () => {},
}) {
  if (!send) {
    log('Recordatorios: no se mandan porque falta SLACK_BOT_TOKEN.');
    return { sent: 0, skipped: 'sin-slack' };
  }
  if (!secret) {
    log('Recordatorios: no se mandan porque falta REMINDER_LINK_SECRET (firma los botones Confirmar / Cancelar).');
    return { sent: 0, skipped: 'sin-secreto' };
  }
  const nowMs = new Date(now).getTime();
  const nowIso = new Date(nowMs).toISOString();
  const rows = await repo.listBookingsForReminder(nowIso, new Date(nowMs + Math.max(hoursBefore, mockHoursBefore) * HOUR).toISOString());

  let sent = 0;
  for (const booking of rows) {
    const typeHours = reminderHoursFor(booking.booking_type, { defaultHours: hoursBefore, mockHours: mockHoursBefore });
    const dueHours = reminderDueHours(booking, now, { hoursBefore: typeHours, fallbackHours: hoursBefore });
    if (dueHours === null) continue;
    // Se marca antes de mandar: si dos corridas se pisan, solo una lo envía.
    if (!(await repo.claimReminder(booking.id, nowIso))) continue;

    const common = {
      typeName: booking.booking_type?.name ?? 'mentoría',
      mentorName: booking.mentor?.name || booking.mentor?.slug,
      menteeName: booking.mentee_name || booking.mentee_email,
      startsAt: booking.starts_at,
      topic: booking.topic,
      meetUrl: meetUrlFor(booking),
    };
    const linksFor = (role) => reminderLinks({ appUrl, bookingId: booking.id, role, expiresAt: booking.ends_at }, secret);
    const student = bookingReminderMessage({
      ...common, ...linksFor('student'), role: 'student',
      timezone: booking.mentee_timezone || appTimezone,
      cancelDeadline: cancellationDeadline(booking, now, booking.booking_type).deadline,
      now,
    });
    const mentor = bookingReminderMessage({
      ...common, ...linksFor('mentor'), role: 'mentor', timezone: booking.mentor?.timezone || 'Europe/Madrid', now,
    });

    try {
      const results = await send([
        { role: 'alumno', email: booking.mentee_email, ...student },
        { role: 'mentor', email: booking.mentor?.email, ...mentor },
      ]);
      await repo.addEvent(booking.id, 'reminder_sent', { results, hoursBefore: dueHours });
      sent += 1;
    } catch (error) {
      log(`Recordatorios: falló el de la reserva ${booking.id}: ${error.message}`);
    }
  }
  log(`Recordatorios enviados: ${sent}.`);
  return { sent };
}
