import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hourInTimeZone, isValidTimeZone } from '../src/utils/time.utils';
import { clampLimit } from '../src/modules/ai/tools/ai.tools';

test('the same moment is a different hour in different time zones', () => {
  const moment = new Date('2026-01-01T20:30:00Z');
  assert.equal(hourInTimeZone(moment, 'UTC'), 20);
  assert.equal(hourInTimeZone(moment, 'Asia/Kolkata'), 2);    // UTC+5:30 → 02:00 next day
  assert.equal(hourInTimeZone(moment, 'America/New_York'), 15); // UTC-5 in winter
});

test('time zone names are validated', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('UTC'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
});

test('AI tool limits are kept between 1 and the maximum', () => {
  assert.equal(clampLimit(undefined, 20, 50), 20); // model didn't ask → default
  assert.equal(clampLimit(10, 20, 50), 10);
  assert.equal(clampLimit(100000, 20, 50), 50);    // capped
  assert.equal(clampLimit(-5, 20, 50), 1);         // never zero or negative
  assert.equal(clampLimit(7.9, 20, 50), 7);        // whole numbers only
  assert.equal(clampLimit(NaN, 20, 50), 20);
});
