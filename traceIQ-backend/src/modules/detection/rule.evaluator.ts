import { DetectionSeverity } from '@prisma/client';
import { AuditEventJobData, DetectionContext, DetectionRule, TriggerResult } from './detection.types';
import { EventFilter, RuleDefinition } from './rule.schema';
import type { WindowEntry } from './rule.store';
import { hourInTimeZone } from '../../utils/time.utils';

// =============================================================================
// The generic rule evaluator: turns a rule's DATA into something the engine can run.
// Everything stateful goes through ctx.store, so the same code serves live traffic
// (Redis) and a backtest (memory).
// =============================================================================

// Failures/events are kept a bit longer than one window, so an event that is processed late
// (out of order) still finds the earlier ones it belongs with.
const SLACK_MS = 20 * 60 * 1000;
const MAX_SUPPORTING_EVENTS = 200; // an alert row doesn't need thousands of ids

// ── Matching one event against a filter ──────────────────────────────────────

function getPath(obj: unknown, path: string): unknown {
  let current: unknown = obj;
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

type Condition = NonNullable<EventFilter['metadata']>[number];

export function conditionHolds(c: Condition, metadata: unknown): boolean {
  const actual = getPath(metadata, c.field);
  switch (c.op) {
    // Numeric comparisons need a real number on both sides: "1500" (text) never counts as 1500.
    case 'gt':  return typeof actual === 'number' && typeof c.value === 'number' && actual > c.value;
    case 'gte': return typeof actual === 'number' && typeof c.value === 'number' && actual >= c.value;
    case 'lt':  return typeof actual === 'number' && typeof c.value === 'number' && actual < c.value;
    case 'lte': return typeof actual === 'number' && typeof c.value === 'number' && actual <= c.value;
    case 'eq':  return actual !== undefined && actual === c.value;
    case 'neq': return actual !== undefined && actual !== c.value;
    case 'in':  return Array.isArray(c.value) && (typeof actual === 'string' || typeof actual === 'number') && (c.value as (string | number)[]).includes(actual);
    case 'contains':
      return typeof actual === 'string' && typeof c.value === 'string' && actual.toLowerCase().includes(c.value.toLowerCase());
  }
}

export function matchesFilter(f: EventFilter, event: AuditEventJobData): boolean {
  if (f.actions && !f.actions.includes(event.action)) return false;
  if (f.resourceType && event.resourceType !== f.resourceType) return false;
  if (f.sourceService && event.sourceService !== f.sourceService) return false;
  if (f.excludeActors?.some(a => a.toLowerCase() === event.actor.toLowerCase())) return false;
  if (f.metadata?.some(c => !conditionHolds(c, event.metadata))) return false;
  return true;
}

// ── Windows ──────────────────────────────────────────────────────────────────

/**
 * Given the events in a window (time-ordered or not) and the time of the one being checked,
 * returns the IDs in the busiest window of `windowMs` that CONTAINS that event. Checking every
 * such window — not just "the window before it" — gives the same result whichever order the
 * events are processed in (the worker runs jobs in parallel).
 */
export function largestWindowEntries(entries: WindowEntry[], eventTime: number, windowMs: number): WindowEntry[] {
  const sorted = [...entries].sort((a, b) => a.time - b.time);
  let best: WindowEntry[] = [];
  let end = 0;
  // Slide a window [sorted[start].time, sorted[start].time + windowMs] across the list.
  for (let start = 0; start < sorted.length; start++) {
    if (end < start) end = start;
    while (end + 1 < sorted.length && sorted[end + 1]!.time - sorted[start]!.time <= windowMs) end++;
    const window = sorted.slice(start, end + 1);
    const containsThis = sorted[start]!.time <= eventTime && eventTime <= sorted[end]!.time;
    if (containsThis && window.length > best.length) best = window;
  }
  return best;
}

/** Same, for events as Redis returns them WITH SCORES ([id1, time1, id2, time2, ...]). */
export function largestWindowContaining(flat: string[], eventTime: number, windowMs = 10 * 60 * 1000): string[] {
  const entries: WindowEntry[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) entries.push({ id: flat[i]!, time: Number(flat[i + 1]) });
  return largestWindowEntries(entries, eventTime, windowMs).map(e => e.id);
}

/**
 * "A at least minCount times, then B within the window." Looks for a B event with at least
 * minCount earlier A events inside the window before it, where the event being processed is
 * the B or one of those As. Looking both ways means a late-processed A or B still completes the pair.
 */
export function sequenceMatch(
  a: WindowEntry[], b: WindowEntry[], windowMs: number, minCount: number, current: { id: string },
): { ids: string[] } | null {
  const bs = [...b].sort((x, y) => x.time - y.time);
  for (const bEntry of bs) {
    const group = a
      .filter(x => x.id !== bEntry.id && x.time <= bEntry.time && bEntry.time - x.time <= windowMs)
      .sort((x, y) => x.time - y.time);
    if (group.length < minCount) continue;
    if (bEntry.id !== current.id && !group.some(x => x.id === current.id)) continue;
    return { ids: [...group.map(x => x.id), bEntry.id] };
  }
  return null;
}

// "600" → "10 minutes", for alert text.
export function humanDuration(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? '' : 's'}`;
  if (seconds % 60 === 0) return `${seconds / 60} minute${seconds === 60 ? '' : 's'}`;
  return `${seconds} seconds`;
}

// ── Compiling a stored rule into something the engine can run ────────────────

export interface CompilableRule {
  id?: string;                 // stored rules have one; the code defaults use their key
  key: string;
  title: string;
  description: string;
  severity: DetectionSeverity;
  enabled: boolean;
  version?: number;
  definition: RuleDefinition;
}

export function compileRule(rule: CompilableRule): DetectionRule {
  const def = rule.definition;
  // Part of every Redis key. The version means an edited rule starts with clean state.
  const scope = `${rule.id ?? rule.key}:v${rule.version ?? 1}`;

  const result = (
    ctx: DetectionContext, text: string, supportingEventIds: string[], metadata: Record<string, any>,
  ): TriggerResult => ({
    ruleName: rule.key,
    ruleDescription: text,
    severity: rule.severity,
    actor: ctx.actor,
    supportingEventIds: supportingEventIds.slice(0, MAX_SUPPORTING_EVENTS),
    metadata,
    cooldownKey: `debounce:rule:${ctx.tenantId}:${scope}:${ctx.actor}`,
    cooldownSeconds: def.cooldownSeconds,
  });

  const stateKey = (ctx: DetectionContext, part = '') => `detect:rule:${ctx.tenantId}:${scope}:${ctx.actor}${part}`;

  const evaluate: DetectionRule['evaluate'] = async (event, ctx) => {
    const time = ctx.occurredAt.getTime();

    if (def.type === 'single') {
      if (!matchesFilter(def.match, event)) return null;

      // The two checks below read the database, so they come last, after the cheap ones.
      if (def.actorRoles) {
        const role = await ctx.lookup.actorRole(ctx.tenantId, ctx.actor);
        if (!role || !def.actorRoles.includes(role)) return null;
      }
      const meta: Record<string, any> = { action: event.action, resourceType: event.resourceType, resourceId: event.resourceId };
      for (const c of def.match.metadata ?? []) meta[c.field.replace(/\./g, '_')] = getPath(event.metadata, c.field);
      let text = `${rule.title}: ${event.action} on ${event.resourceType} ${event.resourceId}.`;
      if (def.outsideHours) {
        const timeZone = await ctx.lookup.timeZone(ctx.tenantId);
        const hour = hourInTimeZone(ctx.occurredAt, timeZone);
        if (hour >= def.outsideHours.start && hour < def.outsideHours.end) return null; // inside business hours
        meta['hourOfDay'] = hour;
        meta['timeZone'] = timeZone;
        text = `${rule.title}: ${event.action} at ${String(hour).padStart(2, '0')}:00 (${timeZone}).`;
      }
      return result(ctx, text, [ctx.eventId], meta);
    }

    if (def.type === 'threshold') {
      if (!matchesFilter(def.match, event)) return null;
      const windowMs = def.windowSeconds * 1000;
      // Every event within one window EITHER SIDE of this one: this event may be processed after
      // later ones (or before earlier ones), so looking both ways makes the answer order-independent.
      const entries = await ctx.store.record(stateKey(ctx), ctx.eventId, time, {
        keepMs: windowMs + SLACK_MS, from: time - windowMs, to: time + windowMs,
      });
      const window = largestWindowEntries(entries, time, windowMs);
      if (window.length < def.count) return null;
      return result(
        ctx,
        `${rule.title}: ${window.length} matching events within ${humanDuration(def.windowSeconds)} (limit ${def.count}).`,
        window.map(e => e.id),
        { eventCount: window.length, threshold: def.count, windowSeconds: def.windowSeconds },
      );
    }

    // sequence
    const isFirst = matchesFilter(def.first, event);
    const isThen = matchesFilter(def.then, event);
    if (!isFirst && !isThen) return null;
    const windowMs = def.windowSeconds * 1000;
    const keepMs = windowMs + SLACK_MS;
    const range = { keepMs, from: time - windowMs, to: time + windowMs };
    if (isFirst) await ctx.store.record(stateKey(ctx, ':first'), ctx.eventId, time, range);
    if (isThen) await ctx.store.record(stateKey(ctx, ':then'), ctx.eventId, time, range);
    const [firsts, thens] = await Promise.all([
      ctx.store.peek(stateKey(ctx, ':first'), range.from, range.to),
      ctx.store.peek(stateKey(ctx, ':then'), range.from, range.to),
    ]);
    const minCount = def.first.minCount ?? 1;
    const match = sequenceMatch(firsts, thens, windowMs, minCount, { id: ctx.eventId });
    if (!match) return null;
    return result(
      ctx,
      `${rule.title}: ${minCount > 1 ? `${minCount}+ ` : ''}${(def.first.actions ?? []).join('/')} followed by ${(def.then.actions ?? []).join('/')} within ${humanDuration(def.windowSeconds)}.`,
      match.ids,
      { steps: match.ids.length, windowSeconds: def.windowSeconds },
    );
  };

  return { name: rule.key, description: rule.description, severity: rule.severity, enabled: rule.enabled, evaluate };
}
