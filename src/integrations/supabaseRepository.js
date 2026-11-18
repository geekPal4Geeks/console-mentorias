// Acceso a Supabase desde el servidor, con la clave secreta. Nunca se importa en el navegador.
import { createClient } from '@supabase/supabase-js';

export function createSupabase({ url, secretKey }) {
  if (!url || !secretKey) {
    throw new Error('[supabase] faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY');
  }
  // Acepta también la URL de la API REST (".../rest/v1/") y la deja en la URL base del proyecto.
  const baseUrl = url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
  return createClient(baseUrl, secretKey, { auth: { persistSession: false } });
}

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

const CHUNK = 500;

async function upsertInChunks(supabase, table, rows, onConflict, operation) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    check(await supabase.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict }), operation);
  }
}

export function createMentorshipRepository(supabase) {
  return {
    async upsertMentors(rows) {
      await upsertInChunks(supabase, 'mentors', rows, 'id', 'upsertMentors');
    },
    async upsertBookingTypes(rows) {
      await upsertInChunks(supabase, 'booking_types', rows, 'mentor_id,service_id', 'upsertBookingTypes');
    },
    /** Tipos de mentoría de esos mentores con su marca in_4geeks (falla si falta la migración 0026). */
    async listBookingTypeFlags(mentorIds) {
      const rows = [];
      for (let i = 0; i < mentorIds.length; i += 200) {
        const { data, error } = await supabase.from('booking_types').select('id, mentor_id, service_id, in_4geeks').in('mentor_id', mentorIds.slice(i, i + 200));
        if (error) throw new Error(error.message);
        rows.push(...data);
      }
      return rows;
    },
    async setBookingTypesIn4Geeks(ids, value) {
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('booking_types').update({ in_4geeks: value }).in('id', ids.slice(i, i + 200));
        if (error) throw new Error(error.message);
      }
    },
    async upsertSessions(rows) {
      await upsertInChunks(supabase, 'mentorship_sessions', rows, 'id', 'upsertSessions');
    },
    async listSessionsSince(sinceIso) {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const data = check(
          await supabase
            .from('mentorship_sessions')
            .select('id, mentor_id, bc_status, occurred_at, mentor_present, mentee_present, synced_at, mentor:mentors(name, slug, academy_id)')
            .gte('occurred_at', sinceIso)
            .order('occurred_at', { ascending: false })
            .range(from, from + 999),
          'listSessionsSince',
        );
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    },
    async lastSyncedAt() {
      const data = check(
        await supabase.from('mentorship_sessions').select('synced_at').order('synced_at', { ascending: false }).limit(1),
        'lastSyncedAt',
      );
      return data[0]?.synced_at ?? null;
    },
    async lastSessionStart(mentorId) {
      const data = check(
        await supabase
          .from('mentorship_sessions')
          .select('occurred_at')
          .eq('mentor_id', mentorId)
          .not('occurred_at', 'is', null)
          .order('occurred_at', { ascending: false })
          .limit(1),
        'lastSessionStart',
      );
      return data[0]?.occurred_at ?? null;
    },
  };
}
