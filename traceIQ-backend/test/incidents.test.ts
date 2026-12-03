import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandFor, scoreActor, type RiskAlert } from '../src/modules/detection/risk';
import { incidentCode, incidentTitle, maxSeverity, pickIncident, INCIDENT_WINDOW_MS } from '../src/modules/detection/incident.correlate';

const NOW = new Date('2026-12-03T12:00:00Z');
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

let n = 0;
const alert = (over: Partial<RiskAlert> = {}): RiskAlert => ({
  id: `a${++n}`, ruleName: 'RULE_A', severity: 'HIGH', status: 'OPEN', triggeredAt: ago(0), ...over,
});

// ── risk score ─────────────────────────────────────────────────────────────────

test('no alerts means no risk', () => {
  const r = scoreActor([], NOW);
  assert.equal(r.score, 0);
  assert.equal(r.band, 'LOW');
  assert.equal(r.alertCount, 0);
});

test('a fresh open alert scores by severity: high > medium > low', () => {
  const high = scoreActor([alert({ severity: 'HIGH' })], NOW).score;
  const med = scoreActor([alert({ severity: 'MEDIUM' })], NOW).score;
  const low = scoreActor([alert({ severity: 'LOW' })], NOW).score;
  assert.ok(high > med && med > low && low > 0, `${high} > ${med} > ${low} > 0`);
  assert.equal(high, 39); // 100 * (1 - e^(-30/60))
});

test('an alert fades with age: a week old counts half as much', () => {
  const fresh = scoreActor([alert()], NOW).contributions[0]!.points;
  const weekOld = scoreActor([alert({ triggeredAt: ago(7 * DAY) })], NOW).contributions[0]!.points;
  assert.ok(Math.abs(weekOld - fresh / 2) < 0.2, `${weekOld} should be about half of ${fresh}`);
});

test('alerts older than the lookback are ignored', () => {
  const r = scoreActor([alert({ triggeredAt: ago(31 * DAY) })], NOW);
  assert.equal(r.score, 0);
  assert.equal(r.alertCount, 0);
});

test('a resolved alert barely counts, an acknowledged one counts less than an open one', () => {
  const open = scoreActor([alert({ status: 'OPEN' })], NOW).score;
  const ack = scoreActor([alert({ status: 'ACKNOWLEDGED' })], NOW).score;
  const resolved = scoreActor([alert({ status: 'RESOLVED' })], NOW).score;
  assert.ok(open > ack && ack > resolved, `${open} > ${ack} > ${resolved}`);
  assert.ok(resolved < 10);
});

test('a false positive clears the person; a confirmed case stays on their record', () => {
  const open = scoreActor([alert()], NOW).score;
  const falsePositive = scoreActor([alert({ status: 'RESOLVED', outcome: 'FALSE_POSITIVE' })], NOW);
  const confirmed = scoreActor([alert({ status: 'RESOLVED', outcome: 'CONFIRMED' })], NOW).score;
  const plainResolved = scoreActor([alert({ status: 'RESOLVED' })], NOW).score;
  assert.equal(falsePositive.score, 0);
  assert.equal(falsePositive.contributions.length, 0);
  assert.ok(confirmed > plainResolved && confirmed < open, `${open} > ${confirmed} > ${plainResolved}`);
});

test('different rules firing is worse than the same rule firing again', () => {
  const same = scoreActor([alert({ ruleName: 'A' }), alert({ ruleName: 'A' })], NOW);
  const chain = scoreActor([alert({ ruleName: 'A' }), alert({ ruleName: 'B' })], NOW);
  assert.equal(same.breadth, 1);
  assert.equal(chain.breadth, 1.25);
  assert.ok(chain.score > same.score);
  assert.equal(chain.distinctRules, 2);
});

test('the score never exceeds 100, however many alerts pile up', () => {
  const many = Array.from({ length: 200 }, (_, i) => alert({ ruleName: `R${i}` }));
  const r = scoreActor(many, NOW);
  assert.ok(r.score <= 100);
  assert.equal(r.breadth, 2); // capped
  assert.equal(r.band, 'CRITICAL');
});

test('an alert dated in the future counts as now, not more', () => {
  const future = scoreActor([alert({ triggeredAt: new Date(NOW.getTime() + 5 * DAY) })], NOW);
  const now = scoreActor([alert()], NOW);
  assert.equal(future.score, now.score);
});

test('contributions explain the score, biggest first', () => {
  const r = scoreActor([
    alert({ severity: 'LOW', ruleName: 'LOWRULE' }),
    alert({ severity: 'HIGH', ruleName: 'HIGHRULE' }),
  ], NOW);
  assert.equal(r.contributions[0]!.ruleName, 'HIGHRULE');
  assert.equal(r.contributions[1]!.ruleName, 'LOWRULE');
});

test('bands', () => {
  assert.equal(bandFor(0), 'LOW');
  assert.equal(bandFor(24), 'LOW');
  assert.equal(bandFor(25), 'ELEVATED');
  assert.equal(bandFor(50), 'HIGH');
  assert.equal(bandFor(75), 'CRITICAL');
  assert.equal(bandFor(100), 'CRITICAL');
});

// ── correlation ────────────────────────────────────────────────────────────────

const span = (id: string, firstAgo: number, lastAgo: number) => ({ id, firstAlertAt: ago(firstAgo), lastAlertAt: ago(lastAgo) });

test('an alert inside an incident\'s span joins it', () => {
  const inc = span('i1', 5 * HOUR, 1 * HOUR);
  assert.equal(pickIncident([inc], ago(3 * HOUR))?.id, 'i1');
});

test('an alert within the window after the last alert joins; beyond it starts a new incident', () => {
  const inc = span('i1', 6 * HOUR, 6 * HOUR);
  assert.equal(pickIncident([inc], new Date(ago(6 * HOUR).getTime() + INCIDENT_WINDOW_MS - 1000))?.id, 'i1');
  assert.equal(pickIncident([inc], new Date(ago(6 * HOUR).getTime() + INCIDENT_WINDOW_MS + 1000)), null);
});

test('an alert slightly before the first one joins (events can arrive out of order)', () => {
  const inc = span('i1', 2 * HOUR, 1 * HOUR);
  assert.equal(pickIncident([inc], ago(4 * HOUR))?.id, 'i1');
});

test('with two possible incidents the nearer one wins', () => {
  const far = span('far', 40 * HOUR, 30 * HOUR);
  const near = span('near', 16 * HOUR, 14 * HOUR);
  assert.equal(pickIncident([far, near], ago(10 * HOUR))?.id, 'near');
});

test('no incidents means a new one', () => {
  assert.equal(pickIncident([], NOW), null);
});

test('severity of an incident is the highest of its alerts', () => {
  assert.equal(maxSeverity('LOW', 'HIGH'), 'HIGH');
  assert.equal(maxSeverity('HIGH', 'MEDIUM'), 'HIGH');
  assert.equal(maxSeverity('MEDIUM', 'MEDIUM'), 'MEDIUM');
});

test('an incident is named after its most severe alert', () => {
  assert.equal(incidentTitle([]), 'Incident');
  assert.equal(incidentTitle([{ title: 'Large export', severity: 'MEDIUM' }]), 'Large export');
  assert.equal(
    incidentTitle([
      { title: 'Large export', severity: 'MEDIUM' },
      { title: 'Repeated failed logins', severity: 'HIGH' },
      { title: 'Repeated failed logins', severity: 'HIGH' },
      { title: 'After hours', severity: 'LOW' },
    ]),
    'Repeated failed logins + 2 more',
  );
});

test('incident codes are zero padded', () => {
  assert.equal(incidentCode(7), 'INC-0007');
  assert.equal(incidentCode(1234), 'INC-1234');
  assert.equal(incidentCode(12345), 'INC-12345');
});
