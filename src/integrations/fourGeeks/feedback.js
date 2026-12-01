// Encuestas de NPS en 4Geeks (BreatheCode). Lo usa el proceso programado, con el token de staff.

const PAGE = 200;
const MAX_PAGES = 100;

async function getJson({ apiUrl, token, academyId, path, fetchImpl }) {
  const response = await fetchImpl(`${apiUrl}${path}`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId) },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`[4Geeks] error ${response.status} en ${path.split('?')[0]}`);
  return response.json();
}

function rowsOf(data, what) {
  const rows = Array.isArray(data) ? data : data?.results;
  if (!Array.isArray(rows)) throw new Error(`[4Geeks] la respuesta de ${what} no trae la lista`);
  return rows;
}

/**
 * Encuestas de una academia creadas desde `since` ('YYYY-MM-DD'). Vienen de la más nueva a la más vieja,
 * así que se deja de pedir al llegar a una anterior. Se filtra por plantilla: las de clases en vivo son miles.
 */
export async function fetchSurveys({ apiUrl, token, academyId, templateSlug, since, fetchImpl = fetch }) {
  const surveys = new Map();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ template_slug: templateSlug, limit: String(PAGE), offset: String(page * PAGE) });
    const data = await getJson({ apiUrl, token, academyId, path: `/feedback/academy/survey?${query}`, fetchImpl });
    const rows = rowsOf(data, 'encuestas');
    for (const row of rows) if (row.template_slug === templateSlug && String(row.created_at) >= since) surveys.set(row.id, row);
    const last = rows[rows.length - 1];
    if (Array.isArray(data) || rows.length < PAGE || String(last.created_at) < since) break;
  }
  return [...surveys.values()];
}

/** Todas las preguntas enviadas en una encuesta, respondidas o no. */
export async function fetchSurveyAnswers({ apiUrl, token, academyId, surveyId, fetchImpl = fetch }) {
  return rowsOf(await getJson({ apiUrl, token, academyId, path: `/feedback/academy/answer?survey=${Number(surveyId)}`, fetchImpl }), 'respuestas');
}

/** Mentores y TA de una cohorte. */
export async function fetchCohortTeam({ apiUrl, token, academyId, cohortSlug, fetchImpl = fetch }) {
  const query = new URLSearchParams({ cohorts: cohortSlug, roles: 'TEACHER,ASSISTANT', limit: '200', offset: '0' });
  return rowsOf(await getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/user?${query}`, fetchImpl }), 'mentores');
}
