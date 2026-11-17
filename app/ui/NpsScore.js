import { npsTone } from '../../src/domain/nps.js';

const TONE_CLASS = { good: 'status-ok', warn: 'status-warn', bad: 'status-bad' };

/** Puntaje de NPS (0 a 10) con su color: verde desde 9, amarillo entre 8 y 9, rojo por debajo de 8. */
export default function NpsScore({ value, empty = '—' }) {
  const tone = npsTone(value);
  if (!tone) return <span className="text-muted">{empty}</span>;
  return <span className={`status-badge ${TONE_CLASS[tone]}`}>{Number(value).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}</span>;
}

/** Cambio respecto a la encuesta anterior: ▲ 0,5 / ▼ 1,2. */
export function NpsChange({ value }) {
  if (value === null || value === undefined) return <span className="text-muted">—</span>;
  if (value === 0) return <span className="text-muted">=</span>;
  const text = Math.abs(value).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return <span className={value < 0 ? 'text-danger' : 'text-success'}>{value < 0 ? '▼' : '▲'} {text}</span>;
}
