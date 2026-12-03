import { api } from './axios';

// ── Shapes (mirror traceIQ-backend/src/modules/detection/rule.schema.ts) ─────────────

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH';
export type ConditionOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'in' | 'contains';
export type ConditionValue = string | number | boolean | (string | number)[];

export interface Condition { field: string; op: ConditionOp; value: ConditionValue }

export interface EventFilter {
  actions?: string[];
  resourceType?: string;
  sourceService?: string;
  metadata?: Condition[];
  excludeActors?: string[];
}

export type RuleDefinition =
  | { type: 'single'; match: EventFilter; actorRoles?: string[]; outsideHours?: { start: number; end: number }; cooldownSeconds: number }
  | { type: 'threshold'; match: EventFilter; count: number; windowSeconds: number; cooldownSeconds: number }
  | { type: 'sequence'; first: EventFilter & { minCount: number }; then: EventFilter; windowSeconds: number; cooldownSeconds: number };

export interface Rule {
  id: string;
  key: string;
  title: string;
  description: string;
  severity: Severity;
  tactic: string | null;
  enabled: boolean;
  builtin: boolean;
  definition: RuleDefinition;
  version: number;
  updatedAt: string;
  firedLast7Days: number;
  lastFiredAt: string | null;
}

export interface LibraryRule {
  key: string;
  title: string;
  description: string;
  severity: Severity;
  tactic?: string | null;
  definition: RuleDefinition;
  installed: boolean;
}

export interface RuleBody {
  title: string;
  description: string;
  severity: Severity;
  tactic: string | null;
  enabled?: boolean;
  definition: RuleDefinition;
}

export interface BacktestResult {
  days: number;
  from: string;
  to: string;
  eventsScanned: number;
  truncated: boolean;
  alertCount: number;
  byActor: { actor: string; alerts: number; firstAt: string; lastAt: string }[];
  samples: { actor: string; triggeredAt: string; severity: string; description: string; eventCount: number }[];
}

export const TACTICS = [
  'Initial Access', 'Persistence', 'Privilege Escalation', 'Defense Evasion',
  'Credential Access', 'Discovery', 'Lateral Movement', 'Collection', 'Exfiltration', 'Impact',
] as const;

// The form's own names for fields, so an error says "Name" and not "title".
const FIELD_LABEL: Record<string, string> = {
  title: 'Name', description: 'What it catches', actions: 'Actions', count: 'Number of events',
  windowSeconds: 'Window', cooldownSeconds: 'Quiet period', minCount: 'Times', field: 'Detail name',
  value: 'Value', start: 'Business hours', end: 'Business hours', resourceType: 'Resource type',
  sourceService: 'Service', excludeActors: 'Ignore these people', actorRoles: 'Roles',
};

// "Too small: expected number to be >=2" → "must be at least 2"
function plainly(message: string): string {
  const small = message.match(/^Too small: expected \w+ to (?:be|have) >=?\s*(\d+)/);
  if (small) return `must be at least ${small[1]}`;
  const big = message.match(/^Too big: expected \w+ to (?:be|have) <=?\s*(\d+)/);
  if (big) return `must be at most ${big[1]}`;
  if (/^Invalid input/.test(message)) return 'is not valid';
  return message;
}

// The server's validation messages ({ field, message }[]), as a readable list.
export function validationMessages(error: unknown): string[] {
  const data = (error as { response?: { data?: { message?: string; errors?: { field: string; message: string }[] } } })?.response?.data;
  if (data?.errors?.length) {
    return data.errors.map(e => {
      const text = plainly(e.message);
      // A full sentence ("Choose which actions to count") stands alone; a fragment
      // ("must be at least 3") needs to say what it is about.
      if (!/^[a-z]/.test(text)) return text;
      return `${FIELD_LABEL[e.field.split('.').pop() ?? ''] ?? 'This field'} ${text}`;
    });
  }
  return [data?.message ?? 'Something went wrong. Try again.'];
}

export const rulesApi = {
  list: async (): Promise<Rule[]> => (await api.get('/api/v1/rules')).data.data,
  library: async (): Promise<LibraryRule[]> => (await api.get('/api/v1/rules/library')).data.data,
  addFromLibrary: async (templateId: string): Promise<Rule> => (await api.post('/api/v1/rules', { templateId })).data.data,
  create: async (body: RuleBody): Promise<Rule> => (await api.post('/api/v1/rules', body)).data.data,
  update: async (id: string, body: Partial<RuleBody>): Promise<Rule> => (await api.patch(`/api/v1/rules/${id}`, body)).data.data,
  remove: async (id: string): Promise<void> => { await api.delete(`/api/v1/rules/${id}`); },
  backtest: async (input: { days: number; ruleId?: string; draft?: { title: string; severity: Severity; definition: RuleDefinition } }): Promise<BacktestResult> =>
    (await api.post('/api/v1/rules/backtest', input)).data.data,
};
