import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, addMonths, parseMonth, slotsByDay, pickDay } from '../src/domain/calendarView.js';

test('arma el mes empezando en lunes', () => {
  const weeks = monthGrid({ year: 2026, month: 11 }); // 1 de noviembre de 2026 es domingo
  assert.deepEqual(weeks[0], [null, null, null, null, null, null, '2026-11-01']);
  assert.equal(weeks.at(-1).filter(Boolean).at(-1), '2026-11-30');
  assert.ok(weeks.every((w) => w.length === 7));
});

test('suma meses cruzando el año', () => {
  assert.deepEqual(addMonths({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(addMonths({ year: 2027, month: 1 }, -1), { year: 2026, month: 12 });
  assert.equal(parseMonth('2026-13'), null);
});

test('agrupa los turnos por día en la zona de quien mira', () => {
  const slots = [{ startsAt: '2026-11-16T23:30:00Z' }, { startsAt: '2026-11-16T10:00:00Z' }];
  const madrid = slotsByDay(slots, 'Europe/Madrid');
  assert.deepEqual([...madrid.keys()].sort(), ['2026-11-16', '2026-11-17']);
});

test('elige el día pedido o el primero con turnos del mes', () => {
  const byDay = new Map([['2026-11-20', []], ['2026-11-18', []], ['2026-12-02', []]]);
  assert.equal(pickDay(byDay, { year: 2026, month: 11 }, '2026-11-20'), '2026-11-20');
  assert.equal(pickDay(byDay, { year: 2026, month: 11 }, '2026-11-19'), '2026-11-18');
  assert.equal(pickDay(byDay, { year: 2026, month: 10 }, null), null);
});
