// Command line: sends one security incident to TraceIQ right now.
//
//   npm run attack -- brute-force
//   npm run attack -- bulk-export --actor priya.sharma@finstack.com
//   npm run attack -- account-takeover      (the full story: the best one for a demo)
//   npm run attack -- after-hours | credential-stuffing | slow-exfiltration
//
// Uses the same incident builders as the dataset, on the company's real employees.

import './cli.ts';
import { parseArgs } from 'node:util';
import type { ApiEvent } from './event.ts';
import type { Employee } from './people.ts';
import { connectionFrom, sendBatch } from './client.ts';
import { COMPANY_OPTIONS, loadCompany } from './company.ts';
import { createIdCounter } from './event.ts';
import { accountTakeover, afterHoursAdmin, bruteForce, bulkExport, credentialStuffing, pickPeople, pickTargets, slowExfiltration } from './incidents.ts';
import { createRandom } from './random.ts';
import { HOUR, addDays, localDateOf, localHourOf, localMidnightUtc, weekdayOf } from './time.ts';

const ATTACKS = {
  'account-takeover': 'Failed logins, a login, a permission change, then big exports. TraceIQ raises alerts and groups them into ONE incident; open it and ask the AI to investigate.',
  'brute-force': 'Detected by TraceIQ (MULTIPLE_FAILED_LOGINS) — an alert appears within seconds.',
  'bulk-export': 'Detected by TraceIQ (BULK_DATA_EXPORT) — an alert appears within seconds.',
  'after-hours': 'Detected by TraceIQ (AFTER_HOURS_ADMIN_ACTIVITY) — an alert appears within seconds.',
  'credential-stuffing': 'NOT caught by the current rules (each account has only 1–3 failures). Find it in the Audit Log, or ask the AI.',
  'slow-exfiltration': 'NOT caught by the current rules (every export is under 1,000 records). Find it in the Audit Log, or ask the AI.',
} as const;
type AttackName = keyof typeof ATTACKS;

const { values: args, positionals } = parseArgs({
  options: { ...COMPANY_OPTIONS, actor: { type: 'string' } },
  allowPositionals: true,
});

const name = positionals[0] as AttackName | undefined;
if (!name || !(name in ATTACKS)) {
  console.log(`Usage: npm run attack -- <type> [--actor email]\n\nTypes:\n${Object.keys(ATTACKS).map(a => `  ${a}`).join('\n')}`);
  process.exit(1);
}

const conn = connectionFrom(args);
const { profile, employees } = loadCompany(args.profile, Number(args.seed), args['admin-email']);
const random = createRandom(Date.now());
const counter = createIdCounter();
const nextId = (prefix: string) => counter(`${prefix}_atk${Date.now().toString(36)}`); // unique per run
const { staff, exporters, admin } = pickPeople(employees);

// --actor picks the victim / culprit; otherwise a random suitable employee.
function person(from: Employee[]): Employee {
  if (!args.actor) return random.pick(from);
  const match = employees.find(e => e.email === args.actor);
  if (!match) throw new Error(`${args.actor} is not an employee of ${profile.company}. Leave out --actor to pick one at random.`);
  return match;
}

const now = Date.now();
const MINUTE = 60 * 1000;
let events: ApiEvent[];

switch (name) {
  case 'account-takeover':
    // Starts about 14 minutes ago so the whole story has already happened by now.
    events = accountTakeover(person(exporters), now - 14 * MINUTE, random, nextId);
    break;
  case 'brute-force':
    events = bruteForce(person(staff), now, random, nextId);
    break;
  case 'bulk-export':
    events = bulkExport(person(exporters), now, random, nextId);
    break;
  case 'credential-stuffing':
    events = credentialStuffing(pickTargets(staff, random), now - 25 * MINUTE, random, nextId);
    break;
  case 'after-hours': {
    // If it's night in the company's time zone, the admin acts now; during the day,
    // the incident is placed at 22:30 last night (after-hours needs to BE after hours).
    const hour = localHourOf(now, profile.timeZone);
    const isNight = hour < 8 || hour >= 19;
    const lastNight = localMidnightUtc(localDateOf(now, profile.timeZone), profile.timeZone) - 1.5 * HOUR;
    events = afterHoursAdmin(admin, isNight ? now - 20 * MINUTE : lastNight, random, nextId);
    break;
  }
  case 'slow-exfiltration': {
    // One export near the end of each of the last 7 working days.
    const culprit = person(exporters);
    const moments: number[] = [];
    for (let back = 1; moments.length < 7 && back < 15; back++) {
      const date = addDays(localDateOf(now, profile.timeZone), -back);
      const weekday = weekdayOf(date);
      if (weekday !== 0 && weekday !== 6) moments.push(localMidnightUtc(date, profile.timeZone) + (culprit.workEnd - 0.5) * HOUR);
    }
    events = slowExfiltration(culprit, moments.reverse(), random, nextId);
    break;
  }
}

// TraceIQ rejects events from the future, so if an incident would run past "now",
// slide the whole incident back in time (its spacing stays the same).
const latest = Math.max(...events.map(e => Date.parse(e.occurred_at)));
if (latest > now - 5000) {
  const shift = latest - (now - 5000);
  events = events.map(e => ({ ...e, occurred_at: new Date(Date.parse(e.occurred_at) - shift).toISOString() }));
}

const result = await sendBatch(conn, events, (reason, seconds) => console.log(`  waiting ${seconds}s: ${reason}`));
const actors = [...new Set(events.map(e => e.actor))];
const ip = events.find(e => e.metadata?.['ip'])?.metadata?.['ip'];

console.log(`
Sent "${name}": ${result.accepted} events${result.rejected.length ? ` (${result.rejected.length} rejected: ${result.rejected[0]?.errors[0]?.message})` : ''}
  ${actors.length === 1 ? `Actor: ${actors[0]}` : `Accounts targeted: ${actors.length}`}${ip ? `   IP: ${ip}` : ''}
  Time: ${events[0]!.occurred_at} → ${events.at(-1)!.occurred_at} (UTC)
  ${ATTACKS[name]}`);
