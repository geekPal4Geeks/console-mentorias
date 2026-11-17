// Copia las encuestas de NPS de Notion a Supabase. Para programar (por ejemplo, una vez al día).
// Protegida con CRON_SECRET igual que /api/cron/sync.
import { runNpsSync } from '../../../../src/application/syncNps.js';
import { createNotionClient } from '../../../../src/integrations/notion/notionClient.js';
import { createSupabase } from '../../../../src/integrations/supabaseRepository.js';
import { createNpsRepository } from '../../../../src/integrations/npsRepository.js';
import { createBookingRepository } from '../../../../src/integrations/bookingRepository.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const lines = [];
  try {
    const result = await runNpsSync({
      log: (message) => lines.push(message),
      deps: { createNotionClient, createSupabase, createNpsRepository, createBookingRepository },
    });
    return Response.json({ ok: true, ...result, log: lines });
  } catch (error) {
    console.error('[cron/sync-nps]', error);
    return Response.json({ ok: false, error: error.message, log: lines }, { status: 500 });
  }
}
