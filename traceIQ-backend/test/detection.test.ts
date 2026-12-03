import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DetectionEngine, DetectionDeps } from '../src/modules/detection/detection.engine';
import { detectionRules } from '../src/modules/detection/detection.rules';

// Only the Redis-based rules. The after-hours rule reads users from the database,
// and its time zone logic is tested separately in time-and-limits.test.ts.
const rules = detectionRules.filter(r => r.name !== 'AFTER_HOURS_ADMIN_ACTIVITY');

// A tiny in-memory stand-in for the Redis commands the engine and rules use.
class FakeRedis {
  strings = new Map<string, string>();
  sortedSets = new Map<string, Map<string, number>>(); // key → (member → score)

  async set(key: string, value: string) {
    this.strings.set(key, value);
    return 'OK';
  }

  // Mirrors CLAIM_COOLDOWN_SCRIPT in detection.engine.ts (the only script the engine runs).
  async eval(_script: string, _numKeys: number, key: string, eventTime: number, cooldownMs: number) {
    const last = this.strings.get(key);
    if (last !== undefined && Math.abs(eventTime - Number(last)) < cooldownMs) return -1;
    this.strings.set(key, String(eventTime));
    return last !== undefined ? Number(last) : 0;
  }

  async del(key: string) {
    return this.strings.delete(key) ? 1 : 0;
  }

  multi() {
    const steps: (() => unknown)[] = [];
    const chain = {
      zadd: (key: string, score: number, member: string) => {
        steps.push(() => {
          const set = this.sortedSets.get(key) ?? new Map<string, number>();
          set.set(member, score); // same member again just updates it, like real Redis
          this.sortedSets.set(key, set);
        });
        return chain;
      },
      zremrangebyscore: (key: string, min: number, max: number) => {
        steps.push(() => {
          const set = this.sortedSets.get(key);
          set?.forEach((score, member) => { if (score >= min && score <= max) set.delete(member); });
        });
        return chain;
      },
      expire: () => { steps.push(() => 1); return chain; },
      zrangebyscore: (key: string, min: number, max: number, withScores?: 'WITHSCORES') => {
        steps.push(() => {
          const inRange = [...(this.sortedSets.get(key) ?? new Map<string, number>())]
            .filter(([, score]) => score >= min && score <= max)
            .sort((x, y) => x[1] - y[1]);
          // WITHSCORES returns a flat list: [member1, score1, member2, score2, ...], like Redis
          return withScores ? inRange.flatMap(([member, score]) => [member, String(score)]) : inRange.map(([member]) => member);
        });
        return chain;
      },
      exec: async () => steps.map(step => [null, step()]),
    };
    return chain;
  }
}

// Records saved alerts instead of writing to a database.
function makeDeps(options: { failSaves?: number } = {}) {
  let failuresLeft = options.failSaves ?? 0;
  const saved: any[] = [];
  const deps: DetectionDeps = {
    saveDetection: async data => {
      if (failuresLeft > 0) { failuresLeft--; throw new Error('database unavailable'); }
      saved.push(data);
      return { id: `det-${saved.length}`, triggeredAt: new Date(), ...data };
    },
    fireWebhook: async () => {},
  };
  return { deps, saved };
}

const start = new Date('2026-11-01T10:00:00Z').getTime();

function failedLogin(n: number, tenantId = 'tenant-a', actor = 'mallory@acme.com', offsetMs = 0) {
  return {
    id: `evt-${tenantId}-${n}-${offsetMs}`,
    occurredAt: new Date(start + offsetMs + n * 60_000), // one failure per minute
    tenantId, actor,
    action: 'LOGIN_FAILED', resourceType: 'session', resourceId: `s${n}`, sourceService: 'auth',
  };
}

test('5 failed logins in 10 minutes raise exactly one alert', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (let n = 1; n <= 4; n++) await engine.runDetections(failedLogin(n));
  assert.equal(saved.length, 0, 'no alert before the 5th failure');

  await engine.runDetections(failedLogin(5));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].ruleName, 'MULTIPLE_FAILED_LOGINS');
  assert.equal(saved[0].supportingEventIds.length, 5);

  await engine.runDetections(failedLogin(6));
  assert.equal(saved.length, 1, 'the cooldown stops a second alert for the same attack');
});

test('the alert fires even when the worker finishes the failures newest-first', async () => {
  // The worker runs several jobs at once, so jobs can complete in any order.
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (let n = 5; n >= 1; n--) await engine.runDetections(failedLogin(n));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].supportingEventIds.length, 5);
});

test('the alert fires for a shuffled processing order too', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (const n of [3, 1, 5, 2, 4]) await engine.runDetections(failedLogin(n));
  assert.equal(saved.length, 1);
});

test('a retried job does not count the same failed login twice', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (let n = 1; n <= 4; n++) await engine.runDetections(failedLogin(n));
  await engine.runDetections(failedLogin(4)); // BullMQ retry of the same event
  assert.equal(saved.length, 0, '4 distinct failures, not 5');
});

test('failures in different companies are never added together', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (let n = 1; n <= 3; n++) await engine.runDetections(failedLogin(n, 'tenant-a'));
  for (let n = 4; n <= 5; n++) await engine.runDetections(failedLogin(n, 'tenant-b'));
  assert.equal(saved.length, 0);
});

test('failures older than 10 minutes fall out of the window', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  await engine.runDetections(failedLogin(0));
  for (let n = 11; n <= 14; n++) await engine.runDetections(failedLogin(n)); // 11+ minutes later
  assert.equal(saved.length, 0, 'only 4 failures are inside the last 10 minutes');
});

test('if saving the alert fails, the job fails and the retry still raises the alert', async () => {
  const redis = new FakeRedis();
  const { deps, saved } = makeDeps({ failSaves: 1 });
  const engine = new DetectionEngine(redis as any, rules, deps);

  for (let n = 1; n <= 4; n++) await engine.runDetections(failedLogin(n));

  // 5th failure: the rule triggers but the database save fails → the job must fail
  // (so BullMQ retries it) and the cooldown must be released.
  await assert.rejects(engine.runDetections(failedLogin(5)), /will be retried/);
  assert.equal(saved.length, 0);
  assert.equal(redis.strings.size, 0, 'cooldown released after the failed save');

  await engine.runDetections(failedLogin(5)); // the retry
  assert.equal(saved.length, 1, 'the alert is not lost');
});

test('imported history: two attacks two days apart both raise alerts, even back to back', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);
  const twoDays = 2 * 24 * 60 * 60 * 1000;

  // Both attacks are processed within milliseconds of each other (like a fast import),
  // but their EVENT times are two days apart — far longer than the 15-minute cooldown.
  for (let n = 1; n <= 5; n++) await engine.runDetections(failedLogin(n));
  for (let n = 1; n <= 5; n++) await engine.runDetections(failedLogin(n, 'tenant-a', 'mallory@acme.com', twoDays));
  assert.equal(saved.length, 2);
});

test('alerts are dated by the event that triggered them, not by when they were processed', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);

  for (let n = 1; n <= 5; n++) await engine.runDetections(failedLogin(n));
  assert.deepEqual(saved[0].triggeredAt, failedLogin(5).occurredAt);
});

test('a bulk export over 1,000 records raises an alert, 1,000 does not', async () => {
  const { deps, saved } = makeDeps();
  const engine = new DetectionEngine(new FakeRedis() as any, rules, deps);
  const exportEvent = (id: string, recordsCount: number, actor: string) => ({
    id, occurredAt: new Date(start), tenantId: 'tenant-a', actor,
    action: 'DATA_EXPORTED', resourceType: 'report', resourceId: id, sourceService: 'reports',
    metadata: { recordsCount },
  });

  await engine.runDetections(exportEvent('e1', 1000, 'alice@acme.com'));
  assert.equal(saved.length, 0);

  await engine.runDetections(exportEvent('e2', 1500, 'bob@acme.com'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].ruleName, 'BULK_DATA_EXPORT');
});
