import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { csvCell } from '../src/utils/csv';
import { eventIdForKey } from '../src/utils/idempotency';
import { requireApiKey, requirePermissionForPeople, requirePermission } from '../src/middlewares/rbac.middleware';
import { Permission } from '../src/types/rbac.types';
import { eventIdsInToolResults, toolCallsMade } from '../src/modules/ai/nodes/reporter.node';
import { timeRange, eventList } from '../src/modules/ai/tools/ai.tools';
import { DetectionEngine } from '../src/modules/detection/detection.engine';

// ── CSV export ────────────────────────────────────────────────────────────────

test('CSV cells that would run as spreadsheet formulas are neutralised', () => {
  assert.equal(csvCell('=HYPERLINK("http://evil","click")'), `"'=HYPERLINK(""http://evil"",""click"")"`);
  assert.equal(csvCell('+1'), `"'+1"`);
  assert.equal(csvCell('-2'), `"'-2"`);
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(csvCell('alice@acme.com'), '"alice@acme.com"', 'a normal value is unchanged');
});

// ── Idempotency keys ──────────────────────────────────────────────────────────

test('the same idempotency key always gives the same event ID, and it is a valid UUID', () => {
  const a = eventIdForKey('tenant-1', 'order-42');
  assert.equal(a, eventIdForKey('tenant-1', 'order-42'), 'a retry maps to the same event');
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, eventIdForKey('tenant-1', 'order-43'), 'different key, different event');
});

test('two companies using the same key never get the same event ID', () => {
  assert.notEqual(eventIdForKey('tenant-1', 'order-42'), eventIdForKey('tenant-2', 'order-42'));
});

// ── Permissions ───────────────────────────────────────────────────────────────

// Runs one Express middleware with a fake request; returns the error it raised, if any.
function run(middleware: (req: any, res: any, next: () => void) => void, req: object): Error | 'next' {
  try {
    let called = false;
    middleware(req, {}, () => { called = true; });
    return called ? 'next' : new Error('next() was not called');
  } catch (err) {
    return err as Error;
  }
}

const viewer = { user: { role: 'VIEWER', permissions: [Permission.VIEW_DASHBOARD] } };
const analyst = { user: { role: 'ANALYST', permissions: [Permission.VIEW_EVENTS, Permission.VIEW_DASHBOARD, Permission.MANAGE_DETECTIONS] } };
const apiKeyRequest = {}; // authMiddleware sets req.tenant only; no req.user for an API key

test('only the API key can send events, not a dashboard login', () => {
  assert.equal(run(requireApiKey, apiKeyRequest), 'next');
  assert.match(String(run(requireApiKey, analyst)), /API key/);
});

test('reading the audit log needs VIEW_EVENTS for a person, but the API key may read its own log', () => {
  const canView = requirePermissionForPeople(Permission.VIEW_EVENTS);
  assert.equal(run(canView, analyst), 'next');
  assert.equal(run(canView, apiKeyRequest), 'next');
  assert.match(String(run(canView, viewer)), /VIEW_EVENTS/);
});

test('changing an alert status needs MANAGE_DETECTIONS', () => {
  const canTriage = requirePermission(Permission.MANAGE_DETECTIONS);
  assert.equal(run(canTriage, analyst), 'next');
  assert.match(String(run(canTriage, viewer)), /MANAGE_DETECTIONS/);
});

// ── AI: citations, traces, tool time ranges ───────────────────────────────────

test('only event IDs the tools really returned count as citations', () => {
  const messages = [
    new ToolMessage({ tool_call_id: '1', content: JSON.stringify({ events: [{ id: 'evt-1' }, { id: 'evt-2' }] }) }),
    new ToolMessage({ tool_call_id: '2', content: JSON.stringify([{ id: 'det-1', supportingEventIds: ['evt-3'] }]) }),
    new ToolMessage({ tool_call_id: '3', content: 'not json' }),
  ];
  const known = eventIdsInToolResults(messages);
  assert.deepEqual([...known].sort(), ['evt-1', 'evt-2', 'evt-3']);
  assert.equal(known.has('det-1'), false, 'an alert ID is not an event ID');
  assert.equal(known.has('evt-invented'), false);
});

test('the tool calls the investigator made are recorded in order', () => {
  const messages = [
    new AIMessage({ content: '', tool_calls: [{ id: 'a', name: 'get_detections', args: { actor: 'x@y.com' } }] }),
    new AIMessage({ content: '', tool_calls: [{ id: 'b', name: 'get_timeline', args: { actor: 'x@y.com', limit: 20 } }] }),
  ];
  assert.deepEqual(toolCallsMade(messages), [
    { name: 'get_detections', args: { actor: 'x@y.com' } },
    { name: 'get_timeline', args: { actor: 'x@y.com', limit: 20 } },
  ]);
});

test('AI tool time ranges ignore invalid dates instead of failing', () => {
  assert.deepEqual(timeRange(), {});
  assert.deepEqual(timeRange('not a date'), {});
  const r = timeRange('2026-11-24T00:00:00Z', '2026-11-25T00:00:00Z') as { createdAt: { gte: Date; lte: Date } };
  assert.equal(r.createdAt.gte.toISOString(), '2026-11-24T00:00:00.000Z');
  assert.equal(r.createdAt.lte.toISOString(), '2026-11-25T00:00:00.000Z');
});

test('tool results say when more events matched than were returned', () => {
  assert.equal(JSON.parse(eventList([{ id: 'a' }], true)).moreAvailable, true);
  assert.equal(JSON.parse(eventList([{ id: 'a' }], false)).note, undefined);
});

// ── Webhooks can never crash the worker ───────────────────────────────────────

test('a failing webhook does not become an unhandled rejection', async () => {
  const saved: unknown[] = [];
  const engine = new DetectionEngine(
    { eval: async () => 0, set: async () => 'OK', del: async () => 1 } as any,
    [{
      name: 'ALWAYS', description: '', severity: 'LOW', enabled: true,
      evaluate: async () => ({
        ruleName: 'ALWAYS', ruleDescription: '', severity: 'LOW', actor: 'a@b.com',
        supportingEventIds: ['e1'], cooldownKey: 'k', cooldownSeconds: 60,
      }),
    }],
    {
      saveDetection: async data => { saved.push(data); return { id: 'd1', ...data }; },
      fireWebhook: async () => { throw new Error('webhook database lookup failed'); },
    },
  );

  // If the rejection escaped, Node's test runner would fail this file for it.
  await engine.runDetections({
    id: 'e1', occurredAt: new Date(), tenantId: 't1', actor: 'a@b.com',
    action: 'X', resourceType: 'r', resourceId: '1', sourceService: 'S',
  });
  await new Promise(resolve => setTimeout(resolve, 20)); // let the webhook promise settle
  assert.equal(saved.length, 1, 'the alert is still saved');
});
