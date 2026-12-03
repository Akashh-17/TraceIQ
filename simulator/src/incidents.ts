// Planted security incidents.
//
// Each builder below creates the events for ONE incident starting at a given moment.
// They are used in two places:
//   - planIncidents(): mixes incidents into the historical dataset on random days
//   - the `attack` command: sends one incident right now, for a live demo
// Some are patterns TraceIQ's rules detect; others are realistic attacks they don't.

import type { ApiEvent, NextId } from './event.ts';
import type { Employee } from './people.ts';
import type { IncidentRates, Profile } from './profile.ts';
import type { Random } from './random.ts';
import { makeEvent } from './event.ts';
import { HOUR } from './time.ts';

const MINUTE = 60 * 1000;

export type IncidentType = keyof IncidentRates;
export type IncidentCounts = Record<IncidentType, number>;

// Attackers use addresses from the ranges reserved for documentation (RFC 5737),
// so the data never points at a real machine.
export function attackerIp(random: Random): string {
  return `${random.pick(['203.0.113', '198.51.100', '192.0.2'])}.${random.int(1, 254)}`;
}

// ── The five incident builders ────────────────────────────────────────────────

// Brute force: an attacker guesses one employee's password 6–14 times within a few
// minutes. Sometimes it works and the attacker then exports data.
export function bruteForce(victim: Employee, startMs: number, random: Random, nextId: NextId): ApiEvent[] {
  const ip = attackerIp(random);
  const sessionId = nextId('sess');
  const meta = { ip, device: 'python-requests/2.31', location: 'Unknown' };
  const events: ApiEvent[] = [];
  let at = startMs;
  for (let i = random.int(6, 14); i > 0; i--) {
    events.push(makeEvent(victim.email, at, 'LOGIN_FAILED', 'AUTH_SERVICE', 'session', sessionId, { ...meta, reason: 'wrong_password' }));
    at += random.float(15, 60) * 1000; // 15–60 seconds between guesses
  }
  if (random.chance(0.35)) {
    events.push(makeEvent(victim.email, at, 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', sessionId, meta));
    for (let i = random.int(2, 5); i > 0; i--) {
      at += random.float(1, 6) * MINUTE;
      events.push(makeEvent(victim.email, at, 'DATA_EXPORTED', 'REPORTING_SERVICE', 'report', nextId('rpt'),
        { recordsCount: random.int(100, 800), format: 'csv', ip }));
    }
  }
  return events;
}

// Credential stuffing: one attacker IP tries many different accounts within 25 minutes,
// only 1–3 guesses each, so no single account looks like it is under attack.
export function credentialStuffing(targets: Employee[], startMs: number, random: Random, nextId: NextId): ApiEvent[] {
  const ip = attackerIp(random);
  const events: ApiEvent[] = [];
  for (const target of targets) {
    for (let i = random.int(1, 3); i > 0; i--) {
      events.push(makeEvent(target.email, startMs + random.float(0, 25) * MINUTE, 'LOGIN_FAILED', 'AUTH_SERVICE', 'session',
        nextId('sess'), { ip, device: 'curl/8.4.0', location: 'Unknown', reason: 'wrong_password' }));
    }
  }
  return events.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
}

// Bulk export: someone downloads far more records than normal work needs.
export function bulkExport(person: Employee, atMs: number, random: Random, nextId: NextId): ApiEvent[] {
  return [makeEvent(person.email, atMs, 'DATA_EXPORTED', 'REPORTING_SERVICE', 'customer', nextId('rpt'),
    { recordsCount: random.int(1_200, 8_000), format: random.pick(['csv', 'xlsx']), ip: person.officeIp })];
}

// After-hours admin: the workspace admin logs in late at night and changes permissions.
export function afterHoursAdmin(admin: Employee, startMs: number, random: Random, nextId: NextId): ApiEvent[] {
  const sessionId = nextId('sess');
  const meta = { ip: admin.homeIp, device: admin.device, location: admin.city };
  const events = [makeEvent(admin.email, startMs, 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', sessionId, meta)];
  let at = startMs;
  for (let i = random.int(2, 4); i > 0; i--) {
    at += random.float(2, 8) * MINUTE;
    const action = random.pick(['PERMISSION_CHANGED', 'USER_CREATED', 'CONFIG_CHANGED', 'USER_DEACTIVATED']);
    const isConfig = action === 'CONFIG_CHANGED';
    events.push(makeEvent(admin.email, at, action, isConfig ? 'CONFIG_SERVICE' : 'IDENTITY_SERVICE',
      isConfig ? 'config' : 'user', nextId(isConfig ? 'cfg' : 'usr'), meta));
  }
  events.push(makeEvent(admin.email, at + 6 * MINUTE, 'LOGOUT', 'AUTH_SERVICE', 'session', sessionId, meta));
  return events;
}

// Slow exfiltration: one export a bit under the 1,000-record threshold at each of the
// given moments (one per working day, for about a week).
export function slowExfiltration(person: Employee, momentsMs: number[], random: Random, nextId: NextId): ApiEvent[] {
  return momentsMs.map(at => makeEvent(person.email, at, 'DATA_EXPORTED', 'REPORTING_SERVICE', 'customer', nextId('rpt'),
    { recordsCount: random.int(500, 950), format: 'csv', ip: person.officeIp }));
}

// Account takeover: the full story in about fifteen minutes. An attacker guesses the
// password, gets in, gives the account admin rights, then downloads far more than the person
// ever would. Several of these steps raise TraceIQ alerts on their own, so one person ends up
// with a single incident holding related alerts, which is the case the AI investigator is for.
export function accountTakeover(victim: Employee, startMs: number, random: Random, nextId: NextId): ApiEvent[] {
  const ip = attackerIp(random);
  const sessionId = nextId('sess');
  const meta = { ip, device: 'python-requests/2.31', location: 'Unknown' };
  const events: ApiEvent[] = [];
  let at = startMs;

  // 1. Guessing the password.
  for (let i = random.int(6, 9); i > 0; i--) {
    events.push(makeEvent(victim.email, at, 'LOGIN_FAILED', 'AUTH_SERVICE', 'session', sessionId, { ...meta, reason: 'wrong_password' }));
    at += random.float(15, 45) * 1000;
  }
  // 2. It works.
  at += random.float(20, 60) * 1000;
  events.push(makeEvent(victim.email, at, 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', sessionId, meta));
  // 3. The account is made an admin.
  at += random.float(1, 3) * MINUTE;
  events.push(makeEvent(victim.email, at, 'PERMISSION_CHANGED', 'IDENTITY_SERVICE', 'user', nextId('usr'),
    { ...meta, from_role: victim.role, to_role: 'ADMIN' }));
  // 4. Everything out, in a few big pulls.
  for (let i = random.int(2, 3); i > 0; i--) {
    at += random.float(1, 4) * MINUTE;
    events.push(makeEvent(victim.email, at, 'DATA_EXPORTED', 'REPORTING_SERVICE', 'customer', nextId('rpt'),
      { recordsCount: random.int(4_000, 9_000), format: 'csv', ip }));
  }
  return events;
}

// ── Who each incident picks ───────────────────────────────────────────────────

export function pickPeople(employees: Employee[]) {
  const staff = employees.filter(e => !e.isWorkspaceAdmin);
  const dataHandlers = staff.filter(e => e.role === 'FINANCE' || e.role === 'COMPLIANCE');
  return {
    staff,                                                     // anyone except the workspace admin
    exporters: dataHandlers.length > 0 ? dataHandlers : staff, // people who handle data exports
    admin: employees.find(e => e.isWorkspaceAdmin)!,
  };
}

export function pickTargets(staff: Employee[], random: Random): Employee[] {
  const targets = new Set<Employee>();
  const wanted = Math.min(random.int(8, 15), staff.length);
  while (targets.size < wanted) targets.add(random.pick(staff));
  return [...targets];
}

// ── Mixing incidents into the historical dataset ──────────────────────────────

export interface DayInfo {
  midnightUtc: number;
  isWeekend: boolean;
}

export function planIncidents(
  profile: Profile, employees: Employee[], days: DayInfo[], random: Random, nextId: NextId,
): { byDay: Map<number, ApiEvent[]>; counts: IncidentCounts } {
  const byDay = new Map<number, ApiEvent[]>();
  const { staff, exporters, admin } = pickPeople(employees);
  const weekdays = days.map((d, index) => ({ ...d, index })).filter(d => !d.isWeekend);

  const addTo = (dayIndex: number, events: ApiEvent[]) => byDay.set(dayIndex, [...(byDay.get(dayIndex) ?? []), ...events]);
  const at = (dayIndex: number, localHour: number) => days[dayIndex]!.midnightUtc + localHour * HOUR;

  // The rate is per 30 days, scaled to the dataset's length (at least 1 if enabled).
  const howMany = (perMonth: number) => (perMonth > 0 ? Math.max(1, Math.round((perMonth * days.length) / 30)) : 0);
  // Incidents avoid the last day, which is usually cut short at "now".
  const anyDay = () => random.int(0, Math.max(0, days.length - 2));
  const anyWeekday = () => (weekdays.length > 1 ? random.pick(weekdays.slice(0, -1)).index : anyDay());

  const rates = profile.incidentsPer30Days;
  const counts: IncidentCounts = {
    bruteForce: howMany(rates.bruteForce),
    credentialStuffing: howMany(rates.credentialStuffing),
    bulkExport: howMany(rates.bulkExport),
    afterHoursAdmin: howMany(rates.afterHoursAdmin),
    slowExfiltration: howMany(rates.slowExfiltration),
  };

  // Night-time attacks (00:30–04:30 local).
  for (let n = 0; n < counts.bruteForce; n++) {
    const day = anyDay();
    addTo(day, bruteForce(random.pick(staff), at(day, random.float(0.5, 4.5)), random, nextId));
  }
  for (let n = 0; n < counts.credentialStuffing; n++) {
    const day = anyDay();
    addTo(day, credentialStuffing(pickTargets(staff, random), at(day, random.float(1, 4)), random, nextId));
  }
  // During the person's working hours.
  for (let n = 0; n < counts.bulkExport; n++) {
    const person = random.pick(exporters);
    const day = anyWeekday();
    addTo(day, bulkExport(person, at(day, random.float(person.workStart + 1, person.workEnd - 1)), random, nextId));
  }
  // Late evening (22:00–23:12) or early morning (00:30–04:00), finishing before midnight.
  for (let n = 0; n < counts.afterHoursAdmin; n++) {
    const day = anyDay();
    addTo(day, afterHoursAdmin(admin, at(day, random.chance(0.5) ? random.float(22, 23.2) : random.float(0.5, 4)), random, nextId));
  }
  // At the end of each working day for 5–8 days in a row.
  for (let n = 0; n < counts.slowExfiltration; n++) {
    const person = random.pick(exporters);
    const length = random.int(5, 8);
    const first = random.int(0, Math.max(0, weekdays.length - length - 1));
    for (const day of weekdays.slice(first, first + length)) {
      addTo(day.index, slowExfiltration(person, [at(day.index, person.workEnd - random.float(0.2, 1))], random, nextId));
    }
  }

  return { byDay, counts };
}
