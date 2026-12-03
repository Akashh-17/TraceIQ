import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { format } from 'date-fns';
import { ArrowLeft, FileX, RotateCcw } from 'lucide-react';
import { incidentsApi, type IncidentDetail, type IncidentStatus, type Resolution } from '../../api/incidents.api';
import { validationMessages } from '../../api/rules.api';
import { RiskRing, SeverityBadge, StatusBadge, TacticTag } from '../../components/shared/Badges';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { Loading } from '../../components/ui/Section';
import { button, buttonSmall, card, field } from '../../components/ui/styles';
import { CaseAlerts, CaseTimeline, RiskExplain } from '../../components/incidents/CaseTimeline';
import { CaseTrail } from '../../components/incidents/CaseTrail';
import { IncidentInvestigator } from '../../components/incidents/IncidentInvestigator';
import { useAuthStore } from '../../store/auth.store';
import { canManageDetections, canRunAi } from '@/lib/permissions';
import { RESOLUTION_LABEL } from '@/lib/incidents';
import { cn } from '@/lib/utils';

// The case workspace: one incident on one page. What happened (timeline and the rules that
// fired) is on the left; what to do about it (investigate, take notes, assign, resolve) is on
// the right, so an analyst never has to leave the page to work the case.
export function IncidentPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const role = useAuthStore(state => state.user?.role);
  const canTriage = canManageDetections(role);
  const aiAllowed = canRunAi(role);

  const key = ['incident', id];
  const { data: incident, isLoading, error, refetch } = useQuery({
    queryKey: key,
    queryFn: () => incidentsApi.get(id!),
    enabled: !!id,
    // New alerts can join an open case while it is being read.
    refetchInterval: 8000,
  });

  const { data: assignees } = useQuery({
    queryKey: ['incidents', 'assignees'],
    queryFn: incidentsApi.assignees,
    enabled: canTriage,
    staleTime: 5 * 60_000,
  });

  const [resolving, setResolving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Whatever changed the case, show the server's answer and refresh everything that counts it.
  const apply = (updated: IncidentDetail) => {
    qc.setQueryData(key, updated);
    setActionError(null);
    qc.invalidateQueries({ queryKey: ['incidents'] });
    qc.invalidateQueries({ queryKey: ['detections'] });
    qc.invalidateQueries({ queryKey: ['risk'] });
  };

  const update = useMutation({
    mutationFn: (body: { status?: IncidentStatus; resolution?: Resolution; assigneeId?: string | null }) => incidentsApi.update(id!, body),
    onSuccess: updated => { setResolving(false); apply(updated); },
    onError: e => setActionError(validationMessages(e)[0] ?? 'Something went wrong. Try again.'),
  });

  if (isLoading) return <Loading label="Loading the case…" />;
  if (error && !(isAxiosError(error) && error.response?.status === 404)) {
    return <LoadError error={error} what="this incident" onRetry={() => refetch()} />;
  }
  if (!incident) {
    return (
      <EmptyState
        icon={<FileX className="h-5 w-5" />}
        title="Incident not found"
        description="It may have been removed, or the link is wrong."
        action={{ label: 'Back to incidents', onClick: () => navigate('/detections') }}
      />
    );
  }

  const busy = update.isPending;
  const resolved = incident.status === 'RESOLVED';

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      <Link to="/detections" className={cn(button.ghost, buttonSmall, '-ml-3 self-start')}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Incidents
      </Link>

      {/* The case at a glance, and what you can do with it */}
      <section className={cn(card, 'flex flex-col gap-4 p-5 sm:p-6')}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <RiskRing score={incident.risk.score} band={incident.risk.band} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-primary">{incident.title}</h1>
              <SeverityBadge severity={incident.severity} />
              <StatusBadge status={incident.status} />
              {resolved && incident.resolution && <span className="text-[13px] text-muted">{RESOLUTION_LABEL[incident.resolution]}</span>}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted">
              <span className="font-mono text-[12.5px]">{incident.code}</span>
              <span aria-hidden="true">·</span>
              <Link to={`/actors/${encodeURIComponent(incident.actor)}`} className="font-mono text-[13px] text-secondary hover:text-primary">{incident.actor}</Link>
              <span aria-hidden="true">·</span>
              <span>{incident.alerts.length} {incident.alerts.length === 1 ? 'alert' : 'alerts'}</span>
              <span aria-hidden="true">·</span>
              <span>{span(incident.firstAlertAt, incident.lastAlertAt)}</span>
            </p>
            {incident.tactics.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">{incident.tactics.map(t => <TacticTag key={t} tactic={t} />)}</div>
            )}
          </div>

          {canTriage && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="assignee">Assigned to</label>
              <select
                id="assignee" disabled={busy}
                value={incident.assignee?.id ?? ''}
                onChange={e => update.mutate({ assigneeId: e.target.value || null })}
                className={cn(field, 'w-auto min-w-[150px] max-w-[200px] pr-8')}
              >
                <option value="">Unassigned</option>
                {/* Keep a former assignee visible even if they can no longer be picked */}
                {incident.assignee && !assignees?.some(u => u.id === incident.assignee!.id) && (
                  <option value={incident.assignee.id}>{incident.assignee.email}</option>
                )}
                {assignees?.map(u => <option key={u.id} value={u.id}>{u.email}</option>)}
              </select>

              {incident.status === 'OPEN' && (
                <button type="button" disabled={busy} onClick={() => update.mutate({ status: 'INVESTIGATING' })} className={button.secondary}>
                  Start investigating
                </button>
              )}
              {!resolved && (
                <button type="button" disabled={busy} onClick={() => setResolving(r => !r)} aria-expanded={resolving} className={button.primary}>
                  Resolve
                </button>
              )}
              {resolved && (
                <button type="button" disabled={busy} onClick={() => update.mutate({ status: 'OPEN' })} className={button.secondary}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Re-open
                </button>
              )}
            </div>
          )}
        </div>

        {resolving && !resolved && (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-input p-4 sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="text-[13.5px] font-medium text-primary">How did this end?</p>
              <p className="mt-0.5 text-[12.5px] text-muted">
                A false positive clears {incident.actor}'s risk score; a confirmed threat stays on their record.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => update.mutate({ status: 'RESOLVED', resolution: 'CONFIRMED' })} className={button.danger}>
                Confirmed threat
              </button>
              <button type="button" disabled={busy} onClick={() => update.mutate({ status: 'RESOLVED', resolution: 'FALSE_POSITIVE' })} className={button.secondary}>
                False positive
              </button>
              <button type="button" onClick={() => setResolving(false)} className={button.ghost}>Cancel</button>
            </div>
          </div>
        )}
        {actionError && <p role="alert" className="text-[13px] text-sev-high">{actionError}</p>}
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <CaseTimeline events={incident.events} alerts={incident.alerts} />
          <CaseAlerts alerts={incident.alerts} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <IncidentInvestigator incidentId={incident.id} actor={incident.actor} canAsk={aiAllowed} />
          <RiskExplain risk={incident.risk} />
          <CaseTrail incident={incident} canWrite={canTriage} onChanged={apply} />
        </div>
      </div>
    </div>
  );
}

// "3 Dec, 02:04 – 02:31" on one day, "1 Dec, 02:04 – 3 Dec, 09:10" across days.
function span(first: string, last: string): string {
  const a = new Date(first), b = new Date(last);
  if (a.getTime() === b.getTime()) return format(a, 'd MMM, HH:mm');
  const sameDay = format(a, 'yyyy-MM-dd') === format(b, 'yyyy-MM-dd');
  return `${format(a, 'd MMM, HH:mm')} – ${sameDay ? format(b, 'HH:mm') : format(b, 'd MMM, HH:mm')}`;
}
