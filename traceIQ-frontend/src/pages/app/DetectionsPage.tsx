import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { SearchX, ShieldCheck, Sparkles } from 'lucide-react';
import { detectionsApi } from '../../api/detections.api';
import { DateRangeFilter, type DateRangeDays, daysToFromDate } from '../../components/shared/DateRangeFilter';
import { SeverityBadge, StatusBadge } from '../../components/shared/Badges';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { EmptyState } from '../../components/shared/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { Loading } from '../../components/ui/Section';
import { button, buttonSmall, card, field } from '../../components/ui/styles';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { canRunAi } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// An alert moves Open → Acknowledged (someone's on it) → Resolved, and can be re-opened.
const NEXT_STATUS: Record<string, { status: string; label: string }> = {
  OPEN:         { status: 'ACKNOWLEDGED', label: 'Acknowledge' },
  ACKNOWLEDGED: { status: 'RESOLVED',     label: 'Resolve' },
  RESOLVED:     { status: 'OPEN',         label: 'Re-open' },
};

// The detection rules, in plain words (they run in the worker: modules/detection/detection.rules.ts).
const RULES = [
  { name: 'MULTIPLE_FAILED_LOGINS', severity: 'HIGH', title: 'Repeated failed logins', when: '5 or more failed logins by one person within 10 minutes.' },
  { name: 'BULK_DATA_EXPORT', severity: 'MEDIUM', title: 'Large data export', when: 'One export of more than 1,000 records.' },
  { name: 'AFTER_HOURS_ADMIN_ACTIVITY', severity: 'LOW', title: 'Admin work after hours', when: 'A workspace admin does anything before 08:00 or after 18:59 in your workspace’s time zone.' },
];
const RULE_TITLE: Record<string, string> = Object.fromEntries(RULES.map(r => [r.name, r.title]));

// The coloured edge on each alert.
const SEV_EDGE: Record<string, string> = {
  HIGH:   'before:bg-sev-high',
  MEDIUM: 'before:bg-sev-med',
  LOW:    'before:bg-sev-low',
};

interface Detection {
  id: string;
  ruleName: string;
  severity: string;
  status: string;
  actor: string;
  triggeredAt: string;
  supportingEventIds?: string[];
}

const NO_FILTERS = { severity: '', status: '', dateRange: null as DateRangeDays };

export function DetectionsPage() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const [cursor, setCursor]   = useState<string | undefined>(undefined);
  const [history, setHistory] = useState<string[]>([]);
  // Every filter applies as soon as you pick it.
  const [filters, setFilters] = useState(NO_FILTERS);

  const { open: panelOpen, actor: investigationActor, openAi } = useAiPanel();
  // Only roles that can run the AI get the AI buttons; others would just hit a wall.
  const aiAllowed = canRunAi(useAuthStore(state => state.user?.role));

  // Old links like /detections?actor=someone still open the AI panel for that person.
  const actorFromUrl = searchParams.get('actor');
  useEffect(() => {
    if (actorFromUrl && aiAllowed) openAi(actorFromUrl);
  }, [actorFromUrl, aiAllowed, openAi]);

  const { data, isLoading } = useQuery({
    queryKey: ['detections', cursor, filters],
    queryFn: () =>
      detectionsApi.getDetections({
        cursor,
        limit: 15,
        severity: filters.severity || undefined,
        status:   filters.status   || undefined,
        from:     daysToFromDate(filters.dateRange),
      }),
    // New alerts are raised in the background by the worker, so poll for them.
    refetchInterval: 5000,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => detectionsApi.updateStatus(id, status),
    // Refreshes this list and the sidebar's open-alerts badge.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['detections'] }),
  });

  const changeFilters = (next: Partial<typeof NO_FILTERS>) => {
    setCursor(undefined);
    setHistory([]);
    setFilters(f => ({ ...f, ...next }));
  };

  const isFiltered = !!(filters.severity || filters.status || filters.dateRange);

  const handleNext = () => {
    if (data?.meta?.nextCursor) {
      setHistory(prev => [...prev, cursor || '']);
      setCursor(data.meta.nextCursor);
    }
  };

  const handlePrev = () => {
    const newHistory = [...history];
    const prevCursor = newHistory.pop();
    setHistory(newHistory);
    setCursor(prevCursor === '' ? undefined : prevCursor);
  };

  const alerts: Detection[] = data?.data ?? [];

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      <div className="flex flex-wrap items-center gap-2">
        <DateRangeFilter value={filters.dateRange} onChange={days => changeFilters({ dateRange: days })} />
        <select
          aria-label="Severity"
          className={cn(field, 'w-auto pr-8')}
          value={filters.severity}
          onChange={e => changeFilters({ severity: e.target.value })}
        >
          <option value="">Any severity</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
        <select
          aria-label="Status"
          className={cn(field, 'w-auto pr-8')}
          value={filters.status}
          onChange={e => changeFilters({ status: e.target.value })}
        >
          <option value="">Any status</option>
          <option value="OPEN">Open</option>
          <option value="ACKNOWLEDGED">Acknowledged</option>
          <option value="RESOLVED">Resolved</option>
        </select>
        {isFiltered && (
          <button type="button" onClick={() => changeFilters(NO_FILTERS)} className={button.ghost}>Clear</button>
        )}
      </div>

      {isLoading ? (
        <Loading label="Loading alerts…" />
      ) : alerts.length === 0 ? (
        isFiltered ? (
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="No alerts match these filters"
            description="Try another severity or status, or a wider time range."
            action={{ label: 'Clear filters', onClick: () => changeFilters(NO_FILTERS) }}
          />
        ) : (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="No suspicious activity yet"
            description="TraceIQ checks every event as it arrives. When one of these rules is broken, an alert appears here within seconds."
          >
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {RULES.map(rule => (
                <li key={rule.name} className="flex items-start gap-3 px-4 py-3">
                  <SeverityBadge severity={rule.severity} />
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-primary">{rule.title}</p>
                    <p className="mt-0.5 text-[12.5px] text-muted">{rule.when}</p>
                  </div>
                </li>
              ))}
            </ul>
          </EmptyState>
        )
      ) : (
        <div>
          <ul className={cn(card, 'overflow-hidden')}>
            {alerts.map(d => {
              const next = NEXT_STATUS[d.status];
              const eventCount = d.supportingEventIds?.length ?? 0;
              const isSelected = panelOpen && investigationActor === d.actor;
              return (
                <li
                  key={d.id}
                  className={cn(
                    // before: draws the severity edge on the left
                    'relative flex flex-col gap-3 border-b border-border-muted px-5 py-4 last:border-b-0 sm:flex-row sm:items-center',
                    'before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r-full',
                    SEV_EDGE[d.severity],
                    isSelected && 'bg-accent/5',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14.5px] font-medium text-primary" title={d.ruleName}>
                        {RULE_TITLE[d.ruleName] ?? d.ruleName}
                      </p>
                      <SeverityBadge severity={d.severity} />
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted">
                      <Link to={`/actors/${encodeURIComponent(d.actor)}`} className="font-mono text-[13px] text-secondary hover:text-primary">
                        {d.actor}
                      </Link>
                      <span aria-hidden="true">·</span>
                      <RelativeTime date={d.triggeredAt} />
                      {eventCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{eventCount} {eventCount === 1 ? 'event' : 'events'}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <StatusBadge status={d.status} />
                    {next && (
                      <button
                        type="button"
                        disabled={updateStatusMutation.isPending}
                        onClick={() => updateStatusMutation.mutate({ id: d.id, status: next.status })}
                        className={cn(button.secondary, buttonSmall)}
                      >
                        {next.label}
                      </button>
                    )}
                    {aiAllowed && (
                      <button type="button" onClick={() => openAi(d.actor)} className={cn(button.ai, buttonSmall)}>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Ask AI
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            hasPrev={history.length > 0}
            hasNext={!!data?.meta?.nextCursor}
            onPrev={handlePrev}
            onNext={handleNext}
          />
        </div>
      )}
    </div>
  );
}
