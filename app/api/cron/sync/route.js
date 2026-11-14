// Ruta que corre la sincronización. La llama un flujo programado de n8n cada 5 minutos
// (el cron de Vercel gratis solo permite una vez al día).
// Protegida con CRON_SECRET: el programador manda "Authorization: Bearer <CRON_SECRET>".
import { runSync } from '../../../../src/application/runSync.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }

  const lines = [];
  try {
    const result = await runSync({ log: (message) => lines.push(message) });
    return Response.json({ ok: true, log: lines, bookings: result.bookings });
  } catch (error) {
    console.error('[cron/sync]', error);
    return Response.json({ ok: false, error: error.message, log: lines }, { status: 500 });
  }
}
