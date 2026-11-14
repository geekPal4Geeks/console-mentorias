// Cliente de Google (OAuth + Calendar) con fetch inyectable. Solo servidor.
// Permisos: libre/ocupado del calendario principal y un calendario propio de la app ("Mentorías 4Geeks").

export const GOOGLE_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.app.created',
];

export function buildAuthUrl({ clientId, redirectUri, state, loginHint }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  if (loginHint) params.set('login_hint', loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Datos del evento de una mentoría, con el alumno invitado. */
export function buildBookingEvent({ title, description, startsAt, endsAt, meetUrl, studentEmail, studentName }) {
  return {
    summary: title,
    description,
    location: meetUrl,
    start: { dateTime: new Date(startsAt).toISOString() },
    end: { dateTime: new Date(endsAt).toISOString() },
    attendees: studentEmail ? [{ email: studentEmail, displayName: studentName || undefined }] : [],
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'email', minutes: 24 * 60 }] },
    guestsCanModify: false,
    guestsCanInviteOthers: false,
  };
}

export function createGoogleClient({ clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  async function tokenRequest(body) {
    const response = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(`[google.token] ${data.error || response.status}: ${data.error_description || ''}`.trim());
      error.code = data.error;
      throw error;
    }
    return data;
  }

  async function api(accessToken, method, path, body) {
    const response = await fetchImpl(`https://www.googleapis.com${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`[google ${method} ${path.split('?')[0]}] ${data.error?.message || response.status}`);
    return data;
  }

  return {
    exchangeCode: (code) => tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri }),
    refreshAccessToken: async (refreshToken) => (await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' })).access_token,
    revoke: (token) => fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }),

    async getUserEmail(accessToken) {
      const response = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await response.json().catch(() => ({}));
      return data.email ?? null;
    },

    async createAppCalendar(accessToken, { summary, timeZone }) {
      const calendar = await api(accessToken, 'POST', '/calendar/v3/calendars', { summary, timeZone });
      return calendar.id;
    },

    /** Bloques ocupados del calendario principal entre dos fechas: [{ start, end }]. */
    async queryBusy(accessToken, { timeMin, timeMax }) {
      const data = await api(accessToken, 'POST', '/calendar/v3/freeBusy', { timeMin, timeMax, items: [{ id: 'primary' }] });
      return data.calendars?.primary?.busy ?? [];
    },

    /** Crea el evento y Google le manda la invitación al alumno. */
    async createEvent(accessToken, calendarId, event) {
      return api(accessToken, 'POST', `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all`, event);
    },

    /** Borra el evento y Google le avisa al alumno que se canceló. */
    async deleteEvent(accessToken, calendarId, eventId) {
      return api(accessToken, 'DELETE', `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`);
    },
  };
}
