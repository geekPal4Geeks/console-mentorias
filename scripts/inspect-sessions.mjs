// Muestra qué campos trae cada sesión de BreatheCode, agrupados por estado. Sin datos personales.
// Uso: npm run inspect
import { createStaffTokenProvider } from '../src/integrations/fourGeeks/auth.js';
const env = process.env;
const apiUrl = env.API_URL_4GEEKS || 'https://breathecode.herokuapp.com/v1';
const tp = createStaffTokenProvider({ apiUrl, email: env.FOURGEEKS_EMAIL, password: env.FOURGEEKS_PASSWORD, fixedToken: env.FOURGEEKS_STAFF_TOKEN || undefined });
const r = await fetch(`${apiUrl}/mentorship/academy/session?limit=200&offset=0`, { headers: { Authorization: `Token ${await tp.get()}`, Academy: '6' } });
const d = await r.json();
const rows = d.results ?? d;
console.log('total', d.count, 'keys', Object.keys(rows[0]).join(','));
const fields = Object.keys(rows[0]).filter(k => !['mentor','mentee','service','rating','bill'].includes(k));
const groups = {};
for (const s of rows) {
  const key = `${s.status} alumno=${!!s.mentee} ` + fields.filter(f => s[f] !== null && s[f] !== '' && !['id','status','allow_billing'].includes(f)).join('+');
  groups[key] = (groups[key] || 0) + 1;
}
console.log(Object.entries(groups).sort((a,b)=>b[1]-a[1]).map(([k,v])=>v+'  '+k).join('\n'));
