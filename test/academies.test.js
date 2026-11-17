import { test } from 'node:test';
import assert from 'node:assert/strict';
import { academyName, parseAcademyIds, resolveScope } from '../src/domain/academies.js';

test('las sedes conocidas tienen nombre; las demás, su número', () => {
  assert.equal(academyName(6), 'España');
  assert.equal(academyName('7'), 'Latam');
  assert.equal(academyName(4), 'Sede 4');
});

test('la lista de sedes sale de la configuración, sin repetidos ni basura', () => {
  assert.deepEqual(parseAcademyIds('6, 7,6,x'), [6, 7]);
  assert.deepEqual(parseAcademyIds(''), [6]);
});

test('el staff mira todas sus sedes o una; no puede elegir una donde no tiene rol', () => {
  assert.deepEqual(resolveScope([6, 7], ''), { allowed: [6, 7], selected: [6, 7], value: '' });
  assert.deepEqual(resolveScope([6, 7], '7'), { allowed: [6, 7], selected: [7], value: '7' });
  assert.deepEqual(resolveScope([6], '7'), { allowed: [6], selected: [6], value: '' });
  assert.deepEqual(resolveScope([6, 7], 'todas'), { allowed: [6, 7], selected: [6, 7], value: '' });
});
