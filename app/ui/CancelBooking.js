'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SubmitButton from './SubmitButton.js';

const DETAIL_MAX = 500;

/**
 * "Cancelar mentoría" con confirmación. Antes de cancelar muestra qué se cancela y, para el alumno,
 * si a esta hora va a contar como cancelación tarde (`deadlineIso` = hasta cuándo es "a tiempo").
 * `reasons`: lista de motivos ({ value, label }). Si llega, hay que elegir uno (alumno); "other" pide contarlo.
 * `detailLabel`: etiqueta de la nota libre. Sin `reasons`, la nota es opcional (mentor).
 */
export default function CancelBooking({
  bookingId, action, summary, deadlineIso = null, deadlineLabel = '', lateHours = null, note = null,
  triggerLabel = 'Cancelar mentoría', triggerClassName = 'menu-danger', triggerRole,
  reasons = null, detailLabel = 'Motivo (opcional)',
}) {
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const [late, setLate] = useState(false);
  const dialogRef = useRef(null);

  function show() {
    // Se calcula al abrir, no al cargar la página: la página puede llevar horas abierta.
    setLate(deadlineIso ? Date.now() > new Date(deadlineIso).getTime() : false);
    setOpen(true);
  }

  useEffect(() => {
    if (open && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [open]);

  return (
    <>
      <button type="button" role={triggerRole} className={triggerClassName} onClick={show}>{triggerLabel}</button>
      {open && createPortal(
        <dialog ref={dialogRef} className="dialog" aria-labelledby={`cancelar-${bookingId}`} onClose={() => setOpen(false)}>
          <h2 className="dialog-title" id={`cancelar-${bookingId}`}>¿Cancelar esta mentoría?</h2>
          <p className="dialog-text">{summary}</p>
          {deadlineIso && late && (
            <p className="notice" role="alert">
              Faltan menos de {lateHours} h para que empiece: va a quedar registrada como <strong>cancelación tarde</strong>.
            </p>
          )}
          {deadlineIso && !late && (
            <p className="dialog-text text-muted">Estás a tiempo: puedes cancelar sin que cuente como tarde hasta {deadlineLabel}.</p>
          )}
          {note && <p className="dialog-text text-muted">{note}</p>}
          <form action={action} className="dialog-form">
            <input type="hidden" name="bookingId" value={bookingId} />
            {reasons && (
              <label className="field">
                <span className="field-label">¿Por qué la cancelas?</span>
                <select className="field-input" name="reason" required value={reason} onChange={(event) => setReason(event.target.value)}>
                  <option value="" disabled>Elige un motivo</option>
                  {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span className="field-label">{reasons ? (reason === 'other' ? 'Cuéntanos el motivo' : 'Algo más que quieras contar (opcional)') : detailLabel}</span>
              <textarea className="field-input" name="reasonDetail" rows={2} maxLength={DETAIL_MAX} required={reason === 'other'} />
            </label>
            <div className="dialog-actions">
              <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>No, volver</button>
              <SubmitButton className="btn-danger" pendingLabel="Cancelando…">Sí, cancelar</SubmitButton>
            </div>
          </form>
        </dialog>,
        document.body,
      )}
    </>
  );
}
