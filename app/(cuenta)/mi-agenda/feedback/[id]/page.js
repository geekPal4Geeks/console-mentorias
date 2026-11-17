import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser, mentorProfilesFor, formatDateTime } from '../../../../../src/web/currentUser.js';
import { requireViewer } from '../../../../../src/web/viewAs.js';
import ReadOnlyIf from '../../../../ui/ReadOnlyIf.js';
import { viewerTimezone } from '../../../../../src/web/timezone.js';
import { studentRoleOf } from '../../../../../src/web/studentAccess.js';
import { createBookingRepositoryFromEnv } from '../../../../../src/integrations/bookingRepository.js';
import { createStudentRepositoryFromEnv } from '../../../../../src/integrations/studentRepository.js';
import { isMockType, canGiveFeedback, mockResultLabel, MOCK_RESULTS, FEEDBACK_MAX_LENGTH } from '../../../../../src/domain/feedback.js';
import { STATUS_LABELS } from '../../../../../src/domain/bookingReport.js';
import { saveBookingFeedback } from '../actions.js';
import SubmitButton from '../../../../ui/SubmitButton.js';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERRORS = {
  texto: 'Escribe el feedback antes de guardar.',
  largo: `El feedback es muy largo: el máximo son ${FEEDBACK_MAX_LENGTH} caracteres.`,
  resultado: 'Elige el resultado de la mock interview.',
  momento: 'Esta mentoría todavía no empezó o fue cancelada: no lleva feedback.',
  repetido: 'Esta mentoría ya tenía feedback cargado. Es el que ves abajo.',
};

export default async function FeedbackPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  if (!UUID.test(id)) notFound();
  const { user, viewingAs } = await requireViewer(`/mi-agenda/feedback/${id}`);
  const repo = createBookingRepositoryFromEnv();
  const studentRepo = createStudentRepositoryFromEnv();
  const [mentors, booking] = await Promise.all([mentorProfilesFor(user), repo.getBooking(id)]);
  // Solo el mentor de la reserva. Para el resto, la página no existe.
  if (!booking || !mentors.some((m) => m.id === booking.mentor_id)) notFound();

  const [feedback, student, tz] = await Promise.all([
    studentRepo.listFeedbackForBookings([booking.id]).then((rows) => rows[0] ?? null),
    studentRepo.findStudentForBooking({ userId: booking.mentee_id, email: booking.mentee_email }),
    viewerTimezone(),
  ]);
  const isMock = isMockType(booking.booking_type);
  const allowed = canGiveFeedback(booking, new Date());
  const canSeeStudent = student && Boolean(studentRoleOf(user));
  const studentName = booking.mentee_name || booking.mentee_email;

  return (
    <ReadOnlyIf on={viewingAs}>
    <>
      <header>
        <div className="eyebrow"><Link className="link" href="/mi-agenda">← Mi agenda</Link></div>
        <h1 className="page-title">{isMock ? 'Resultado de la mock.' : 'Feedback de la mentoría.'}</h1>
        <p className="page-subtitle">
          {booking.booking_type?.name} con {studentName} · <span className="capitalize">{formatDateTime(booking.starts_at, tz)}</span> · {STATUS_LABELS[booking.status] ?? booking.status}
        </p>
      </header>

      {query?.ok === 'guardado' && (
        <div className="notice notice-success" role="status">
          Feedback guardado. Queda en la ficha del alumno{isMock ? ' y le avisamos al equipo de carreras' : ''}.
        </div>
      )}
      {query?.error && ERRORS[query.error] && <div className="notice" role="alert">{ERRORS[query.error]}</div>}

      <section className="card" aria-label="Sobre la mentoría">
        <dl className="summary">
          <div>
            <dt>Alumno</dt>
            <dd>{canSeeStudent ? <Link className="link" href={`/alumnos/${student.id}`}>{studentName} · ver ficha</Link> : studentName}</dd>
          </div>
          <div><dt>Tema que pidió</dt><dd>{booking.topic || '—'}</dd></div>
        </dl>
        {!student && (
          <p className="text-muted small">No encontramos la ficha de este alumno. El feedback igual queda guardado en la reserva.</p>
        )}
      </section>

      {feedback ? (
        <section className="card" aria-labelledby="cargado">
          <h2 className="card-title" id="cargado">Lo que cargaste</h2>
          {feedback.kind === 'mock_result' && (
            <p><span className={`status-badge ${feedback.result === 'approved' ? 'status-ok' : 'status-neutral'}`}>{mockResultLabel(feedback.result)}</span></p>
          )}
          <p className="note-body">{feedback.body}</p>
          <p className="text-muted small">
            {feedback.author_name ? `${feedback.author_name} · ` : ''}{formatDateTime(feedback.created_at, tz)}. Si necesitas corregirlo, avísale a tu Program Manager.
          </p>
        </section>
      ) : allowed ? (
        <form className="card stack" action={saveBookingFeedback}>
          <input type="hidden" name="bookingId" value={booking.id} />
          {isMock && (
            <fieldset className="choice-group">
              <legend className="field-label">Resultado</legend>
              {MOCK_RESULTS.map((option) => (
                <label key={option.value} className="choice">
                  <input type="radio" name="result" value={option.value} required />
                  <span>{option.label}</span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="field">
            <span className="field-label">{isMock ? 'Feedback de la mock interview' : '¿Cómo fue la mentoría?'}</span>
            <textarea
              className="field-input" name="body" rows={8} required maxLength={FEEDBACK_MAX_LENGTH}
              placeholder={isMock ? 'Qué hizo bien y qué tiene que reforzar antes de una entrevista real.' : 'Qué trabajaron, cómo lo viste y qué debería seguir practicando.'}
            />
          </label>
          <p className="text-muted small">
            Lo ven los otros mentores y el equipo en la ficha del alumno. {isMock ? 'Al guardar, se le avisa al alumno y a su coach en el canal de carreras. ' : ''}Después de guardar no se puede editar.
          </p>
          <div className="form-actions">
            <Link className="link" href="/mi-agenda">Cancelar</Link>
            <SubmitButton pendingLabel="Guardando…">Guardar feedback</SubmitButton>
          </div>
        </form>
      ) : (
        <div className="card text-muted">
          {booking.status.startsWith('cancelled') || booking.status === 'rescheduled'
            ? 'Esta mentoría fue cancelada o reprogramada: no lleva feedback.'
            : 'Vas a poder cargar el feedback cuando empiece la mentoría.'}
        </div>
      )}
    </>
    </ReadOnlyIf>
  );
}
