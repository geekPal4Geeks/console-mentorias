'use server';

import { refuseWhileViewingAs } from '../../src/web/viewAs.js';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireUser, appUrl, meetingTemplate } from '../../src/web/currentUser.js';
import { viewerTimezone, isValidTimezone } from '../../src/web/timezone.js';
import { meetingUrl } from '../../src/domain/calendarLinks.js';
import { notifyBookingCreated } from '../../src/application/bookingNotices.js';
import { cancelOpenBooking, afterCancellation } from '../../src/application/cancelBooking.js';
import { validateCancellationReason } from '../../src/domain/cancellationReasons.js';
import { isMockType } from '../../src/domain/feedback.js';
import { createMentorGoogleFromEnv, googleConfigFromEnv } from '../../src/application/mentorGoogle.js';
import { buildBookingEvent, createGoogleClient } from '../../src/integrations/google/googleCalendar.js';
import { decryptToken } from '../../src/integrations/google/tokenCrypto.js';
import { localDate } from '../../src/domain/availability.js';
import { createBookingRepositoryFromEnv } from '../../src/integrations/bookingRepository.js';
import {
  slotsForBookingType, findRequestedSlot, canStudentCancel, parseWeeklyAvailability,
  dateRange, splitBlocks, bookingsInBlocks, isTime,
} from '../../src/domain/booking.js';

const MIN_TOPIC_LENGTH = 10;
const BOOKING_WINDOW_DAYS = 60;

/** El alumno reserva un turno. Se vuelve a calcular la disponibilidad en el servidor. */
export async function bookSlot(formData) {
  const slug = String(formData.get('slug'));
  const bookingTypeId = Number(formData.get('bookingTypeId'));
  const startsAt = String(formData.get('startsAt'));
  const topic = String(formData.get('topic') || '').trim().slice(0, 1000);
  const rescheduleFrom = String(formData.get('rescheduleFrom') || '') || null;
  const keep = rescheduleFrom ? `&reprogramar=${encodeURIComponent(rescheduleFrom)}` : '';
  const back = `/reservar/${encodeURIComponent(slug)}?tipo=${bookingTypeId}${keep}`;
  const confirmUrl = `/reservar/${encodeURIComponent(slug)}/confirmar?tipo=${bookingTypeId}&inicio=${encodeURIComponent(startsAt)}${keep}`;
  const { user } = await requireUser(back);
  if (topic.length < MIN_TOPIC_LENGTH) redirect(`${confirmUrl}&error=tema`);
  const repo = createBookingRepositoryFromEnv();

  const mentor = await repo.getMentorBySlug(slug);
  const bookingType = await repo.getBookingType(bookingTypeId);
  if (!mentor || !bookingType || bookingType.mentor_id !== mentor.id || !bookingType.active) {
    redirect(`${back}&error=tipo`);
  }
  // El mentor ve su propia página como vista previa: no puede reservarse a sí mismo.
  if (mentor.user_id && mentor.user_id === user.id) redirect(`${back}&error=propia`);

  // Si reprograma, la reserva vieja tiene que ser suya y todavía modificable.
  let previous = null;
  if (rescheduleFrom) {
    previous = await repo.getBooking(rescheduleFrom);
    if (!previous || previous.mentee_id !== user.id || !canStudentCancel(previous, new Date())) redirect('/mis-reservas?error=reprogramar');
  }

  const now = new Date();
  const timeZone = mentor.timezone || 'Europe/Madrid';
  const siblingIds = await repo.listSiblingMentorIds(mentor);
  const mentorGoogle = createMentorGoogleFromEnv(repo);
  const [rules, openBookings, blocks, googleBusy, googleConnection] = await Promise.all([
    repo.listRules([bookingType.id]),
    repo.listOpenBookingsForMentors(siblingIds, now.toISOString()),
    repo.listBlockedDates(mentor.user_id, localDate(now.getTime(), timeZone)),
    mentorGoogle
      ? mentorGoogle.busy(mentor.user_id, now.toISOString(), new Date(now.getTime() + BOOKING_WINDOW_DAYS * 86400000).toISOString())
      : [],
    mentorGoogle ? repo.getGoogleConnection(mentor.user_id) : null,
  ]);
  const blocked = splitBlocks(blocks, timeZone);
  // La reserva que se está moviendo no ocupa lugar: el alumno puede elegir un horario cercano.
  const busyBookings = openBookings.filter((b) => b.id !== previous?.id);
  const slots = slotsForBookingType({
    bookingType, rules, timeZone, openBookings: busyBookings, now, days: BOOKING_WINDOW_DAYS,
    blockedDates: blocked.blockedDates, busy: [...googleBusy, ...blocked.busy],
  });
  const slot = findRequestedSlot(slots, startsAt);
  if (!slot) redirect(`${back}&error=ocupado`);

  const studentTimezone = await viewerTimezone();
  const row = {
    mentor_id: mentor.id,
    mentor_user_id: mentor.user_id ?? null,
    booking_type_id: bookingType.id,
    mentee_id: user.id,
    mentee_email: user.email,
    mentee_name: user.name,
    starts_at: slot.startsAt,
    ends_at: slot.endsAt,
    topic,
    mentee_timezone: studentTimezone,
  };

  // Reprogramar es un solo paso en la base: o se mueve, o no cambia nada (nunca quedan dos reservas).
  let createdId;
  if (previous) {
    const result = await repo.rescheduleBooking(previous.id, row);
    if (result.error === 'not_reschedulable') redirect('/mis-reservas?error=reprogramar');
    if (result.error) redirect(`${back}&error=ocupado`);
    createdId = result.id;
  } else {
    const created = await repo.createBooking(row);
    if (!created) redirect(`${back}&error=ocupado`);
    createdId = created.id;
  }

  // Calendario y avisos van después de responder: el alumno no espera a Google, Notion ni Slack.
  // Si algo de esto falla, la reserva queda igual.
  after(async () => {
    try {
      if (mentorGoogle) {
        const meet = meetingUrl(meetingTemplate(), { slug: mentor.slug, serviceSlug: bookingType.service_slug });
        // Evento en el Google Calendar del mentor con el alumno invitado (si el mentor lo conectó).
        await mentorGoogle.createEventForBooking(mentor.user_id, createdId, buildBookingEvent({
          title: `Mentoría ${bookingType.name}: ${user.name} con ${mentor.name || mentor.slug}`,
          description: `Tema: ${topic}\n\nEntrar: ${meet}\nPara cancelar o cambiarla: ${appUrl()}/mis-reservas`,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          meetUrl: meet,
          studentEmail: user.email,
          studentName: user.name,
        }));
        if (previous) await mentorGoogle.deleteEventForBooking(previous.mentor?.user_id ?? mentor.user_id, previous);
      }
      await notifyBookingCreated({
        repo, bookingId: createdId, student: user, mentor, bookingType, slot, topic, studentTimezone, rescheduled: Boolean(previous),
      });
    } catch (error) {
      console.warn(`Avisos de la reserva ${createdId}: ${error.message}`);
    }
  });

  revalidatePath('/mis-reservas');
  const invite = googleConnection && !googleConnection.last_error ? '&invitacion=1' : '';
  redirect(`/mis-reservas?ok=${previous ? 'reprogramada' : 'reservada'}&id=${createdId}${invite}`);
}

/** El alumno cancela una reserva suya. */
export async function cancelMyBooking(formData) {
  const { user } = await requireUser('/mis-reservas');
  const repo = createBookingRepositoryFromEnv();
  const booking = await repo.getBooking(String(formData.get('bookingId')));
  const now = new Date();
  if (!booking || booking.mentee_id !== user.id || !canStudentCancel(booking, now)) {
    redirect('/mis-reservas?error=cancelar');
  }
  const reason = validateCancellationReason({ by: 'student', code: formData.get('reason'), detail: formData.get('reasonDetail') });
  if (!reason.ok) redirect('/mis-reservas?error=motivo');
  const status = await cancelOpenBooking({ repo, booking, by: 'student', now, motive: reason.motive });
  if (!status) redirect('/mis-reservas?error=cancelar');
  after(() => afterCancellation({ repo, booking, by: 'student', status, motive: reason.motive }));
  revalidatePath('/mis-reservas');
  redirect(`/mis-reservas?ok=${status === 'cancelled_by_student_late' ? 'cancelada-tarde' : 'cancelada'}${isMockType(booking.booking_type) ? '&mock=1' : ''}`);
}

/** El mentor cancela una reserva de su agenda. */
export async function cancelAsMentor(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentorIds = (await repo.listMentorsForUser(user)).map((m) => m.id);
  const booking = await repo.getBooking(String(formData.get('bookingId')));
  const now = new Date();
  if (!booking || !mentorIds.includes(booking.mentor_id) || !canStudentCancel(booking, now)) {
    redirect('/mi-agenda?error=cancelar');
  }
  const { motive } = validateCancellationReason({ by: 'mentor', detail: formData.get('reasonDetail') });
  const status = await cancelOpenBooking({ repo, booking, by: 'mentor', now, motive });
  if (!status) redirect('/mi-agenda?error=cancelar');
  after(() => afterCancellation({ repo, booking, by: 'mentor', status, motive }));
  redirect('/mi-agenda?ok=cancelada');
}

/** El mentor guarda su zona horaria. Es de la persona: vale para todos sus perfiles de mentor. */
export async function saveTimezone(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentorIds = (await repo.listMentorsForUser(user)).map((m) => m.id);
  if (!mentorIds.length) redirect('/mi-agenda');
  const timezone = String(formData.get('timezone') || '').trim();
  if (!isValidTimezone(timezone)) redirect('/mi-agenda?error=zona');
  await repo.updateMentorsTimezone(mentorIds, timezone);
  redirect('/mi-agenda?ok=zona');
}

/** El mentor guarda la disponibilidad de un tipo de mentoría (uno o varios bloques por día). */
export async function saveAvailability(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentorIds = (await repo.listMentorsForUser(user)).map((m) => m.id);
  if (!mentorIds.length) redirect('/mi-agenda');

  const bookingTypeId = Number(formData.get('bookingTypeId'));
  const bookingType = await repo.getBookingType(bookingTypeId);
  if (!bookingType || !mentorIds.includes(bookingType.mentor_id)) redirect('/mi-agenda?error=tipo');

  // Cada día puede traer varios bloques: se leen todos los valores de cada campo.
  const fields = {};
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    fields[`start_${weekday}`] = formData.getAll(`start_${weekday}`);
    fields[`end_${weekday}`] = formData.getAll(`end_${weekday}`);
  }
  const minNoticeHours = Math.max(0, Number(formData.get('minNoticeHours') || 12));
  const { rules, errors } = parseWeeklyAvailability(fields, { minNoticeHours });
  if (errors.length) {
    const overlap = errors.some((e) => e.message.includes('pisarse'));
    redirect(`/mi-agenda?error=${overlap ? 'bloques' : 'horario'}&tipo=${bookingTypeId}`);
  }

  const bufferMinutes = Math.max(0, Math.round(Number(formData.get('bufferMinutes') || 0)));
  const maxPerDayRaw = String(formData.get('maxPerDay') || '').trim();
  const maxPerDay = maxPerDayRaw ? Math.max(1, Math.round(Number(maxPerDayRaw))) : null;
  await repo.updateBookingTypeSettings(bookingTypeId, { active: formData.get('active') === 'on', bufferMinutes, maxPerDay });

  // Días y horarios: en este tipo o, si lo pidió, en todos sus tipos de mentoría.
  const applyToAll = formData.get('applyToAll') === 'on';
  const targetIds = applyToAll
    ? (await repo.listBookingTypes(mentorIds)).map((t) => t.id)
    : [bookingTypeId];
  for (const id of targetIds) await repo.replaceRules(id, rules);

  redirect(applyToAll ? '/mi-agenda?ok=guardado-todos' : '/mi-agenda?ok=guardado');
}

/** Lee del formulario el rango de días y, si vino, el tramo de horas. null si algo no es válido. */
function readBlockRange(formData) {
  const dates = dateRange(String(formData.get('from') || ''), String(formData.get('to') || ''));
  const startTime = String(formData.get('startTime') || '').trim();
  const endTime = String(formData.get('endTime') || '').trim();
  if (!dates.length) return null;
  if (!startTime && !endTime) return { dates, startTime: null, endTime: null };
  if (!isTime(startTime) || !isTime(endTime) || endTime <= startTime) return null;
  return { dates, startTime, endTime };
}

/** El mentor bloquea un día, un rango de días o unas horas de esos días (vacaciones, un turno médico). */
export async function blockDates(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentors = await repo.listMentorsForUser(user);
  if (!mentors.length) redirect('/mi-agenda');

  const range = readBlockRange(formData);
  if (!range) redirect('/mi-agenda?error=fecha#bloqueos');
  const note = String(formData.get('note') || '').trim().slice(0, 200) || null;
  await repo.addBlockedDates(user.id, range.dates, note, { startTime: range.startTime, endTime: range.endTime });

  // Si ya tenía reservas en ese tiempo, no se cancelan solas: se le ofrece cancelarlas y avisar.
  const timeZone = mentors.find((m) => m.timezone)?.timezone || 'Europe/Madrid';
  const upcoming = await repo.listUpcomingBookingsForMentors(mentors.map((m) => m.id), new Date().toISOString());
  const blocks = range.dates.map((d) => ({ blocked_on: d, start_time: range.startTime, end_time: range.endTime }));
  const affected = bookingsInBlocks(upcoming, blocks, timeZone).length;
  const q = new URLSearchParams({ ok: 'bloqueado' });
  if (affected) {
    q.set('afectadas', String(affected));
    q.set('desde', range.dates[0]);
    q.set('hasta', range.dates[range.dates.length - 1]);
    if (range.startTime) {
      q.set('hi', range.startTime);
      q.set('hf', range.endTime);
    }
  }
  redirect(`/mi-agenda?${q}#bloqueos`);
}

/** El mentor cancela de una vez las reservas que quedaron dentro de un bloqueo, y se avisa a cada alumno. */
export async function cancelBlockedBookings(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const mentors = await repo.listMentorsForUser(user);
  if (!mentors.length) redirect('/mi-agenda');
  const range = readBlockRange(formData);
  if (!range) redirect('/mi-agenda?error=fecha#bloqueos');

  const now = new Date();
  const timeZone = mentors.find((m) => m.timezone)?.timezone || 'Europe/Madrid';
  const upcoming = await repo.listUpcomingBookingsForMentors(mentors.map((m) => m.id), now.toISOString());
  const blocks = range.dates.map((d) => ({ blocked_on: d, start_time: range.startTime, end_time: range.endTime }));
  const affected = bookingsInBlocks(upcoming, blocks, timeZone);

  const cancelled = [];
  for (const booking of affected) {
    const status = await cancelOpenBooking({ repo, booking, by: 'mentor', now, extra: { reason: 'blocked_dates' } });
    if (status) cancelled.push({ booking, status });
  }
  after(async () => {
    for (const { booking, status } of cancelled) await afterCancellation({ repo, booking, by: 'mentor', status });
  });
  redirect(`/mi-agenda?ok=canceladas&n=${cancelled.length}`);
}

export async function unblockDate(formData) {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  await createBookingRepositoryFromEnv().removeBlockedDate(Number(formData.get('id')), user.id);
  redirect('/mi-agenda?ok=desbloqueado#bloqueos');
}

/** El mentor desconecta su Google Calendar: se revoca el permiso y se borra lo guardado. */
export async function disconnectGoogle() {
  await refuseWhileViewingAs('/mi-agenda');
  const { user } = await requireUser('/mi-agenda');
  const repo = createBookingRepositoryFromEnv();
  const connection = await repo.getGoogleConnection(user.id);
  const config = googleConfigFromEnv();
  if (connection && config) {
    try {
      await createGoogleClient(config).revoke(decryptToken(connection.refresh_token_enc, config.secret));
    } catch (error) {
      console.warn(`Google: no se pudo revocar el permiso: ${error.message}`);
    }
  }
  await repo.deleteGoogleConnection(user.id);
  redirect('/mi-agenda?google=desconectado#google');
}
