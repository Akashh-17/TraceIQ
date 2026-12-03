// Talks to TraceIQ's public API, the same way any customer's backend would:
// POST /api/v1/events/batch with the company's API key.

import { randomUUID } from 'node:crypto';
import type { ApiEvent } from './event.ts';

export interface Connection {
  apiUrl: string; // e.g. http://localhost:3000
  apiKey: string; // the tk_live_... key shown once at signup
}

export interface BatchResult {
  accepted: number;
  rejected: { index: number; errors: { field: string; message: string }[] }[];
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// The key is read from --key or the TRACEIQ_API_KEY environment variable.
// (An environment variable keeps the key out of your shell history.)
export function connectionFrom(args: { api?: string; key?: string }): Connection {
  const apiKey = args.key ?? process.env['TRACEIQ_API_KEY'];
  if (!apiKey) {
    throw new Error('No API key. Pass --key tk_live_... or set the TRACEIQ_API_KEY environment variable '
      + '(the key is shown once when you sign up to TraceIQ, or roll a new one on the Integration page).');
  }
  return { apiUrl: (args.api ?? process.env['TRACEIQ_API_URL'] ?? 'http://localhost:3000').replace(/\/$/, ''), apiKey };
}

/**
 * Sends up to 500 events and waits until TraceIQ has accepted them.
 *
 * - 503 (queue full): waits the Retry-After time and sends the same batch again —
 *   TraceIQ stored nothing from it, so this can't create duplicates.
 * - TraceIQ unreachable: retries with a growing pause (2s, 4s, ... up to 30s).
 * - 401: stops — the key is wrong and retrying won't help.
 * `onWait` is told about each pause so the caller can show it.
 */
export async function sendBatch(
  conn: Connection, events: ApiEvent[], onWait: (reason: string, seconds: number) => void = () => {},
): Promise<BatchResult> {
  let unreachablePause = 2;

  // Give every event a key BEFORE the first attempt, so every retry below sends the same
  // keys. If TraceIQ accepted a batch but the reply was lost (timeout, dropped
  // connection), the retry then lands on the same events instead of duplicating them.
  events = events.map(e => (e.idempotency_key ? e : { ...e, idempotency_key: randomUUID() }));

  for (;;) {
    let response: Response;
    try {
      response = await fetch(`${conn.apiUrl}/api/v1/events/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${conn.apiKey}` },
        body: JSON.stringify({ events }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      onWait(`TraceIQ is not reachable at ${conn.apiUrl}`, unreachablePause);
      await sleep(unreachablePause * 1000);
      unreachablePause = Math.min(unreachablePause * 2, 30);
      continue;
    }

    const body = await response.json().catch(() => ({})) as { message?: string; data?: BatchResult };

    if (response.status === 202) return body.data!;
    if (response.status === 503) {
      const seconds = Number(response.headers.get('retry-after')) || 5;
      onWait('TraceIQ\'s queue is full (it processes events at its own pace)', seconds);
      await sleep(seconds * 1000);
      continue;
    }
    if (response.status === 400 && body.data) return body.data; // every event in the batch was invalid
    if (response.status === 401) throw new Error('TraceIQ rejected the API key (401). Check --key / TRACEIQ_API_KEY.');
    throw new Error(`TraceIQ answered ${response.status}: ${body.message ?? response.statusText}`);
  }
}
