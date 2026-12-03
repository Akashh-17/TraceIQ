import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sendBatch } from '../src/client.ts';
import { makeEvent } from '../src/event.ts';

// A tiny stand-in for TraceIQ that answers with whatever responses we queue up.
async function fakeTraceIQ(responses: { status: number; body: object; headers?: Record<string, string> }[]) {
  const received: unknown[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      received.push({ auth: req.headers.authorization, body: JSON.parse(body) });
      const next = responses.shift()!;
      res.writeHead(next.status, { 'Content-Type': 'application/json', ...next.headers });
      res.end(JSON.stringify(next.body));
    });
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return { conn: { apiUrl: `http://127.0.0.1:${port}`, apiKey: 'tk_live_test' }, received, close: () => server.close() };
}

const events = [makeEvent('a@x.example', Date.now(), 'LOGIN_SUCCESS', 'AUTH_SERVICE', 'session', 's1')];

test('sends the batch with the API key and returns what TraceIQ accepted', async () => {
  const api = await fakeTraceIQ([{ status: 202, body: { data: { accepted: 1, rejected: [] } } }]);
  const result = await sendBatch(api.conn, events);
  api.close();
  assert.equal(result.accepted, 1);
  assert.equal(api.received.length, 1);
  assert.equal(api.received[0].auth, 'Bearer tk_live_test');
  // The events are sent as given, each with an idempotency key added.
  const sent = (api.received[0].body as { events: Record<string, unknown>[] }).events;
  assert.deepEqual(sent.map(({ idempotency_key, ...rest }) => rest), events);
  assert.ok(sent.every(e => typeof e['idempotency_key'] === 'string'), 'every event has a key');
});

test('when the queue is full (503), waits Retry-After and sends the same batch again', async () => {
  const api = await fakeTraceIQ([
    { status: 503, body: { message: 'queue full' }, headers: { 'Retry-After': '1' } },
    { status: 202, body: { data: { accepted: 1, rejected: [] } } },
  ]);
  const waits: number[] = [];
  const started = Date.now();
  const result = await sendBatch(api.conn, events, (_reason, seconds) => waits.push(seconds));
  api.close();
  assert.equal(result.accepted, 1);
  assert.deepEqual(waits, [1]);
  assert.ok(Date.now() - started >= 1000, 'really waited');
  assert.equal(api.received.length, 2, 'the same batch was sent twice: once refused, once accepted');
  const keys = (n: number) => (api.received[n].body as { events: { idempotency_key: string }[] }).events.map(e => e.idempotency_key);
  assert.deepEqual(keys(1), keys(0), 'the retry reuses the same keys, so it cannot create duplicates');
});

test('a rejected API key (401) stops with a clear error instead of retrying', async () => {
  const api = await fakeTraceIQ([{ status: 401, body: { message: 'Invalid API key' } }]);
  await assert.rejects(sendBatch(api.conn, events), /rejected the API key/);
  api.close();
  assert.equal(api.received.length, 1);
});

test('a batch where every event is invalid (400) returns the reasons', async () => {
  const rejected = [{ index: 0, errors: [{ field: 'actor', message: 'actor must be a valid email address' }] }];
  const api = await fakeTraceIQ([{ status: 400, body: { data: { accepted: 0, rejected } } }]);
  const result = await sendBatch(api.conn, events);
  api.close();
  assert.deepEqual(result, { accepted: 0, rejected });
});
