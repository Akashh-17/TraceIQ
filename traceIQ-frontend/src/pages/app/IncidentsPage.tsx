import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, SearchX, UserRound } from 'lucide-react';
import { incidentsApi, type IncidentFilter, type IncidentSummary } from '../../api/incidents.api';
import { RiskRing, SeverityBadge, StatusBadge, TacticTag } from '../../components/shared/Badges';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { Pagination } from '../../components/ui/Pagination';
import { Loading } from '../../components/ui/Section';
import { button, card } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';
import { canManageDetections } from '@/lib/permissions';
import { RESOLUTION_LABEL, useIncidentSummary } from '@/lib/incidents';
import { cn } from '@/lib/utils';

// The coloured edge on each row, by severity (same as the Alerts list).
const SEV_EDGE: Record<string, string> = {
  HIGH: 'before:bg-sev-high', MEDIUM: 'before:bg-sev-med', LOW: 'before:bg-sev-low',
};

const FILTERS: { value: IncidentFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'OPEN', label: 'Open' },
  { value: 'INVESTIGATING', label: 'Investigating' },
  { value: 'RESOLVED', label: 'Resolved' },
];

// Incidents: each is one person's related alerts grouped into a case, so an analyst works
// one thing instead of a pile of alerts. Click a row to open the case.
export function IncidentsPage() {
  const role = useAuthStore(state => state.user?.role);
  const canTriage = canManageDetections(role);

  const [status, setStatus] = useState<IncidentFilter>('ACTIVE');
  const [mine, setMine] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [history, setHistory] = useState<string[]>([]);

  const { data: summary } = useIncidentSummary();
  const counts: Record<IncidentFilter, number | undefined> = {
    ACTIVE: summary ? summary.open + summary.investigating : undefined,
    OPEN: summary?.open,
    INVESTIGATING: summary?.investigating,
    RESOLVED: summary?.resolved,
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['incidents', 'list', status, mine, cursor],
    queryFn: () => incidentsApi.list({ status, ...(mine && { assignee: 'me' as const }), cursor, limit: 12 }),
    refetchInterval: 5000,
  });

  const reset = () => { setCursor(undefined); setHistory([]); };
  const pick = (next: IncidentFilter) => { reset(); setStatus(next); };
  const incidents = data?.data ?? [];

  const handleNext = () => {
    if (data?.meta.nextCursor) {
      setHistory(prev => [...prev, cursor ?? '']);
      setCursor(data.meta.nextCursor);
    }
  };
  const handlePrev = () => {
    const next = [...history];
    const prev = next.pop();
    setHistory(next);
    setCursor(prev === '' ? undefined : prev);
  };

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Incident status" className="inline-flex rounded-full border border-border bg-surface p-0.5">
          {FILTERS.map(f => (
            <button
              key={f.value} type="button" role="tab" aria-selected={status === f.value}
              onClick={() => pick(f.value)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors',
                status === f.value ? 'bg-hover text-primary' : 'text-muted hover:text-primary',
              )}
            >
              {f.label}
              {counts[f.value] !== undefined && (
                <span className="font-mono text-[11.5px] tabular-nums text-muted">{counts[f.value]}</span>
              )}
            </button>
          ))}
        </div>
        {canTriage && (
          <button
            type="button" aria-pressed={mine}
            onClick={() => { reset(); setMine(m => !m); }}
            className={cn(button.secondary, 'h-9', mine && 'border-accent/50 bg-accent/10 text-accent')}
          >
            <UserRound className="h-4 w-4" aria-hidden="true" /> Assigned to me
          </button>
        )}
      </div>

      {isLoading ? (
        <Loading label="Loading incidents…" />
      ) : error && !data ? (
        <LoadError error={error} what="incidents" onRetry={() => refetch()} />
      ) : incidents.length === 0 ? (
        mine || status !== 'ACTIVE' ? (
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="No incidents match"
            description="Try another status, or clear “Assigned to me”."
            action={{ label: 'Show active incidents', onClick: () => { setMine(false); pick('ACTIVE'); } }}
          />
        ) : (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="No active incidents"
            description="When a rule raises an alert, it opens an incident here. Related alerts for the same person are grouped into one case, so you work one thing instead of a pile."
            secondaryAction={{ label: 'Manage rules', to: '/detections/rules' }}
          />
        )
      ) : (
        <div>
          <ul className={cn(card, 'overflow-hidden')}>
            {incidents.map(i => <IncidentRow key={i.id} incident={i} />)}
          </ul>
          <Pagination hasPrev={history.length > 0} hasNext={!!data?.meta.nextCursor} onPrev={handlePrev} onNext={handleNext} />
        </div>
      )}
    </div>
  );
}

function IncidentRow({ incident: i }: { incident: IncidentSummary }) {
  const tactics = [...new Set(i.rules.map(r => r.tactic).filter((t): t is string => !!t))];
  return (
    <li className="border-b border-border-muted last:border-b-0">
      <Link
        to={`/detections/incidents/${i.id}`}
        className={cn(
          'relative flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-hover hover:no-underline sm:flex-row sm:items-center',
          'before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r-full',
          SEV_EDGE[i.severity],
        )}
      >
        <RiskRing score={i.risk.score} band={i.risk.band} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14.5px] font-medium text-primary">{i.title}</p>
            <SeverityBadge severity={i.severity} />
            <span className="font-mono text-[12px] text-muted">{i.code}</span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted">
            <span className="font-mono text-[13px] text-secondary">{i.actor}</span>
            <span aria-hidden="true">·</span>
            <span>{i.alertCount} {i.alertCount === 1 ? 'alert' : 'alerts'}</span>
            <span aria-hidden="true">·</span>
            <RelativeTime date={i.lastAlertAt} />
          </p>
          {tactics.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">{tactics.map(t => <TacticTag key={t} tactic={t} />)}</div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <StatusBadge status={i.status} />
          {i.status === 'RESOLVED' && i.resolution && (
            <span className="text-[12px] text-muted">{RESOLUTION_LABEL[i.resolution]}</span>
          )}
          {i.assignee && (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-secondary" title={`Assigned to ${i.assignee.email}`}>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/15 text-[11px] font-semibold uppercase text-accent" aria-hidden="true">
                {i.assignee.email[0]}
              </span>
              <span className="max-w-[140px] truncate">{i.assignee.email.split('@')[0]}</span>
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}
