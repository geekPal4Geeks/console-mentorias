// Copia cohortes y alumnos de Notion a Supabase. Para programar (por ejemplo, cada hora).
// Protegida con CRON_SECRET igual que /api/cron/sync. Con ?full=1 trae todo de nuevo.
import { runNotionSync } from '../../../../src/application/syncNotion.js';
import { createNotionClient } from '../../../../src/integrations/notion/notionClient.js';
import { createSupabase } from '../../../../src/integrations/supabaseRepository.js';
import { createStudentRepository } from '../../../../src/integrations/studentRepository.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const lines = [];
  try {
    const result = await runNotionSync({
      full: new URL(request.url).searchParams.get('full') === '1',
      log: (message) => lines.push(message),
      deps: { createNotionClient, createSupabase, createStudentRepository },
    });
    return Response.json({ ok: true, log: lines, ...result });
  } catch (error) {
    console.error('[cron/sync-notion]', error);
    return Response.json({ ok: false, error: error.message, log: lines }, { status: 500 });
  }
}
