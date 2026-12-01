// Copia las encuestas de NPS recientes de 4Geeks a Supabase. Para programar (por ejemplo, una vez al día).
// Protegida con CRON_SECRET igual que /api/cron/sync.
import { runNpsSurveysSync } from '../../../../src/application/syncNpsSurveys.js';
import { createNpsRepositoryFromEnv } from '../../../../src/integrations/npsRepository.js';
import { createBookingRepositoryFromEnv } from '../../../../src/integrations/bookingRepository.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const lines = [];
  try {
    const result = await runNpsSurveysSync({
      log: (message) => lines.push(message),
      repo: createNpsRepositoryFromEnv(),
      mentors: await createBookingRepositoryFromEnv().listMentorsBasic(),
    });
    return Response.json({ ok: true, ...result, log: lines });
  } catch (error) {
    console.error('[cron/sync-nps]', error);
    return Response.json({ ok: false, error: error.message, log: lines }, { status: 500 });
  }
}
