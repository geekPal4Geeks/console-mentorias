// Avisa por Slack al alumno y al mentor. Nunca rompe la reserva: si algo falla, solo lo informa.

/**
 * Arma la búsqueda del usuario de Slack: prueba cada directorio en orden
 * (por ejemplo, Notion y después Slack por email) y se queda con el primero que lo encuentra.
 */
export function chainResolvers(resolvers, log = () => {}) {
  return async (email) => {
    for (const { name, find } of resolvers) {
      try {
        const id = await find(email);
        if (id) return { id, source: name };
      } catch (error) {
        log(`Slack: no se pudo buscar en ${name}: ${error.message}`);
      }
    }
    return null;
  };
}

export async function notifyByEmail({ slack, resolveUserId, recipients, log = () => {} }) {
  const resolve = resolveUserId ?? (async (email) => {
    const id = await slack.lookupUserIdByEmail(email);
    return id ? { id, source: 'slack' } : null;
  });

  const results = [];
  for (const { role, email, text, blocks } of recipients) {
    if (!email) {
      results.push({ role, status: 'sin_email' });
      continue;
    }
    try {
      const found = await resolve(email);
      if (!found) {
        results.push({ role, status: 'no_esta_en_slack' });
        log(`Slack: no encontramos al ${role} ni en Notion ni en Slack.`);
        continue;
      }
      await slack.sendDirectMessage(found.id, text, blocks);
      results.push({ role, status: 'enviado', via: found.source });
    } catch (error) {
      results.push({ role, status: 'error', error: error.message });
      log(`Slack: no se pudo avisar al ${role}: ${error.message}`);
    }
  }
  return results;
}
