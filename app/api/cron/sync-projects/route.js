// Calcula los proyectos por corregir de cada cohorte en curso. Para programar (por ejemplo, cada 2 o 3 horas).
// Protegida con CRON_SECRET igual que /api/cron/sync.
import { runProjectsSync } from '../../../../src/application/syncProjectsToReview.js';
import { createStudentRepositoryFromEnv } from '../../../../src/integrations/studentRepository.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
  const lines = [];
  try {
    const result = await runProjectsSync({ studentRepo: createStudentRepositoryFromEnv(), log: (message) => lines.push(message) });
    return Response.json({ ok: true, ...result, log: lines });
  } catch (error) {
    console.error('[cron/sync-projects]', error);
    return Response.json({ ok: false, error: error.message, log: lines }, { status: 500 });
  }
}
