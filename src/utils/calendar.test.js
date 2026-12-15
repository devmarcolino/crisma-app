import test from 'node:test';
import assert from 'node:assert/strict';
import { monthCells, dateKey } from './calendar.js';

test('month grid keeps Sunday on the first column across year boundaries', () => {
  const december = monthCells(2026, 11);
  assert.equal(december.findIndex(cell => cell?.date === '2026-12-06') % 7, 0);
  assert.equal(december.filter(cell => cell?.sunday).length, 4);
  assert.equal(monthCells(2027, 1).filter(Boolean).length, 28);
  assert.equal(dateKey(2027, 1, 7), '2027-02-07');
});
