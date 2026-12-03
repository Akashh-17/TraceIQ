import { IncidentResolution, IncidentStatus } from '@prisma/client';
import { AppError } from '../middlewares/errorHandler';
import { incidentRepository, TRIAGE_ROLES, type IncidentListFilter } from '../models/incident.repository';
import { ruleRepository } from '../models/rule.repository';
import { userRepository } from '../models/user.repository';
import { riskService } from './risk.service';
import { incidentCode, incidentTitle, type Severity } from '../modules/detection/incident.correlate';

type RuleInfo = { title: string; tactic: string | null };

// Turns rule keys into what a person reads: the rule's title and its attack tactic.
async function ruleLookup(tenantId: string) {
  const rules = await ruleRepository.list(tenantId);
  const byKey = new Map<string, RuleInfo>(rules.map(r => [r.key, { title: r.title, tactic: r.tactic }]));
  // A deleted custom rule keeps its key on old alerts: show the key rather than nothing.
  return (key: string): RuleInfo => byKey.get(key) ?? { title: key, tactic: null };
}

export class IncidentService {
  async list(tenantId: string, filter: Omit<IncidentListFilter, 'tenantId' | 'limit'> & { limit: number }) {
    const rows = await incidentRepository.list({ ...filter, tenantId, limit: filter.limit + 1 });
    const hasMore = rows.length > filter.limit;
    const page = hasMore ? rows.slice(0, filter.limit) : rows;

    const [info, risks] = await Promise.all([
      ruleLookup(tenantId),
      riskService.forActors(tenantId, page.map(i => i.actor)),
    ]);

    const data = page.map(i => {
      const keys = [...new Set(i.detections.map(d => d.ruleName))];
      return {
        id: i.id,
        number: i.number,
        code: incidentCode(i.number),
        title: incidentTitle(i.detections.map(d => ({ title: info(d.ruleName).title, severity: d.severity as Severity }))),
        actor: i.actor,
        status: i.status,
        resolution: i.resolution,
        severity: i.severity,
        assignee: i.assignee,
        alertCount: i.detections.length,
        rules: keys.map(k => ({ key: k, ...info(k) })),
        firstAlertAt: i.firstAlertAt,
        lastAlertAt: i.lastAlertAt,
        resolvedAt: i.resolvedAt,
        risk: risks.get(i.actor) ?? { score: 0, band: 'LOW' as const },
      };
    });

    return { data, hasMore, nextCursor: hasMore ? page[page.length - 1]!.id : null };
  }

  summary(tenantId: string) {
    return incidentRepository.counts(tenantId);
  }

  // The case workspace: the incident, its alerts, the events behind them, the trail of
  // what analysts did, and why the person's risk score is what it is.
  async get(tenantId: string, id: string) {
    const incident = await incidentRepository.findDetail(tenantId, id);
    if (!incident) throw new AppError('Incident not found', 404);

    const eventIds = [...new Set(incident.detections.flatMap(d => d.supportingEventIds))].slice(0, 300);
    const [info, events, risk] = await Promise.all([
      ruleLookup(tenantId),
      incidentRepository.eventsByIds(tenantId, eventIds),
      riskService.explain(tenantId, incident.actor),
    ]);

    const alerts = incident.detections.map(d => ({
      id: d.id,
      ruleKey: d.ruleName,
      ruleTitle: info(d.ruleName).title,
      tactic: info(d.ruleName).tactic,
      description: d.ruleDescription,
      severity: d.severity,
      status: d.status,
      triggeredAt: d.triggeredAt,
      supportingEventIds: d.supportingEventIds,
    }));

    return {
      id: incident.id,
      number: incident.number,
      code: incidentCode(incident.number),
      title: incidentTitle(alerts.map(a => ({ title: a.ruleTitle, severity: a.severity as Severity }))),
      actor: incident.actor,
      status: incident.status,
      resolution: incident.resolution,
      severity: incident.severity,
      assignee: incident.assignee,
      firstAlertAt: incident.firstAlertAt,
      lastAlertAt: incident.lastAlertAt,
      resolvedAt: incident.resolvedAt,
      createdAt: incident.createdAt,
      tactics: [...new Set(alerts.map(a => a.tactic).filter((t): t is string => !!t))],
      alerts,
      events,
      activity: incident.activity.map(a => ({ id: a.id, type: a.type, userEmail: a.userEmail, data: a.data, createdAt: a.createdAt })),
      risk: { score: risk.score, band: risk.band, breadth: risk.breadth, distinctRules: risk.distinctRules, contributions: risk.contributions },
    };
  }

  async setStatus(tenantId: string, id: string, userId: string, to: IncidentStatus, resolution?: IncidentResolution) {
    const by = await this.person(userId, tenantId);
    return incidentRepository.transition(tenantId, id, to, resolution, by);
  }

  // assigneeId null = unassign. The assignee must be someone in this workspace who can triage.
  async assign(tenantId: string, id: string, userId: string, assigneeId: string | null) {
    const by = await this.person(userId, tenantId);
    let assignee: { id: string; email: string } | null = null;
    if (assigneeId) {
      const candidates = await incidentRepository.assignableUsers(tenantId);
      assignee = candidates.find(u => u.id === assigneeId) ?? null;
      if (!assignee) throw new AppError('That person cannot be assigned incidents', 400);
    }
    return incidentRepository.assign(tenantId, id, assignee, by);
  }

  async addNote(tenantId: string, id: string, userId: string, body: string) {
    const by = await this.person(userId, tenantId);
    return incidentRepository.addNote(tenantId, id, body, by);
  }

  assignable(tenantId: string) {
    return incidentRepository.assignableUsers(tenantId);
  }

  // The acting user's id and email (the sign-in token carries no email). Checks the user is in this workspace.
  private async person(userId: string, tenantId: string) {
    const user = await userRepository.findById(userId);
    if (!user || user.tenantId !== tenantId) throw new AppError('User not found', 401);
    return { id: user.id, email: user.email };
  }

  /**
   * One-off: files alerts raised before incidents existed. New alerts are filed when they are
   * raised, so this only ever has old ones to do. Safe to run again: it only touches alerts
   * that have no incident.
   */
  async backfill(tenantId?: string) {
    const tenants = tenantId ? [tenantId] : await incidentRepository.tenantsWithUnfiledAlerts();
    let filed = 0;
    for (const t of tenants) {
      for (;;) {
        const batch = await incidentRepository.alertsWithoutIncident(t);
        if (batch.length === 0) break;
        for (const alert of batch) {
          await incidentRepository.fileExistingAlert(alert);
          filed++;
        }
      }
    }
    return { tenants: tenants.length, alertsFiled: filed };
  }
}

export const incidentService = new IncidentService();
export { TRIAGE_ROLES };
