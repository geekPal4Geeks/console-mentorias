'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SubmitButton from './SubmitButton.js';

/**
 * "Cancelar mentoría" con confirmación. Antes de cancelar muestra qué se cancela y, para el alumno,
 * si a esta hora va a contar como cancelación tarde (`deadlineIso` = hasta cuándo es "a tiempo").
 */
export default function CancelBooking({
  bookingId, action, summary, deadlineIso = null, deadlineLabel = '', lateHours = null, note = null,
  triggerLabel = 'Cancelar mentoría', triggerClassName = 'menu-danger', triggerRole,
}) {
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
          <div className="dialog-actions">
            <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>No, volver</button>
            <form action={action}>
              <input type="hidden" name="bookingId" value={bookingId} />
              <SubmitButton className="btn-danger" pendingLabel="Cancelando…">Sí, cancelar</SubmitButton>
            </form>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
