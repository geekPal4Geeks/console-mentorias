// Textos de los mensajes de Slack. Funciones puras: fechas y zonas horarias llegan como parámetro.
import { localDate } from './availability.js';

function when(iso, timeZone) {
  const text = new Intl.DateTimeFormat('es-ES', {
    timeZone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function zoneName(timeZone) {
  return timeZone.split('/').pop().replaceAll('_', ' ');
}

/**
 * Mensajes al reservar (o reprogramar) para el alumno y el mentor, en formato mrkdwn de Slack.
 * Cada uno ve la hora en su propia zona horaria.
 */
export function bookingCreatedMessages({
  typeName, mentorName, menteeName, startsAt, studentTimezone, mentorTimezone, topic, myBookingsUrl, agendaUrl, meetUrl, rescheduled = false,
}) {
  const action = rescheduled ? 'Reprogramaste' : 'Reservaste';
  const student = [
    `:calendar: *${action} una mentoría de ${typeName}* con ${mentorName}.`,
    `*Cuándo:* ${when(startsAt, studentTimezone)} (hora de ${zoneName(studentTimezone)})`,
    `*Para entrar:* <${meetUrl}|${meetUrl}>`,
    `Si necesitas cancelarla o cambiarla: <${myBookingsUrl}|Mis reservas>`,
  ].join('\n');

  const mentor = [
    `:calendar: *${rescheduled ? 'Te reprogramaron' : 'Te reservaron'} una mentoría de ${typeName}* con ${menteeName}.`,
    `*Cuándo:* ${when(startsAt, mentorTimezone)} (hora de ${zoneName(mentorTimezone)})`,
    topic ? `*Tema:* ${topic}` : null,
    `*Para entrar:* <${meetUrl}|${meetUrl}>`,
    `Tu agenda: <${agendaUrl}|Mi agenda>`,
  ].filter(Boolean).join('\n');

  return { student, mentor };
}

/**
 * Aviso de cancelación para la otra persona.
 * - Cancela el alumno → mensaje al mentor (con su hora).
 * - Cancela el mentor → mensaje al alumno (con su hora y el link para reservar otro horario).
 */
export function bookingCancelledMessage({ cancelledBy, typeName, mentorName, menteeName, startsAt, timezone, late = false, reason = null, rebookUrl, agendaUrl }) {
  if (cancelledBy === 'student') {
    return [
      `:x: *${menteeName} canceló su mentoría de ${typeName}.*`,
      `*Era:* ${when(startsAt, timezone)} (hora de ${zoneName(timezone)})`,
      reason ? `*Motivo:* ${reason}` : null,
      late ? 'La canceló con poca anticipación (queda registrada como cancelación tarde).' : null,
      `Ese horario vuelve a estar libre en <${agendaUrl}|tu agenda>.`,
    ].filter(Boolean).join('\n');
  }
  return [
    `:x: *${mentorName} canceló tu mentoría de ${typeName}.*`,
    `*Era:* ${when(startsAt, timezone)} (hora de ${zoneName(timezone)})`,
    reason ? `*Motivo:* ${reason}` : null,
    `Puedes reservar otro horario aquí: <${rebookUrl}|Reservar de nuevo>`,
  ].filter(Boolean).join('\n');
}

function clock(iso, timeZone) {
  return new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** "hoy", "mañana" o "el lunes 16 de noviembre", según el día de `iso` visto desde `now` en esa zona. */
function dayWord(iso, now, timeZone) {
  const day = localDate(new Date(iso).getTime(), timeZone);
  if (now) {
    const nowMs = new Date(now).getTime();
    if (day === localDate(nowMs, timeZone)) return 'hoy';
    if (day === localDate(nowMs + 24 * 60 * 60 * 1000, timeZone)) return 'mañana';
  }
  return `el ${new Intl.DateTimeFormat('es-ES', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))}`;
}

/** "las 05:00" si es el mismo día que `now`; si no, "mañana a las 05:00". */
function deadlineWord(iso, now, timeZone) {
  const word = dayWord(iso, now, timeZone);
  return word === 'hoy' ? `las ${clock(iso, timeZone)}` : `${word} a las ${clock(iso, timeZone)}`;
}

/**
 * Recordatorio antes de la mentoría, para el alumno (`role: 'student'`) o el mentor (`role: 'mentor'`).
 * Devuelve { text, blocks }: `blocks` lleva los botones Confirmar / Cancelar (abren la app);
 * `text` es lo que Slack muestra en la notificación y donde no hay bloques.
 * `now`: para decir si es hoy o mañana. `cancelDeadline` (ISO): solo para el alumno, para decirle si cancelar ahora cuenta como tarde.
 */
export function bookingReminderMessage({
  role, typeName, mentorName, menteeName, startsAt, timezone, topic, meetUrl, confirmUrl, cancelUrl, cancelDeadline = null, now = null,
}) {
  const other = role === 'student' ? mentorName : menteeName;
  const lines = [
    `:alarm_clock: *Recordatorio: tu mentoría de ${typeName} con ${other} es ${dayWord(startsAt, now, timezone)} a las ${clock(startsAt, timezone)}* (hora de ${zoneName(timezone)}).`,
    role === 'mentor' && topic ? `*Tema:* ${topic}` : null,
    `*Para entrar:* <${meetUrl}|${meetUrl}>`,
  ];
  if (role === 'student' && cancelDeadline && now) {
    const late = new Date(now).getTime() > new Date(cancelDeadline).getTime();
    lines.push(late
      ? 'Si no puedes ir, cancela igual para avisarle a tu mentor. A esta hora queda registrada como cancelación tarde.'
      : `Si no puedes ir, cancela antes de ${deadlineWord(cancelDeadline, now, timezone)} para que no cuente como cancelación tarde.`);
  }
  if (role === 'mentor') lines.push('Si no puedes, cancela para que le avisemos al alumno y pueda elegir otro horario.');
  const body = lines.filter(Boolean).join('\n');

  return {
    text: `${body}\nConfirmar: ${confirmUrl}\nCancelar: ${cancelUrl}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: body } },
      {
        type: 'actions',
        elements: [
          { type: 'button', action_id: 'confirmar', style: 'primary', text: { type: 'plain_text', text: 'Confirmar asistencia' }, url: confirmUrl },
          { type: 'button', action_id: 'cancelar', style: 'danger', text: { type: 'plain_text', text: 'Cancelar' }, url: cancelUrl },
        ],
      },
    ],
  };
}
