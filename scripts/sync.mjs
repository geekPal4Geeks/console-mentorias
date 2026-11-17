// Sincroniza mentores, servicios y sesiones de BreatheCode a Supabase y cierra las reservas que ya empezaron.
// Uso: npm run sync   (lee .env). En producción lo corre la ruta programada /api/cron/sync.
import { runSync } from '../src/application/runSync.js';

const result = await runSync({ log: (message) => console.log(message) });
const failures = result.academies.reduce((n, a) => n + (a.failures?.length ?? 0), 0);
const failedAcademies = result.academies.filter((a) => a.ok === false);
for (const a of failedAcademies) console.log(`⚠ La sede ${a.academyId} no se sincronizó: ${a.error}`);
process.exitCode = failures || failedAcademies.length ? 1 : 0;
