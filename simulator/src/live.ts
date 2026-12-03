// Command line: keeps the simulated company working in real time.
//
//   npm run live                     (1 event per second until Ctrl+C)
//   npm run live -- --rate 3 --minutes 10
//
// Each second, employees who are on shift right now (in the company's time zone) do
// their usual work; events are sent every couple of seconds with the current time.
// Live events are recent, so TraceIQ also gives them Gemini embeddings for the AI's
// semantic search — the default rate stays well within Gemini's free tier.

import './cli.ts';
import { parseArgs } from 'node:util';
import type { ApiEvent } from './event.ts';
import type { Employee } from './people.ts';
import { ACTIVITIES, DAILY_ACTIONS } from './activities.ts';
import { connectionFrom, sendBatch } from './client.ts';
import { COMPANY_OPTIONS, loadCompany } from './company.ts';
import { createIdCounter, makeEvent } from './event.ts';
import { createRandom } from './random.ts';
import { localHourOf } from './time.ts';

const { values: args } = parseArgs({
  options: {
    ...COMPANY_OPTIONS,
    rate: { type: 'string', default: '1' },  // events per second
    minutes: { type: 'string' },            // stop after this long (default: until Ctrl+C)
  },
});

const conn = connectionFrom(args);
const { profile, employees } = loadCompany(args.profile, Number(args.seed), args['admin-email']);
const rate = Number(args.rate);
if (!(rate > 0 && rate <= 20)) throw new Error('--rate must be between 0 and 20 events per second');
const stopAt = args.minutes ? Date.now() + Number(args.minutes) * 60 * 1000 : Infinity;

const random = createRandom(Date.now()); // different every run: this is "now", not history
const counter = createIdCounter();
const nextId = (prefix: string) => counter(`${prefix}_live`); // e.g. txn_live_12, distinct from history

// Weekends are deliberately ignored here, so a demo always has traffic whatever the day.
// The workspace admin only works 08:00–18:59, like in the dataset, so live mode never
// trips the after-hours rule by accident (use `npm run attack -- after-hours` for that).
function onShift(employee: Employee, hour: number): boolean {
  if (employee.isWorkspaceAdmin && (hour < 8.1 || hour > 18.9)) return false;
  return hour >= employee.workStart - 0.25 && hour <= employee.workEnd + 0.25;
}

// One event from someone working right now. Busier people come up more often.
function nextEvent(now: number): ApiEvent {
  const hour = localHourOf(now, profile.timeZone);
  let working = employees.filter(e => onShift(e, hour));
  if (working.length === 0) working = employees.filter(e => !e.isWorkspaceAdmin); // night: a few people working late

  const person = random.weighted(working.map(e => ({ e, weight: DAILY_ACTIONS[e.role] * e.activity }))).e;
  const session = { ip: random.chance(person.remoteRate) ? person.homeIp : person.officeIp, device: person.device };

  // Mostly normal work, with people logging in and out now and then.
  const roll = random.next();
  if (roll < 0.04) return makeEvent(person.email, now, 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', nextId('sess'), session);
  if (roll < 0.07) return makeEvent(person.email, now, 'LOGOUT', 'AUTH_SERVICE', 'session', nextId('sess'), session);
  const activity = random.weighted(ACTIVITIES[person.role]);
  return makeEvent(person.email, now, activity.action, activity.service, activity.resourceType, nextId(activity.idPrefix), activity.metadata?.(random));
}

let buffer: ApiEvent[] = [];
let sent = 0;
let rejected = 0;
let sending = false;
let stopping = false;

// TraceIQ accepts at most this many events per request.
const MAX_BATCH = 500;

async function flush() {
  if (sending || buffer.length === 0) return;
  sending = true;
  try {
    // While a send is waiting (e.g. TraceIQ said 503: queue full), new events keep
    // piling up in the buffer — possibly more than one request may carry. So send in
    // chunks of at most 500 until the buffer is empty.
    while (buffer.length > 0) {
      const batch = buffer.splice(0, MAX_BATCH);
      const result = await sendBatch(conn, batch, (reason, seconds) => console.log(`  waiting ${seconds}s: ${reason}`));
      sent += result.accepted;
      rejected += result.rejected.length;
    }
  } finally {
    sending = false;
  }
}

async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(generator);
  clearInterval(sender);
  clearInterval(reporter);
  while (sending) await new Promise(r => setTimeout(r, 100));
  await flush();
  console.log(`\nStopped. Sent ${sent.toLocaleString('en-US')} live events${rejected ? `, ${rejected} rejected` : ''}.`);
  // No process.exit(): with the timers cleared, Node exits by itself.
}

// A problem TraceIQ won't recover from (e.g. the API key was rejected): stop everything.
function abort(err: Error) {
  stopping = true;
  clearInterval(generator);
  clearInterval(sender);
  clearInterval(reporter);
  console.error(`\nError: ${err.message}`);
  process.exitCode = 1;
}

console.log(`
Live traffic for ${profile.company} → ${conn.apiUrl}
  about ${rate} event(s) per second from employees on shift (${profile.timeZone}). Ctrl+C to stop.
`);

// Every second: create about `rate` events (a fractional rate averages out, e.g. 0.5 =
// one event every other second). Every 2 seconds: send what has built up.
const generator = setInterval(() => {
  if (Date.now() >= stopAt) { void stop(); return; }
  const count = Math.floor(rate) + (random.chance(rate % 1) ? 1 : 0);
  for (let i = 0; i < count; i++) buffer.push(nextEvent(Date.now()));
}, 1000);
const sender = setInterval(() => { flush().catch(abort); }, 2000);
const reporter = setInterval(() => {
  const hour = localHourOf(Date.now(), profile.timeZone);
  const onShiftNow = employees.filter(e => onShift(e, hour)).length;
  console.log(`  ${new Date().toLocaleTimeString()}  sent ${sent.toLocaleString('en-US')} events · ${onShiftNow} of ${employees.length} employees on shift`);
}, 15_000);

process.on('SIGINT', () => void stop());
