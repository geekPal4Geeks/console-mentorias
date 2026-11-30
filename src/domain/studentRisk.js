// Alertas automáticas de un alumno a partir de sus números. Funciones puras.
// Los umbrales están acá para poder cambiarlos en un solo lugar.
import { absencesOf } from './attendance.js';

export const MAX_ABSENCES_ALLOWED = 15;

// Cada regla: desde cuánto es amarillo (warn), naranja (caution) y rojo (danger).
export const RISK_RULES = Object.freeze({
  absences: { warn: 5, caution: 10, danger: 13 },       // inasistencias acumuladas; el máximo permitido es 15
  undelivered: { warn: 10, caution: 20, danger: 31 },   // proyectos sin entregar, sobre 72 en total (rojo: más de 30)
  missedMentorships: { warn: 1, caution: 2, danger: 3 }, // mentorías a las que no se presentó en 30 días
});

// Proyectos entregados esperando corrección en una cohorte: con más de 30 hay que avisar.
export const MAX_PROJECTS_TO_REVIEW = 30;

/** ¿La cohorte tiene demasiados proyectos esperando corrección? (null o sin calcular: no). */
export function tooManyToReview(count) {
  return Number.isInteger(count) && count > MAX_PROJECTS_TO_REVIEW;
}

const SEVERITY = { warn: 1, caution: 2, danger: 3 };

function levelFor(value, rule) {
  if (value >= rule.danger) return 'danger';
  if (value >= rule.caution) return 'caution';
  if (value >= rule.warn) return 'warn';
  return null;
}

/**
 * Alertas del alumno: [{ key, level: 'warn' | 'caution' | 'danger', label }], de la más grave a la menos grave.
 * `missedMentorships`: mentorías reservadas a las que no se presentó en los últimos 30 días.
 */
export function riskAlerts(student, { missedMentorships = 0 } = {}, rules = RISK_RULES) {
  const absences = Number(absencesOf(student) ?? 0);
  const undelivered = Number(student.projects_undelivered ?? 0);
  const alerts = [
    {
      key: 'absences',
      level: levelFor(absences, rules.absences),
      label: absences >= MAX_ABSENCES_ALLOWED ? `${absences} inasistencias (máximo ${MAX_ABSENCES_ALLOWED})` : `${absences} de ${MAX_ABSENCES_ALLOWED} inasistencias`,
    },
    { key: 'undelivered', level: levelFor(undelivered, rules.undelivered), label: `${undelivered} sin entregar` },
    {
      key: 'missedMentorships',
      level: levelFor(missedMentorships, rules.missedMentorships),
      label: missedMentorships === 1 ? 'Faltó a 1 mentoría' : `Faltó a ${missedMentorships} mentorías`,
    },
  ].filter((alert) => alert.level);
  return alerts.sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level]);
}

/** Gravedad total para ordenar: 3 si hay alguna roja, 2 naranja, 1 amarilla, 0 si no hay alertas. */
export function riskLevel(alerts) {
  return Math.max(0, ...alerts.map((alert) => SEVERITY[alert.level]));
}
