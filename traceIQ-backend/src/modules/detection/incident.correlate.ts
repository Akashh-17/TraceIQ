// =============================================================================
// Incident correlation: which case does a new alert belong to?
// =============================================================================
// Alerts are raised one rule at a time, but an attack is a chain: failed logins, then a
// permission change, then an export. An analyst should see one case, not four alerts.
//
// The rule is deliberately simple and explainable:
//   An alert joins the person's active (open or being investigated) incident if it falls
//   within INCIDENT_WINDOW of that incident's alerts; otherwise it starts a new incident.
// "Within the window" is measured in EVENT time (when the thing happened), so importing
// history groups correctly, and it looks both ways so out-of-order arrival still groups.

export const INCIDENT_WINDOW_MS = 24 * 3600 * 1000;

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH';
const RANK: Record<Severity, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

export const maxSeverity = (a: Severity, b: Severity): Severity => (RANK[a] >= RANK[b] ? a : b);

export interface IncidentSpan {
  id: string;
  firstAlertAt: Date;
  lastAlertAt: Date;
}

/**
 * The candidate incident an alert at `at` belongs to, or null if it starts a new one.
 * When two incidents could both take it (a gap between them), the nearer one wins.
 */
export function pickIncident<T extends IncidentSpan>(candidates: T[], at: Date, windowMs = INCIDENT_WINDOW_MS): T | null {
  const t = at.getTime();
  let best: T | null = null;
  let bestGap = Infinity;
  for (const c of candidates) {
    const first = c.firstAlertAt.getTime();
    const last = c.lastAlertAt.getTime();
    // 0 when the alert falls inside the incident's span, else the distance to the nearer edge.
    const gap = t < first ? first - t : t > last ? t - last : 0;
    if (gap <= windowMs && gap < bestGap) {
      best = c;
      bestGap = gap;
    }
  }
  return best;
}

// "Repeated failed logins", or "Repeated failed logins + 2 more": named after the most severe alert.
export function incidentTitle(alerts: { title: string; severity: Severity }[]): string {
  if (alerts.length === 0) return 'Incident';
  const ordered = [...alerts].sort((a, b) => RANK[b.severity] - RANK[a.severity]);
  const distinct = [...new Set(ordered.map(a => a.title))];
  const [first, ...rest] = distinct;
  return rest.length === 0 ? first! : `${first} + ${rest.length} more`;
}

// "INC-0042"
export const incidentCode = (number: number) => `INC-${String(number).padStart(4, '0')}`;
