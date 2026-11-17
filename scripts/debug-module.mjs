// Diagnóstico del "Módulo actual" de una cohorte. No muestra datos de alumnos.
// Uso: npm run debug:module -- 1695   (id de 4Geeks de la cohorte)  [--academy 6]
import { createStaffTokenProvider } from '../src/integrations/fourGeeks/auth.js';
import { fetchCohortProgress, fetchCohortModules } from '../src/integrations/fourGeeks/assignments.js';

const apiUrl = process.env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
const cohortId = Number(process.argv[2]);
const ai = process.argv.indexOf('--academy');
const academyId = ai !== -1 ? process.argv[ai + 1] : (process.env.ACADEMY_IDS || '6').split(',')[0];
const token = process.env.FOURGEEKS_STAFF_TOKEN
  || await createStaffTokenProvider({ apiUrl, email: process.env.FOURGEEKS_EMAIL, password: process.env.FOURGEEKS_PASSWORD }).get();

const { cohort, currentModule, currentDay } = await fetchCohortProgress({ apiUrl, token, academyId, cohortId });
console.log('cohorte:', cohort?.slug, '| módulo elegido:', currentModule, '| día:', currentDay);
console.log('cohorts_order:', JSON.stringify(cohort?.cohorts_order ?? null), '| micro-cohortes:', (cohort?.micro_cohorts ?? []).length);
const modules = await fetchCohortModules({ apiUrl, token, academyId, cohort });
console.log('total en la lista:', modules.length);
let group = null;
modules.forEach((m, i) => {
  const n = i + 1;
  const first = m.group !== group;
  if (first) { group = m.group; console.log(`  ${group}`); }
  if (first || Math.abs(n - currentModule) <= 2) console.log(`    #${n} - ${m.name}${n === currentModule ? '   ← actual' : ''}`);
});

