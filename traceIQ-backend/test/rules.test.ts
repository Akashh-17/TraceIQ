import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '@prisma/client';
import { DetectionEngine, DetectionDeps } from '../src/modules/detection/detection.engine';
import { compileRule, conditionHolds, matchesFilter, sequenceMatch } from '../src/modules/detection/rule.evaluator';
import { MemoryRuleStore } from '../src/modules/detection/rule.store';
import { MemoryLookup } from '../src/modules/detection/rule.lookup';
import { ruleBodySchema, ruleDefinitionSchema, RuleDefinition } from '../src/modules/detection/rule.schema';
import { DEFAULT_RULES, RULE_LIBRARY, validateLibrary } from '../src/modules/detection/rule.library';
import { AuditEventJobData } from '../src/modules/detection/detection.types';

const T0 = new Date('2026-11-02T10:00:00Z').getTime(); // a Monday, 10:00 UTC
const MIN = 60_000;

// Runs ONE rule through the real engine with an in-memory store (exactly what a backtest does).
function harness(definition: unknown, opts: { roles?: [string, Role][]; zone?: string } = {}) {
  const def = ruleDefinitionSchema.parse(definition);
  const saved: any[] = [];
  const deps: DetectionDeps = {
    saveDetection: async data => { saved.push(data); return { id: `d${saved.length}`, ...data }; },
    fireWebhook: async () => {},
  };
  const rule = compileRule({ key: 'TEST', title: 'Test rule', description: '', severity: 'HIGH', enabled: true, definition: def });
  const engine = new DetectionEngine(
    new MemoryRuleStore(), [rule], deps,
    new MemoryLookup(new Map(opts.roles ?? []), opts.zone ?? 'UTC'),
  );
  let n = 0;
  const send = (action: string, atMs: number, extra: Partial<AuditEventJobData> = {}) =>
    engine.runDetections({
      id: `e${++n}`, tenantId: 't1', actor: 'a@acme.com', action, resourceType: 'thing', resourceId: `r${n}`,
      sourceService: 'svc', occurredAt: new Date(atMs), ...extra,
    });
  return { saved, send };
}

// ── The rule language is validated ───────────────────────────────────────────

test('every default and library rule is valid', () => {
  assert.doesNotThrow(() => validateLibrary());
  const keys = [...DEFAULT_RULES, ...RULE_LIBRARY].map(r => r.key);
  assert.equal(new Set(keys).size, keys.length, 'rule keys are unique');
});

test('a rule that would match every event is rejected', () => {
  const r = ruleDefinitionSchema.safeParse({ type: 'single', match: {} });
  assert.equal(r.success, false);
});

test('threshold and sequence rules must say which actions they count', () => {
  assert.equal(ruleDefinitionSchema.safeParse({ type: 'threshold', match: {}, count: 3, windowSeconds: 60 }).success, false);
  assert.equal(ruleDefinitionSchema.safeParse({
    type: 'sequence', first: { actions: ['A'] }, then: {}, windowSeconds: 60,
  }).success, false);
});

test('conditions are checked: numbers for comparisons, lists for "in"', () => {
  const bad = (cond: object) => ruleDefinitionSchema.safeParse({ type: 'single', match: { actions: ['X'], metadata: [cond] } }).success;
  assert.equal(bad({ field: 'n', op: 'gt', value: '5' }), false);
  assert.equal(bad({ field: 'n', op: 'in', value: 'a' }), false);
  assert.equal(bad({ field: 'n', op: 'contains', value: 3 }), false);
  assert.equal(bad({ field: 'bad field!', op: 'eq', value: 1 }), false);
  assert.equal(bad({ field: 'n', op: 'gt', value: 5 }), true);
});

test('unknown fields, tiny windows and backwards hours are rejected', () => {
  assert.equal(ruleDefinitionSchema.safeParse({ type: 'single', match: { actions: ['X'] }, evil: 'rm -rf' }).success, false);
  assert.equal(ruleDefinitionSchema.safeParse({ type: 'threshold', match: { actions: ['X'] }, count: 3, windowSeconds: 1 }).success, false);
  assert.equal(ruleDefinitionSchema.safeParse({ type: 'single', match: { actions: ['X'] }, outsideHours: { start: 19, end: 8 } }).success, false);
  assert.equal(ruleDefinitionSchema.safeParse({ type: 'single', match: { actions: ['X'] }, cooldownSeconds: 0 }).success, false);
});

test('a rule body needs a title, a severity and a known tactic', () => {
  const good = { title: 'Mass delete', description: 'Deletes a lot', severity: 'HIGH', tactic: 'Impact',
    definition: { type: 'single', match: { actions: ['DELETE'] } } };
  assert.equal(ruleBodySchema.safeParse(good).success, true);
  assert.equal(ruleBodySchema.safeParse({ ...good, tactic: 'Made Up' }).success, false);
  assert.equal(ruleBodySchema.safeParse({ ...good, severity: 'CRITICAL' }).success, false);
  assert.equal(ruleBodySchema.safeParse({ ...good, title: 'x' }).success, false);
});

// ── Matching ─────────────────────────────────────────────────────────────────

test('conditions never treat text as a number', () => {
  const gt1000 = { field: 'recordsCount', op: 'gt', value: 1000 } as const;
  assert.equal(conditionHolds(gt1000, { recordsCount: 1500 }), true);
  assert.equal(conditionHolds(gt1000, { recordsCount: '1500' }), false);
  assert.equal(conditionHolds(gt1000, {}), false);
  assert.equal(conditionHolds({ field: 'geo.country', op: 'in', value: ['RU', 'KP'] }, { geo: { country: 'RU' } }), true);
  assert.equal(conditionHolds({ field: 'note', op: 'contains', value: 'URGENT' }, { note: 'very urgent!' }), true);
  assert.equal(conditionHolds({ field: 'x', op: 'neq', value: 1 }, {}), false, 'a missing field is not "different"');
});

test('excluded actors and other filters are respected', () => {
  const event: AuditEventJobData = { tenantId: 't', actor: 'Svc-Reports@acme.com', action: 'DATA_EXPORTED', resourceType: 'r', resourceId: '1', sourceService: 'S' };
  assert.equal(matchesFilter({ actions: ['DATA_EXPORTED'] }, event), true);
  assert.equal(matchesFilter({ actions: ['DATA_EXPORTED'], excludeActors: ['svc-reports@acme.com'] }, event), false, 'case-insensitive');
  assert.equal(matchesFilter({ actions: ['OTHER'] }, event), false);
  assert.equal(matchesFilter({ sourceService: 'S', resourceType: 'x' }, event), false);
});

// ── Threshold rules ──────────────────────────────────────────────────────────

const threshold = { type: 'threshold', match: { actions: ['DELETE'] }, count: 3, windowSeconds: 120 };

test('a custom threshold rule fires at its own count and window', async () => {
  const { saved, send } = harness(threshold);
  await send('DELETE', T0);
  await send('DELETE', T0 + MIN);
  assert.equal(saved.length, 0);
  await send('DELETE', T0 + 2 * MIN);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].supportingEventIds.length, 3);
  assert.equal(saved[0].ruleName, 'TEST');
});

test('a threshold is not met when the events are spread wider than the window', async () => {
  const { saved, send } = harness(threshold);
  await send('DELETE', T0);
  await send('DELETE', T0 + 3 * MIN);
  await send('DELETE', T0 + 6 * MIN);
  assert.equal(saved.length, 0);
});

test('a threshold rule gives the same answer whatever order the events are processed in', async () => {
  const { saved, send } = harness(threshold);
  await send('DELETE', T0 + 2 * MIN);
  await send('DELETE', T0);
  await send('DELETE', T0 + MIN);
  assert.equal(saved.length, 1);
});

test('one actor\'s events are never added to another\'s', async () => {
  const { saved, send } = harness(threshold);
  await send('DELETE', T0, { actor: 'a@acme.com' });
  await send('DELETE', T0 + 1000, { actor: 'b@acme.com' });
  await send('DELETE', T0 + 2000, { actor: 'a@acme.com' });
  assert.equal(saved.length, 0);
});

test('the cooldown gives one alert per attack, and a later attack alerts again', async () => {
  const { saved, send } = harness({ ...threshold, cooldownSeconds: 3600 });
  for (let i = 0; i < 6; i++) await send('DELETE', T0 + i * 10_000);
  assert.equal(saved.length, 1);
  for (let i = 0; i < 3; i++) await send('DELETE', T0 + 2 * 3600_000 + i * 10_000);
  assert.equal(saved.length, 2);
});

test('an excluded service account never counts', async () => {
  const { saved, send } = harness({ ...threshold, match: { actions: ['DELETE'], excludeActors: ['a@acme.com'] } });
  for (let i = 0; i < 5; i++) await send('DELETE', T0 + i * 1000);
  assert.equal(saved.length, 0);
});

// ── Sequence rules ───────────────────────────────────────────────────────────

const sequence = {
  type: 'sequence', first: { actions: ['LOGIN_FAILED'], minCount: 3 }, then: { actions: ['LOGIN_SUCCESS'] }, windowSeconds: 900,
};

test('failed logins followed by a success raise one alert listing every step', async () => {
  const { saved, send } = harness(sequence);
  for (let i = 0; i < 3; i++) await send('LOGIN_FAILED', T0 + i * MIN);
  assert.equal(saved.length, 0, 'no success yet');
  await send('LOGIN_SUCCESS', T0 + 5 * MIN);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].supportingEventIds.length, 4);
});

test('a sequence needs enough first steps, in order, inside the window', async () => {
  const fewFailures = harness(sequence);
  await fewFailures.send('LOGIN_FAILED', T0);
  await fewFailures.send('LOGIN_FAILED', T0 + MIN);
  await fewFailures.send('LOGIN_SUCCESS', T0 + 2 * MIN);
  assert.equal(fewFailures.saved.length, 0, 'only 2 failures');

  const wrongOrder = harness(sequence);
  await wrongOrder.send('LOGIN_SUCCESS', T0);
  for (let i = 1; i <= 3; i++) await wrongOrder.send('LOGIN_FAILED', T0 + i * MIN);
  assert.equal(wrongOrder.saved.length, 0, 'the success came first');

  const tooLate = harness(sequence);
  for (let i = 0; i < 3; i++) await tooLate.send('LOGIN_FAILED', T0 + i * MIN);
  await tooLate.send('LOGIN_SUCCESS', T0 + 30 * MIN);
  assert.equal(tooLate.saved.length, 0, 'the success was 30 minutes later');
});

test('a sequence is found even when the events are processed out of order', async () => {
  const { saved, send } = harness(sequence);
  await send('LOGIN_SUCCESS', T0 + 5 * MIN);           // processed first
  await send('LOGIN_FAILED', T0 + 2 * MIN);
  await send('LOGIN_FAILED', T0);
  assert.equal(saved.length, 0);
  await send('LOGIN_FAILED', T0 + MIN);                // completes it
  assert.equal(saved.length, 1);
});

test('one event can never be both steps of the same sequence', () => {
  const e = [{ id: 'x', time: T0 }];
  assert.equal(sequenceMatch(e, e, 60_000, 1, { id: 'x' }), null);
});

// ── Single-event rules ───────────────────────────────────────────────────────

test('an hours rule uses the workspace time zone and the person\'s real role', async () => {
  const def = { type: 'single', match: {}, actorRoles: ['TENANT_ADMIN'], outsideHours: { start: 8, end: 19 } };
  // 20:30 UTC is 02:00 the next day in Kolkata (UTC+5:30), and 06:30 UTC is 12:00 there.
  const lateKolkata = new Date('2026-11-02T20:30:00Z').getTime();
  const noonKolkata = new Date('2026-11-02T06:30:00Z').getTime(); // 12:00 in Kolkata

  const admin = harness(def, { roles: [['a@acme.com', Role.TENANT_ADMIN]], zone: 'Asia/Kolkata' });
  await admin.send('X', noonKolkata);
  assert.equal(admin.saved.length, 0, 'midday in the workspace\'s own time zone');
  await admin.send('X', lateKolkata);
  assert.equal(admin.saved.length, 1);
  assert.equal(admin.saved[0].metadata.timeZone, 'Asia/Kolkata');

  const analyst = harness(def, { roles: [['a@acme.com', Role.ANALYST]], zone: 'Asia/Kolkata' });
  await analyst.send('X', lateKolkata);
  assert.equal(analyst.saved.length, 0, 'not an admin');

  const unknown = harness(def, { roles: [], zone: 'Asia/Kolkata' });
  await unknown.send('X', lateKolkata);
  assert.equal(unknown.saved.length, 0, 'an actor who is not a user has no role');
});

test('the default after-hours rule keeps its old 08:00 to 18:59 definition', async () => {
  const rule = DEFAULT_RULES.find(r => r.key === 'AFTER_HOURS_ADMIN_ACTIVITY')!;
  const { saved, send } = harness(rule.definition, { roles: [['a@acme.com', Role.TENANT_ADMIN]] });
  await send('X', new Date('2026-11-02T07:59:00Z').getTime());
  assert.equal(saved.length, 1, '07:59 is before hours');
  await send('X', new Date('2026-11-02T08:00:00Z').getTime() + 5 * 3600_000);
  await send('X', new Date('2026-11-03T18:59:00Z').getTime());
  assert.equal(saved.length, 1, '08:00 and 18:59 are business hours');
  await send('X', new Date('2026-11-04T19:00:00Z').getTime());
  assert.equal(saved.length, 2, '19:00 is after hours');
});

test('the large-export library rule needs a real number over its limit, outside business hours', async () => {
  const rule = RULE_LIBRARY.find(r => r.key === 'OFF_HOURS_MASS_EXPORT')!;
  const { saved, send } = harness(rule.definition);
  const night = new Date('2026-11-02T23:00:00Z').getTime();
  await send('DATA_EXPORTED', night, { metadata: { recordsCount: 6000 }, actor: 'a@acme.com' });
  await send('DATA_EXPORTED', night, { metadata: { recordsCount: '9000' }, actor: 'b@acme.com' });
  await send('DATA_EXPORTED', night, { metadata: { recordsCount: 100 }, actor: 'c@acme.com' });
  await send('DATA_EXPORTED', T0, { metadata: { recordsCount: 9000 }, actor: 'd@acme.com' }); // 10:00 UTC
  assert.equal(saved.length, 1);
  assert.equal(saved[0].actor, 'a@acme.com');
});

// ── Editing a rule resets its memory ─────────────────────────────────────────

test('a changed rule version does not inherit the old version\'s counts', async () => {
  const store = new MemoryRuleStore();
  const def = ruleDefinitionSchema.parse(threshold) as RuleDefinition;
  const saved: any[] = [];
  const deps: DetectionDeps = { saveDetection: async d => { saved.push(d); return d; }, fireWebhook: async () => {} };
  const lookup = new MemoryLookup(new Map(), 'UTC');
  const v = (version: number) => new DetectionEngine(store, [compileRule({
    id: 'rule-1', key: 'TEST', title: 'T', description: '', severity: 'LOW', enabled: true, version, definition: def,
  })], deps, lookup);
  const ev = (id: string, at: number): AuditEventJobData => ({ id, tenantId: 't1', actor: 'a@acme.com', action: 'DELETE', resourceType: 'r', resourceId: id, sourceService: 's', occurredAt: new Date(at) });

  await v(1).runDetections(ev('1', T0));
  await v(1).runDetections(ev('2', T0 + 1000));
  await v(2).runDetections(ev('3', T0 + 2000)); // edited rule: the earlier two don't count
  assert.equal(saved.length, 0);
});
