// Clasificación y totales de sesiones de BreatheCode según la evidencia de presencia.
// Funciones puras.

export const SESSION_OUTCOME = Object.freeze({
  BOTH: 'both',               // estuvieron mentor y alumno: se realizó
  MENTOR_ONLY: 'mentor_only', // solo el mentor
  MENTEE_ONLY: 'mentee_only', // solo el alumno
  NOBODY: 'nobody',           // nadie: link abierto y cerrado
});

export function classifySession(session) {
  if (session.mentor_present && session.mentee_present) return SESSION_OUTCOME.BOTH;
  if (session.mentor_present) return SESSION_OUTCOME.MENTOR_ONLY;
  if (session.mentee_present) return SESSION_OUTCOME.MENTEE_ONLY;
  return SESSION_OUTCOME.NOBODY;
}

function emptyTotals() {
  return { total: 0, both: 0, mentor_only: 0, mentee_only: 0, nobody: 0, platformCompleted: 0, failedButDone: 0 };
}

function add(totals, session) {
  const outcome = classifySession(session);
  totals.total += 1;
  totals[outcome] += 1;
  if (session.bc_status === 'COMPLETED') totals.platformCompleted += 1;
  if (session.bc_status !== 'COMPLETED' && outcome === SESSION_OUTCOME.BOTH) totals.failedButDone += 1;
}

/** Totales generales y por mentor. `sessions` son filas de `mentorship_sessions` con `mentor: { name, slug }`. */
export function summarizeSessions(sessions) {
  const overall = emptyTotals();
  const byMentor = new Map();

  for (const session of sessions) {
    add(overall, session);
    const key = session.mentor_id;
    if (!byMentor.has(key)) {
      byMentor.set(key, { mentorId: key, name: session.mentor?.name || session.mentor?.slug || `Mentor ${key}`, ...emptyTotals() });
    }
    add(byMentor.get(key), session);
  }

  const mentors = [...byMentor.values()].sort((a, b) =>
    b.mentee_only - a.mentee_only || b.mentor_only - a.mentor_only || b.total - a.total,
  );
  return { overall, mentors };
}
