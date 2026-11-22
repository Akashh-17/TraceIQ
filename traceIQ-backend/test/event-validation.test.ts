import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreateEventSchema, CreateEventBatchSchema, MAX_BATCH_SIZE } from '../src/types/event.types';

const base = {
  actor: 'alice@acme.com',
  action: 'LOGIN_SUCCESS',
  resource_type: 'session',
  resource_id: 's1',
  source_service: 'AUTH_SERVICE',
};
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

test('occurred_at is optional', () => {
  assert.equal(CreateEventSchema.safeParse(base).success, true);
});

test('occurred_at accepts a past ISO timestamp, with or without a time zone offset', () => {
  assert.equal(CreateEventSchema.safeParse({ ...base, occurred_at: daysAgo(30) }).success, true);
  assert.equal(CreateEventSchema.safeParse({ ...base, occurred_at: '2026-11-20T14:45:00+05:30' }).success, true);
});

test('occurred_at rejects the future, very old events and non-timestamps', () => {
  const inAnHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  assert.equal(CreateEventSchema.safeParse({ ...base, occurred_at: inAnHour }).success, false);
  assert.equal(CreateEventSchema.safeParse({ ...base, occurred_at: daysAgo(400) }).success, false);
  assert.equal(CreateEventSchema.safeParse({ ...base, occurred_at: 'yesterday' }).success, false);
});

test('a batch needs between 1 and 500 events', () => {
  assert.equal(CreateEventBatchSchema.safeParse({ events: [base] }).success, true);
  assert.equal(CreateEventBatchSchema.safeParse({ events: [] }).success, false);
  assert.equal(CreateEventBatchSchema.safeParse({ events: Array(MAX_BATCH_SIZE + 1).fill(base) }).success, false);
  assert.equal(CreateEventBatchSchema.safeParse({ events: 'nope' }).success, false);
});
