// Cliente de mentorías de la API de 4Geeks (BreatheCode).
// `fetchImpl` se inyecta para poder probar sin red.

function buildHeaders(token, academyId) {
  const headers = { Authorization: `Token ${token}` };
  if (academyId) headers.Academy = String(academyId);
  return headers;
}

async function getJson(fetchImpl, url, headers, operation) {
  const response = await fetchImpl(url, { method: 'GET', headers });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`[${operation}] 4Geeks devolvió una respuesta que no es JSON (status ${response.status})`);
  }
  if (!response.ok) {
    throw new Error(`[${operation}] error ${response.status} de la API de 4Geeks`);
  }
  return data;
}

async function fetchAllPages(fetchImpl, firstUrl, headers, operation) {
  const rows = [];
  let url = firstUrl;
  const seen = new Set();
  while (url && !seen.has(url)) {
    seen.add(url);
    const data = await getJson(fetchImpl, url, headers, operation);
    if (Array.isArray(data)) return rows.concat(data);
    rows.push(...(data.results ?? []));
    url = data.next ?? null;
  }
  return rows;
}

/**
 * Convierte una sesión de BreatheCode al formato que usa la conciliación.
 *
 * El `status` de BreatheCode no es confiable (hay FAILED que sí se hicieron), así que
 * la presencia se deduce de las marcas de tiempo y del resumen:
 * - Mentor presente: `mentor_joined_at`, `mentor_left_at` o un `summary` escrito.
 * - Alumno presente: sesión con alumno y `started_at` o `mentee_left_at`.
 * - Hora de entrada del alumno: `started_at` (puede faltar aunque haya estado).
 * - `occurredAt`: la primera marca de tiempo disponible; ubica la sesión en el tiempo.
 */
export function normalizeSession(raw) {
  const hasMentee = Boolean(raw.mentee?.id);
  const occurredAt = raw.started_at ?? raw.mentor_joined_at ?? raw.ended_at ?? raw.mentor_left_at ?? raw.mentee_left_at ?? null;
  return {
    id: raw.id,
    status: raw.status,
    mentorId: raw.mentor?.id ?? null,
    mentorSlug: raw.mentor?.slug ?? null,
    serviceId: raw.service?.id ?? null,
    serviceSlug: raw.service?.slug ?? null,
    menteeId: hasMentee ? raw.mentee.id : null,
    menteeEmail: hasMentee ? raw.mentee.email : null,
    occurredAt,
    startedAt: raw.started_at ?? null,
    endedAt: raw.ended_at ?? null,
    mentorJoinedAt: raw.mentor_joined_at ?? null,
    mentorLeftAt: raw.mentor_left_at ?? null,
    menteeJoinedAt: hasMentee ? raw.started_at ?? null : null,
    menteeLeftAt: raw.mentee_left_at ?? null,
    hasSummary: Boolean(raw.summary && String(raw.summary).trim()),
    mentorPresent: Boolean(raw.mentor_joined_at || raw.mentor_left_at || (raw.summary && String(raw.summary).trim())),
    menteePresent: hasMentee && Boolean(raw.started_at || raw.mentee_left_at),
  };
}

/** Convierte un mentor de BreatheCode, con sus servicios, al formato propio. */
export function normalizeMentor(raw) {
  return {
    id: raw.id,
    userId: raw.user?.id ?? null,
    slug: raw.slug,
    email: raw.email ?? raw.user?.email ?? null,
    name: [raw.user?.first_name, raw.user?.last_name].filter(Boolean).join(' '),
    status: raw.status,
    timezone: raw.timezone ?? null,
    bookingUrl: raw.booking_url ?? null,
    services: (raw.services ?? []).map((service) => ({
      id: service.id,
      slug: service.slug,
      name: service.name,
      status: service.status,
      durationMinutes: Math.round(Number(service.duration) / 60),
      toleranceMinutes: Math.round(Number(service.missed_meeting_duration ?? 600) / 60),
    })),
  };
}

/**
 * `tokenProvider` es el de `auth.js` (o `{ get: async () => token }`).
 * Si la API responde 401, se descarta el token, se vuelve a loguear y se reintenta una vez.
 */
export function createMentorshipClient({ apiUrl, tokenProvider, token, academyId, fetchImpl = fetch }) {
  const provider = tokenProvider ?? { get: async () => token, invalidate() {} };

  async function fetchWithAuth(firstUrl, operation) {
    let retried = false;
    while (true) {
      const headers = buildHeaders(await provider.get(), academyId);
      try {
        return await fetchAllPages(fetchImpl, firstUrl, headers, operation);
      } catch (error) {
        if (!retried && /error 401/.test(error.message)) {
          retried = true;
          provider.invalidate();
          continue;
        }
        throw error;
      }
    }
  }

  return {
    async listMentors() {
      const rows = await fetchWithAuth(`${apiUrl}/mentorship/academy/mentor?limit=100&offset=0`, 'listMentors');
      return rows.map(normalizeMentor);
    },

    async listSessions({ mentorEmail, startedAfter } = {}) {
      const params = new URLSearchParams({ limit: '100', offset: '0' });
      if (mentorEmail) params.set('mentor', mentorEmail);
      // Pendiente de confirmar que la API acepta este filtro.
      if (startedAfter) params.set('started_after', startedAfter);
      const rows = await fetchWithAuth(`${apiUrl}/mentorship/academy/session?${params}`, 'listSessions');
      return rows.map(normalizeSession);
    },
  };
}

/**
 * Valida el token de un alumno contra la API de 4Geeks.
 * Devuelve el perfil si es válido o `null` si no lo es.
 */
export async function verifyStudentToken({ apiUrl, studentToken, academyId, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/auth/profile/invite/me`, {
    method: 'GET',
    headers: buildHeaders(studentToken, academyId),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`[verifyStudentToken] error ${response.status} de la API de 4Geeks`);
  return response.json();
}

/**
 * Arma el cuerpo para crear un perfil de mentor en 4Geeks (POST /mentorship/academy/mentor),
 * igual al que manda el formulario "Add a mentor to service" de la plataforma.
 */
export function buildMentorProfilePayload({ academyId, userId, email, slug, bookingUrl, serviceIds, syllabusIds = [], pricePerHour, oneLineBio = '', onlineMeetingUrl = null }) {
  const payload = {
    academy: Number(academyId),
    user: Number(userId),
    email,
    slug,
    booking_url: bookingUrl,
    services: serviceIds.map(Number),
    price_per_hour: Number(pricePerHour),
    one_line_bio: oneLineBio,
  };
  if (syllabusIds.length) payload.syllabus = syllabusIds.map(Number);
  // Sala de videollamada de respaldo: 4Geeks no deja activar una agenda sin ella.
  if (onlineMeetingUrl) payload.online_meeting_url = onlineMeetingUrl;
  return payload;
}

/** Crea el perfil de mentor con el token de quien lo pide. Devuelve el mentor creado o lanza el error de 4Geeks. */
export async function createMentorProfile({ apiUrl, token, academyId, payload, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/mentorship/academy/mentor`, {
    method: 'POST',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body?.detail || body?.details || body?.slug || body?.non_field_errors || body;
    throw new Error(`4Geeks no creó el perfil (${response.status}): ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  }
  return body;
}

/** Perfil de mentor tal como lo devuelve 4Geeks (GET /mentorship/academy/mentor/{id}). */
export async function getMentorProfile({ apiUrl, token, academyId, mentorId, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/mentorship/academy/mentor/${Number(mentorId)}`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId) },
  });
  if (!response.ok) throw new Error(`4Geeks no devolvió el perfil ${mentorId} (${response.status}).`);
  return response.json();
}

/** Ids de los servicios o programas de un perfil (4Geeks los puede mandar como objetos o como ids). */
export const idsOf = (list) => (list ?? []).map((item) => Number(typeof item === 'object' && item !== null ? item.id : item)).filter(Boolean);

/**
 * Cambia campos de un perfil de mentor como lo hace el admin de 4Geeks: PUT /mentorship/academy/mentor/{id}
 * con estado, slug, precio por hora y servicios. Lo que no se pasa en `changes` se lee antes del perfil
 * actual para no cambiarlo. `changes`: { status, booking_url, services: [ids] }.
 */
export async function updateMentorProfile({ apiUrl, token, academyId, mentorId, changes, fetchImpl = fetch }) {
  const profile = await getMentorProfile({ apiUrl, token, academyId, mentorId, fetchImpl });
  const body = {
    status: profile.status,
    slug: profile.slug,
    price_per_hour: profile.price_per_hour,
    services: idsOf(profile.services),
    ...changes,
  };
  const response = await fetchImpl(`${apiUrl}/mentorship/academy/mentor/${Number(mentorId)}`, {
    method: 'PUT',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result?.detail || result?.details || result?.status || result?.non_field_errors || result;
    throw new Error(`4Geeks no cambió el perfil (${response.status}): ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  }
  return result;
}

/** Cambia el estado de un perfil de mentor (ACTIVE, UNLISTED, INNACTIVE) sin tocar lo demás. */
export async function updateMentorStatus({ apiUrl, token, academyId, mentorId, status, fetchImpl = fetch }) {
  return updateMentorProfile({ apiUrl, token, academyId, mentorId, changes: { status }, fetchImpl });
}
