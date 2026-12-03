import { useQuery } from '@tanstack/react-query';
import { incidentsApi, type Activity, type Resolution } from '../api/incidents.api';

// Open and being-investigated counts, shared by the sidebar badge and the Incidents tab.
// New incidents are opened in the background by the worker, so this is re-checked often.
export function useIncidentSummary(enabled = true) {
  return useQuery({ queryKey: ['incidents', 'summary'], queryFn: incidentsApi.summary, refetchInterval: 15_000, enabled });
}

// 42 -> "INC-0042" (the server sends this too; alerts only carry the number)
export const incidentCode = (n: number) => `INC-${String(n).padStart(4, "0")}`;

const RISK_LABEL: Record<string, string> = { CRITICAL: 'Critical', HIGH: 'High', ELEVATED: 'Elevated', LOW: 'Low' };
export const riskLabel = (band: string) => RISK_LABEL[band] ?? band;

export const RESOLUTION_LABEL: Record<Resolution, string> = {
  CONFIRMED: 'Confirmed threat',
  FALSE_POSITIVE: 'False positive',
};

// One line of the case trail, in words. `ruleTitle` turns a rule key into its title.
export function describeActivity(a: Activity, ruleTitle: (key: string) => string): string {
  const d = a.data ?? {};
  switch (a.type) {
    case 'OPENED': return `Incident opened by ${d.ruleName ? ruleTitle(d.ruleName) : 'an alert'}`;
    case 'ALERT_ADDED': return `${d.ruleName ? ruleTitle(d.ruleName) : 'Another alert'} joined this incident`;
    case 'STATUS_CHANGED': {
      const to = d.to ?? '';
      if (to === 'RESOLVED') return `Resolved as ${(d.resolution ? RESOLUTION_LABEL[d.resolution] : 'resolved').toLowerCase()}`;
      if (to === 'INVESTIGATING') return 'Started investigating';
      if (to === 'OPEN') return 'Re-opened';
      return `Status changed to ${to.toLowerCase()}`;
    }
    case 'ASSIGNED': return d.assignee ? `Assigned to ${d.assignee}` : 'Unassigned';
    case 'NOTE': return 'Added a note';
  }
}
