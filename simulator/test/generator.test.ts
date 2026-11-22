import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ApiEvent } from '../src/event.ts';
import type { Profile } from '../src/profile.ts';
import { generateDataset } from '../src/dataset.ts';
import { loadProfile } from '../src/profile.ts';
import { hourOfDay } from './helpers.ts';

const noIncidents = { bruteForce: 0, credentialStuffing: 0, bulkExport: 0, afterHoursAdmin: 0, slowExfiltration: 0 };

const smallProfile = (incidentsPer30Days = noIncidents): Profile => ({
  company: 'TestCo',
  domain: 'testco.example',
  timeZone: 'Asia/Kolkata',
  officeNetwork: '10.9',
  teams: [
    { role: 'ENGINEER', count: 6, workHours: [10, 19] },
    { role: 'FINANCE', count: 6, workHours: [9, 18] },
    { role: 'SUPPORT', count: 6, workHours: [8, 17] },
    { role: 'COMPLIANCE', count: 3, workHours: [9, 18] },
    { role: 'IT_ADMIN', count: 2, workHours: [9, 18] },
  ],
  incidentsPer30Days,
});

const END = new Date('2026-11-20T12:00:00Z');
const ADMIN = 'admin@testco.example';

function generate(profile: Profile, seed = 1, days = 30) {
  const events: ApiEvent[] = [];
  const summary = generateDataset({ profile, days, seed, end: END, adminEmail: ADMIN }, day => events.push(...day));
  return { events, summary };
}

// True if some actor has 5+ failed logins within 10 minutes (TraceIQ's brute-force rule).
function hasBruteForce(events: ApiEvent[]): boolean {
  const failures = new Map<string, number[]>();
  for (const e of events.filter(e => e.action === 'LOGIN_FAILED')) {
    const times = failures.get(e.actor) ?? [];
    times.push(Date.parse(e.occurred_at));
    failures.set(e.actor, times);
  }
  for (const times of failures.values()) {
    for (let i = 0; i + 4 < times.length; i++) {
      if (times[i + 4]! - times[i]! <= 10 * 60 * 1000) return true;
    }
  }
  return false;
}

const isBulkExport = (e: ApiEvent) => e.action === 'DATA_EXPORTED' && (e.metadata?.['recordsCount'] as number) > 1000;
const isAdminAfterHours = (e: ApiEvent) => {
  const hour = hourOfDay(e.occurred_at, 'Asia/Kolkata');
  return e.actor === ADMIN && (hour < 8 || hour > 18);
};

test('the same seed always produces exactly the same dataset', () => {
  const a = generate(smallProfile(), 7);
  const b = generate(smallProfile(), 7);
  const c = generate(smallProfile(), 8);
  assert.deepEqual(a.events, b.events);
  assert.notDeepEqual(a.events, c.events);
});

test('events are in time order and inside the dataset period', () => {
  const { events, summary } = generate(smallProfile());
  assert.equal(summary.totalEvents, events.length);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i - 1]!.occurred_at <= events[i]!.occurred_at, `out of order at ${i}`);
  }
  assert.ok(events[0]!.occurred_at >= summary.start);
  assert.ok(events.at(-1)!.occurred_at <= END.toISOString(), 'nothing after the end time');
});

test('every event passes TraceIQ\'s API validation rules', () => {
  const { events } = generate(smallProfile({ ...noIncidents, bruteForce: 2, bulkExport: 2, afterHoursAdmin: 2 }));
  const name = /^[A-Z][A-Z0-9_]*$/;
  for (const e of events) {
    assert.match(e.actor, /^[^\s@]+@[^\s@]+\.[a-z]+$/);
    assert.match(e.action, name);
    assert.match(e.source_service, name);
    assert.ok(e.resource_type.length > 0 && e.resource_id.length > 0);
    assert.equal(new Date(e.occurred_at).toISOString(), e.occurred_at);
  }
});

test('normal activity alone never looks like an attack', () => {
  // With incidents switched off, none of TraceIQ's rules should have anything to find.
  const { events } = generate(smallProfile(), 3, 60);
  assert.equal(hasBruteForce(events), false, 'no 5 failed logins in 10 minutes');
  assert.equal(events.some(isBulkExport), false, 'no export over 1,000 records');
  assert.equal(events.some(isAdminAfterHours), false, 'the admin works only 08:00–18:59');
  assert.ok(events.some(e => e.actor === ADMIN), 'the workspace admin is active');
});

test('each planted incident type really produces its pattern', () => {
  const { events, summary } = generate(smallProfile({
    bruteForce: 1, credentialStuffing: 1, bulkExport: 1, afterHoursAdmin: 1, slowExfiltration: 1,
  }));
  assert.deepEqual(summary.incidents, { bruteForce: 1, credentialStuffing: 1, bulkExport: 1, afterHoursAdmin: 1, slowExfiltration: 1 });

  assert.equal(hasBruteForce(events), true, 'brute force');
  assert.equal(events.some(isBulkExport), true, 'bulk export');
  assert.equal(events.some(isAdminAfterHours), true, 'after-hours admin');

  // Credential stuffing: one IP failing logins on many different accounts.
  const actorsPerIp = new Map<string, Set<string>>();
  for (const e of events.filter(e => e.action === 'LOGIN_FAILED')) {
    const ip = e.metadata?.['ip'] as string;
    actorsPerIp.set(ip, (actorsPerIp.get(ip) ?? new Set()).add(e.actor));
  }
  assert.ok([...actorsPerIp.values()].some(actors => actors.size >= 8), 'credential stuffing');

  // Slow exfiltration: one person exporting 500–950 records on 5+ different days.
  const exportDays = new Map<string, Set<string>>();
  for (const e of events.filter(e => e.action === 'DATA_EXPORTED' && (e.metadata?.['recordsCount'] as number) >= 500)) {
    exportDays.set(e.actor, (exportDays.get(e.actor) ?? new Set()).add(e.occurred_at.slice(0, 10)));
  }
  assert.ok([...exportDays.values()].some(days => days.size >= 5), 'slow exfiltration');
});

test('a broken profile is rejected with a clear message', () => {
  const dir = mkdtempSync(join(tmpdir(), 'traceiq-sim-'));
  const path = join(dir, 'bad.json');
  writeFileSync(path, JSON.stringify({ ...smallProfile(), timeZone: 'Mars/Olympus', teams: [{ role: 'PILOT', count: 0, workHours: [20, 9] }] }));
  assert.throws(() => loadProfile(path), (err: Error) =>
    /timeZone/.test(err.message) && /unknown role "PILOT"/.test(err.message) && /IT_ADMIN/.test(err.message));
});
