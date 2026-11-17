// Cohortes del usuario logueado en 4Geeks (BreatheCode), con su propio token.
const ACTIVE_STAGES = ['PREWORK', 'STARTED', 'FINAL_PROJECT'];
const TEACHING_ROLES = ['TEACHER', 'ASSISTANT', 'REVIEWER'];

/** Convierte la respuesta de `/admissions/user/me` a una lista simple de cohortes con el rol del usuario. */
export function normalizeMyCohorts(raw) {
  return (raw?.cohorts ?? [])
    .filter((entry) => entry?.cohort?.id)
    .map((entry) => ({
      cohortId: Number(entry.cohort.id),
      slug: entry.cohort.slug ?? '',
      name: entry.cohort.name ?? entry.cohort.slug ?? '',
      stage: entry.cohort.stage ?? null,
      role: entry.role ?? null,
      academyId: entry.cohort.academy?.id ?? null,
    }));
}

/** Cohortes en curso donde el usuario enseña (teacher, assistant o reviewer), de las academias pedidas. */
export function teachingCohorts(cohorts, academyIds) {
  const allowed = new Set(academyIds.map(Number));
  return cohorts.filter((c) =>
    TEACHING_ROLES.includes(c.role) && ACTIVE_STAGES.includes(c.stage) && allowed.has(Number(c.academyId)));
}

export async function fetchMyCohorts({ apiUrl, token, fetchImpl = fetch }) {
  const response = await fetchImpl(`${apiUrl}/admissions/user/me`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`[fetchMyCohorts] error ${response.status} de la API de 4Geeks`);
  return normalizeMyCohorts(await response.json());
}
