// Links firmados de los botones del recordatorio de Slack (Confirmar / Cancelar).
// El link identifica la reserva, quién es (alumno o mentor) y qué puede hacer, y vence solo:
// con él se confirma o cancela sin iniciar sesión, por eso va firmado con REMINDER_LINK_SECRET.
import { createHmac, timingSafeEqual } from 'node:crypto';

const ROLES = ['student', 'mentor'];
const ACTIONS = ['confirm', 'cancel'];

function sign(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Token para `role` ('student' | 'mentor') y `action` ('confirm' | 'cancel'), válido hasta `expiresAt`. */
export function createActionToken({ bookingId, role, action, expiresAt }, secret) {
  if (!secret) throw new Error('[reminderLinks] falta REMINDER_LINK_SECRET');
  if (!ROLES.includes(role) || !ACTIONS.includes(action)) throw new Error('[reminderLinks] rol o acción inválidos');
  const payload = Buffer.from(JSON.stringify({ b: bookingId, r: role, a: action, e: new Date(expiresAt).getTime() })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** Devuelve { bookingId, role, action } si el token es auténtico y no venció; si no, null. */
export function verifyActionToken(token, secret, now = new Date()) {
  if (!secret || typeof token !== 'string') return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!ROLES.includes(data.r) || !ACTIONS.includes(data.a) || typeof data.b !== 'string') return null;
  if (!Number.isFinite(data.e) || data.e < new Date(now).getTime()) return null;
  return { bookingId: data.b, role: data.r, action: data.a };
}

/** Links de los dos botones para una persona. Confirmar actúa al abrirlo; Cancelar lleva a una página que pide confirmación. */
export function reminderLinks({ appUrl, bookingId, role, expiresAt }, secret) {
  const base = String(appUrl).replace(/\/$/, '');
  return {
    confirmUrl: `${base}/api/recordatorio/${createActionToken({ bookingId, role, action: 'confirm', expiresAt }, secret)}`,
    cancelUrl: `${base}/recordatorio/${createActionToken({ bookingId, role, action: 'cancel', expiresAt }, secret)}`,
  };
}
