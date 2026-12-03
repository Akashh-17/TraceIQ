import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { verifyReport } from '../src/modules/ai/evidence';
import { createInvestigationGraph } from '../src/modules/ai/graph/investigation.graph';
import { FALLBACK_PLAN } from '../src/modules/ai/nodes/planner.node';
import { incidentContext, threadHistory } from '../src/modules/ai/context';
import { describeToolCall, summarizeToolResult } from '../src/modules/ai/tool.labels';
import type { AgentEvent, AgentLlm, ReportDraft } from '../src/modules/ai/agent.types';

const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';

// ── verifier ───────────────────────────────────────────────────────────────────

test('a claim that cites a real event is kept', () => {
  const r = verifyReport({ summary: 's', recommendations: [], findings: [{ text: 'Exported data', evidenceEventIds: [E1] }] }, new Set([E1]), 1);
  assert.equal(r.findings.length, 1);
  assert.deepEqual(r.evidenceEventIds, [E1]);
  assert.equal(r.verification.dropped.length, 0);
});

test('invented citations are stripped, and a claim left with none is dropped and recorded', () => {
  const r = verifyReport({
    summary: 's', recommendations: [],
    findings: [
      { text: 'Real', evidenceEventIds: [E1, 'made-up-id'] },
      { text: 'Fabricated', evidenceEventIds: ['also-made-up'] },
      { text: 'Uncited', evidenceEventIds: [] },
    ],
  }, new Set([E1]), 2);
  assert.deepEqual(r.findings, [{ text: 'Real', evidenceEventIds: [E1] }]);
  assert.equal(r.verification.checked, 3);
  assert.equal(r.verification.kept, 1);
  assert.equal(r.verification.citationsRemoved, 2);
  assert.deepEqual(r.verification.dropped.map(d => d.text), ['Fabricated', 'Uncited']);
  assert.match(r.verification.dropped[0]!.reason, /do not exist/);
});

test('"nothing found" claims pass only if the agent actually searched', () => {
  const draft: ReportDraft = { summary: 's', recommendations: [], findings: [{ text: 'No exports found', evidenceEventIds: [], absence: true }] };
  assert.equal(verifyReport(draft, new Set(), 2).findings.length, 1);
  assert.equal(verifyReport(draft, new Set(), 0).findings.length, 0);
});

// ── the agent graph, with a scripted model and a fake tool (no network, no database) ──

const searchTool = tool(
  async () => JSON.stringify({ returned: 2, moreAvailable: false, events: [{ id: E1, action: 'LOGIN_FAILED' }, { id: E2, action: 'PERMISSION_CHANGED' }] }),
  { name: 'exact_search', description: 'search', schema: z.object({ actor: z.string().optional() }) },
);
const brokenTool = tool(
  async () => { throw new Error('database down'); },
  { name: 'get_timeline', description: 'timeline', schema: z.object({ actor: z.string().optional() }) },
);

function script(over: Partial<AgentLlm> = {}): AgentLlm {
  let turn = 0;
  return {
    plan: async () => ({ steps: ['Search their events', 'Write the report'] }),
    investigate: async () => (++turn === 1
      ? new AIMessage({ content: '', tool_calls: [{ id: 'c1', name: 'exact_search', args: { actor: 'a@x.com' } }] })
      : new AIMessage({ content: 'Saw two events.' })),
    report: async () => ({
      summary: 'Suspicious.',
      findings: [
        { text: 'Failed login then permission change', evidenceEventIds: [E1, E2] },
        { text: 'Downloaded the customer list', evidenceEventIds: ['not-a-real-event'] },
      ],
      recommendations: ['Reset their password'],
    }),
    ...over,
  };
}

async function run(llm: AgentLlm, tools = [searchTool]) {
  const events: AgentEvent[] = [];
  const state = await createInvestigationGraph('tenant-1', tools).invoke(
    { tenantId: 'tenant-1', query: 'What happened?', messages: [] } as any,
    { recursionLimit: 12, configurable: { runtime: { llm, emit: (e: AgentEvent) => events.push(e) } } },
  );
  return { state, events };
}

test('plans, investigates, writes and verifies: unsupported claims do not reach the final report', async () => {
  const { state, events } = await run(script());
  const report = state.finalReport;

  assert.deepEqual(report.findings.map((f: { text: string }) => f.text), ['Failed login then permission change']);
  assert.deepEqual(report.evidenceEventIds, [E1, E2]);
  assert.equal(report.verification.kept, 1);
  assert.equal(report.verification.dropped.length, 1);
  assert.deepEqual(report.toolCalls, [{ name: 'exact_search', args: { actor: 'a@x.com' } }]);

  // What the screen sees, in order: the plan, then each step starting and ending.
  const kinds = events.filter(e => e.type === 'step_end').map(e => (e as Extract<AgentEvent, { type: 'step_end' }>).step.kind);
  assert.deepEqual(kinds, ['plan', 'tool', 'report', 'verify']);
  assert.deepEqual((events.find(e => e.type === 'plan') as Extract<AgentEvent, { type: 'plan' }>).steps, ['Search their events', 'Write the report']);
  const tool = events.find(e => e.type === 'step_end' && e.step.kind === 'tool') as Extract<AgentEvent, { type: 'step_end' }>;
  assert.equal(tool.step.detail, '2 events');
});

test('if the planner fails the investigation still runs, with the standard plan', async () => {
  const { state, events } = await run(script({ plan: async () => { throw new Error('429') } }));
  assert.deepEqual(state.plan, FALLBACK_PLAN);
  assert.ok(state.finalReport.findings.length > 0);
  const planStep = events.find(e => e.type === 'step_end' && e.step.kind === 'plan') as Extract<AgentEvent, { type: 'step_end' }>;
  assert.equal(planStep.step.status, 'error');
});

test('a tool that fails is reported to the model and the run carries on', async () => {
  let turn = 0;
  const { state, events } = await run(script({
    investigate: async () => (++turn === 1
      ? new AIMessage({ content: '', tool_calls: [{ id: 'c1', name: 'get_timeline', args: { actor: 'a@x.com' } }] })
      : new AIMessage({ content: 'The timeline failed.' })),
  }), [brokenTool]);

  const toolMsg = state.messages.find((m: unknown) => m instanceof ToolMessage) as ToolMessage;
  assert.match(String(toolMsg.content), /Tool failed: database down/);
  const step = events.find(e => e.type === 'step_end' && e.step.kind === 'tool') as Extract<AgentEvent, { type: 'step_end' }>;
  assert.equal(step.step.status, 'error');
  // No events were ever returned, so nothing the reporter cites can survive.
  assert.equal(state.finalReport.findings.length, 0);
});

test('a model asking for a tool that does not exist is told so', async () => {
  let turn = 0;
  const { state } = await run(script({
    investigate: async () => (++turn === 1
      ? new AIMessage({ content: '', tool_calls: [{ id: 'c1', name: 'delete_everything', args: {} }] })
      : new AIMessage({ content: 'ok' })),
  }));
  const toolMsg = state.messages.find((m: unknown) => m instanceof ToolMessage) as ToolMessage;
  assert.match(String(toolMsg.content), /Unknown tool/);
});

test('the investigator is capped at three turns', async () => {
  let turns = 0;
  const { state } = await run(script({
    investigate: async () => { turns++; return new AIMessage({ content: '', tool_calls: [{ id: `c${turns}`, name: 'exact_search', args: {} }] }); },
  }));
  assert.equal(turns, 3);
  assert.ok(state.finalReport);
});

// ── context for the model, and labels for the screen ────────────────────────────

test('incident context lists the alerts; thread history carries earlier answers', () => {
  const text = incidentContext({
    number: 7, actor: 'a@x.com', status: 'OPEN', severity: 'HIGH',
    firstAlertAt: new Date('2026-12-01T10:00:00Z'), lastAlertAt: new Date('2026-12-01T10:30:00Z'),
    detections: [{ ruleName: 'BRUTE_FORCE', ruleDescription: '5 failed logins', severity: 'HIGH', status: 'OPEN', triggeredAt: new Date('2026-12-01T10:00:00Z') }],
  });
  assert.match(text, /INC-0007/);
  assert.match(text, /BRUTE_FORCE/);

  assert.equal(threadHistory([]), '');
  const h = threadHistory([{ query: 'Why the alert?', summary: 'Failed logins.', findings: ['5 failures'] }]);
  assert.match(h, /Earlier question 1: Why the alert\?/);
  assert.match(h, /- 5 failures/);
});

test('tool calls and results are described in plain words', () => {
  assert.equal(describeToolCall('get_detections', { actor: 'a@x.com' }), 'Reading alerts for a@x.com');
  assert.equal(describeToolCall('exact_search', { action: 'DATA_EXPORTED', actor: 'a@x.com' }), 'Searching events: DATA_EXPORTED by a@x.com');
  assert.equal(summarizeToolResult('exact_search', JSON.stringify({ events: [{}, {}], moreAvailable: true })), '2 events, more available');
  assert.equal(summarizeToolResult('get_detections', JSON.stringify([{}])), '1 alert');
  assert.equal(summarizeToolResult('exact_search', 'not json'), 'Returned text');
});
