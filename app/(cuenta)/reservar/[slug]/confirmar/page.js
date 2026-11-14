import { redirect } from 'next/navigation';
import Link from 'next/link';
import SubmitButton from '../../../../ui/SubmitButton.js';
import { requireUser, formatDay, formatTime } from '../../../../../src/web/currentUser.js';
import { viewerTimezone, timezoneLabel } from '../../../../../src/web/timezone.js';
import { createBookingRepositoryFromEnv } from '../../../../../src/integrations/bookingRepository.js';
import { bookSlot } from '../../../actions.js';

export const dynamic = 'force-dynamic';

// Paso de confirmación: el alumno cuenta qué quiere tratar antes de reservar.
export default async function ConfirmBookingPage({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const typeId = Number(query?.tipo);
  const startsAt = String(query?.inicio || '');
  const rescheduleId = query?.reprogramar || null;
  const { user } = await requireUser(`/reservar/${slug}/confirmar?tipo=${typeId}&inicio=${encodeURIComponent(startsAt)}`);

  const repo = createBookingRepositoryFromEnv();
  const [mentor, bookingType] = await Promise.all([repo.getMentorBySlug(slug), repo.getBookingType(typeId)]);
  if (!mentor || !bookingType || bookingType.mentor_id !== mentor.id || Number.isNaN(new Date(startsAt).getTime())) {
    redirect(`/reservar/${slug}`);
  }
  const tz = await viewerTimezone();
  const previous = rescheduleId ? await repo.getBooking(rescheduleId) : null;
  const reschedule = previous && previous.mentee_id === user.id ? previous : null;

  return (
    <>
      <header>
        <div className="eyebrow"><span className="num-badge">02</span>Confirmar</div>
        <h1 className="page-title">{reschedule ? 'Reprogramar.' : 'Casi listo.'}</h1>
        <p className="page-subtitle">
          {reschedule ? 'Revisa el nuevo horario y el tema.' : `Cuéntale a ${mentor.name} qué quieres trabajar, así llega preparado.`}
        </p>
      </header>

      {query?.error === 'tema' && (
        <div className="notice" role="alert">Escribe el tema con un poco más de detalle (al menos 10 caracteres).</div>
      )}

      <section className="card">
        <dl className="summary">
          <div><dt>Mentor</dt><dd>{mentor.name}</dd></div>
          <div><dt>Tipo</dt><dd>{bookingType.name} · {bookingType.duration_minutes} min</dd></div>
          {reschedule && (
            <div><dt>Antes</dt><dd className="capitalize">{formatDay(reschedule.starts_at, tz)}, {formatTime(reschedule.starts_at, tz)}</dd></div>
          )}
          <div><dt>{reschedule ? 'Ahora' : 'Cuándo'}</dt><dd className="capitalize">{formatDay(startsAt, tz)}, {formatTime(startsAt, tz)} ({timezoneLabel(tz)})</dd></div>
        </dl>

        <form action={bookSlot} className="availability-form">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="bookingTypeId" value={bookingType.id} />
          <input type="hidden" name="startsAt" value={startsAt} />
          {reschedule && <input type="hidden" name="rescheduleFrom" value={reschedule.id} />}
          <label className="field">
            <span className="field-label">¿Qué tema quieres tratar en la mentoría?</span>
            <textarea
              className="field-input"
              name="topic"
              rows={4}
              required
              minLength={10}
              maxLength={1000}
              defaultValue={reschedule?.topic ?? ''}
              placeholder="Por ejemplo: no entiendo cómo conectar el frontend con la API del proyecto final."
            />
          </label>
          <div className="form-actions">
            <Link className="link" href={`/reservar/${slug}?tipo=${bookingType.id}${reschedule ? `&reprogramar=${reschedule.id}` : ''}`}>Elegir otro horario</Link>
            <SubmitButton pendingLabel={reschedule ? 'Cambiando…' : 'Reservando…'}>{reschedule ? 'Confirmar el cambio' : 'Confirmar reserva'}</SubmitButton>
          </div>
        </form>
      </section>
    </>
  );
}
