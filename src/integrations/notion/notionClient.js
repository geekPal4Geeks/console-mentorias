// Cliente mínimo de Notion, con fetch inyectable. Solo servidor.
// Lee bases completas y escribe lo justo: comentarios en una ficha y los campos de GeekFORCE.
const NOTION_VERSION = '2022-06-28';
const PAGE_SIZES = [100, 50, 25, 10];
const MAX_ATTEMPTS = 6;

export function createNotionClient({ token, fetchImpl = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  if (!token) throw new Error('[notion] falta NOTION_API_TOKEN');
  const headers = { Authorization: `Bearer ${token}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' };

  async function request(method, path, body) {
    const response = await fetchImpl(`https://api.notion.com/v1${path}`, {
      method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data, retryAfter: Number(response.headers?.get?.('retry-after')) || null };
  }

  function fail(result) {
    throw new Error(`[notion] error ${result.status}${result.data?.message ? `: ${result.data.message}` : ''}`);
  }

  /** Ids de las propiedades pedidas por nombre (las que no existan en la base se saltean). */
  async function propertyIds(databaseId, names) {
    const result = await request('GET', `/databases/${databaseId}`);
    if (!result.ok) fail(result);
    const properties = result.data.properties ?? {};
    return names.map((name) => properties[name]?.id).filter(Boolean);
  }

  return {
    /**
     * Texto de los comentarios de una página, del más viejo al más nuevo. Si Notion frena (429), espera y reintenta.
     * La integración necesita el permiso de leer comentarios.
     */
    async listComments(pageId) {
      const texts = [];
      let cursor;
      do {
        const query = `?block_id=${encodeURIComponent(pageId)}&page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`;
        let result;
        for (let attempt = 1; ; attempt += 1) {
          result = await request('GET', `/comments${query}`);
          if (result.ok) break;
          if (result.status !== 429 || attempt >= MAX_ATTEMPTS) fail(result);
          await wait((result.retryAfter ?? Math.min(2 ** (attempt - 1), 15)) * 1000);
        }
        for (const comment of result.data.results ?? []) {
          const text = (comment.rich_text ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('').trim();
          if (text) texts.push(text);
        }
        cursor = result.data.has_more ? result.data.next_cursor : null;
      } while (cursor);
      return texts;
    },
    /** Comentario en una página. `chunks`: el texto partido en trozos de hasta 2000 caracteres. */
    async createComment(pageId, chunks) {
      const result = await request('POST', '/comments', {
        parent: { page_id: pageId },
        rich_text: chunks.map((content) => ({ text: { content } })),
      });
      if (!result.ok) fail(result);
      return result.data;
    },
    /** Sesiones y etapa de GeekFORCE de un alumno, tal como están ahora en Notion. */
    async getGeekforce(pageId) {
      const result = await request('GET', `/pages/${pageId}`);
      if (!result.ok) fail(result);
      const properties = result.data.properties ?? {};
      return {
        sessions: (properties['GeekFORCE Sessions']?.multi_select ?? []).map((option) => option.name),
        stage: properties['GeekFORCE Stage']?.status?.name ?? properties['GeekFORCE Stage']?.select?.name ?? '',
        stageType: properties['GeekFORCE Stage']?.type ?? 'status',
      };
    },
    /** Cambia propiedades de una página (en el formato de la API de Notion). */
    async updatePage(pageId, properties) {
      const result = await request('PATCH', `/pages/${pageId}`, { properties });
      if (!result.ok) fail(result);
    },
    /** Cambia solo lo que venga: `sessions` (lista completa) y/o `stage`. */
    async updateGeekforce(pageId, { sessions = null, stage = null, stageType = 'status' }) {
      const properties = {};
      if (sessions) properties['GeekFORCE Sessions'] = { multi_select: sessions.map((name) => ({ name })) };
      if (stage) properties['GeekFORCE Stage'] = { [stageType]: { name: stage } };
      const result = await request('PATCH', `/pages/${pageId}`, { properties });
      if (!result.ok) fail(result);
    },
    /**
     * Todas las páginas de una base, recorriendo la paginación.
     * - `editedSince` (ISO): solo las editadas desde ese momento.
     * - `properties`: nombres de las propiedades a traer. En bases grandes conviene pedir solo las necesarias:
     *   Notion no calcula el resto (fórmulas, rollups) y responde mucho más rápido.
     * Si Notion frena (429) o no llega a responder (502/503/504), espera, achica la página y reintenta.
     */
    async queryAll(databaseId, { editedSince = null, properties = null } = {}) {
      const ids = properties?.length ? await propertyIds(databaseId, properties) : [];
      let query = ids.length ? `?${ids.map((id) => `filter_properties=${encodeURIComponent(id)}`).join('&')}` : '';

      const pages = [];
      let cursor;
      let sizeIndex = 0;
      do {
        let result;
        for (let attempt = 1; ; attempt += 1) {
          const body = { page_size: PAGE_SIZES[sizeIndex] };
          if (cursor) body.start_cursor = cursor;
          if (editedSince) body.filter = { timestamp: 'last_edited_time', last_edited_time: { on_or_after: editedSince } };
          result = await request('POST', `/databases/${databaseId}/query${query}`, body);
          if (result.ok) break;
          // Si Notion no acepta la lista de propiedades, se pide la página completa.
          if (result.status === 400 && query) {
            query = '';
            continue;
          }
          const slow = result.status === 502 || result.status === 503 || result.status === 504;
          if ((result.status !== 429 && !slow) || attempt >= MAX_ATTEMPTS) fail(result);
          // Si no llegó a responder, la próxima vez se le piden menos páginas por pedido.
          if (slow && sizeIndex < PAGE_SIZES.length - 1) sizeIndex += 1;
          await wait((result.retryAfter ?? Math.min(2 ** (attempt - 1), 15)) * 1000);
        }
        pages.push(...(result.data.results ?? []));
        cursor = result.data.has_more ? result.data.next_cursor : null;
      } while (cursor);
      return pages;
    },
  };
}
