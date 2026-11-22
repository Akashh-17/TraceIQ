// Command line: generates a dataset file.
//
//   node src/generate.ts                       (FinStack, 60 days, seed 42)
//   node src/generate.ts --days 30 --seed 7 --out data/small.jsonl
//
// Writes two files:
//   <out>               one event per line (JSON Lines), oldest first, in the exact
//                       shape TraceIQ's API accepts
//   <out>.summary.json  what's inside: date range, counts per action, incident counts

import './cli.ts';
import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { loadProfile } from './profile.ts';
import { generateDataset } from './dataset.ts';

const { values: args } = parseArgs({
  options: {
    profile: { type: 'string', default: 'profiles/finstack.json' },
    days: { type: 'string', default: '60' },
    seed: { type: 'string', default: '42' },
    end: { type: 'string' },          // ISO timestamp; defaults to now
    out: { type: 'string' },
    'admin-email': { type: 'string' }, // defaults to admin@<profile domain>
  },
});

const profile = loadProfile(args.profile);
const days = Number(args.days);
const seed = Number(args.seed);
const end = args.end ? new Date(args.end) : new Date();
const adminEmail = args['admin-email'] ?? `admin@${profile.domain}`;
const out = args.out ?? `data/${profile.company.toLowerCase()}-${days}d.jsonl`;

if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('--days must be a whole number from 1 to 90 (TraceIQ accepts events up to 90 days old)');
if (!Number.isInteger(seed)) throw new Error('--seed must be a whole number');
if (Number.isNaN(end.getTime())) throw new Error('--end must be an ISO timestamp, e.g. 2026-11-22T12:00:00Z');

mkdirSync(dirname(out), { recursive: true });
const file = openSync(out, 'w');
const startedAt = Date.now();

const summary = generateDataset({ profile, days, seed, end, adminEmail }, events => {
  if (events.length > 0) writeSync(file, events.map(e => JSON.stringify(e)).join('\n') + '\n');
});
closeSync(file);
writeFileSync(`${out}.summary.json`, JSON.stringify(summary, null, 2) + '\n');

const topActions = Object.entries(summary.eventsByAction).sort((a, b) => b[1] - a[1]);
console.log(`
${summary.company} — ${summary.employees} employees, ${summary.days} days (${summary.timeZone})
  ${summary.start.slice(0, 16).replace('T', ' ')} UTC → ${summary.end.slice(0, 16).replace('T', ' ')} UTC
  ${summary.totalEvents.toLocaleString('en-US')} events in ${((Date.now() - startedAt) / 1000).toFixed(1)}s → ${out}

Events by action:
${topActions.map(([action, n]) => `  ${action.padEnd(22)} ${n.toLocaleString('en-US').padStart(8)}`).join('\n')}

Planted incidents: ${Object.entries(summary.incidents).map(([type, n]) => `${type} ${n}`).join(', ')}
Workspace admin: ${summary.adminEmail} — sign up to TraceIQ with this email so the after-hours rule recognises them.
`);
