import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { DetectionEngine, DetectionDeps } from './detection.engine';
import { CompilableRule, compileRule } from './rule.evaluator';
import { MemoryRuleStore } from './rule.store';
import { MemoryLookup } from './rule.lookup';
import { AuditEventJobData } from './detection.types';

// =============================================================================
// Backtest: "what would this rule have caught in the last N days?"
// =============================================================================
// It is the REAL engine and the REAL evaluator. The only differences are the dry-run
// dependencies: state lives in memory instead of Redis, alerts are collected instead of
// saved, and no webhook is sent. Nothing a backtest does is visible to anyone else.

export const MAX_BACKTEST_DAYS = 90;
export const MAX_BACKTEST_EVENTS = 100_000; // a safety limit so one request can't pin the server
const BATCH = 2000;

export interface BacktestHit {
  actor: string;
  triggeredAt: string;
  severity: string;
  description: string;
  eventCount: number;
}

export interface BacktestResult {
  days: number;
  from: string;
  to: string;
  eventsScanned: number;
  truncated: boolean;     // true if the safety limit stopped the replay early (results cover only part of the period)
  alertCount: number;
  byActor: { actor: string; alerts: number; firstAt: string; lastAt: string }[]; // busiest first, top 10
  samples: BacktestHit[]; // the most recent alerts, newest first, up to 20
}

export async function backtestRule(input: {
  tenantId: string;
  rule: CompilableRule;
  days: number;
  now?: Date;
}): Promise<BacktestResult> {
  const { tenantId, rule } = input;
  const days = Math.min(Math.max(Math.trunc(input.days), 1), MAX_BACKTEST_DAYS);
  const to = input.now ?? new Date();
  const from = new Date(to.getTime() - days * 24 * 3600 * 1000);

  const [users, tenant] = await Promise.all([
    prisma.user.findMany({ where: { tenantId }, select: { email: true, role: true } }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { timeZone: true } }),
  ]);
  const lookup = new MemoryLookup(new Map<string, Role>(users.map(u => [u.email, u.role])), tenant?.timeZone ?? 'UTC');

  const hits: BacktestHit[] = [];
  const deps: DetectionDeps = {
    saveDetection: async data => {
      hits.push({
        actor: data.actor,
        triggeredAt: data.triggeredAt.toISOString(),
        severity: data.severity,
        description: data.ruleDescription,
        eventCount: data.supportingEventIds.length,
      });
      return { id: 'dry-run', ...data };
    },
    fireWebhook: async () => {},
  };
  // Forced on: a rule that is switched off can still be backtested.
  const engine = new DetectionEngine(new MemoryRuleStore(), [compileRule({ ...rule, enabled: true })], deps, lookup);

  let scanned = 0;
  let truncated = false;
  let cursor: string | undefined;
  while (true) {
    const rows = await prisma.auditEvent.findMany({
      where: { tenantId, createdAt: { gte: from, lte: to } },
      // Oldest first: the replay must see events in the order they happened.
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: BATCH,
      ...(cursor && { skip: 1, cursor: { id: cursor } }),
      // Not the embedding: it is large and rules never read it.
      select: { id: true, actor: true, action: true, resourceType: true, resourceId: true, sourceService: true, metadata: true, createdAt: true },
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      if (scanned >= MAX_BACKTEST_EVENTS) { truncated = true; break; }
      scanned++;
      const event: AuditEventJobData = {
        id: row.id, tenantId, actor: row.actor, action: row.action,
        resourceType: row.resourceType, resourceId: row.resourceId, sourceService: row.sourceService,
        metadata: (row.metadata as Record<string, any> | null) ?? undefined,
        occurredAt: row.createdAt,
      };
      try {
        await engine.runDetections(event);
      } catch {
        // The engine reports a failing rule by throwing so the live queue retries. In a replay
        // there is nothing to retry; an event the rule can't evaluate simply doesn't count.
      }
    }
    if (truncated || rows.length < BATCH) break;
    cursor = rows[rows.length - 1]!.id;
  }

  const perActor = new Map<string, { alerts: number; firstAt: string; lastAt: string }>();
  for (const hit of hits) {
    const entry = perActor.get(hit.actor);
    if (!entry) perActor.set(hit.actor, { alerts: 1, firstAt: hit.triggeredAt, lastAt: hit.triggeredAt });
    else {
      entry.alerts++;
      if (hit.triggeredAt < entry.firstAt) entry.firstAt = hit.triggeredAt;
      if (hit.triggeredAt > entry.lastAt) entry.lastAt = hit.triggeredAt;
    }
  }

  return {
    days,
    from: from.toISOString(),
    to: to.toISOString(),
    eventsScanned: scanned,
    truncated,
    alertCount: hits.length,
    byActor: [...perActor].map(([actor, v]) => ({ actor, ...v })).sort((a, b) => b.alerts - a.alerts).slice(0, 10),
    samples: [...hits].sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt)).slice(0, 20),
  };
}
