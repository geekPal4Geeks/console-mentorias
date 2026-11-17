// Links para abrir el perfil de una persona en la app de Slack de 4Geeks. Solo servidor.
// Usa el token del bot: auth.test (equipo) y users.lookupByEmail (para mentores sin id guardado).
import { createSlackClient } from './slackClient.js';

let teamPromise = null;
const idsByEmail = new Map();

function client() {
  const token = process.env.SLACK_BOT_TOKEN;
  return token ? { token, slack: createSlackClient({ token }) } : null;
}

/** Id del workspace de Slack (se pide una vez por proceso). null si no hay token o falla. */
export async function slackTeamId() {
  const c = client();
  if (!c) return null;
  if (!teamPromise) {
    teamPromise = fetch('https://slack.com/api/auth.test', { method: 'POST', headers: { Authorization: `Bearer ${c.token}` } })
      .then((r) => r.json())
      .then((data) => (data.ok ? data.team_id : null))
      .catch(() => null);
  }
  const team = await teamPromise;
  if (!team) teamPromise = null; // reintenta la próxima vez
  return team;
}

/** Link que abre el perfil en la app de Slack, o null. */
export function slackProfileUrl(teamId, userId) {
  if (!teamId || !/^[UW][A-Z0-9]+$/.test(String(userId || ''))) return null;
  return `slack://user?team=${teamId}&id=${userId}`;
}

/** Id de Slack por email (con caché en memoria). null si no está o no hay token. */
export async function slackIdForEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const c = client();
  if (!clean || !c) return null;
  if (idsByEmail.has(clean)) return idsByEmail.get(clean);
  const id = await c.slack.lookupUserIdByEmail(clean).catch(() => null);
  idsByEmail.set(clean, id);
  return id;
}
