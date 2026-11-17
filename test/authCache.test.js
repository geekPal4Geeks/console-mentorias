import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthMemory, tokenKey } from '../src/web/authCache.js';

test('guarda lo que se pide guardar y lo vuelve a cargar al vencer', async () => {
  let clock = 0;
  let calls = 0;
  const remember = createAuthMemory({ ttlMs: 1000, now: () => clock });
  const load = async () => { calls += 1; return { value: `usuario ${calls}`, keep: true }; };
  assert.equal(await remember('token-a', load), 'usuario 1');
  clock = 999;
  assert.equal(await remember('token-a', load), 'usuario 1');
  assert.equal(await remember('token-b', load), 'usuario 2');
  clock = 1000;
  assert.equal(await remember('token-a', load), 'usuario 3');
});

test('no guarda "sin usuario", respuestas incompletas ni errores', async () => {
  const remember = createAuthMemory({ ttlMs: 1000, now: () => 0 });
  let calls = 0;
  assert.equal(await remember('t', async () => { calls += 1; return { value: null, keep: false }; }), null);
  assert.equal(await remember('t', async () => { calls += 1; return { value: 'ok', keep: true }; }), 'ok');
  assert.equal(calls, 2);
  await assert.rejects(remember('u', async () => { throw new Error('4Geeks caído'); }));
  assert.equal(await remember('u', async () => ({ value: 'de nuevo', keep: true })), 'de nuevo');
});

test('olvidar un token obliga a consultar de nuevo', async () => {
  const remember = createAuthMemory({ ttlMs: 1000, now: () => 0 });
  let calls = 0;
  const load = async () => { calls += 1; return { value: calls, keep: true }; };
  await remember('t', load);
  remember.forget('t');
  assert.equal(await remember('t', load), 2);
});

test('la memoria usa una huella, no el token', () => {
  assert.notEqual(tokenKey('token-ficticio'), 'token-ficticio');
  assert.equal(tokenKey('token-ficticio').length, 64);
});
