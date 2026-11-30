// Inasistencias de los alumnos a partir de la asistencia que se pasa en 4Geeks. Funciones puras.

/**
 * Inasistencias por alumno. `log` es el registro de la cohorte en 4Geeks, una entrada por día de curso:
 * { [día]: { attendance_ids, unattendance_ids } }.
 * - Cuenta un día por cada lista en la que el alumno figura ausente. Sin marca (se sumó después) no es inasistencia.
 * - Si figura presente y ausente el mismo día, cuenta como presente.
 * - No se agrupa por fecha: si se cargan varios días juntos, comparten fecha pero son clases distintas.
 * `studentIds`: los alumnos activos, que quedan en 0 si no faltaron.
 * Devuelve Map userId → cantidad, o null si todavía no se pasó ninguna lista.
 */
export function absencesFromLog(log, studentIds = []) {
  const ids = (list) => new Set((Array.isArray(list) ? list : []).map(Number).filter(Boolean));
  const result = new Map([...studentIds].map((id) => [Number(id), 0]));
  let taken = 0;
  for (const day of Object.values(log ?? {})) {
    const present = ids(day?.attendance_ids);
    const absent = ids(day?.unattendance_ids);
    if (!present.size && !absent.size) continue;
    taken += 1;
    for (const id of present) if (!result.has(id)) result.set(id, 0);
    for (const id of absent) result.set(id, (result.get(id) ?? 0) + (present.has(id) ? 0 : 1));
  }
  return taken ? result : null;
}

/** ¿Las inasistencias del alumno salen de la asistencia de 4Geeks? */
export function hasAttendance(student) {
  return Number.isInteger(student?.absences_4geeks);
}

/** Inasistencias a mostrar: las de 4Geeks o, si todavía no se calcularon (p. ej. en prework), las de Notion. */
export function absencesOf(student) {
  return hasAttendance(student) ? student.absences_4geeks : (student?.absences ?? null);
}
