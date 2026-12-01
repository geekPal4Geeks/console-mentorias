import { saveContact } from './actions.js';
import { CONTACT_NOTE_MAX } from '../../../src/domain/npsContacts.js';
import { formatDateTime } from '../../../src/web/currentUser.js';
import SubmitButton from '../../ui/SubmitButton.js';

/** Marcar a un alumno con nota baja como contactado, o volver a dejarlo pendiente. `back`: página a la que se vuelve. */
export default function ContactForm({ row, back, tz }) {
  const { contact } = row;
  return (
    <form action={saveContact} className="form-row">
      <input type="hidden" name="surveyId" value={row.surveyId} />
      <input type="hidden" name="studentUserId" value={row.studentUserId} />
      <input type="hidden" name="action" value={contact ? 'reopened' : 'contacted'} />
      <input type="hidden" name="back" value={back} />
      {contact ? (
        <>
          <span className="small field-grow">
            <span className="status-badge status-ok">Contactado</span>{' '}
            <span className="text-muted">{contact.source === 'notion' ? 'según la marca de Notion' : `${contact.by ? `por ${contact.by}, ` : ''}${formatDateTime(contact.at, tz)}`}</span>
            {contact.note && <> · {contact.note}</>}
          </span>
          <SubmitButton className="btn-secondary" pendingLabel="Guardando…">Volver a pendiente</SubmitButton>
        </>
      ) : (
        <>
          <label className="field field-grow">
            <span className="field-label">Nota (opcional)</span>
            <input className="field-input" name="note" maxLength={CONTACT_NOTE_MAX} placeholder="Qué se habló o por dónde fue el contacto." />
          </label>
          <SubmitButton className="btn-primary btn-inline" pendingLabel="Guardando…">Marcar contactado</SubmitButton>
        </>
      )}
    </form>
  );
}
