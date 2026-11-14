// Google Calendar de cada mentor: ocupado/libre y eventos de las mentorías con el alumno invitado.
// Todo es "mejor esfuerzo": si Google falla, las reservas siguen funcionando sin calendario.
import { createGoogleClient } from '../integrations/google/googleCalendar.js';
import { decryptToken } from '../integrations/google/tokenCrypto.js';

export function createMentorGoogle({ repo, google, secret, log = () => {} }) {
  async function session(userId) {
    const connection = await repo.getGoogleConnection(userId);
    if (!connection) return null;
    try {
      const accessToken = await google.refreshAccessToken(decryptToken(connection.refresh_token_enc, secret));
      return { accessToken, calendarId: connection.calendar_id, email: connection.google_email };
    } catch (error) {
      const message = error.code === 'invalid_grant'
        ? 'Google desconectó tu cuenta. Vuelve a conectarla.'
        : `No pudimos usar tu Google Calendar: ${error.message}`;
      await repo.setGoogleConnectionError(userId, message).catch(() => {});
      log(`Google: ${message}`);
      return null;
    }
  }

  return {
    /** Bloques ocupados del calendario principal del mentor, para no ofrecerlos como turnos. */
    async busy(userId, fromIso, toIso) {
      if (!userId) return [];
      const s = await session(userId);
      if (!s) return [];
      try {
        return await google.queryBusy(s.accessToken, { timeMin: fromIso, timeMax: toIso });
      } catch (error) {
        log(`Google: no se pudo leer ocupado/libre: ${error.message}`);
        return [];
      }
    },

    /** Crea el evento en el calendario "Mentorías 4Geeks" del mentor; Google invita al alumno. */
    async createEventForBooking(userId, bookingId, event) {
      if (!userId) return null;
      const s = await session(userId);
      if (!s?.calendarId) return null;
      try {
        const created = await google.createEvent(s.accessToken, s.calendarId, event);
        await repo.setBookingGoogleEvent(bookingId, s.calendarId, created.id);
        return created.id;
      } catch (error) {
        log(`Google: no se pudo crear el evento: ${error.message}`);
        return null;
      }
    },

    /** Borra el evento de una reserva cancelada o reprogramada; Google le avisa al alumno. */
    async deleteEventForBooking(userId, booking) {
      if (!userId || !booking?.google_event_id) return;
      const s = await session(userId);
      if (!s) return;
      try {
        await google.deleteEvent(s.accessToken, booking.google_calendar_id, booking.google_event_id);
      } catch (error) {
        log(`Google: no se pudo borrar el evento: ${error.message}`);
      }
    },
  };
}

export function googleConfigFromEnv(env = process.env) {
  const appUrl = (env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_TOKEN_SECRET) return null;
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: `${appUrl}/api/google/callback`,
    secret: env.GOOGLE_TOKEN_SECRET,
  };
}

/** null si Google no está configurado: la app funciona igual sin calendario. */
export function createMentorGoogleFromEnv(repo, log = (m) => console.warn(m)) {
  const config = googleConfigFromEnv();
  if (!config) return null;
  return createMentorGoogle({ repo, google: createGoogleClient(config), secret: config.secret, log });
}
