// Command line: sends a generated dataset to TraceIQ through its public API —
// the company's history, as if its services had been connected all along.
//
//   npm run backfill -- --key tk_live_...                (or set TRACEIQ_API_KEY)
//   npm run backfill -- --file data/small.jsonl --restart
//
// - Dates are shifted forward by whole days so the history ends just before "now"
//   (whole days keep everyone's working hours intact).
// - Events from the last --stop-before minutes are left out: that part of the day is
//   for live mode. It also means the import triggers no Gemini embedding calls.
// - Progress is saved after every batch; if interrupted, run the same command again
//   and it continues exactly where it stopped, without sending anything twice.

import './cli.ts';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import type { ApiEvent } from './event.ts';
import type { DatasetSummary } from './dataset.ts';
import { connectionFrom, sendBatch } from './client.ts';
import { DAY } from './time.ts';

const { values: args } = parseArgs({
  options: {
    file: { type: 'string', default: 'data/finstack-60d.jsonl' },
    batch: { type: 'string', default: '500' },
    'stop-before': { type: 'string', default: '60' }, // minutes
    restart: { type: 'boolean', default: false },
    api: { type: 'string' },
    key: { type: 'string' },
  },
});

interface Progress {
  datasetEnd: string;   // identifies the dataset this progress belongs to
  destination?: string; // fingerprint of the TraceIQ address + API key it was sent to
  totalEvents: number;
  shiftDays: number;
  cutoff: string;       // events after this (shifted) time are left out
  linesDone: number;    // lines of the file fully sent
  accepted: number;
  rejected: number;
  skipped: number;
  finished: boolean;
}

const conn = connectionFrom(args);
const batchSize = Number(args.batch);
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new Error('--batch must be 1–500');
if (!existsSync(args.file)) throw new Error(`Dataset ${args.file} not found. Generate it first: npm run generate`);

const summary = JSON.parse(readFileSync(`${args.file}.summary.json`, 'utf8')) as DatasetSummary;
const progressFile = `${args.file}.progress.json`;

// Which workspace we're sending to: a short hash of the address and API key (the key
// itself is never written to disk). Progress only counts for the SAME destination:
// sending the dataset to a different workspace starts from the beginning.
const destination = createHash('sha256').update(`${conn.apiUrl}|${conn.apiKey}`).digest('hex').slice(0, 16);

// Resume if there's progress for this same dataset AND destination; otherwise start fresh.
let progress: Progress | null = null;
if (!args.restart && existsSync(progressFile)) {
  const saved = JSON.parse(readFileSync(progressFile, 'utf8')) as Progress;
  const sameDataset = saved.datasetEnd === summary.end && saved.totalEvents === summary.totalEvents;
  if (sameDataset && saved.destination === destination) progress = saved;
  else if (sameDataset) console.log('This dataset was sent to a different workspace before; starting from the beginning for this one.');
}
if (progress?.finished) {
  console.log(`This dataset was already sent to this workspace (${progress.accepted.toLocaleString('en-US')} events). Use --restart to send it again; events already stored are recognised by their idempotency key, so nothing is duplicated.`);
  process.exit(0);
}

if (!progress) {
  const cutoff = Date.now() - Number(args['stop-before']) * 60 * 1000;
  const shiftDays = Math.max(0, Math.floor((cutoff - Date.parse(summary.end)) / DAY));
  progress = {
    datasetEnd: summary.end, destination, totalEvents: summary.totalEvents, shiftDays, cutoff: new Date(cutoff).toISOString(),
    linesDone: 0, accepted: 0, rejected: 0, skipped: 0, finished: false,
  };
} else {
  console.log(`Resuming: ${progress.linesDone.toLocaleString('en-US')} of ${progress.totalEvents.toLocaleString('en-US')} events already sent.`);
}

const state = progress;
const shiftMs = state.shiftDays * DAY;
const cutoffMs = Date.parse(state.cutoff);
const save = () => writeFileSync(progressFile, JSON.stringify(state, null, 2) + '\n');

console.log(`
Sending ${summary.company}'s history to ${conn.apiUrl}
  ${summary.totalEvents.toLocaleString('en-US')} events, ${summary.days} days, ${summary.employees} employees`);
if (state.shiftDays > 0) {
  console.log(`  Dates moved forward ${state.shiftDays} day(s) so the history ends near now.`);
  if (state.shiftDays % 7 !== 0) {
    console.log(`  Note: that shifts weekdays too (weekend-quiet days move). For exact weekdays, regenerate the dataset first (2 seconds).`);
  }
}
console.log('');

const started = Date.now();
let sentThisRun = 0;
let waitNote = '';
const firstReasons = new Map<string, number>();

function showProgress() {
  const done = state.accepted + state.rejected + state.skipped;
  const percent = ((done / state.totalEvents) * 100).toFixed(1);
  const rate = Math.round(sentThisRun / Math.max(1, (Date.now() - started) / 1000));
  process.stdout.write(`\r  ${done.toLocaleString('en-US')} / ${state.totalEvents.toLocaleString('en-US')} (${percent}%) — ${rate} events/s ${waitNote}`.padEnd(110));
}

async function flush(batch: ApiEvent[], lastLine: number) {
  if (batch.length > 0) {
    const result = await sendBatch(conn, batch, (reason, seconds) => {
      waitNote = `· waiting ${seconds}s: ${reason}`;
      showProgress();
    });
    waitNote = '';
    state.accepted += result.accepted;
    state.rejected += result.rejected.length;
    sentThisRun += batch.length;
    for (const r of result.rejected) {
      const reason = `${r.errors[0]?.field}: ${r.errors[0]?.message}`;
      firstReasons.set(reason, (firstReasons.get(reason) ?? 0) + 1);
    }
  }
  state.linesDone = lastLine;
  save();
  showProgress();
}

// Ctrl+C: finish the batch that's in flight, save progress, then stop. Stopping in the
// middle of a request could leave a batch TraceIQ accepted but we never recorded,
// which would be sent twice on resume.
let stopRequested = false;
process.on('SIGINT', () => {
  if (stopRequested) process.exit(1); // second Ctrl+C: quit immediately
  stopRequested = true;
  console.log('\n  Stopping after the current batch… (Ctrl+C again to quit immediately)');
});

// Read the file line by line (it can be hundreds of MB) and send it in batches.
let lineNumber = 0;
let batch: ApiEvent[] = [];
const lines = createInterface({ input: createReadStream(args.file), crlfDelay: Infinity });

for await (const line of lines) {
  lineNumber++;
  if (lineNumber <= state.linesDone || line.trim() === '') continue;

  const event = JSON.parse(line) as ApiEvent;
  const shifted = Date.parse(event.occurred_at) + shiftMs;
  if (shifted > cutoffMs) {
    state.skipped++; // newer than the cutoff: that's live mode's part of the timeline
  } else {
    // The key is fixed by the event's place in the dataset, so even after a crash between
    // TraceIQ accepting a batch and us saving progress, re-sending it can't duplicate it.
    batch.push({ ...event, occurred_at: new Date(shifted).toISOString(), idempotency_key: `${summary.end}#${lineNumber}` });
  }

  if (batch.length === batchSize) {
    await flush(batch, lineNumber);
    batch = [];
    if (stopRequested) break;
  }
}

if (stopRequested) {
  lines.close();
  console.log(`\n\n  Stopped. Progress saved — run the same command to continue from event ${(state.linesDone + 1).toLocaleString('en-US')}.`);
} else {
  await flush(batch, lineNumber);

  // The progress file stays, marked finished, so running the command again doesn't
  // send the same history twice into the same workspace.
  state.finished = true;
  save();

  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`

Done in ${seconds}s.
  Accepted: ${state.accepted.toLocaleString('en-US')}   Rejected: ${state.rejected.toLocaleString('en-US')}   Left for live mode: ${state.skipped.toLocaleString('en-US')}`);
  for (const [reason, n] of firstReasons) console.log(`    ${n}× rejected — ${reason}`);
  console.log(`
TraceIQ accepted the events into its queue; its worker saves them and runs the
detection rules at its own pace — watch the dashboard and Detections page fill up.
Next: npm run live   (keeps the company active in real time)`);
}
