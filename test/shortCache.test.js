import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShortCache } from '../src/web/shortCache.js';

test('dentro del tiempo devuelve lo guardado; vencido, vuelve a cargar; los errores no se guardan', async () => {
  let clock = 0;
  let calls = 0;
  const remember = createShortCache({ ttlMs: 1000, now: () => clock });
  const load = async () => { calls += 1; return `valor ${calls}`; };
  assert.equal(await remember('a', load), 'valor 1');
  clock = 999;
  assert.equal(await remember('a', load), 'valor 1');
  assert.equal(await remember('b', load), 'valor 2');
  clock = 1000;
  assert.equal(await remember('a', load), 'valor 3');
  await assert.rejects(remember('c', async () => { throw new Error('caído'); }));
  assert.equal(await remember('c', load), 'valor 4');
});

test('no crece sin límite: al llenarse, descarta lo más viejo', async () => {
  const remember = createShortCache({ ttlMs: 1000, maxEntries: 2, now: () => 0 });
  let calls = 0;
  const load = async () => { calls += 1; return calls; };
  await remember('a', load); await remember('b', load); await remember('c', load);
  assert.equal(await remember('c', load), 3);
  assert.equal(await remember('a', load), 4);
});
