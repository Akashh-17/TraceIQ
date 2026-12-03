import type { ConditionOp, ConditionValue, EventFilter, Rule, RuleBody, RuleDefinition, Severity } from '../../api/rules.api';

// =============================================================================
// The editor's form state, and the conversion to and from a rule definition.
// The form keeps everything as plain strings and numbers so typing never fights the
// types; only when you test or save is it turned into a definition (the server then
// validates it, and its messages are shown).
// =============================================================================

export interface ConditionDraft { field: string; op: ConditionOp; value: string }

export interface FilterDraft {
  actions: string;        // comma-separated action codes
  resourceType: string;
  sourceService: string;
  excludeActors: string;  // comma-separated emails
  conditions: ConditionDraft[];
}

export type RuleType = 'single' | 'threshold' | 'sequence';

export interface Draft {
  title: string;
  description: string;
  severity: Severity;
  tactic: string;          // '' = none
  type: RuleType;
  match: FilterDraft;      // single and threshold
  first: FilterDraft;      // sequence, step 1
  then: FilterDraft;       // sequence, step 2
  minCount: number;        // sequence: how many first steps
  count: number;           // threshold: how many events
  windowMinutes: number;   // threshold and sequence
  cooldownMinutes: number;
  actorRoles: string[];    // single: only these roles
  useHours: boolean;       // single: only outside business hours
  hoursStart: number;
  hoursEnd: number;
}

export const emptyFilter = (): FilterDraft => ({ actions: '', resourceType: '', sourceService: '', excludeActors: '', conditions: [] });

export const emptyDraft = (): Draft => ({
  title: '', description: '', severity: 'MEDIUM', tactic: '', type: 'threshold',
  match: emptyFilter(), first: emptyFilter(), then: emptyFilter(), minCount: 1, count: 5, windowMinutes: 10,
  cooldownMinutes: 60, actorRoles: [], useHours: false, hoursStart: 8, hoursEnd: 19,
});

const splitList = (s: string) => s.split(/[,\n]/).map(x => x.trim()).filter(Boolean);
const NUMBER = /^-?\d+(\.\d+)?$/;
const scalar = (s: string): string | number | boolean => (NUMBER.test(s) ? Number(s) : s === 'true' ? true : s === 'false' ? false : s);

function conditionValue(op: ConditionOp, raw: string): ConditionValue {
  const text = raw.trim();
  if (op === 'in') return splitList(text).map(x => (NUMBER.test(x) ? Number(x) : x));
  if (op === 'contains') return text;
  if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') return NUMBER.test(text) ? Number(text) : text;
  return scalar(text); // eq / neq: "5" is a number, "true" a boolean, anything else text
}

function filterOf(f: FilterDraft): EventFilter {
  const actions = splitList(f.actions);
  const exclude = splitList(f.excludeActors);
  const conditions = f.conditions.filter(c => c.field.trim());
  return {
    ...(actions.length && { actions }),
    ...(f.resourceType.trim() && { resourceType: f.resourceType.trim() }),
    ...(f.sourceService.trim() && { sourceService: f.sourceService.trim() }),
    ...(conditions.length && { metadata: conditions.map(c => ({ field: c.field.trim(), op: c.op, value: conditionValue(c.op, c.value) })) }),
    ...(exclude.length && { excludeActors: exclude }),
  };
}

export function draftToDefinition(d: Draft): RuleDefinition {
  const cooldownSeconds = Math.round(d.cooldownMinutes * 60);
  const windowSeconds = Math.round(d.windowMinutes * 60);
  if (d.type === 'threshold') return { type: 'threshold', match: filterOf(d.match), count: d.count, windowSeconds, cooldownSeconds };
  if (d.type === 'sequence') {
    return { type: 'sequence', first: { ...filterOf(d.first), minCount: d.minCount }, then: filterOf(d.then), windowSeconds, cooldownSeconds };
  }
  return {
    type: 'single',
    match: filterOf(d.match),
    ...(d.actorRoles.length && { actorRoles: d.actorRoles }),
    ...(d.useHours && { outsideHours: { start: d.hoursStart, end: d.hoursEnd } }),
    cooldownSeconds,
  };
}

export function draftToBody(d: Draft): RuleBody {
  return {
    title: d.title.trim(),
    description: d.description.trim(),
    severity: d.severity,
    tactic: d.tactic || null,
    definition: draftToDefinition(d),
  };
}

const textOf = (v: ConditionValue) => (Array.isArray(v) ? v.join(', ') : String(v));

function filterDraft(f: EventFilter | undefined): FilterDraft {
  return {
    actions: (f?.actions ?? []).join(', '),
    resourceType: f?.resourceType ?? '',
    sourceService: f?.sourceService ?? '',
    excludeActors: (f?.excludeActors ?? []).join(', '),
    conditions: (f?.metadata ?? []).map(c => ({ field: c.field, op: c.op, value: textOf(c.value) })),
  };
}

const minutes = (seconds: number) => Math.round((seconds / 60) * 100) / 100;

export function ruleToDraft(rule: Rule): Draft {
  const d = emptyDraft();
  d.title = rule.title;
  d.description = rule.description;
  d.severity = rule.severity;
  d.tactic = rule.tactic ?? '';
  d.type = rule.definition.type;
  d.cooldownMinutes = minutes(rule.definition.cooldownSeconds);
  const def = rule.definition;
  if (def.type === 'single') {
    d.match = filterDraft(def.match);
    d.actorRoles = def.actorRoles ?? [];
    if (def.outsideHours) { d.useHours = true; d.hoursStart = def.outsideHours.start; d.hoursEnd = def.outsideHours.end; }
  } else if (def.type === 'threshold') {
    d.match = filterDraft(def.match);
    d.count = def.count;
    d.windowMinutes = minutes(def.windowSeconds);
  } else {
    d.first = filterDraft(def.first);
    d.minCount = def.first.minCount;
    d.then = filterDraft(def.then);
    d.windowMinutes = minutes(def.windowSeconds);
  }
  return d;
}
