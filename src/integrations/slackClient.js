// Cliente mínimo de Slack con el token del bot (xoxb-…). Solo servidor.
// Permisos del bot: chat:write y users:read.email.

export function createSlackClient({ token, fetchImpl = fetch }) {
  async function call(method, body) {
    const response = await fetchImpl(`https://slack.com/api/${method}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!data.ok) throw new Error(`[slack.${method}] ${data.error || response.status}`);
    return data;
  }

  return {
    /** Id de Slack del usuario con ese email, o null si no está en el workspace. */
    async lookupUserIdByEmail(email) {
      const response = await fetchImpl(`https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(email)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (data.ok) return data.user.id;
      if (data.error === 'users_not_found') return null;
      throw new Error(`[slack.users.lookupByEmail] ${data.error || response.status}`);
    },
    /** Mensaje a un canal donde ya está el bot. */
    async postToChannel(channel, text) {
      return call('chat.postMessage', { channel, text, unfurl_links: false, unfurl_media: false });
    },
    /** Mensaje privado: con el id del usuario como canal, Slack lo manda por el chat con el bot. */
    /** `blocks` (opcional): bloques de Slack, por ejemplo con botones; `text` queda como texto de la notificación. */
    async sendDirectMessage(userId, text, blocks) {
      return call('chat.postMessage', { channel: userId, text, ...(blocks ? { blocks } : {}), unfurl_links: false, unfurl_media: false });
    },
  };
}
