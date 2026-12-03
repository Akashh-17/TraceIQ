import { format } from 'date-fns';
import { ActionBadge, SeverityBadge, StatusBadge, TacticTag } from '../shared/Badges';
import type { CaseAlert, CaseEvent, RiskExplained } from '../../api/incidents.api';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

const SEV_TEXT: Record<string, string> = { HIGH: 'bg-sev-high/12 text-sev-high', MEDIUM: 'bg-sev-med/12 text-sev-med', LOW: 'bg-sev-low/12 text-sev-low' };
const SEV_DOT: Record<string, string> = { HIGH: 'bg-sev-high', MEDIUM: 'bg-sev-med', LOW: 'bg-sev-low' };
const SEV_RANK: Record<string, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

// "recordsCount: 8000 · ip: 10.0.0.4": the first few details of an event, short enough for one line.
function detailsLine(metadata: CaseEvent['metadata']): string {
  if (!metadata) return '';
  return Object.entries(metadata)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

// What happened, oldest first. An event the rules flagged is marked with the rule's name and
// takes the colour of the most severe alert it belongs to, so the attack chain reads at a glance.
export function CaseTimeline({ events, alerts }: { events: CaseEvent[]; alerts: CaseAlert[] }) {
  const flaggedBy = (eventId: string) => alerts.filter(a => a.supportingEventIds.includes(eventId));

  return (
    <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="timeline-title">
      <h2 id="timeline-title" className="text-[15px] font-semibold text-primary">Timeline</h2>
      <p className="mt-1 text-[12.5px] text-muted">The events behind this incident's alerts, oldest first.</p>

      {events.length === 0 ? (
        <p className="pt-4 text-[13.5px] text-muted">The events behind these alerts are no longer available.</p>
      ) : (
        <ol className="relative mt-4">
          {events.length > 1 && <span className="absolute bottom-4 left-[5px] top-4 w-px bg-border" aria-hidden="true" />}
          {events.map(e => {
            const flags = flaggedBy(e.id);
            const worst = flags.reduce<string | null>((w, a) => (!w || SEV_RANK[a.severity]! > SEV_RANK[w]! ? a.severity : w), null);
            const details = detailsLine(e.metadata);
            return (
              <li key={e.id} className="relative flex gap-4 py-2.5">
                <span
                  className={cn('relative z-10 mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-surface', worst ? SEV_DOT[worst] : 'bg-border-strong')}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12.5px] tabular-nums text-secondary" title={e.createdAt}>
                      {format(new Date(e.createdAt), 'd MMM, HH:mm:ss')}
                    </span>
                    <ActionBadge action={e.action} />
                    {flags.map(a => (
                      <span key={a.id} className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium', SEV_TEXT[a.severity])}>
                        {a.ruleTitle}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 truncate text-[12.5px] text-muted">
                    {e.resourceType}
                    {e.resourceId && <span className="font-mono"> {e.resourceId}</span>}
                    {e.sourceService && <span> · {e.sourceService}</span>}
                  </p>
                  {details && <p className="mt-0.5 truncate font-mono text-[12px] text-muted">{details}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// The rules that raised alerts in this incident, with what each one means.
export function CaseAlerts({ alerts }: { alerts: CaseAlert[] }) {
  return (
    <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="alerts-title">
      <h2 id="alerts-title" className="text-[15px] font-semibold text-primary">
        Rules that fired <span className="font-mono text-[12.5px] font-normal text-muted">{alerts.length}</span>
      </h2>
      <ul className="mt-3 flex flex-col divide-y divide-border-muted">
        {alerts.map(a => (
          <li key={a.id} className="flex flex-col gap-1.5 py-3 first:pt-1 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[14px] font-medium text-primary">{a.ruleTitle}</p>
              <SeverityBadge severity={a.severity} />
              {a.tactic && <TacticTag tactic={a.tactic} />}
              <span className="ml-auto"><StatusBadge status={a.status} /></span>
            </div>
            <p className="text-[13px] text-secondary">{a.description}</p>
            <p className="text-[12px] text-muted">{format(new Date(a.triggeredAt), 'd MMM, HH:mm')} · {a.supportingEventIds.length} {a.supportingEventIds.length === 1 ? 'event' : 'events'}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// "Why is this 78?": the alerts the score is made of, biggest first.
export function RiskExplain({ risk }: { risk: RiskExplained }) {
  const max = Math.max(1, ...risk.contributions.map(c => c.points));
  return (
    <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="risk-title">
      <h2 id="risk-title" className="text-[15px] font-semibold text-primary">Why this risk score</h2>
      {risk.contributions.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">
          Nothing counts against this person right now: their alerts were cleared as false positives or are too old.
        </p>
      ) : (
        <>
          <p className="mt-1 text-[12.5px] text-muted">
            Newer, more severe and still-open alerts count most.
            {risk.breadth > 1 && ` Different rules firing for one person multiplies the total by ${risk.breadth}×.`}
          </p>
          <ul className="mt-4 flex flex-col gap-3">
            {risk.contributions.map(c => (
              <li key={c.detectionId}>
                <div className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="truncate text-secondary">{c.ruleTitle}</span>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-muted">+{c.points}</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hover">
                  <div className={cn('h-full rounded-full', SEV_DOT[c.severity])} style={{ width: `${Math.max(4, (c.points / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
