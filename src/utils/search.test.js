import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSearch } from './search.js';

test('finds Portuguese names regardless of accents and case', () => {
  assert.ok(normalizeSearch('Júlia da Conceição').includes(normalizeSearch('JULIA')));
  assert.ok(normalizeSearch('João').includes(normalizeSearch('joao')));
});
