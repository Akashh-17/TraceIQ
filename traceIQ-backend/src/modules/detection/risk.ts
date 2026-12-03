// =============================================================================
// Entity risk score
// =============================================================================
// "How worried should we be about this person right now?" as one number, 0 to 100.
//
// It is computed from the person's alerts, not stored, so it can never go stale:
//   * Each alert is worth points by severity (high 30, medium 15, low 5).
//   * Points fade with age (half-life 7 days): last week's alert counts half as much.
//   * An alert someone is already working on counts less, a resolved one barely counts.
//   * Different rules firing for the same person is worse than one rule firing again
//     (breadth multiplier, up to 2x): brute force AND a permission change AND an export
//     looks like an attack chain, not a one-off.
//   * The total is squashed with 1 - e^(-x/60), so the score rises quickly at first and
//     can never exceed 100, however many alerts pile up.
//
//   * A case closed as a false positive stops counting; one closed as confirmed still does.
//
// Every number above is a constant below, and `scoreActor` returns the contributions that
// made up the score, so the UI can answer "why is this 78?" instead of showing a black box.

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH';
export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export const SEVERITY_POINTS: Record<Severity, number> = { HIGH: 30, MEDIUM: 15, LOW: 5 };
export const STATUS_FACTOR: Record<AlertStatus, number> = { OPEN: 1, ACKNOWLEDGED: 0.6, RESOLVED: 0.15 };
// How a resolved case ended changes what its alerts mean for the person:
//   false positive: it was nothing, so it must not count against them at all;
//   confirmed: it was real, so it stays on their record (fading with time like any alert).
export const OUTCOME_FACTOR = { CONFIRMED: 0.5, FALSE_POSITIVE: 0 } as const;
export type AlertOutcome = keyof typeof OUTCOME_FACTOR;

function weight(alert: { status: AlertStatus; outcome?: AlertOutcome | null }): number {
  if (alert.status === 'RESOLVED' && alert.outcome) return OUTCOME_FACTOR[alert.outcome];
  return STATUS_FACTOR[alert.status];
}
export const HALF_LIFE_DAYS = 7;
// Alerts older than this are ignored: at a 7-day half-life they would weigh under 5%.
export const LOOKBACK_DAYS = 30;
const BREADTH_STEP = 0.25;
const BREADTH_MAX = 2;
const SATURATION = 60;

export type RiskBand = 'LOW' | 'ELEVATED' | 'HIGH' | 'CRITICAL';

export interface RiskAlert {
  id: string;
  ruleName: string;
  severity: Severity;
  status: AlertStatus;
  // How the alert's incident was resolved, if it was (see OUTCOME_FACTOR).
  outcome?: AlertOutcome | null;
  triggeredAt: Date;
}

export interface RiskContribution {
  detectionId: string;
  ruleName: string;
  severity: Severity;
  status: AlertStatus;
  triggeredAt: Date;
  // Points this alert adds, after fading and status are applied (before the breadth multiplier).
  points: number;
}

export interface ActorRisk {
  score: number;       // 0 to 100
  band: RiskBand;
  alertCount: number;  // alerts that counted (inside the lookback)
  distinctRules: number;
  breadth: number;     // the multiplier for different rules firing
  contributions: RiskContribution[]; // biggest first
}

export function bandFor(score: number): RiskBand {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'ELEVATED';
  return 'LOW';
}

export function scoreActor(alerts: RiskAlert[], now: Date = new Date()): ActorRisk {
  const cutoff = now.getTime() - LOOKBACK_DAYS * 86_400_000;
  const contributions: RiskContribution[] = [];
  // The unrounded sum, so rounding the per-alert points for display never moves the score.
  let raw = 0;

  for (const alert of alerts) {
    const at = alert.triggeredAt.getTime();
    if (at < cutoff) continue;
    // An alert dated slightly in the future (clock skew) counts as "now", never more.
    const ageDays = Math.max(0, now.getTime() - at) / 86_400_000;
    const fade = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    // Cleared alerts (false positives) add nothing, so they are left out of the explanation too.
    const factor = weight(alert);
    if (factor === 0) continue;
    const points = SEVERITY_POINTS[alert.severity] * factor * fade;
    raw += points;
    contributions.push({
      detectionId: alert.id,
      ruleName: alert.ruleName,
      severity: alert.severity,
      status: alert.status,
      triggeredAt: alert.triggeredAt,
      points: Math.round(points * 10) / 10,
    });
  }

  const distinctRules = new Set(contributions.map(c => c.ruleName)).size;
  const breadth = Math.min(BREADTH_MAX, 1 + BREADTH_STEP * Math.max(0, distinctRules - 1));
  const score = Math.round(100 * (1 - Math.exp(-(raw * breadth) / SATURATION)));

  contributions.sort((a, b) => b.points - a.points);
  return { score, band: bandFor(score), alertCount: contributions.length, distinctRules, breadth, contributions };
}
