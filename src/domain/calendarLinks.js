// Links para entrar a la mentoría y para agregarla a Google Calendar. Funciones puras.

/**
 * Link del meet de 4Geeks para un perfil de mentor.
 * `template` usa {slug} y opcionalmente {service}, p. ej. "https://4geeks.com/mentor/meet/{slug}".
 */
export function meetingUrl(template, { slug, serviceSlug }) {
  return template.replaceAll('{slug}', encodeURIComponent(slug)).replaceAll('{service}', encodeURIComponent(serviceSlug ?? ''));
}

function toGoogleDate(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Link "Agregar a Google Calendar": abre el evento ya armado, sin pedir permisos. */
export function googleCalendarUrl({ title, startsAt, endsAt, details, location }) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${toGoogleDate(startsAt)}/${toGoogleDate(endsAt)}`,
  });
  if (details) params.set('details', details);
  if (location) params.set('location', location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

/**
 * Link "Agregar a Outlook". `kind`: 'live' (Outlook.com / Hotmail) u 'office' (Microsoft 365, cuentas de trabajo).
 */
export function outlookCalendarUrl({ title, startsAt, endsAt, details, location, kind = 'live' }) {
  const host = kind === 'office' ? 'https://outlook.office.com' : 'https://outlook.live.com';
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: title,
    startdt: new Date(startsAt).toISOString(),
    enddt: new Date(endsAt).toISOString(),
  });
  if (details) params.set('body', details);
  if (location) params.set('location', location);
  return `${host}/calendar/0/deeplink/compose?${params}`;
}

function icsEscape(text) {
  return String(text ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Archivo .ics (Apple Calendar y cualquier otro calendario). */
export function icsContent({ uid, title, startsAt, endsAt, details, location, now = new Date() }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//4Geeks//Mentorias//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@mentorias.4geeks`,
    `DTSTAMP:${toGoogleDate(now)}`,
    `DTSTART:${toGoogleDate(startsAt)}`,
    `DTEND:${toGoogleDate(endsAt)}`,
    `SUMMARY:${icsEscape(title)}`,
    details ? `DESCRIPTION:${icsEscape(details)}` : null,
    location ? `LOCATION:${icsEscape(location)}` : null,
    location ? `URL:${location}` : null,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].filter((line) => line !== null).join('\r\n');
}

/** Todos los links para agregar una mentoría a un calendario. */
export function calendarLinks(event, icsUrl) {
  return {
    google: googleCalendarUrl(event),
    outlook: outlookCalendarUrl({ ...event, kind: 'live' }),
    office: outlookCalendarUrl({ ...event, kind: 'office' }),
    ics: icsUrl,
  };
}
