// Avisos por Slack de las reservas (creada, cancelada). Todo es "mejor esfuerzo": si Slack falla,
// la reserva o la cancelación quedan igual. Lo usan las acciones de la web y el proceso programado,
// así que no depende de Next.js.
import { createSlackClient } from '../integrations/slackClient.js';
import { createNotionSlackDirectory } from '../integrations/notionSlackDirectory.js';
import { notifyByEmail, chainResolvers } from './notifyBooking.js';
import { bookingCreatedMessages, bookingCancelledMessage } from '../domain/notifications.js';
import { meetingUrl } from '../domain/calendarLinks.js';

export function noticeConfig(env = process.env) {
  return {
    appUrl: (env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
    appTimezone: env.APP_TIMEZONE || 'Europe/Madrid',
    meetingTemplate: env.MEETING_URL_TEMPLATE || 'https://s.4geeks.com/mentor/meet/{slug}',
  };
}

/** Link del meet de una reserva (con su mentor y su tipo ya cargados). */
export function meetUrlForBooking(booking, config = noticeConfig()) {
  return meetingUrl(config.meetingTemplate, { slug: booking.mentor?.slug ?? '', serviceSlug: booking.booking_type?.service_slug });
}

/**
 * Envía por Slack, buscando primero el Slack ID en Notion y después en Slack por email.
 * Devuelve una función `send(recipients)` o null si no hay token del bot.
 */
export function createSlackSenderFromEnv(env = process.env, log = (message) => console.warn(message)) {
  const token = env.SLACK_BOT_TOKEN;
  if (!token) return null;
  const slack = createSlackClient({ token });
  const resolvers = [];
  // Alumnos: el Slack ID está en la base de alumnos de Notion. Mentores (y quien no esté ahí): Slack por email.
  if (env.NOTION_API_TOKEN && env.NOTION_DATABASE_STUDENTS_ID) {
    const notion = createNotionSlackDirectory({ token: env.NOTION_API_TOKEN, databaseId: env.NOTION_DATABASE_STUDENTS_ID });
    resolvers.push({ name: 'notion', find: (email) => notion.findSlackIdByEmail(email) });
  }
  resolvers.push({ name: 'slack', find: (email) => slack.lookupUserIdByEmail(email) });
  const resolveUserId = chainResolvers(resolvers, log);
  return (recipients) => notifyByEmail({ slack, resolveUserId, recipients, log });
}

/** Avisa a la otra persona que se canceló la mentoría. `booking` trae su mentor y su tipo. */
export async function notifyCancellation({ repo, booking, cancelledBy, late = false, reason = null, send = createSlackSenderFromEnv(), config = noticeConfig() }) {
  if (!send) return;
  try {
    const common = {
      cancelledBy,
      typeName: booking.booking_type?.name ?? 'mentoría',
      mentorName: booking.mentor?.name || booking.mentor?.slug,
      menteeName: booking.mentee_name || booking.mentee_email,
      startsAt: booking.starts_at,
      late,
      reason,
    };
    const recipient = cancelledBy === 'student'
      ? {
        role: 'mentor',
        email: booking.mentor?.email,
        text: bookingCancelledMessage({ ...common, timezone: booking.mentor?.timezone || 'Europe/Madrid', agendaUrl: `${config.appUrl}/mi-agenda` }),
      }
      : {
        role: 'alumno',
        email: booking.mentee_email,
        text: bookingCancelledMessage({
          ...common,
          timezone: booking.mentee_timezone || config.appTimezone,
          rebookUrl: `${config.appUrl}/reservar/${booking.mentor?.slug}?tipo=${booking.booking_type_id}`,
        }),
      };
    const results = await send([recipient]);
    await repo.addEvent(booking.id, 'slack_notified', { results, reason: 'cancelled' });
  } catch (error) {
    console.warn(`Slack: aviso de cancelación no enviado: ${error.message}`);
  }
}

/** Avisa al alumno y al mentor que hay una reserva nueva (o reprogramada). */
export async function notifyBookingCreated({
  repo, bookingId, student, mentor, bookingType, slot, topic, studentTimezone, rescheduled,
  send = createSlackSenderFromEnv(), config = noticeConfig(),
}) {
  if (!send) return;
  try {
    const messages = bookingCreatedMessages({
      typeName: bookingType.name,
      mentorName: mentor.name || mentor.slug,
      menteeName: student.name,
      startsAt: slot.startsAt,
      studentTimezone,
      mentorTimezone: mentor.timezone || 'Europe/Madrid',
      topic,
      myBookingsUrl: `${config.appUrl}/mis-reservas`,
      agendaUrl: `${config.appUrl}/mi-agenda`,
      meetUrl: meetingUrl(config.meetingTemplate, { slug: mentor.slug, serviceSlug: bookingType.service_slug }),
      rescheduled,
    });
    const results = await send([
      { role: 'alumno', email: student.email, text: messages.student },
      { role: 'mentor', email: mentor.email, text: messages.mentor },
    ]);
    await repo.addEvent(bookingId, 'slack_notified', { results });
  } catch (error) {
    console.warn(`Slack: aviso de reserva no enviado: ${error.message}`);
  }
}
