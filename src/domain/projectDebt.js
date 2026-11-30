// Proyectos que debe cada alumno, separados en obligatorios y opcionales.
// Funciones puras: reciben las tareas tal como las da 4Geeks.

/** Un proyecto que el alumno todavía no entregó (4Geeks lo deja en task_status PENDING). */
export function isUndelivered(task) {
  return task?.task_type === 'PROJECT' && task?.task_status === 'PENDING';
}

/**
 * Obligatorio según el programa de 4Geeks (`mandatory`). Si no se sabe, cuenta como obligatorio:
 * es preferible avisar de más que esconder un proyecto que el alumno tiene que entregar.
 */
export function isMandatory(task) {
  return task?.mandatory !== false;
}

/**
 * Completa `mandatory` en cada tarea sin entregar. Las tareas de 4Geeks no traen ese dato: está en los proyectos
 * del programa y se cruza por slug.
 * - `tasks`: [{ id, userId, slug, cohortId }]; `cohortId` es la (micro-)cohorte de la que salió la tarea.
 * - `programs`: Map cohortId → [{ slug, mandatory }].
 * Manda el programa de su propia (micro-)cohorte; si el proyecto no figura ahí (cambió de lugar), el de las demás.
 * Un mismo proyecto puede ser opcional en una y obligatorio en otra: si hay dudas, es obligatorio.
 */
export function withMandatory(tasks, programs) {
  const flagsOf = (projects) => {
    const flags = new Map();
    for (const p of projects) {
      if (p?.slug) flags.set(p.slug, isMandatory(p) || flags.get(p.slug) === true);
    }
    return flags;
  };
  const own = new Map([...programs].map(([cohortId, projects]) => [cohortId, flagsOf(projects)]));
  const all = flagsOf([...programs.values()].flat());
  return tasks.map((task) => ({ ...task, mandatory: own.get(task.cohortId)?.get(task.slug) ?? all.get(task.slug) ?? true }));
}

/**
 * Deuda de proyectos por alumno. `tasks`: [{ id, userId, mandatory }] (puede repetir tareas: cada una cuenta
 * una sola vez). `studentIds`: los alumnos activos de la cohorte; solo cuentan ellos, y los que no deben nada
 * quedan en 0. Devuelve Map userId → { mandatory, optional }.
 */
export function debtByStudent(tasks, studentIds) {
  const result = new Map([...studentIds].map((id) => [Number(id), { mandatory: 0, optional: 0 }]));
  const seen = new Set();
  for (const task of tasks) {
    const row = result.get(Number(task.userId));
    if (!row || seen.has(task.id)) continue;
    seen.add(task.id);
    if (isMandatory(task)) row.mandatory += 1;
    else row.optional += 1;
  }
  return result;
}

/** Totales de una cohorte: { mandatory, optional } sumando a sus alumnos. */
export function debtTotals(debts) {
  let mandatory = 0;
  let optional = 0;
  for (const d of debts.values()) {
    mandatory += d.mandatory;
    optional += d.optional;
  }
  return { mandatory, optional };
}
