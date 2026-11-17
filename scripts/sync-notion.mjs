// Copia cohortes y alumnos de Notion a Supabase.
// Uso: npm run sync:notion           (solo lo editado desde la última vez)
//      npm run sync:notion -- --full (todo de nuevo)
import { runNotionSync } from '../src/application/syncNotion.js';
import { createNotionClient } from '../src/integrations/notion/notionClient.js';
import { createSupabase } from '../src/integrations/supabaseRepository.js';
import { createStudentRepository } from '../src/integrations/studentRepository.js';

await runNotionSync({
  full: process.argv.includes('--full'),
  log: (message) => console.log(message),
  deps: { createNotionClient, createSupabase, createStudentRepository },
});
