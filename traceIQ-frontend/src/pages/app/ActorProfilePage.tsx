import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Sparkles, UserX } from 'lucide-react';
import { actorsApi } from '../../api/users.api';
import { incidentsApi, riskApi } from '../../api/incidents.api';
import { eventsApi } from '../../api/events.api';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { canRunAi } from '@/lib/permissions';
import { riskLabel } from '@/lib/incidents';
import { ActionBadge, RiskRing, SeverityBadge, StatusBadge } from '../../components/shared/Badges';
import { RiskExplain } from '../../components/incidents/CaseTimeline';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { isAxiosError } from 'axios';
import { KpiCard } from '../../components/dashboard/KpiCard';
import { Loading } from '../../components/ui/Section';
import { button, buttonSmall, card } from '../../components/ui/styles';
import { cn } from '@/lib/utils';

// Everything one person did: when they were first and last seen, which services they used,
// what they do most, and their full activity, newest first.
export function ActorProfilePage() {
  const { actor } = useParams<{ actor: string }>();
  const navigate  = useNavigate();
  const openAi    = useAiPanel(state => state.openAi);
  const aiAllowed = canRunAi(useAuthStore(state => state.user?.role));

  // ── Profile (summary stats) ──────────────────────────────────────────────────
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['actor', actor],
    queryFn:  () => actorsApi.getActorProfile(actor!),
    enabled:  !!actor,
  });

  // ── Risk score (and why) and their incidents ─────────────────────────────────
  const { data: risk } = useQuery({ queryKey: ['risk', 'actor', actor], queryFn: () => riskApi.actor(actor!), enabled: !!actor && !!data });
  const { data: cases } = useQuery({ queryKey: ['incidents', 'actor', actor], queryFn: () => incidentsApi.list({ actor: actor!, limit: 5 }), enabled: !!actor && !!data });

  // ── Timeline (paginated audit events for this actor) ─────────────────────────
  // Accumulate events across pages; cursor tracks the current page boundary.
  const [timelineCursor, setTimelineCursor]   = useState<string | undefined>(undefined);
  const [timelineEvents, setTimelineEvents]   = useState<any[]>([]);
  const [timelineNextCursor, setTimelineNextCursor] = useState<string | null>(null);

  // Reset timeline when actor changes (e.g. navigating between profiles)
  useEffect(() => {
    setTimelineCursor(undefined);
    setTimelineEvents([]);
    setTimelineNextCursor(null);
  }, [actor]);

  const { data: timelinePage, isFetching: timelineLoading } = useQuery({
    queryKey: ['actor-timeline', actor, timelineCursor],
    queryFn:  () => eventsApi.getEvents({ actor: actor!, cursor: timelineCursor, limit: 15 }),
    enabled:  !!actor && !!data, // wait until profile loaded to confirm actor exists
  });

  useEffect(() => {
    if (!timelinePage?.data) return;
    setTimelineEvents(prev =>
      timelineCursor === undefined ? timelinePage.data : [...prev, ...timelinePage.data]
    );
    setTimelineNextCursor(timelinePage.meta?.nextCursor ?? null);
  }, [timelinePage]);

  if (isLoading) return <Loading label="Loading this person…" />;

  // Only a 404 means "nobody with this email"; anything else is a failure to load.
  if (error && !(isAxiosError(error) && error.response?.status === 404)) {
    return <LoadError error={error} what="this person" onRetry={() => refetch()} />;
  }

  if (!data) {
    return (
      <EmptyState
        icon={<UserX className="h-5 w-5" />}
        title="Nobody with this email"
        description="No events have been recorded for this person in your workspace."
        action={{ label: 'Go back', onClick: () => navigate(-1) }}
      />
    );
  }

  const {
    actor: actorEmail,
    totalEvents,
    uniqueActions,
    totalDetections,
    firstSeen,
    lastSeen,
    services,
    topActions,
  } = data;

  const maxCount: number = topActions?.[0]?.count || 1;

  return (
    <div className="flex flex-col gap-6 animate-blur-fade-in">
      <button type="button" onClick={() => navigate(-1)} className={cn(button.ghost, buttonSmall, '-ml-3 self-start')}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
      </button>

      {/* Who */}
      <section className={cn(card, 'flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:p-6')}>
        {risk ? (
          <RiskRing score={risk.score} band={risk.band} size="md" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[18px] font-semibold uppercase text-accent" aria-hidden="true">
            {actorEmail?.[0]}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="break-all font-mono text-[18px] font-medium text-primary sm:text-[20px]">{actorEmail}</h1>
          {risk && (
            <p className="mt-1 text-[13px] text-secondary">
              {risk.score === 0 ? 'No risk: nothing counts against them right now' : `${riskLabel(risk.band)} risk · ${risk.score} of 100`}
            </p>
          )}
          {(firstSeen || lastSeen) && (
            <p className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-muted">
              {firstSeen && <span>First seen <RelativeTime date={firstSeen} /></span>}
              {lastSeen && <span>Last seen <RelativeTime date={lastSeen} /></span>}
            </p>
          )}
          {services?.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[13px] text-muted">Uses</span>
              {services.map((s: string) => (
                <span key={s} className="rounded-md border border-border px-2 py-0.5 font-mono text-[12px] text-secondary">{s}</span>
              ))}
            </div>
          )}
        </div>
        {aiAllowed && (
          <button type="button" onClick={() => openAi(actorEmail)} className={button.ai}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI about them
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Events" value={(totalEvents ?? 0).toLocaleString()} />
        <KpiCard title="Different actions" value={uniqueActions ?? 0} />
        <KpiCard
          title="Alerts raised"
          value={totalDetections ?? 0}
          tone={totalDetections > 0 ? 'danger' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Activity, newest first */}
        <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="activity-title">
          <h2 id="activity-title" className="text-[15px] font-semibold text-primary">Activity</h2>
          {timelineEvents.length === 0 && !timelineLoading && (
            <p className="pt-4 text-[13.5px] text-muted">No events recorded.</p>
          )}
          <ol className="relative mt-4">
            {/* The line that joins the dots */}
            {timelineEvents.length > 1 && <span className="absolute bottom-4 left-[5px] top-4 w-px bg-border" aria-hidden="true" />}
            {timelineEvents.map((e: any) => (
              <li key={e.id} className="relative flex gap-4 py-2.5">
                <span className="relative z-10 mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-surface bg-accent" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ActionBadge action={e.action} />
                    <span className="text-[12.5px] text-muted"><RelativeTime date={e.createdAt} /></span>
                  </div>
                  <p className="mt-1 truncate text-[12.5px] text-muted">
                    {e.resourceType}
                    {e.resourceId && <span className="font-mono"> {e.resourceId}</span>}
                    {e.sourceService && <span> · {e.sourceService}</span>}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          {(timelineNextCursor || timelineLoading) && (
            <button
              type="button"
              disabled={timelineLoading}
              onClick={() => setTimelineCursor(timelineNextCursor!)}
              className={cn(button.secondary, buttonSmall, 'mt-3')}
            >
              {timelineLoading ? 'Loading…' : 'Show older activity'}
            </button>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-4 self-start">
        {/* Their incidents: the cases this person is part of */}
        {cases && cases.data.length > 0 && (
          <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="cases-title">
            <h2 id="cases-title" className="text-[15px] font-semibold text-primary">Incidents</h2>
            <ul className="mt-3 flex flex-col divide-y divide-border-muted">
              {cases.data.map(i => (
                <li key={i.id}>
                  <Link to={`/detections/incidents/${i.id}`} className="flex flex-col gap-1.5 py-3 first:pt-1 last:pb-0 hover:no-underline hover:opacity-80">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-medium text-primary">{i.title}</span>
                      <SeverityBadge severity={i.severity} />
                      <StatusBadge status={i.status} />
                    </span>
                    <span className="font-mono text-[12px] text-muted">{i.code} · {i.alertCount} {i.alertCount === 1 ? 'alert' : 'alerts'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Why their risk score is what it is */}
        {risk && risk.contributions.length > 0 && <RiskExplain risk={risk} />}

        {/* What they do most */}
        <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="top-title">
          <h2 id="top-title" className="text-[15px] font-semibold text-primary">What they do most</h2>
          <ul className="mt-4 flex flex-col gap-3.5">
            {(topActions || []).map((a: { action: string; count: number }) => (
              <li key={a.action}>
                <div className="flex items-center justify-between gap-3">
                  <ActionBadge action={a.action} />
                  <span className="text-[12.5px] tabular-nums text-secondary">{a.count.toLocaleString()}</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-hover">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (a.count / maxCount) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
        </div>
      </div>
    </div>
  );
}
