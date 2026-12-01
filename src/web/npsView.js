// Lo que comparten la vista de staff del NPS y su descarga: leer los filtros y cargar las encuestas.
import { displayTimezone } from './currentUser.js';
import { localDate } from '../domain/availability.js';
import { filterSurveys, normalizeName, resolvePeople } from '../domain/nps.js';
import { lowScoreStudents, LOW_SCORE } from '../domain/npsContacts.js';
import { createStudentRepositoryFromEnv } from '../integrations/studentRepository.js';
import { createNpsRepositoryFromEnv } from '../integrations/npsRepository.js';

const DAY = 86400000;
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));

/** Clave de una persona en los filtros y rankings: su email o, si no se conoce, su nombre normalizado. */
export const personKey = (person) => person.email || `n:${normalizeName(person.name)}`;

/** Filtros de la URL. Sin fechas, los últimos 12 meses. */
export function readNpsFilters(params, now = Date.now()) {
  const today = localDate(now, displayTimezone());
  return {
    from: isDate(params?.desde) ? params.desde : localDate(now - 365 * DAY, displayTimezone()),
    to: isDate(params?.hasta) ? params.hasta : today,
    person: String(params?.mentor || '').slice(0, 200),
    cohortId: /^\d+$/.test(String(params?.cohorte || '')) ? Number(params.cohorte) : null,
    program: String(params?.programa || '').slice(0, 100),
    pm: String(params?.pm || '').slice(0, 100),
    page: Math.max(1, Number(params?.pagina) || 1),
  };
}

export function npsFiltersToQuery(filters, extra = {}) {
  const params = new URLSearchParams({ desde: filters.from, hasta: filters.to });
  for (const [key, value] of Object.entries({ mentor: filters.person, cohorte: filters.cohortId, programa: filters.program, pm: filters.pm, ...extra })) {
    if (value) params.set(key, String(value));
  }
  return params.toString();
}

/** Alumnos con nota baja en las encuestas desde `since` ('YYYY-MM-DD') de esas sedes, con su seguimiento. Solo para staff. */
export async function loadLowScores({ since, academyIds }) {
  const repo = createNpsRepositoryFromEnv();
  const surveys = filterSurveys(await repo.listSurveys({ from: since }), { academyIds });
  const ids = surveys.map((s) => s.id);
  const [answers, events] = await Promise.all([repo.listLowAnswersForStaff(ids, LOW_SCORE), repo.listContactEvents(ids)]);
  return lowScoreStudents(answers, { surveysById: new Map(surveys.map((s) => [s.id, s])), events });
}

/**
 * Encuestas y personas para esos filtros y sedes. Devuelve:
 * - `surveys` y `people`: lo filtrado por todo (incluida la persona elegida).
 * - `options`: cohortes, programas, PM y personas disponibles en el rango de fechas y sedes, para armar los filtros.
 */
export async function loadNps({ filters, academyIds }) {
  const repo = createNpsRepositoryFromEnv();
  const inRange = filterSurveys(await repo.listSurveys({ from: filters.from, to: filters.to }), { academyIds });
  // Nombres y emails completados con la base de mentores de Notion (si ya se sincronizó).
  const directory = await createStudentRepositoryFromEnv().notionMentors();
  const rawPeople = await repo.listPeople(inRange.map((s) => s.id));
  const allPeople = directory ? resolvePeople(rawPeople, directory) : rawPeople;

  let surveys = filterSurveys(inRange, { cohortId: filters.cohortId, program: filters.program || null, pm: filters.pm || null });
  if (filters.person) {
    const ids = new Set(allPeople.filter((p) => personKey(p) === filters.person).map((p) => p.survey_id));
    surveys = surveys.filter((s) => ids.has(s.id));
  }
  const kept = new Set(surveys.map((s) => s.id));
  const people = allPeople.filter((p) => kept.has(p.survey_id));

  const uniqueSorted = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const persons = new Map();
  for (const p of allPeople) if (!persons.has(personKey(p))) persons.set(personKey(p), p.name);
  return {
    surveys,
    people,
    directory,
    lastSyncedAt: await repo.lastSyncedAt(),
    options: {
      cohorts: [...new Map(inRange.filter((s) => s.cohort_id).map((s) => [s.cohort_id, s.cohort_slug])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')),
      programs: uniqueSorted(inRange.map((s) => s.program)),
      pms: uniqueSorted(inRange.map((s) => s.program_manager)),
      persons: [...persons.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')),
    },
  };
}
