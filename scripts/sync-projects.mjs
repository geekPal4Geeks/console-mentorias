// Calcula los proyectos por corregir de cada cohorte en curso y los guarda en Supabase.
// Uso: npm run sync:projects                     (todas las cohortes en curso)
//      npm run sync:projects -- --cohort 1606    (solo esa, por su id de 4Geeks; sirve para probar)
import { runProjectsSync } from '../src/application/syncProjectsToReview.js';
import { createStudentRepositoryFromEnv } from '../src/integrations/studentRepository.js';

const index = process.argv.indexOf('--cohort');
const result = await runProjectsSync({
  studentRepo: createStudentRepositoryFromEnv(),
  onlyBcCohortId: index !== -1 ? Number(process.argv[index + 1]) : null,
  log: (message) => console.log(message),
});
console.log(`Listo: ${result.updated} actualizadas, ${result.failed} con error, ${result.skipped} sin id de 4Geeks.`);
