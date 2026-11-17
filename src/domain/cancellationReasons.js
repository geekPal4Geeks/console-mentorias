// Motivo de una cancelación. El alumno elige uno de la lista; el mentor puede dejar una nota. Funciones puras.

export const REASON_DETAIL_MAX = 500;

export const STUDENT_REASONS = Object.freeze([
  { value: 'cannot_attend', label: 'No puedo asistir a esa hora' },
  { value: 'not_needed', label: 'Ya no necesito la mentoría' },
  { value: 'not_ready', label: 'Todavía no estoy listo/a' },
  { value: 'other', label: 'Otro motivo' },
]);

export function reasonLabel(code) {
  return STUDENT_REASONS.find((r) => r.value === code)?.label ?? null;
}

/**
 * Revisa el motivo que llega del formulario. `by`: 'student' | 'mentor'.
 * - Alumno: tiene que elegir un motivo; si elige "Otro motivo", tiene que contarlo.
 * - Mentor: la nota es opcional.
 * Devuelve { ok: true, motive: { code, detail } } (motive null si el mentor no escribió nada) o { ok: false }.
 */
export function validateCancellationReason({ by, code, detail }) {
  const text = String(detail ?? '').trim().slice(0, REASON_DETAIL_MAX);
  if (by === 'mentor') return { ok: true, motive: text ? { code: null, detail: text } : null };
  if (!reasonLabel(code)) return { ok: false };
  if (code === 'other' && !text) return { ok: false };
  return { ok: true, motive: { code, detail: text || null } };
}

/** El motivo en una línea: "No puedo asistir a esa hora — tengo médico". Null si no hay. */
export function reasonText(motive) {
  if (!motive) return null;
  const label = motive.code === 'other' ? null : reasonLabel(motive.code);
  return [label, motive.detail].filter(Boolean).join(' — ') || null;
}

/** Comentario para la ficha de Notion cuando el alumno cancela una mock (mismo formato que el dashboard de mentores). */
export function mockCancellationComment({ motive, late = false }) {
  return [
    '🔴 Cancelación Mock Interview:',
    `Motivo: ${reasonLabel(motive?.code) ?? 'No especifica'}${late ? ' (canceló con poca anticipación)' : ''}`,
    motive?.detail ? `Notas: ${motive.detail}` : null,
  ].filter(Boolean).join('\n');
}
