// Lo que un mentor puede cambiar en la ficha de un alumno: faltas, skill review y comentarios. Funciones puras.
import { SKILL_PROPERTIES } from './notionMapping.js';

export const COMMENT_MAX_LENGTH = 4000;
export const MAX_ABSENCES = 999;
const SKILL_KEYS = Object.keys(SKILL_PROPERTIES);

/** Faltas: un entero de 0 a 999. Devuelve { ok, value }. */
export function validateAbsences(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) return { ok: false };
  return { ok: true, value: Number(text) };
}

/**
 * Skill review del formulario. Cada puntaje va de 0 a 5 (con un decimal como mucho, por los que ya vienen así de Notion)
 * o queda vacío (null).
 * `specialties` solo acepta las de la lista conocida (`allowedSpecialties`), para no crear etiquetas nuevas por un error de tipeo.
 * Devuelve { ok: true, changes } o { ok: false }.
 */
export function validateSkillReview({ scores = {}, specialties = [], recommendedForTa = false }, allowedSpecialties = []) {
  const changes = {};
  for (const key of SKILL_KEYS) {
    const text = String(scores[key] ?? '').trim();
    if (text === '') {
      changes[key] = null;
    } else if (/^[0-5](\.\d)?$/.test(text) && Number(text) <= 5) {
      changes[key] = Number(text);
    } else {
      return { ok: false };
    }
  }
  const allowed = new Set(allowedSpecialties);
  changes.technical_specialties = [...new Set(specialties.map(String))].filter((name) => allowed.has(name));
  changes.recommended_for_ta = Boolean(recommendedForTa);
  return { ok: true, changes };
}

/** Comentario: texto de 1 a 4000 caracteres. Devuelve { ok, body }. */
export function validateComment(raw, { hasImages = false } = {}) {
  const body = String(raw ?? '').trim();
  if (body.length > COMMENT_MAX_LENGTH) return { ok: false, error: 'largo' };
  if (!body && !hasImages) return { ok: false, error: 'texto' };
  return { ok: true, body };
}

export const IMAGE_MAX_COUNT = 4;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// Todo el envío tiene que entrar en el límite del servidor (4,5 MB en Vercel). En el navegador se achican antes.
export const IMAGE_MAX_TOTAL = 4 * 1024 * 1024;
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/**
 * Imágenes de un comentario: hasta 4, de hasta 5 MB cada una y 4 MB entre todas, PNG, JPG, WebP o GIF.
 * `files`: objetos con { name, type, size } (los File del formulario). Los vacíos se ignoran.
 */
export function validateImages(files) {
  const real = (files ?? []).filter((f) => f && typeof f === 'object' && Number(f.size) > 0);
  if (real.length > IMAGE_MAX_COUNT) return { ok: false, error: 'imagenes-muchas' };
  if (real.some((f) => !IMAGE_TYPES[f.type])) return { ok: false, error: 'imagenes-tipo' };
  if (real.some((f) => Number(f.size) > IMAGE_MAX_BYTES)) return { ok: false, error: 'imagenes-peso' };
  if (real.reduce((sum, f) => sum + Number(f.size), 0) > IMAGE_MAX_TOTAL) return { ok: false, error: 'imagenes-total' };
  return { ok: true, files: real };
}

/** Comentario como lo firmaba el dashboard de mentores en Notion. */
export function signedComment(body, authorName) {
  return authorName ? `${body}\n\n- ${authorName}` : body;
}

const same = (a, b) => (Array.isArray(a) || Array.isArray(b)
  ? JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort())
  : (a === null || a === undefined ? null : Number(a)) === (b === null || b === undefined ? null : Number(b)));

/** De los cambios pedidos, solo los que de verdad cambian algo: { campo: [antes, después] }. */
export function changedFields(student, changes) {
  const diff = {};
  for (const [key, value] of Object.entries(changes)) {
    const before = student[key] ?? (Array.isArray(value) ? [] : null);
    const equal = typeof value === 'boolean' ? Boolean(before) === value : same(before, value);
    if (!equal) diff[key] = [typeof value === 'boolean' ? Boolean(before) : before, value];
  }
  return diff;
}

/** Los mismos cambios, como propiedades de la página del alumno en Notion. */
export function notionPropertiesFor(changes) {
  const properties = {};
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'absences') properties.Absences = { number: value };
    else if (SKILL_PROPERTIES[key]) properties[SKILL_PROPERTIES[key]] = { number: value };
    else if (key === 'technical_specialties') properties['Technical specialties'] = { multi_select: value.map((name) => ({ name })) };
    else if (key === 'recommended_for_ta') properties['Recomendado para TA'] = { checkbox: value };
  }
  return properties;
}
