// Enlaces reservados, abreviaturas de servicios y solicitudes de mentores. Solo servidor.
import { createSupabase } from './supabaseRepository.js';

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

export function createMentorRequestRepositoryFromEnv() {
  return createMentorRequestRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
}

export function createMentorRequestRepository(supabase) {
  return {
    /** Servicios conocidos (los que usa algún perfil de mentor), uno por id, con la sede a la que pertenecen. */
    async listServices() {
      const rows = check(
        await supabase.from('booking_types').select('*, mentor:mentors(academy_id)').order('name'),
        'listServices',
      ).filter((t) => t.in_4geeks !== false);
      const seen = new Set();
      return rows
        .filter((r) => (seen.has(r.service_id) ? false : seen.add(r.service_id)))
        .map(({ mentor, service_id, service_slug, name, duration_minutes }) => ({ service_id, service_slug, name, duration_minutes, academy_id: mentor?.academy_id != null ? Number(mentor.academy_id) : null }));
    },
    async listAbbrevs() {
      return check(await supabase.from('service_abbreviations').select('service_id, abbrev'), 'listAbbrevs');
    },
    async saveAbbrev(serviceId, abbrev) {
      check(
        await supabase.from('service_abbreviations').upsert({ service_id: serviceId, abbrev, updated_at: new Date().toISOString() }, { onConflict: 'service_id' }),
        'saveAbbrev',
      );
    },
    /** Perfiles de mentor de una persona con su estado en 4Geeks y los servicios de cada uno. */
    async profilesFor({ userId, email }) {
      const filters = [];
      if (userId) filters.push(`user_id.eq.${Number(userId)}`);
      if (email) filters.push(`email.ilike.${String(email).replace(/[,()]/g, '')}`);
      if (!filters.length) return [];
      const wanted = String(email || '').toLowerCase();
      const mentors = check(
        await supabase.from('mentors').select('id, slug, email, user_id, academy_id, active, bc_status, booking_url').or(filters.join(',')),
        'profilesFor',
      ).filter((m) => (userId && m.user_id === Number(userId)) || (wanted && String(m.email || '').toLowerCase() === wanted));
      if (!mentors.length) return [];
      const types = check(
        await supabase.from('booking_types').select('*').in('mentor_id', mentors.map((m) => m.id)),
        'profilesFor.types',
      ).filter((t) => t.in_4geeks !== false);
      return mentors.map((m) => ({ ...m, service_ids: types.filter((t) => t.mentor_id === m.id).map((t) => t.service_id) }));
    },
    /** Ficha del directorio de mentores de Notion (o null). */
    async notionMentorByEmail(email) {
      if (!email) return null;
      const result = await supabase.from('notion_mentors').select('name, email, status, academy_ids').ilike('email', String(email).replace(/[%_]/g, ''));
      if (result.error) return null;
      return (result.data ?? []).find((m) => String(m.email || '').toLowerCase() === String(email).toLowerCase()) ?? null;
    },
    async linksFor(email) {
      return check(await supabase.from('mentor_links').select('service_id, slug').eq('email', String(email).toLowerCase()), 'linksFor');
    },
    /** Todos los slugs ocupados: perfiles de 4Geeks y enlaces reservados. */
    async takenSlugs() {
      const [mentors, links] = await Promise.all([
        check(await supabase.from('mentors').select('slug'), 'takenSlugs.mentors'),
        check(await supabase.from('mentor_links').select('slug'), 'takenSlugs.links'),
      ]);
      return new Set([...mentors, ...links].map((r) => r.slug));
    },
    async insertLinks(rows) {
      if (!rows.length) return;
      check(await supabase.from('mentor_links').upsert(rows, { onConflict: 'email,service_id', ignoreDuplicates: true }), 'insertLinks');
    },
    async pendingRequestsFor(email) {
      return check(
        await supabase.from('mentorship_requests').select('id, service_id, kind, created_at').eq('email', String(email).toLowerCase()).eq('status', 'pendiente'),
        'pendingRequestsFor',
      );
    },
    async createRequest(row) {
      const data = check(await supabase.from('mentorship_requests').insert(row).select('*'), 'createRequest');
      return data[0];
    },
    async listRequests({ status = 'pendiente', limit = 100 } = {}) {
      let query = supabase.from('mentorship_requests').select('*').order('created_at', { ascending: false }).limit(limit);
      if (status) query = query.eq('status', status);
      return check(await query, 'listRequests');
    },
    async getRequest(id) {
      const data = check(await supabase.from('mentorship_requests').select('*').eq('id', id).limit(1), 'getRequest');
      return data[0] ?? null;
    },
    /** Cierra un pedido pendiente. Devuelve false si ya estaba cerrado. */
    async resolveRequest(id, { status, by, note = null }) {
      const rows = check(
        await supabase.from('mentorship_requests')
          .update({ status, resolved_by: by, resolved_at: new Date().toISOString(), ...(note ? { note } : {}) })
          .eq('id', id).eq('status', 'pendiente').select('id'),
        'resolveRequest',
      );
      return rows.length > 0;
    },
  };
}
