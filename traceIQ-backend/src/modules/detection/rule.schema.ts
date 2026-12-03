import { z } from 'zod';

// =============================================================================
// The detection rule language
// =============================================================================
// A rule is DATA: a small JSON description that an admin can edit and that is checked
// before it is saved. Nothing in it is ever executed as code, so a tenant can never
// run anything on our servers by writing a rule. The same description is what an AI
// can later draft (and what a backtest replays), because every field is validated.
//
// Three shapes:
//   single    one event matches            e.g. an export of more than 1,000 records
//   threshold N matching events in a window e.g. 5 failed logins in 10 minutes
//   sequence  A (at least N times), then B  e.g. 3 failed logins, then a successful one
// Every rule is evaluated per actor (the person or service that did the thing).

// MITRE ATT&CK tactics we tag rules with (https://attack.mitre.org/tactics/enterprise/).
export const TACTICS = [
  'Initial Access', 'Persistence', 'Privilege Escalation', 'Defense Evasion',
  'Credential Access', 'Discovery', 'Lateral Movement', 'Collection', 'Exfiltration', 'Impact',
] as const;
export type Tactic = typeof TACTICS[number];

export const ROLES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'AUDITOR', 'ANALYST', 'VIEWER'] as const;

const scalar = z.union([z.string().max(200), z.number(), z.boolean()]);
const listItem = z.union([z.string().max(200), z.number()]);

// One test on a field inside the event's `metadata`, e.g. recordsCount > 1000.
export const conditionSchema = z.object({
  // Dotted path inside metadata ("recordsCount", "geo.country").
  field: z.string().max(80).regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/, 'Use letters, digits, _ and dots'),
  op: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'in', 'contains']),
  value: z.union([scalar, z.array(listItem).min(1).max(50)]),
}).strict().superRefine((c, ctx) => {
  const numeric = c.op === 'gt' || c.op === 'gte' || c.op === 'lt' || c.op === 'lte';
  if (numeric && typeof c.value !== 'number') ctx.addIssue({ code: 'custom', path: ['value'], message: `"${c.op}" needs a number` });
  if (c.op === 'in' && !Array.isArray(c.value)) ctx.addIssue({ code: 'custom', path: ['value'], message: '"in" needs a list of values' });
  if (c.op === 'contains' && typeof c.value !== 'string') ctx.addIssue({ code: 'custom', path: ['value'], message: '"contains" needs text' });
  if ((c.op === 'eq' || c.op === 'neq') && Array.isArray(c.value)) ctx.addIssue({ code: 'custom', path: ['value'], message: `"${c.op}" needs a single value` });
});

// Which events a rule looks at. Every field that is set must match.
export const eventFilterSchema = z.object({
  actions: z.array(z.string().trim().min(1).max(100)).min(1).max(20).optional(),
  resourceType: z.string().trim().min(1).max(100).optional(),
  sourceService: z.string().trim().min(1).max(100).optional(),
  metadata: z.array(conditionSchema).max(5).optional(),
  // People or service accounts the rule must ignore (e.g. a nightly export job).
  excludeActors: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
}).strict();
export type EventFilter = z.infer<typeof eventFilterSchema>;

// After an alert, the same rule stays quiet for this actor for this long.
const cooldown = z.number().int().min(60).max(7 * 24 * 3600).default(3600);
const windowSeconds = z.number().int().min(10).max(24 * 3600);

const singleSchema = z.object({
  type: z.literal('single'),
  match: eventFilterSchema,
  // Only people with one of these roles (read from our database, never from the event itself).
  actorRoles: z.array(z.enum(ROLES)).min(1).optional(),
  // Fire only OUTSIDE [start, end) o'clock in the workspace's time zone, e.g. 8 to 19.
  outsideHours: z.object({ start: z.number().int().min(0).max(23), end: z.number().int().min(1).max(24) })
    .strict().refine(h => h.start < h.end, { message: 'start must be before end' }).optional(),
  cooldownSeconds: cooldown,
}).strict();

const thresholdSchema = z.object({
  type: z.literal('threshold'),
  match: eventFilterSchema,
  count: z.number().int().min(2).max(1000),
  windowSeconds,
  cooldownSeconds: cooldown,
}).strict();

const sequenceSchema = z.object({
  type: z.literal('sequence'),
  first: eventFilterSchema.extend({ minCount: z.number().int().min(1).max(100).default(1) }).strict(),
  then: eventFilterSchema,
  windowSeconds,
  cooldownSeconds: cooldown,
}).strict();

export const ruleDefinitionSchema = z.discriminatedUnion('type', [singleSchema, thresholdSchema, sequenceSchema])
  .superRefine((d, ctx) => {
    if (d.type === 'single') {
      const f = d.match;
      const constrained = f.actions || f.resourceType || f.sourceService || f.metadata?.length || d.actorRoles || d.outsideHours;
      if (!constrained) ctx.addIssue({ code: 'custom', path: ['match'], message: 'A rule that matches every event would alert on everything. Add an action, a condition, a role or hours.' });
    }
    if (d.type === 'threshold' && !d.match.actions) ctx.addIssue({ code: 'custom', path: ['match', 'actions'], message: 'Choose which actions to count' });
    if (d.type === 'sequence') {
      if (!d.first.actions) ctx.addIssue({ code: 'custom', path: ['first', 'actions'], message: 'Choose the first step\'s actions' });
      if (!d.then.actions) ctx.addIssue({ code: 'custom', path: ['then', 'actions'], message: 'Choose the second step\'s actions' });
    }
  });
export type RuleDefinition = z.infer<typeof ruleDefinitionSchema>;

// What the API accepts to create a rule (and, all optional, to update one).
export const ruleBodySchema = z.object({
  title: z.string().trim().min(3, 'Give the rule a name (at least 3 characters)').max(80, 'The name can be at most 80 characters'),
  description: z.string().trim().min(3, 'Say what the rule catches (at least 3 characters)').max(400, 'The description can be at most 400 characters'),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  tactic: z.enum(TACTICS).nullable().optional(),
  enabled: z.boolean().optional(),
  definition: ruleDefinitionSchema,
}).strict();
export type RuleBody = z.infer<typeof ruleBodySchema>;

export const ruleUpdateSchema = ruleBodySchema.partial().strict();
export type RuleUpdate = z.infer<typeof ruleUpdateSchema>;
