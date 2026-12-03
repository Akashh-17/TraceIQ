import { prisma } from '../config/prisma';
import { LOOKBACK_DAYS, scoreActor, type ActorRisk, type RiskAlert, type RiskBand } from '../modules/detection/risk';
import { ruleRepository } from '../models/rule.repository';

export interface RiskSummary { score: number; band: RiskBand }

const since = (now: Date) => new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000);

// Cap on alerts read when ranking a whole workspace. A workspace with more recent alerts than
// this is being flooded, and the highest scores would be dominated by the same people anyway.
const RANKING_ALERT_CAP = 20_000;

// A stored alert, with how its incident ended, in the shape the scorer takes.
function toRiskAlert(r: { id: string; ruleName: string; severity: RiskAlert['severity']; status: RiskAlert['status']; triggeredAt: Date; incident: { resolution: RiskAlert['outcome'] } | null }): RiskAlert {
  return { id: r.id, ruleName: r.ruleName, severity: r.severity, status: r.status, triggeredAt: r.triggeredAt, outcome: r.incident?.resolution ?? null };
}

export class RiskService {
  /** Scores for several people at once (list pages): one query, however many people. */
  async forActors(tenantId: string, actors: string[], now = new Date()): Promise<Map<string, RiskSummary>> {
    const result = new Map<string, RiskSummary>();
    const unique = [...new Set(actors)];
    if (unique.length === 0) return result;

    const rows = await prisma.detection.findMany({
      where: { tenantId, actor: { in: unique }, triggeredAt: { gte: since(now) } },
      select: { id: true, actor: true, ruleName: true, severity: true, status: true, triggeredAt: true, incident: { select: { resolution: true } } },
    });
    const byActor = new Map<string, RiskAlert[]>();
    for (const r of rows) { const list = byActor.get(r.actor) ?? []; list.push(toRiskAlert(r)); byActor.set(r.actor, list); }

    for (const actor of unique) {
      const risk = scoreActor(byActor.get(actor) ?? [], now);
      result.set(actor, { score: risk.score, band: risk.band });
    }
    return result;
  }

  /** One person's score with the alerts that made it up ("why is this 78?"). */
  async explain(tenantId: string, actor: string, now = new Date()) {
    const rows = await prisma.detection.findMany({
      where: { tenantId, actor, triggeredAt: { gte: since(now) } },
      select: { id: true, ruleName: true, severity: true, status: true, triggeredAt: true, incident: { select: { resolution: true } } },
    });
    const risk = scoreActor(rows.map(toRiskAlert), now);
    return this.withTitles(tenantId, risk);
  }

  /** The people with the highest scores in the workspace, highest first. */
  async top(tenantId: string, limit: number, now = new Date()) {
    const rows = await prisma.detection.findMany({
      where: { tenantId, triggeredAt: { gte: since(now) } },
      select: { id: true, actor: true, ruleName: true, severity: true, status: true, triggeredAt: true, incident: { select: { resolution: true } } },
      orderBy: { triggeredAt: 'desc' },
      take: RANKING_ALERT_CAP,
    });
    const byActor = new Map<string, RiskAlert[]>();
    for (const r of rows) { const list = byActor.get(r.actor) ?? []; list.push(toRiskAlert(r)); byActor.set(r.actor, list); }

    return [...byActor.entries()]
      .map(([actor, alerts]) => ({ actor, risk: scoreActor(alerts, now) }))
      .filter(x => x.risk.score > 0)
      .sort((a, b) => b.risk.score - a.risk.score || a.actor.localeCompare(b.actor))
      .slice(0, limit)
      .map(({ actor, risk }) => ({ actor, score: risk.score, band: risk.band, alertCount: risk.alertCount, distinctRules: risk.distinctRules }));
  }

  // Rule keys become the rule's title for display.
  async withTitles(tenantId: string, risk: ActorRisk) {
    const rules = await ruleRepository.list(tenantId);
    const titleOf = (key: string) => rules.find(r => r.key === key)?.title ?? key;
    return { ...risk, contributions: risk.contributions.slice(0, 8).map(c => ({ ...c, ruleTitle: titleOf(c.ruleName) })) };
  }
}

export const riskService = new RiskService();
