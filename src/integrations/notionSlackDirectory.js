// Busca el Slack ID de un alumno en la base de alumnos de Notion (propiedades "Email" y "Slack ID"),
// la misma que usa console-geekpal. Solo lectura.

function plainText(property) {
  if (!property) return null;
  const field = property[property.type];
  switch (property.type) {
    case 'rich_text':
    case 'title':
      return (field ?? []).map((t) => t.plain_text || '').join('').trim() || null;
    case 'formula':
      return field?.string?.trim() || null;
    case 'email':
    case 'phone_number':
    case 'url':
      return field?.trim() || null;
    default:
      return null;
  }
}

export function createNotionSlackDirectory({ token, databaseId, fetchImpl = fetch, emailProperty = 'Email', slackProperty = 'Slack ID' }) {
  async function query(filter) {
    const response = await fetchImpl(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter, page_size: 5 }),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  }

  return {
    /** Slack ID del alumno con ese email, o null si no está o no tiene Slack ID cargado. */
    async findSlackIdByEmail(email) {
      // "Email" puede ser de tipo email o texto: se prueba primero como email.
      let result = await query({ property: emailProperty, email: { equals: email } });
      if (!result.ok && result.status === 400) {
        result = await query({ property: emailProperty, rich_text: { equals: email } });
      }
      if (!result.ok) throw new Error(`[notion] error ${result.status} al buscar el Slack ID`);
      for (const page of result.data.results ?? []) {
        const slackId = plainText(page.properties?.[slackProperty]);
        if (slackId) return slackId;
      }
      return null;
    },
  };
}
