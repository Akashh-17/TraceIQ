import { useQuery } from '@tanstack/react-query';
import { rulesApi, type ConditionValue, type EventFilter, type RuleDefinition } from '../api/rules.api';

// The workspace's rules, cached for a minute. Alerts use it to show a rule's title.
export function useRules() {
  return useQuery({ queryKey: ['rules'], queryFn: rulesApi.list, staleTime: 60_000 });
}

// 600 → "10 minutes", 5400 → "90 minutes", 7200 → "2 hours"
export function durationText(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? '' : 's'}`;
  if (seconds % 60 === 0) return `${seconds / 60} minute${seconds === 60 ? '' : 's'}`;
  return `${seconds} seconds`;
}

export const OP_LABEL: Record<string, string> = {
  gt: 'is more than', gte: 'is at least', lt: 'is less than', lte: 'is at most',
  eq: 'is', neq: 'is not', in: 'is one of', contains: 'contains',
};
const OP_SYMBOL: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', neq: '≠', in: 'in', contains: 'contains' };

export const valueText = (v: ConditionValue) => (Array.isArray(v) ? v.join(', ') : String(v));
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

function filterText(f: EventFilter): string {
  const parts = [f.actions?.length ? f.actions.join(' / ') : 'any action'];
  for (const c of f.metadata ?? []) parts.push(`${c.field} ${OP_SYMBOL[c.op]} ${valueText(c.value)}`);
  if (f.resourceType) parts.push(`on ${f.resourceType}`);
  if (f.sourceService) parts.push(`from ${f.sourceService}`);
  return parts.join(', ');
}

// A rule in one plain sentence, shown under its title.
export function describeRule(def: RuleDefinition): string {
  if (def.type === 'threshold') {
    return `${def.count}+ × ${filterText(def.match)} within ${durationText(def.windowSeconds)}`;
  }
  if (def.type === 'sequence') {
    const n = def.first.minCount > 1 ? `${def.first.minCount}+ × ` : '';
    return `${n}${filterText(def.first)}, then ${filterText(def.then)} within ${durationText(def.windowSeconds)}`;
  }
  let text = filterText(def.match);
  if (def.actorRoles?.length) text += ` by ${def.actorRoles.map(r => r.replace('_', ' ').toLowerCase()).join(' / ')}`;
  if (def.outsideHours) text += `, outside ${hour(def.outsideHours.start)}–${hour(def.outsideHours.end)}`;
  return text;
}
