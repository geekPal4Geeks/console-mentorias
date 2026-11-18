// Acceso a Supabase para mentores, disponibilidad y reservas. Solo servidor.
import { createSupabase } from './supabaseRepository.js';

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

export function createBookingRepositoryFromEnv() {
  return createBookingRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
}

export function createBookingRepository(supabase) {
  return {
    /**
     * Todos los perfiles de mentor de una persona (puede tener uno por slug).
     * Se buscan por id de usuario de 4Geeks y también por email, por si el perfil no trae el usuario.
     */
    async listMentorsForUser({ id, email }) {
      const filters = [`user_id.eq.${Number(id)}`];
      if (email) filters.push(`email.ilike.${String(email).replace(/[,()]/g, '')}`);
      const rows = check(
        await supabase.from('mentors').select('*').or(filters.join(',')).order('slug'),
        'listMentorsForUser',
      );
      // En ilike, "_" y "%" son comodines: se confirma aquí que el email coincide exacto.
      const wanted = String(email || '').toLowerCase();
      return rows.filter((m) => m.user_id === Number(id) || (wanted && String(m.email || '').toLowerCase() === wanted));
    },
    /** El perfil y todos los perfiles hermanos de la misma persona. */
    async listSiblingMentorIds(mentor) {
      if (!mentor.user_id) return [mentor.id];
      const rows = check(await supabase.from('mentors').select('id').eq('user_id', mentor.user_id), 'listSiblingMentorIds');
      return rows.map((r) => r.id);
    },
    async getMentorBySlug(slug) {
      const data = check(await supabase.from('mentors').select('*').eq('slug', slug).eq('active', true).limit(1), 'getMentorBySlug');
      return data[0] ?? null;
    },
    async updateMentorsTimezone(mentorIds, timezone) {
      check(await supabase.from('mentors').update({ timezone }).in('id', mentorIds), 'updateMentorsTimezone');
    },
    async listBookingTypes(mentorIds) {
      const ids = Array.isArray(mentorIds) ? mentorIds : [mentorIds];
      // Sin los que ya no están en la agenda de 4Geeks (in_4geeks false, migración 0026).
      return check(
        await supabase.from('booking_types').select('*').in('mentor_id', ids).order('name'),
        'listBookingTypes',
      ).filter((t) => t.in_4geeks !== false);
    },
    /** Sesiones de 4Geeks de esos perfiles de mentor en un rango (para la liquidación). */
    async listSessionsForMentorsBetween(mentorIds, fromIso, toIso) {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const data = check(
          await supabase.from('mentorship_sessions')
            .select('id, mentor_id, service_id, mentee_id, bc_status, started_at, ended_at, mentor_joined_at, mentor_left_at, mentee_left_at, occurred_at, mentor_present, mentee_present, booking_id')
            .in('mentor_id', mentorIds).gte('occurred_at', fromIso).lt('occurred_at', toIso)
            .order('occurred_at', { ascending: false }).range(from, from + 999),
          'listSessionsForMentorsBetween',
        );
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
    /** Reservas de esos perfiles de mentor que empezaban en un rango, con su tipo (para la liquidación). */
    async listBookingsForMentorsBetween(mentorIds, fromIso, toIso) {
      return check(
        await supabase.from('bookings')
          .select('id, mentor_id, status, starts_at, cancelled_at, mentee_id, mentee_name, mentee_email, booking_type:booking_types(name, service_slug)')
          .in('mentor_id', mentorIds).gte('starts_at', fromIso).lt('starts_at', toIso)
          .order('starts_at', { ascending: false }).limit(5000),
        'listBookingsForMentorsBetween',
      );
    },
    /** Todos los perfiles de mentor, con lo justo para la liquidación (una persona puede tener varios). */
    async listMentorsBasic() {
      return check(await supabase.from('mentors').select('id, name, email, user_id, slug, academy_id').order('name'), 'listMentorsBasic');
    },
    async getBookingType(id) {
      const data = check(await supabase.from('booking_types').select('*').eq('id', id).limit(1), 'getBookingType');
      return data[0] ?? null;
    },
    async updateBookingTypeSettings(id, { active, bufferMinutes, maxPerDay }) {
      check(
        await supabase.from('booking_types').update({ active, buffer_minutes: bufferMinutes, max_per_day: maxPerDay }).eq('id', id),
        'updateBookingTypeSettings',
      );
    },
    async listRules(bookingTypeIds) {
      if (!bookingTypeIds.length) return [];
      return check(
        await supabase.from('availability_rules').select('*').in('booking_type_id', bookingTypeIds).order('weekday'),
        'listRules',
      );
    },
    async replaceRules(bookingTypeId, rules) {
      check(await supabase.from('availability_rules').delete().eq('booking_type_id', bookingTypeId), 'replaceRules.delete');
      if (rules.length) {
        check(
          await supabase.from('availability_rules').insert(rules.map((r) => ({ ...r, booking_type_id: bookingTypeId }))),
          'replaceRules.insert',
        );
      }
    },
    /** Reservas abiertas de uno o varios perfiles de mentor (de la misma persona). */
    async listOpenBookingsForMentors(mentorIds, fromIso) {
      return check(
        await supabase
          .from('bookings')
          .select('id, booking_type_id, starts_at, ends_at, status')
          .in('mentor_id', mentorIds)
          .in('status', ['booked', 'confirmed'])
          .gte('ends_at', fromIso),
        'listOpenBookingsForMentors',
      );
    },
    /** Crea la reserva y su evento. Devuelve null si el turno ya lo tomó otro alumno. */
    async createBooking(row) {
      const result = await supabase.from('bookings').insert(row).select('id').single();
      // 23505: índice de reservas dobles. 23P01: restricción de solapamiento por persona.
      if (result.error?.code === '23505' || result.error?.code === '23P01') return null;
      const booking = check(result, 'createBooking');
      check(
        await supabase.from('booking_events').insert({ booking_id: booking.id, event_type: 'created', detail: { by: 'student' } }),
        'createBooking.event',
      );
      return booking;
    },
    /**
     * Reprograma en un solo paso (función `reschedule_booking` de la base): libera la reserva vieja y crea la nueva.
     * Devuelve { id } de la nueva, o { error: 'taken' | 'not_reschedulable' } sin cambiar nada.
     */
    async rescheduleBooking(oldId, row) {
      const result = await supabase.rpc('reschedule_booking', {
        p_old_id: oldId,
        p_mentee_id: row.mentee_id,
        p_mentor_id: row.mentor_id,
        p_mentor_user_id: row.mentor_user_id ?? null,
        p_booking_type_id: row.booking_type_id,
        p_mentee_email: row.mentee_email,
        p_mentee_name: row.mentee_name ?? null,
        p_starts_at: row.starts_at,
        p_ends_at: row.ends_at,
        p_topic: row.topic ?? null,
        p_mentee_timezone: row.mentee_timezone ?? null,
      });
      if (result.error?.code === '23505' || result.error?.code === '23P01') return { error: 'taken' };
      if (result.error?.code === 'P0001') return { error: 'not_reschedulable' };
      return { id: check(result, 'rescheduleBooking') };
    },
    async listBookingsForMentee(menteeId) {
      return check(
        await supabase
          .from('bookings')
          .select('*, mentor:mentors(name, slug), booking_type:booking_types(name, duration_minutes, service_slug, late_cancellation_hours)')
          .eq('mentee_id', menteeId)
          .order('starts_at', { ascending: false })
          .limit(50),
        'listBookingsForMentee',
      );
    },
    async listUpcomingBookingsForMentors(mentorIds, fromIso) {
      return check(
        await supabase
          .from('bookings')
          .select('*, mentor:mentors(slug, name, email, timezone, user_id, academy_id), booking_type:booking_types(name, service_slug)')
          .in('mentor_id', mentorIds)
          .in('status', ['booked', 'confirmed'])
          .gte('starts_at', fromIso)
          .order('starts_at'),
        'listUpcomingBookingsForMentors',
      );
    },
    async listPastBookingsForMentors(mentorIds, nowIso, limit = 50) {
      return check(
        await supabase
          .from('bookings')
          .select('*, booking_type:booking_types(name, service_slug)')
          .in('mentor_id', mentorIds)
          .lt('starts_at', nowIso)
          .order('starts_at', { ascending: false })
          .limit(limit),
        'listPastBookingsForMentors',
      );
    },
    /** Personas que ya son mentores (una por usuario), para crearles otra agenda. */
    async listMentorPeople() {
      const rows = check(
        await supabase.from('mentors').select('user_id, name, email').eq('active', true).not('user_id', 'is', null).order('name'),
        'listMentorPeople',
      );
      const seen = new Set();
      return rows.filter((r) => (seen.has(r.user_id) ? false : seen.add(r.user_id)));
    },
    /** Servicios que ya usa algún mentor de la academia. */
    async listKnownServices() {
      const rows = check(await supabase.from('booking_types').select('*').order('name'), 'listKnownServices').filter((t) => t.in_4geeks !== false);
      const seen = new Set();
      return rows.filter((r) => (seen.has(r.service_id) ? false : seen.add(r.service_id)));
    },
    async slugExists(slug) {
      const rows = check(await supabase.from('mentors').select('id').eq('slug', slug).limit(1), 'slugExists');
      return rows.length > 0;
    },
    /** Mentores con su link de 4Geeks y si ya configuraron horarios. */
    async listMentorsOverview() {
      const [mentors, types, rules] = await Promise.all([
        check(await supabase.from('mentors').select('id, user_id, name, slug, email, booking_url, active, academy_id').eq('active', true).order('name'), 'listMentorsOverview'),
        check(await supabase.from('booking_types').select('*'), 'listMentorsOverview.types').filter((t) => t.in_4geeks !== false),
        check(await supabase.from('availability_rules').select('booking_type_id'), 'listMentorsOverview.rules'),
      ]);
      const typesWithRules = new Set(rules.map((r) => r.booking_type_id));
      return mentors.map((m) => {
        const mine = types.filter((t) => t.mentor_id === m.id);
        return { ...m, configured: mine.some((t) => t.active && typesWithRules.has(t.id)) };
      });
    },
    /** Fechas bloqueadas de una persona desde `fromDate` ('YYYY-MM-DD'). */
    async listBlockedDates(userId, fromDate) {
      if (!userId) return [];
      return check(
        await supabase.from('mentor_blocked_dates').select('*').eq('user_id', userId).gte('blocked_on', fromDate)
          .order('blocked_on').order('start_time', { nullsFirst: true }),
        'listBlockedDates',
      );
    },
    /**
     * Bloquea días. Sin horas = día entero (no se repite si ya estaba bloqueado);
     * con `startTime` y `endTime` ('HH:MM') bloquea solo ese tramo de cada día.
     */
    async addBlockedDates(userId, dates, note, { startTime = null, endTime = null } = {}) {
      let toInsert = dates;
      if (!startTime) {
        const existing = check(
          await supabase.from('mentor_blocked_dates').select('blocked_on').eq('user_id', userId).in('blocked_on', dates).is('start_time', null),
          'addBlockedDates.existing',
        );
        const already = new Set(existing.map((r) => r.blocked_on));
        toInsert = dates.filter((d) => !already.has(d));
      }
      if (!toInsert.length) return;
      check(
        await supabase
          .from('mentor_blocked_dates')
          .insert(toInsert.map((d) => ({ user_id: userId, blocked_on: d, note, start_time: startTime, end_time: endTime }))),
        'addBlockedDates',
      );
    },
    async removeBlockedDate(id, userId) {
      check(await supabase.from('mentor_blocked_dates').delete().eq('id', id).eq('user_id', userId), 'removeBlockedDate');
    },
    /** La reserva vieja queda como reprogramada y apunta a la nueva. */
    async markRescheduled(oldId, newId) {
      check(
        await supabase.from('bookings').update({ status: 'rescheduled', rescheduled_to: newId }).eq('id', oldId).in('status', ['booked', 'confirmed']),
        'markRescheduled',
      );
      check(
        await supabase.from('booking_events').insert({ booking_id: oldId, event_type: 'rescheduled', detail: { to: newId } }),
        'markRescheduled.event',
      );
    },
    async getBooking(id) {
      const data = check(
        await supabase.from('bookings').select('*, mentor:mentors(slug, name, email, timezone, user_id, academy_id), booking_type:booking_types(name, service_slug, late_cancellation_hours, duration_minutes)').eq('id', id).limit(1),
        'getBooking',
      );
      return data[0] ?? null;
    },
    /** Reservas para la vista de staff, con filtros opcionales. Trae todas, de a 1.000 por pedido. */
    async listBookingsForStaff({ fromIso, toIso, mentorId, status, student }) {
      const rows = [];
      const MAX_ROWS = 20000;
      for (let from = 0; from < MAX_ROWS; from += 1000) {
        let query = supabase
          .from('bookings')
          .select('*, mentor:mentors(name, slug, academy_id), booking_type:booking_types(name)')
          .gte('starts_at', fromIso)
          .lte('starts_at', toIso)
          .order('starts_at', { ascending: false })
          .order('id')
          .range(from, from + 999);
        if (mentorId) query = query.eq('mentor_id', mentorId);
        if (status) query = query.eq('status', status);
        if (student) {
          const term = String(student).replace(/[,()%]/g, '').trim();
          if (term) query = query.or(`mentee_email.ilike.%${term}%,mentee_name.ilike.%${term}%`);
        }
        const data = check(await query, 'listBookingsForStaff');
        rows.push(...data);
        if (data.length < 1000) break;
      }
      return rows;
    },
    /** Historial de una reserva, del evento más viejo al más nuevo. */
    async listBookingEvents(bookingId) {
      return check(
        await supabase.from('booking_events').select('*').eq('booking_id', bookingId).order('occurred_at').order('id'),
        'listBookingEvents',
      );
    },
    /** Sesiones reales de 4Geeks unidas a una reserva. */
    async listSessionsForBooking(bookingId) {
      return check(
        await supabase
          .from('mentorship_sessions')
          .select('id, bc_status, occurred_at, started_at, ended_at, mentor_joined_at, mentor_present, mentee_present, has_summary')
          .eq('booking_id', bookingId)
          .order('occurred_at'),
        'listSessionsForBooking',
      );
    },
    /** Staff corrige a mano el estado de una reserva. Queda en el historial quién, de qué a qué y por qué. */
    async correctBookingStatus(id, { from, to, by, note }) {
      check(await supabase.from('bookings').update({ status: to }).eq('id', id), 'correctBookingStatus');
      check(
        await supabase.from('booking_events').insert({ booking_id: id, event_type: 'status_corrected', detail: { from, to, by, note } }),
        'correctBookingStatus.event',
      );
    },
    async listMentorsWithBookings() {
      return check(
        await supabase.from('mentors').select('id, name, slug, academy_id').order('name'),
        'listMentorsWithBookings',
      );
    },
    async getGoogleConnection(userId) {
      if (!userId) return null;
      const rows = check(await supabase.from('google_connections').select('*').eq('user_id', userId).limit(1), 'getGoogleConnection');
      return rows[0] ?? null;
    },
    async saveGoogleConnection(row) {
      check(await supabase.from('google_connections').upsert({ ...row, last_error: null }, { onConflict: 'user_id' }), 'saveGoogleConnection');
    },
    async deleteGoogleConnection(userId) {
      check(await supabase.from('google_connections').delete().eq('user_id', userId), 'deleteGoogleConnection');
    },
    async setGoogleConnectionError(userId, message) {
      check(await supabase.from('google_connections').update({ last_error: message }).eq('user_id', userId), 'setGoogleConnectionError');
    },
    async setBookingGoogleEvent(bookingId, calendarId, eventId) {
      check(
        await supabase.from('bookings').update({ google_calendar_id: calendarId, google_event_id: eventId }).eq('id', bookingId),
        'setBookingGoogleEvent',
      );
    },
    async addEvent(bookingId, eventType, detail) {
      check(await supabase.from('booking_events').insert({ booking_id: bookingId, event_type: eventType, detail }), 'addEvent');
    },
    /** Reservas abiertas que ya empezaron: candidatas a cerrarse. */
    async listBookingsToClose(nowIso) {
      return check(
        await supabase
          .from('bookings')
          .select('id, status, mentor_id, mentee_id, starts_at, ends_at, booking_type:booking_types(service_id, tolerance_minutes)')
          .in('status', ['booked', 'confirmed'])
          .lte('starts_at', nowIso)
          .order('starts_at'),
        'listBookingsToClose',
      );
    },
    async listSessionsAround(mentorId, fromIso, toIso) {
      return check(
        await supabase
          .from('mentorship_sessions')
          .select('id, mentor_id, mentee_id, service_id, occurred_at, started_at, ended_at, mentor_joined_at, mentor_present, mentee_present')
          .eq('mentor_id', mentorId)
          .gte('occurred_at', fromIso)
          .lte('occurred_at', toIso),
        'listSessionsAround',
      );
    },
    /** Pone el estado final, une las sesiones a la reserva y deja el evento en el historial. */
    async closeBooking(id, status, sessionIds) {
      check(
        await supabase.from('bookings').update({ status }).eq('id', id).in('status', ['booked', 'confirmed']),
        'closeBooking',
      );
      if (sessionIds.length) {
        check(await supabase.from('mentorship_sessions').update({ booking_id: id }).in('id', sessionIds), 'closeBooking.sessions');
      }
      check(
        await supabase.from('booking_events').insert({ booking_id: id, event_type: 'closed', detail: { status, sessionIds } }),
        'closeBooking.event',
      );
    },
    /** Devuelve false si la reserva ya no estaba abierta (otro pedido la cerró o canceló antes). */
    async cancelBooking(id, status, cancelledAt, by, extra = {}) {
      const updated = check(
        await supabase.from('bookings').update({ status, cancelled_at: cancelledAt }).eq('id', id).in('status', ['booked', 'confirmed']).select('id'),
        'cancelBooking',
      );
      if (!updated.length) return false;
      check(
        await supabase.from('booking_events').insert({ booking_id: id, event_type: 'cancelled', detail: { by, status, ...extra } }),
        'cancelBooking.event',
      );
      return true;
    },
    /** Reservas abiertas que empiezan entre `fromIso` y `toIso` y todavía no tienen recordatorio. */
    async listBookingsForReminder(fromIso, toIso) {
      return check(
        await supabase
          .from('bookings')
          .select('*, mentor:mentors(slug, name, email, timezone, user_id, academy_id), booking_type:booking_types(name, service_slug, late_cancellation_hours, duration_minutes)')
          .in('status', ['booked', 'confirmed'])
          .is('reminder_sent_at', null)
          .gt('starts_at', fromIso)
          .lte('starts_at', toIso)
          .order('starts_at'),
        'listBookingsForReminder',
      );
    },
    /** Marca el recordatorio como enviado. false si otra corrida ya lo había marcado. */
    async claimReminder(id, nowIso) {
      const rows = check(
        await supabase.from('bookings').update({ reminder_sent_at: nowIso }).eq('id', id).is('reminder_sent_at', null)
          .in('status', ['booked', 'confirmed']).select('id'),
        'claimReminder',
      );
      return rows.length > 0;
    },
    /**
     * El alumno ('student') o el mentor ('mentor') confirma que va. Cuando confirmaron los dos, la reserva pasa a "confirmada".
     * Devuelve false si la reserva ya no estaba abierta.
     */
    async confirmBooking(id, role, nowIso) {
      const column = role === 'mentor' ? 'mentor_confirmed_at' : 'student_confirmed_at';
      const rows = check(
        await supabase.from('bookings').update({ [column]: nowIso }).eq('id', id).in('status', ['booked', 'confirmed'])
          .select('id, status, student_confirmed_at, mentor_confirmed_at'),
        'confirmBooking',
      );
      if (!rows.length) return false;
      const row = rows[0];
      if (row.status === 'booked' && row.student_confirmed_at && row.mentor_confirmed_at) {
        check(await supabase.from('bookings').update({ status: 'confirmed' }).eq('id', id).eq('status', 'booked'), 'confirmBooking.status');
      }
      check(
        await supabase.from('booking_events').insert({ booking_id: id, event_type: 'confirmed', detail: { by: role } }),
        'confirmBooking.event',
      );
      return true;
    },
    async updateMentorsTimezoneForUser(userId, timezone) {
      check(await supabase.from('mentors').update({ timezone }).eq('user_id', userId), 'updateMentorsTimezoneForUser');
    },
  };
}
