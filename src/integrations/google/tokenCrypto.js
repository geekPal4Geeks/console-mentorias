// Cifrado del refresh token de Google antes de guardarlo (AES-256-GCM). Solo servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function keyFrom(secret) {
  if (!secret) throw new Error('[google] falta GOOGLE_TOKEN_SECRET');
  return createHash('sha256').update(String(secret)).digest();
}

export function encryptToken(plain, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decryptToken(encoded, secret) {
  const [iv, tag, data] = String(encoded).split('.').map((part) => Buffer.from(part, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
