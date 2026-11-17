// Copia las encuestas de NPS de Notion a Supabase.
// Uso: npm run sync:nps            (todas las filas; resúmenes que falten de los últimos 90 días)
//      npm run sync:nps -- --full  (también los resúmenes de todas las encuestas viejas; tarda unos minutos)
import { runNpsSync } from '../src/application/syncNps.js';
import { createNotionClient } from '../src/integrations/notion/notionClient.js';
import { createSupabase } from '../src/integrations/supabaseRepository.js';
import { createNpsRepository } from '../src/integrations/npsRepository.js';
import { createBookingRepository } from '../src/integrations/bookingRepository.js';

await runNpsSync({
  full: process.argv.includes('--full'),
  log: (message) => console.log(message),
  deps: { createNotionClient, createSupabase, createNpsRepository, createBookingRepository },
});
