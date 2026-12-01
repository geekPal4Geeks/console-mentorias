// Copia las encuestas de NPS de 4Geeks (BreatheCode) a Supabase.
// Uso: npm run sync:nps            (encuestas de los últimos 45 días)
//      npm run sync:nps -- --full  (todo el histórico; tarda unos minutos)
import { runNpsSurveysSync } from '../src/application/syncNpsSurveys.js';
import { createNpsRepositoryFromEnv } from '../src/integrations/npsRepository.js';
import { createBookingRepositoryFromEnv } from '../src/integrations/bookingRepository.js';

await runNpsSurveysSync({
  full: process.argv.includes('--full'),
  log: (message) => console.log(message),
  repo: createNpsRepositoryFromEnv(),
  mentors: await createBookingRepositoryFromEnv().listMentorsBasic(),
});
