import { api } from './axios';
import type { Severity } from './rules.api';

// ── Shapes (mirror traceIQ-backend/src/services/incident.service.ts) ─────────────────

export type IncidentStatus = 'OPEN' | 'INVESTIGATING' | 'RESOLVED';
export type Resolution = 'CONFIRMED' | 'FALSE_POSITIVE';
export type RiskBand = 'LOW' | 'ELEVATED' | 'HIGH' | 'CRITICAL';

export interface Risk { score: number; band: RiskBand }

export interface Person { id: string; email: string }

export interface IncidentSummary {
  id: string;
  number: number;
  code: string;          // INC-0042
  title: string;
  actor: string;
  status: IncidentStatus;
  resolution: Resolution | null;
  severity: Severity;
  assignee: Person | null;
  alertCount: number;
  rules: { key: string; title: string; tactic: string | null }[];
  firstAlertAt: string;
  lastAlertAt: string;
  resolvedAt: string | null;
  risk: Risk;
}

export interface CaseAlert {
  id: string;
  ruleKey: string;
  ruleTitle: string;
  tactic: string | null;
  description: string;
  severity: Severity;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  triggeredAt: string;
  supportingEventIds: string[];
}

export interface CaseEvent {
  id: string;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  sourceService: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export type ActivityType = 'OPENED' | 'ALERT_ADDED' | 'STATUS_CHANGED' | 'ASSIGNED' | 'NOTE';

export interface Activity {
  id: string;
  type: ActivityType;
  userEmail: string | null;
  data: { body?: string; from?: string; to?: string; resolution?: Resolution; assignee?: string | null; ruleName?: string; severity?: string } | null;
  createdAt: string;
}

export interface RiskContribution {
  detectionId: string;
  ruleName: string;
  ruleTitle: string;
  severity: Severity;
  status: string;
  triggeredAt: string;
  points: number;
}

export interface RiskExplained extends Risk {
  breadth: number;
  distinctRules: number;
  contributions: RiskContribution[];
}

export interface IncidentDetail extends Omit<IncidentSummary, 'alertCount' | 'rules' | 'risk'> {
  createdAt: string;
  tactics: string[];
  alerts: CaseAlert[];
  events: CaseEvent[];
  activity: Activity[];
  risk: RiskExplained;
}

export interface Assignee { id: string; email: string; role: string }

export interface RiskRow { actor: string; score: number; band: RiskBand; alertCount: number; distinctRules: number }

export type IncidentFilter = 'ACTIVE' | IncidentStatus;

export const incidentsApi = {
  list: async (params: { status?: IncidentFilter; assignee?: 'me'; actor?: string; cursor?: string; limit?: number }) => {
    const { data } = await api.get('/api/v1/incidents', { params });
    return data as { data: IncidentSummary[]; meta: { hasMore: boolean; nextCursor: string | null } };
  },
  summary: async (): Promise<{ open: number; investigating: number; resolved: number }> =>
    (await api.get('/api/v1/incidents/summary')).data.data,
  get: async (id: string): Promise<IncidentDetail> => (await api.get(`/api/v1/incidents/${id}`)).data.data,
  assignees: async (): Promise<Assignee[]> => (await api.get('/api/v1/incidents/assignees')).data.data,
  // Status, resolution and assignment all go through one PATCH; the updated case comes back.
  update: async (id: string, body: { status?: IncidentStatus; resolution?: Resolution; assigneeId?: string | null }): Promise<IncidentDetail> =>
    (await api.patch(`/api/v1/incidents/${id}`, body)).data.data,
  addNote: async (id: string, body: string): Promise<IncidentDetail> =>
    (await api.post(`/api/v1/incidents/${id}/notes`, { body })).data.data,
};

export const riskApi = {
  top: async (limit = 5): Promise<RiskRow[]> => (await api.get('/api/v1/risk/actors', { params: { limit } })).data.data,
  actor: async (actor: string): Promise<RiskExplained> =>
    (await api.get(`/api/v1/risk/actors/${encodeURIComponent(actor)}`)).data.data,
};
