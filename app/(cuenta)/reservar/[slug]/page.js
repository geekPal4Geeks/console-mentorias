import Link from 'next/link';
import { requireUser, formatDay, formatTime } from '../../../../src/web/currentUser.js';
import { viewerTimezone, timezoneLabel } from '../../../../src/web/timezone.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';
import { slotsForBookingType, splitBlocks } from '../../../../src/domain/booking.js';
import { localDate } from '../../../../src/domain/availability.js';
import { parseMonth, monthKey, slotsByDay, pickDay } from '../../../../src/domain/calendarView.js';
import { createMentorGoogleFromEnv } from '../../../../src/application/mentorGoogle.js';
import BookingPicker from './BookingPicker.js';

export const dynamic = 'force-dynamic';

const BOOKING_WINDOW_DAYS = 60;

const ERRORS = {
  ocupado: 'Ese horario ya no está disponible. Elige otro.',
  tipo: 'Ese tipo de mentoría no está disponible.',
  propia: 'Esta es tu propia agenda: es una vista previa, no puedes reservarte a ti mismo.',
};

export default async function BookingPage({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const typeId = Number(query?.tipo) || null;
  const rescheduleId = query?.reprogramar || null;
  const { user } = await requireUser(`/reservar/${slug}${typeId ? `?tipo=${typeId}` : ''}`);

  const repo = createBookingRepositoryFromEnv();
  const mentor = await repo.getMentorBySlug(slug);
  if (!mentor) {
    return (
      <div className="notice" role="alert">
        Este link de reservas todavía no está activo. Si el mentor es nuevo, puede tardar unos minutos en aparecer; si no, revisa el link con tu program manager.
      </div>
    );
  }

  const types = (await repo.listBookingTypes(mentor.id)).filter((t) => t.active);
  const previous = rescheduleId ? await repo.getBooking(rescheduleId) : null;
  const reschedule = previous && previous.mentee_id === user.id ? previous : null;
  const tz = await viewerTimezone();
  // El mentor mirando su propio link: lo ve igual que un alumno, pero sin poder reservar.
  const isOwnAgenda = Boolean(mentor.user_id) && mentor.user_id === user.id;
  const selected = types.find((t) => t.id === typeId) ?? types[0] ?? null;
  const now = new Date();

  // Arma los links conservando el tipo, la reprogramación y lo que cambie.
  const href = ({ month, day, type = selected?.id } = {}) => {
    const q = new URLSearchParams();
    if (type) q.set('tipo', String(type));
    if (month) q.set('mes', month);
    if (day) q.set('dia', day);
    if (reschedule) q.set('reprogramar', reschedule.id);
    return `/reservar/${slug}?${q}`;
  };

  let byDay = new Map();
  if (selected) {
    const mentorTz = mentor.timezone || 'Europe/Madrid';
    const siblingIds = await repo.listSiblingMentorIds(mentor);
    const mentorGoogle = createMentorGoogleFromEnv(repo);
    const [rules, openBookings, blocks, googleBusy] = await Promise.all([
      repo.listRules([selected.id]),
      repo.listOpenBookingsForMentors(siblingIds, now.toISOString()),
      repo.listBlockedDates(mentor.user_id, localDate(now.getTime(), mentorTz)),
      // Lo ocupado en el Google Calendar del mentor, si lo conectó.
      mentorGoogle
        ? mentorGoogle.busy(mentor.user_id, now.toISOString(), new Date(now.getTime() + BOOKING_WINDOW_DAYS * 86400000).toISOString())
        : [],
    ]);
    const blocked = splitBlocks(blocks, mentorTz);
    const slots = slotsForBookingType({
      bookingType: selected, rules, timeZone: mentorTz, now, days: BOOKING_WINDOW_DAYS,
      openBookings: openBookings.filter((b) => b.id !== reschedule?.id),
      blockedDates: blocked.blockedDates,
      busy: [...googleBusy, ...blocked.busy],
    });
    byDay = slotsByDay(slots, tz);
  }

  // Mes a mostrar: el pedido o el del primer día con turnos (si no hay, el actual).
  const today = localDate(now.getTime(), tz);
  const firstAvailable = [...byDay.keys()].sort()[0];
  const month = parseMonth(query?.mes) ?? parseMonth((query?.dia || firstAvailable || today).slice(0, 7));
  const day = pickDay(byDay, month, query?.dia);
  const minMonth = today.slice(0, 7);
  const maxMonth = localDate(now.getTime() + BOOKING_WINDOW_DAYS * 86400000, tz).slice(0, 7);

  // Datos ya formateados en la zona del alumno para que el calendario cambie de día al instante.
  const days = Object.fromEntries([...byDay].map(([date, slots]) => [date, {
    title: formatDay(slots[0].startsAt, tz),
    slots: slots.map((slot) => ({ startsAt: slot.startsAt, time: formatTime(slot.startsAt, tz) })),
  }]));
  const confirmQuery = { tipo: String(selected?.id ?? '') };
  if (reschedule) confirmQuery.reprogramar = reschedule.id;

  return (
    <>
      {isOwnAgenda && (
        <div className="notice notice-info" role="status">
          Vista previa: así ven tu agenda los alumnos (cada uno en su zona horaria). Desde aquí no se pueden modificar los horarios.{' '}
          <Link className="link" href="/mi-agenda">Volver a Mi agenda</Link>
        </div>
      )}
      {reschedule && (
        <div className="notice notice-info" role="status">
          Estás reprogramando tu mentoría del {formatDay(reschedule.starts_at, tz)}, {formatTime(reschedule.starts_at, tz)}. Elige el nuevo horario: la anterior se libera al confirmar.
        </div>
      )}
      {query?.error && <div className="notice" role="alert">{ERRORS[query.error] ?? 'No se pudo reservar.'}</div>}

      <section className="card booking-card">
        <aside className="booking-info">
          <div className="eyebrow"><span className="num-badge">01</span>Reservar</div>
          <h1 className="booking-mentor">{mentor.name}</h1>
          {selected && (
            <>
              <p className="booking-type">{selected.name}</p>
              <p className="booking-meta">⏱ {selected.duration_minutes} min</p>
            </>
          )}
          <p className="booking-meta">🌐 Horas en tu zona: {timezoneLabel(tz)}</p>

          {types.length > 1 && (
            <nav className="type-list" aria-label="Tipo de mentoría">
              {types.map((t) => (
                <Link key={t.id} href={href({ type: t.id })} aria-current={selected?.id === t.id ? 'true' : undefined}>
                  {t.name} · {t.duration_minutes} min
                </Link>
              ))}
            </nav>
          )}
        </aside>

        {types.length === 0 ? (
          <p className="text-muted booking-empty">Este mentor todavía no tiene horarios disponibles.</p>
        ) : (
          <>
            <BookingPicker
              key={`${selected?.id}-${reschedule?.id ?? ""}`}
              days={days}
              today={today}
              minMonth={minMonth}
              maxMonth={maxMonth}
              initialMonth={monthKey(month)}
              initialDay={day}
              confirmBase={{ path: `/reservar/${slug}/confirmar`, query: confirmQuery }}
              windowDays={BOOKING_WINDOW_DAYS}
              preview={isOwnAgenda}
            />
          </>
        )}
      </section>
    </>
  );
}
