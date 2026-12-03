import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown, Loader2, Sparkles, TriangleAlert } from 'lucide-react';
import { investigationsApi, type InvestigationRun } from '../../api/investigations.api';
import { RelativeTime } from '../../components/shared/RelativeTime';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { ReportView } from '../../components/ai/ReportView';
import { Pagination } from '../../components/ui/Pagination';
import { Loading } from '../../components/ui/Section';
import { button, buttonSmall, card } from '../../components/ui/styles';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { canRunAi } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// One past investigation: the question, who it was about, what came of it. Click to read the report.
function InvestigationRow({ item, canAsk }: { item: InvestigationRun; canAsk: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const openAi = useAiPanel(state => state.openAi);
  const removed = item.verification?.dropped.length ?? 0;

  return (
    <li className="border-b border-border-muted last:border-b-0">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className="flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-hover"
      >
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent" aria-hidden="true">
          {item.status === 'RUNNING' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : item.status === 'FAILED' ? <TriangleAlert className="h-3.5 w-3.5 text-sev-high" /> : <Sparkles className="h-3.5 w-3.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium text-primary">{item.query}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            {item.actor && <span className="font-mono text-[13px] text-secondary">{item.actor}</span>}
            {item.actor && <span aria-hidden="true">·</span>}
            <RelativeTime date={item.createdAt} />
            {item.status === 'COMPLETE' && item.verification && (
              <>
                <span aria-hidden="true">·</span>
                <span>{item.verification.kept} {item.verification.kept === 1 ? 'finding' : 'findings'} checked{removed > 0 && `, ${removed} removed`}</span>
              </>
            )}
            {item.status === 'RUNNING' && <><span aria-hidden="true">·</span><span>Still running</span></>}
            {item.status === 'FAILED' && <><span aria-hidden="true">·</span><span className="text-sev-high">Did not finish</span></>}
          </span>
        </span>
        <ChevronDown className={cn('mt-1 h-4 w-4 shrink-0 text-muted transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="border-t border-border-muted bg-base/40 px-5 py-5 sm:pl-16">
          {item.status === 'COMPLETE' ? (
            <ReportView run={item} showHeading={false} />
          ) : item.status === 'FAILED' ? (
            <p className="text-[13.5px] text-sev-high">{item.error ?? 'This investigation did not finish.'}</p>
          ) : (
            <p className="text-[13.5px] text-muted">This investigation is still running.</p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            {item.incidentId && (
              <Link to={`/detections/incidents/${item.incidentId}`} className={cn(button.secondary, buttonSmall)}>Open the incident</Link>
            )}
            {item.actor && (
              <Link to={`/actors/${encodeURIComponent(item.actor)}`} className={cn(button.secondary, buttonSmall)}>View this person</Link>
            )}
            {item.actor && canAsk && item.status === 'COMPLETE' && (
              <button type="button" onClick={() => openAi(item.actor, item.threadId)} className={cn(button.ai, buttonSmall)}>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Continue this conversation
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function InvestigationsPage() {
  const [cursor, setCursor]               = useState<string | undefined>(undefined);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const openAi = useAiPanel(state => state.openAi);
  const canAsk = canRunAi(useAuthStore(state => state.user?.role));

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['investigations', 'history', cursor],
    queryFn: () => investigationsApi.list({ cursor, limit: 15 }),
    // A run that is still going finishes on its own; keep the list current meanwhile.
    refetchInterval: query => (query.state.data?.data.some(r => r.status === 'RUNNING') ? 3000 : false),
  });

  const investigations = data?.data ?? [];
  const meta = data?.meta;

  const handleNext = () => {
    if (meta?.nextCursor) {
      setCursorHistory(h => [...h, cursor ?? '']);
      setCursor(meta.nextCursor);
    }
  };

  const handlePrev = () => {
    const history = [...cursorHistory];
    const prev = history.pop();
    setCursorHistory(history);
    setCursor(prev === '' ? undefined : prev);
  };

  if (isLoading) return <Loading label="Loading investigations…" />;
  if (error && !data) return <LoadError error={error} what="investigations" onRetry={() => refetch()} />;

  if (investigations.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles className="h-5 w-5" />}
        title="No investigations yet"
        description={canAsk
          ? 'Ask the AI about anyone in your audit log, or open an incident and investigate it there. Each investigation is kept here with the events behind every finding.'
          : 'When an admin or auditor asks the AI about someone, the report is kept here.'}
        action={canAsk ? { label: 'Ask AI', onClick: () => openAi() } : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-secondary">Every investigation, newest first. Open one to read the report and how the AI got there.</p>
        {canAsk && (
          <button type="button" onClick={() => openAi()} className={button.ai}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> New investigation
          </button>
        )}
      </div>
      <div>
        <ul className={cn(card, 'overflow-hidden')}>
          {investigations.map(item => <InvestigationRow key={item.id} item={item} canAsk={canAsk} />)}
        </ul>
        <Pagination
          hasPrev={cursorHistory.length > 0}
          hasNext={!!meta?.hasMore}
          onPrev={handlePrev}
          onNext={handleNext}
        />
      </div>
    </div>
  );
}
