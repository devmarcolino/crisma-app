import test from 'node:test';
import assert from 'node:assert/strict';
import { cycleYearForEnrollment, isValidCycleDates } from './cycle.js';

test('enrollment on cutoff stays in the current cycle and the next day moves forward', () => {
  assert.equal(cycleYearForEnrollment('2026-08-02T23:59:59-03:00', '2026-08-02'), 2027);
  assert.equal(cycleYearForEnrollment('2026-08-03T00:00:00-03:00', '2026-08-02'), 2028);
  assert.equal(cycleYearForEnrollment('2026-08-03T02:59:59.000Z', '2026-08-02'), 2027);
  assert.equal(cycleYearForEnrollment('2026-08-03', ''), null);
});

test('confirmation and next cutoff must follow the current cutoff', () => {
  assert.equal(isValidCycleDates('2026-08-02', '2027-05-01', '2027-08-01'), true);
  assert.equal(isValidCycleDates('2026-08-02', '2026-08-01', ''), false);
});
