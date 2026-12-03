import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Sparkles } from 'lucide-react';
import { investigationsApi, type InvestigationRun } from '../../api/investigations.api';
import { InvestigatorThread } from '../ai/InvestigatorThread';
import { RelativeTime } from '../shared/RelativeTime';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

// Starters for a case: the alerts are already known to the agent, so these ask about the case itself.
const CASE_SUGGESTIONS = [
  'Summarise this incident: what happened and how serious is it?',
  'What did they do in the hour around these alerts?',
  'Is this likely a real threat or a false alarm?',
];

// Group runs (newest first) into conversations, newest conversation first.
function threadsOf(runs: InvestigationRun[]) {
  const map = new Map<string, InvestigationRun[]>();
  for (const r of runs) map.set(r.threadId, [...(map.get(r.threadId) ?? []), r]);
  return [...map.entries()].map(([id, rs]) => ({ id, runs: [...rs].reverse() }));
}

/**
 * The AI investigator inside a case. It already knows the alerts; one click investigates.
 * Everything it does is saved against the incident, so the case keeps its investigations:
 * reopen it tomorrow and the conversation is still here, with the events each finding cites.
 */
export function IncidentInvestigator({ incidentId, actor, canAsk }: { incidentId: string; actor: string; canAsk: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['investigations', 'incident', incidentId],
    queryFn: () => investigationsApi.list({ incidentId, limit: 30 }),
  });

  const threads = threadsOf(data?.data ?? []);
  // Which conversation is showing: the newest by default, or "new" to start another. `view`
  // changes only when YOU pick one, so finishing a run doesn't tear down the conversation you're in.
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState(0);
  const selected = picked ?? threads[0]?.id ?? 'new';
  const current = threads.find(t => t.id === selected);

  const choose = (id: string) => { setPicked(id); setView(v => v + 1); };

  return (
    <section className={cn(card, 'p-5 sm:p-6')} aria-labelledby="ai-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-title" className="flex items-center gap-2 text-[15px] font-semibold text-primary">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" /> AI investigator
        </h2>
        {canAsk && current && (
          <button type="button" onClick={() => choose('new')} className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New investigation
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">
        It already knows this incident's alerts. Every finding cites the audit events it comes from, and anything the events don't support is removed.
      </p>

      {threads.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Investigations on this incident">
          {threads.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === selected}
              onClick={() => choose(t.id)}
              className={cn(
                'max-w-full truncate rounded-full border px-3 py-1 text-[12px] transition-colors',
                t.id === selected ? 'border-accent/50 bg-accent/10 text-accent' : 'border-border text-muted hover:text-primary',
              )}
              title={t.runs[0]!.query}
            >
              <RelativeTime date={t.runs[0]!.createdAt} />
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">
        {isLoading ? (
          <div className="flex justify-center py-6 text-muted"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></div>
        ) : (
          <InvestigatorThread
            key={view}
            actor={actor}
            incidentId={incidentId}
            canAsk={canAsk}
            suggestions={CASE_SUGGESTIONS}
            initialRuns={current?.runs}
            firstQuestion={{ label: `Investigate ${actor.split('@')[0]}`, question: CASE_SUGGESTIONS[0]! }}
            onFinished={run => {
              // Keep showing this conversation, and let the history and risk catch up.
              setPicked(run.threadId);
              qc.invalidateQueries({ queryKey: ['investigations'] });
            }}
          />
        )}
      </div>
    </section>
  );
}
