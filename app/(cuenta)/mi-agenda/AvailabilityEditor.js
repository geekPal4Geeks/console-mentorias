'use client';

import { useRef, useState } from 'react';

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Días y horarios de un tipo de mentoría. Cada día puede tener varios bloques (mañana y tarde).
// Los campos se llaman start_<día> y end_<día>; con varios bloques el formulario manda varios valores.
// `copyFrom`: otros tipos de mentoría con horarios ([{ id, name, blocks }]); elegir uno reemplaza los de este editor.
export default function AvailabilityEditor({ initial, copyFrom = [] }) {
  const nextId = useRef(0);
  const withIds = (blocks) => blocks.map((b) => ({ ...b, id: nextId.current++ }));
  const [days, setDays] = useState(() => Object.fromEntries(WEEK_ORDER.map((d) => [d, withIds(initial[d] ?? [])])));

  function addBlock(day) {
    setDays((current) => {
      const last = current[day][current[day].length - 1];
      // Primer bloque: 09:00–13:00. Los siguientes arrancan una hora después del anterior.
      const start = last ? `${String(Math.min(22, Number(last.end.slice(0, 2)) + 1)).padStart(2, '0')}:00` : '09:00';
      const end = last ? `${String(Math.min(23, Number(start.slice(0, 2)) + 3)).padStart(2, '0')}:00` : '13:00';
      return { ...current, [day]: [...current[day], { id: nextId.current++, start, end }] };
    });
  }

  const [copied, setCopied] = useState(null);

  function copyBlocks(event) {
    const source = copyFrom.find((c) => String(c.id) === event.target.value);
    event.target.value = '';
    if (!source) return;
    setDays(Object.fromEntries(WEEK_ORDER.map((d) => [d, withIds(source.blocks[d] ?? [])])));
    setCopied(source.name);
  }

  function removeBlock(day, id) {
    setDays((current) => ({ ...current, [day]: current[day].filter((b) => b.id !== id) }));
  }

  return (
    <div className="week-editor">
      {copyFrom.length > 0 && (
        <div className="copy-hours">
          <label className="field">
            <span className="field-label">Copiar días y horarios de</span>
            <select className="field-input" defaultValue="" onChange={copyBlocks}>
              <option value="" disabled>Elige otro tipo de mentoría…</option>
              {copyFrom.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {copied && <p className="cell-hint" role="status">Copiados los horarios de {copied}. Revísalos y pulsa «Guardar disponibilidad».</p>}
        </div>
      )}
      {WEEK_ORDER.map((d) => (
        <div key={d} className="week-row">
          <span className="week-day">{WEEKDAYS[d]}</span>
          <div className="week-blocks">
            {days[d].length === 0 && <span className="text-muted">No atiendo</span>}
            {days[d].map((block, index) => (
              <div key={block.id} className="week-block">
                <input className="field-input" type="time" name={`start_${d}`} defaultValue={block.start} required aria-label={`${WEEKDAYS[d]}, bloque ${index + 1}, desde`} />
                <span aria-hidden="true">–</span>
                <input className="field-input" type="time" name={`end_${d}`} defaultValue={block.end} required aria-label={`${WEEKDAYS[d]}, bloque ${index + 1}, hasta`} />
                <button type="button" className="icon-button" onClick={() => removeBlock(d, block.id)} aria-label={`Quitar el bloque ${index + 1} del ${WEEKDAYS[d].toLowerCase()}`}>×</button>
              </div>
            ))}
          </div>
          <button type="button" className="link-button" onClick={() => addBlock(d)}>
            {days[d].length === 0 ? '+ Agregar horario' : '+ Otro bloque'}
          </button>
        </div>
      ))}
    </div>
  );
}
