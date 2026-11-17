// Acceso a Supabase para las reglas de pago y los ajustes de la liquidación. Solo servidor.
import { createSupabase } from './supabaseRepository.js';

function check(result, operation) {
  if (result.error) throw new Error(`[${operation}] ${result.error.message}`);
  return result.data;
}

export function createPayRepositoryFromEnv() {
  return createPayRepository(
    createSupabase({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, secretKey: process.env.SUPABASE_SECRET_KEY }),
  );
}

export function createPayRepository(supabase) {
  return {
    /** Nombres de los servicios que se pagan. */
    async listPaidServices() {
      return check(await supabase.from('paid_services').select('name').order('name'), 'listPaidServices').map((row) => row.name);
    },
    async addPaidService(name) {
      check(await supabase.from('paid_services').upsert({ name }, { onConflict: 'name' }), 'addPaidService');
    },
    async removePaidService(name) {
      check(await supabase.from('paid_services').delete().eq('name', name), 'removePaidService');
    },
    /** Excepciones por persona. */
    async listPayRules() {
      return check(await supabase.from('mentor_pay_rules').select('*').order('name'), 'listPayRules');
    },
    async savePayRule(row) {
      check(await supabase.from('mentor_pay_rules').upsert(row, { onConflict: 'email' }), 'savePayRule');
    },
    async deletePayRule(id) {
      check(await supabase.from('mentor_pay_rules').delete().eq('id', id), 'deletePayRule');
    },
    /** Ajustes con fecha dentro del rango (incluidas las dos puntas), de esas sedes; opcionalmente de ciertos emails. */
    async listAdjustments({ from, to, academyIds, emails = null }) {
      let query = supabase.from('pay_adjustments').select('*').gte('occurred_on', from).lte('occurred_on', to)
        .in('academy_id', academyIds).order('occurred_on', { ascending: false }).limit(2000);
      if (emails) query = query.in('mentor_email', emails);
      return check(await query, 'listAdjustments');
    },
    async getAdjustment(id) {
      return check(await supabase.from('pay_adjustments').select('*').eq('id', id).limit(1), 'getAdjustment')[0] ?? null;
    },
    async addAdjustment(row) {
      check(await supabase.from('pay_adjustments').insert(row), 'addAdjustment');
    },
    async deleteAdjustment(id) {
      check(await supabase.from('pay_adjustments').delete().eq('id', id), 'deleteAdjustment');
    },
  };
}
