// Proyectos de las cohortes en 4Geeks (BreatheCode). Lo usa el proceso programado, con el token de staff.
import { isUndelivered } from '../../domain/projectDebt.js';

const PAGE = 500;
const MAX_PAGES = 20;

async function getJson({ apiUrl, token, academyId, path, fetchImpl }) {
  const response = await fetchImpl(`${apiUrl}${path}`, {
    method: 'GET',
    headers: { Authorization: `Token ${token}`, Academy: String(academyId) },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`[4Geeks] error ${response.status} en ${path.split('?')[0]}`);
  return response.json();
}

/** Pide algo una sola vez por `cache`. Si falla no se guarda, para que se pueda reintentar. */
function once(cache, key, load) {
  if (!cache.has(key)) {
    const promise = load();
    cache.set(key, promise);
    promise.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

/** Programa de una (micro-)cohorte pedido "para" la cohorte grande (`macroSlug`), que aplica sus ajustes propios. */
function loadSyllabus({ apiUrl, token, academyId, slug, version, macroSlug, cache, fetchImpl }) {
  const macro = macroSlug ? `?macro-cohort=${encodeURIComponent(macroSlug)}` : '';
  return once(cache, `syllabus:${slug}@${version}${macro}`, async () => {
    const data = await getJson({ apiUrl, token, academyId, path: `/admissions/academy/${encodeURIComponent(academyId)}/syllabus/${encodeURIComponent(slug)}/version/${encodeURIComponent(version)}${macro}`, fetchImpl });
    const json = typeof data?.json === 'string' ? JSON.parse(data.json) : data?.json;
    return { data, json };
  });
}

/**
 * Ids de las micro-cohortes de una cohorte (vacío si no tiene). En las cohortes con micro-cohortes,
 * los proyectos de los alumnos cuelgan de cada micro-cohorte, no de la cohorte grande.
 */
export async function fetchMicroCohortIds({ apiUrl, token, academyId, cohortId, fetchImpl = fetch }) {
  const cohort = await getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/${Number(cohortId)}`, fetchImpl });
  return (cohort?.micro_cohorts ?? [])
    .map((micro) => Number(typeof micro === 'object' && micro !== null ? micro.id : micro))
    .filter((id) => Number.isInteger(id) && id > 0);
}

/**
 * Módulo y día en que va la cohorte según 4Geeks: { currentModule, currentDay, syllabus: { slug, version } | null }.
 * `currentModule` es el número que elige el mentor al pasar asistencia; su nombre sale de `fetchCohortModules`.
 * `cohort` es la respuesta completa (para no pedirla dos veces).
 */
export async function fetchCohortProgress({ apiUrl, token, academyId, cohortId, fetchImpl = fetch }) {
  const cohort = await getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/${Number(cohortId)}`, fetchImpl });
  const int = (value) => (value !== null && value !== undefined && value !== '' && Number.isInteger(Number(value)) ? Number(value) : null);
  const sv = cohort?.syllabus_version;
  const syllabus = sv && (sv.slug || sv.syllabus?.slug) && sv.version ? { slug: sv.slug ?? sv.syllabus.slug, version: sv.version } : null;
  return { currentModule: int(cohort?.current_module), currentDay: int(cohort?.current_day), syllabus, cohort };
}

/** Registro de asistencia de una cohorte, una entrada por día de curso (ver absencesFromLog). Cuelga de la cohorte grande. */
export async function fetchAttendanceLog({ apiUrl, token, academyId, cohortId, fetchImpl = fetch }) {
  const log = await getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/${Number(cohortId)}/log`, fetchImpl });
  if (log === null) return {};
  if (typeof log !== 'object' || Array.isArray(log)) throw new Error('[4Geeks] la respuesta de asistencia no trae el registro');
  return log;
}

/** Nombres de los módulos del programa, en orden (los "days" del syllabus de 4Geeks). */
export async function fetchSyllabusModules({ apiUrl, token, academyId, slug, version, fetchImpl = fetch }) {
  const data = await getJson({ apiUrl, token, academyId, path: `/admissions/syllabus/${encodeURIComponent(slug)}/version/${encodeURIComponent(version)}`, fetchImpl });
  const json = typeof data?.json === 'string' ? JSON.parse(data.json) : data?.json;
  const modules = json?.modules ?? json?.days ?? [];
  return modules.map((m) => ({
    name: labelText(m?.label) ?? labelText(m?.name) ?? labelText(m?.title),
    days: Number.isInteger(Number(m?.duration_in_days)) && Number(m.duration_in_days) > 0 ? Number(m.duration_in_days) : 1,
  }));
}

/**
 * Módulo en el que está la cohorte según su día de curso (4Geeks pone el día también en `current_module`).
 * Cada módulo del programa dura `days` días: se suman hasta llegar al día actual.
 * Devuelve { position (1 = el primero), name } o null.
 */
export function moduleForDay(modules, day) {
  if (!Array.isArray(modules) || !modules.length || !Number.isInteger(day) || day < 1) return null;
  let end = 0;
  for (let i = 0; i < modules.length; i += 1) {
    end += modules[i]?.days ?? 1;
    if (day <= end) return { position: i + 1, name: modules[i]?.name ?? null };
  }
  const last = modules.length - 1;
  return { position: last + 1, name: modules[last]?.name ?? null };
}

/**
 * Lista de módulos tal como la muestra 4Geeks al pasar asistencia (#1, #2, …): se unen los programas
 * de las micro-cohortes en el orden de esta cohorte (`cohorts_order`, o el de `micro_cohorts`).
 * Cada cohorte puede ordenarlas distinto, así que el #69 de una no es el #69 de otra.
 * Sin micro-cohortes se usa el programa de la propia cohorte. `cache` (Map) evita pedir dos veces lo mismo.
 * Devuelve [{ group, name }].
 */
export async function fetchCohortModules({ apiUrl, token, academyId, cohort, cache = new Map(), fetchImpl = fetch }) {
  const syllabusOf = (c) => {
    const sv = c?.syllabus_version;
    const slug = sv?.slug ?? sv?.syllabus?.slug;
    return slug && sv?.version ? { slug, version: sv.version, name: labelText(sv?.name) ?? labelText(sv?.syllabus?.name) } : null;
  };
  // Igual que la pantalla de asistencia de 4Geeks (?macro-cohort=slug).
  const syllabusData = (slug, version) => loadSyllabus({ apiUrl, token, academyId, slug, version, macroSlug: cohort?.slug, cache, fetchImpl });
  const daysOf = async (syllabus) => {
    const { data, json } = await syllabusData(syllabus.slug, syllabus.version);
    const group = syllabus.name ?? labelText(data?.name) ?? labelText(data?.syllabus?.name) ?? titleFromSlug(syllabus.slug);
    // La asistencia de 4Geeks no muestra los módulos sin contenido para esta cohorte (sin lecciones,
    // ejercicios, quizzes ni proyectos), así que tampoco cuentan en la numeración.
    const hasContent = (d) => ['lessons', 'replits', 'quizzes', 'assignments'].some((k) => Array.isArray(d?.[k]) && d[k].length > 0)
      || (typeof d?.homework === 'string' && d.homework.trim() !== '');
    return (json?.days ?? []).filter(hasContent).map((d) => ({ group, name: labelText(d?.label) ?? labelText(d?.name) ?? labelText(d?.title) }));
  };

  const own = syllabusOf(cohort);
  const microIds = (cohort?.micro_cohorts ?? [])
    .map((m) => Number(typeof m === 'object' && m !== null ? m.id : m))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (!microIds.length) return own ? daysOf(own) : [];

  // Orden: el de la cohorte (`cohorts_order`) o el de sus micro-cohortes; versión: la de cada micro-cohorte.
  // (El programa general trae otro orden y otras versiones que no coinciden con la lista de asistencia.)
  const ordered = String(cohort?.cohorts_order ?? '').split(',').map((v) => Number(v.trim())).filter((id) => microIds.includes(id));
  const ids = [...ordered, ...microIds.filter((id) => !ordered.includes(id))];
  const lists = [];
  for (const id of ids) {
    const micro = await once(cache, `cohort:${id}`, () => getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/${id}`, fetchImpl }));
    const syllabus = syllabusOf(micro);
    lists.push(syllabus ? await daysOf(syllabus) : []);
  }
  return lists.flat();
}

/** "agentic-workflows" → "Agentic Workflows" (por si el programa no trae nombre). */
function titleFromSlug(slug) {
  return String(slug).replace(/\.v\d+$/, '').split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/** Texto de una etiqueta del syllabus: puede venir como texto o por idioma ({ es, us }). */
export function labelText(value) {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    for (const key of ['es', 'us', 'en']) {
      if (typeof value[key] === 'string' && value[key].trim()) return value[key].trim();
    }
    const first = Object.values(value).find((v) => typeof v === 'string' && v.trim());
    return first ? first.trim() : null;
  }
  return null;
}



/**
 * Ids de usuario de los alumnos activos de una cohorte, por su slug. Las micro-cohortes se comparten entre
 * cohortes, así que hace falta saber quiénes son de cada una para contar solo sus entregas.
 */
export async function fetchActiveStudentIds({ apiUrl, token, academyId, cohortSlug, fetchImpl = fetch }) {
  const ids = new Set();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ cohorts: cohortSlug, roles: 'STUDENT', limit: String(PAGE), offset: String(page * PAGE) });
    const data = await getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/user?${query}`, fetchImpl });
    const rows = Array.isArray(data) ? data : data?.results;
    if (!Array.isArray(rows)) throw new Error('[4Geeks] la respuesta de alumnos no trae la lista');
    for (const row of rows) {
      const sameCohort = !row.cohort?.slug || row.cohort.slug === cohortSlug;
      if (sameCohort && row.role === 'STUDENT' && row.educational_status === 'ACTIVE' && row.user?.id) ids.add(Number(row.user.id));
    }
    if (Array.isArray(data) || rows.length < PAGE) break;
  }
  return ids;
}

/**
 * Todos los proyectos de los alumnos activos de esa cohorte (o micro-cohorte), en una sola recorrida:
 * - `toReview`: entregados y esperando revisión, [{ id, userId }]. Igual que la vista de entregas de 4Geeks
 *   (task_status DONE, con delivered_at y revision_status PENDING), filtrando acá sin depender del servidor.
 * - `undelivered`: los que el alumno todavía no entregó, [{ id, userId, slug }], para la deuda de proyectos.
 *   Las tareas no dicen si son obligatorias: eso sale del programa (ver fetchProgramProjects).
 */
export async function fetchProjectTasks({ apiUrl, token, academyId, cohortId, fetchImpl = fetch }) {
  const toReview = [];
  const undelivered = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE), task_type: 'PROJECT', educational_status: 'ACTIVE' });
    const data = await getJson({ apiUrl, token, academyId, path: `/assignment/academy/cohort/${Number(cohortId)}/task?${query}`, fetchImpl });
    const rows = Array.isArray(data) ? data : data?.results;
    if (!Array.isArray(rows)) throw new Error('[4Geeks] la respuesta de proyectos no trae la lista');
    for (const task of rows) {
      // Con fecha de entrega: un proyecto marcado como hecho sin entregar nada no tiene qué corregir.
      if (task.task_type === 'PROJECT' && task.task_status === 'DONE' && task.revision_status === 'PENDING' && task.delivered_at) {
        toReview.push({ id: task.id, userId: Number(task.user?.id) });
      }
      if (isUndelivered(task)) {
        undelivered.push({ id: task.id, userId: Number(task.user?.id), slug: task.associated_slug ?? null });
      }
    }
    // Sin paginar (lista) o última página: no hay más.
    if (Array.isArray(data) || rows.length < PAGE) break;
  }
  return { toReview, undelivered };
}

/**
 * Proyectos del programa de una cohorte (o micro-cohorte): [{ slug, mandatory }]. Se pide "para" la cohorte grande
 * (`macroSlug`), que aplica sus ajustes propios. Sin programa asignado, lista vacía.
 * `cache`: la misma de fetchCohortModules, para no pedir dos veces el mismo programa.
 */
export async function fetchProgramProjects({ apiUrl, token, academyId, cohortId, macroSlug, cache = new Map(), fetchImpl = fetch }) {
  const id = Number(cohortId);
  const cohort = await once(cache, `cohort:${id}`, () => getJson({ apiUrl, token, academyId, path: `/admissions/academy/cohort/${id}`, fetchImpl }));
  const sv = cohort?.syllabus_version;
  const slug = sv?.slug ?? sv?.syllabus?.slug;
  if (!slug || !sv?.version) return [];
  const { json } = await loadSyllabus({ apiUrl, token, academyId, slug, version: sv.version, macroSlug, cache, fetchImpl });
  const days = json?.days ?? json?.modules;
  if (!Array.isArray(days)) throw new Error(`[4Geeks] el programa ${slug} no trae sus módulos`);
  return days
    .flatMap((day) => (Array.isArray(day?.assignments) ? day.assignments : []))
    .map((a) => (typeof a === 'string' ? { slug: a } : { slug: a?.slug, mandatory: a?.mandatory }))
    .filter((p) => p.slug);
}

/** Solo los entregados esperando revisión (ver fetchProjectTasks). */
export async function fetchDeliveredPendingTasks(options) {
  return (await fetchProjectTasks(options)).toReview;
}
