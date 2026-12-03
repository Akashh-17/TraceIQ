import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountTakeover } from '../src/incidents.ts';
import { createIdCounter } from '../src/event.ts';
import { createRandom } from '../src/random.ts';
import type { Employee } from '../src/people.ts';

const victim: Employee = {
  email: 'priya@finstack.com', role: 'FINANCE', workStart: 9, workEnd: 18, activity: 1, remoteRate: 0,
  officeIp: '10.0.0.5', homeIp: '10.0.0.6', device: 'laptop', city: 'Pune', isWorkspaceAdmin: false,
};

test('an account takeover tells the whole story, in order, from one attacker address', () => {
  const start = Date.parse('2026-12-03T10:00:00Z');
  const events = accountTakeover(victim, start, createRandom(7), createIdCounter());
  const actions = events.map(e => e.action);

  // Failed logins first, then the login, the permission change, then the exports.
  const firstSuccess = actions.indexOf('LOGIN_SUCCESS');
  assert.ok(firstSuccess >= 6, 'at least six guesses before it works');
  assert.ok(actions.slice(0, firstSuccess).every(a => a === 'LOGIN_FAILED'));
  assert.equal(actions[firstSuccess + 1], 'PERMISSION_CHANGED');
  assert.ok(actions.slice(firstSuccess + 2).every(a => a === 'DATA_EXPORTED'));

  // One person, one attacker IP, strictly increasing time, a few minutes to a quarter hour long.
  assert.ok(events.every(e => e.actor === victim.email));
  assert.equal(new Set(events.filter(e => e.metadata?.['ip']).map(e => e.metadata!['ip'])).size, 1);
  const times = events.map(e => Date.parse(e.occurred_at));
  assert.deepEqual([...times].sort((a, b) => a - b), times);
  assert.ok(times.at(-1)! - start < 20 * 60 * 1000);

  // Every export is over TraceIQ's 1,000-record large-export threshold.
  const exports = events.filter(e => e.action === 'DATA_EXPORTED');
  assert.ok(exports.length >= 2);
  assert.ok(exports.every(e => (e.metadata!['recordsCount'] as number) > 1000));
});
