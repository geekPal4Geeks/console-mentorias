import { statusTone, educationalStatusLabel } from '../../src/domain/studentView.js';

const TONE_CLASS = { ok: 'status-ok', done: 'status-neutral', bad: 'status-bad', neutral: 'status-neutral' };

/** Etiqueta con el estado educativo del alumno. */
export function EducationalStatus({ status }) {
  return <span className={`status-badge ${TONE_CLASS[statusTone(status)]}`}>{educationalStatusLabel(status)}</span>;
}

/** Alertas del alumno (pago atrasado y las cargadas por el equipo), o nada si no hay. */
export function StudentAlerts({ student }) {
  const alerts = student.alerts ?? [];
  if (!student.late_payment && alerts.length === 0) return null;
  return (
    <span className="alert-chips">
      {student.late_payment && <span className="status-badge status-bad">Pago atrasado</span>}
      {alerts.map((alert) => <span key={alert} className="status-badge status-warn">{alert}</span>)}
    </span>
  );
}
