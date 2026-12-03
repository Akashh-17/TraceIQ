import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import type { InvestigationRun } from '../../api/investigations.api';
import { ReportView } from './ReportView';
import { RunTrace } from './RunTrace';
import { useInvestigation } from './useInvestigation';
import { cn } from '@/lib/utils';

/*
 * A conversation with the AI investigator about one person (and, on the case page, one case):
 * earlier questions with their reports, the investigation in progress, and a box for the next
 * question. Follow-ups continue the same conversation, so "what happened right after that?"
 * works. The side panel and the case page both use this, so they behave identically.
 */

const START_SUGGESTIONS = [
  'Why did this person trigger an alert?',
  'Summarise what they did in the last 24 hours.',
  'Did they export an unusual amount of data?',
];

const FOLLOW_UPS = [
  'What did they do right after that?',
  'Is this likely a real threat or a false alarm?',
  'What should we do next?',
];

const bubble = 'ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-[14px] text-white';

export function InvestigatorThread({
  actor, incidentId, initialRuns, canAsk, suggestions = START_SUGGESTIONS, firstQuestion, onFinished, scroll = false,
}: {
  actor: string | null;
  incidentId?: string;
  initialRuns?: InvestigationRun[];
  canAsk: boolean;
  suggestions?: string[];
  // If set, an empty conversation offers one big button that asks this straight away.
  firstQuestion?: { label: string; question: string };
  onFinished?: (run: InvestigationRun) => void;
  scroll?: boolean; // true inside the side panel: the conversation scrolls, the box stays put
}) {
  const { runs, live, error, ask, running, dismissError } = useInvestigation({ actor, incidentId, initialRuns, onFinished });
  const [question, setQuestion] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  // Keep the newest step or answer in view while the conversation scrolls on its own.
  useEffect(() => {
    if (scroll) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [scroll, runs.length, live?.steps.length, error]);

  const send = (text: string) => {
    if (!text.trim() || running) return;
    setQuestion('');
    void ask(text);
  };

  const empty = runs.length === 0 && !live && !error;

  return (
    <div className={cn(scroll && 'flex min-h-0 flex-1 flex-col')}>
      <div className={cn(scroll && 'flex-1 overflow-y-auto px-5 py-5')}>
        {empty && !canAsk && <p className="text-[13.5px] text-muted">No investigations yet. An admin or auditor can ask the AI about this.</p>}

        {empty && canAsk && (firstQuestion ? (
          <button type="button" onClick={() => send(firstQuestion.question)} className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-medium text-white transition-opacity hover:opacity-90">
            <Sparkles className="h-4 w-4" aria-hidden="true" /> {firstQuestion.label}
          </button>
        ) : (
          <Suggestions title="Try asking" items={suggestions} onPick={setQuestion} />
        ))}

        <div className="flex flex-col gap-5">
          {runs.map(run => (
            <div key={run.id} className="flex flex-col gap-3">
              <div className={bubble}>{run.query}</div>
              {run.status === 'FAILED' ? (
                <div role="alert" className="rounded-lg border border-sev-high/30 bg-sev-high/[0.07] px-4 py-3 text-[13.5px] text-sev-high">
                  {run.error ?? 'This investigation did not finish.'}
                </div>
              ) : (
                <div className="rounded-xl border border-border p-4"><ReportView run={run} showHeading={false} /></div>
              )}
            </div>
          ))}

          {live && (
            <div className="flex flex-col gap-3">
              <div className={bubble}>{live.query}</div>
              <div className="rounded-xl border border-border p-4">
                <p className="mb-3 flex items-center gap-2 text-[12.5px] font-medium text-accent">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Investigating…
                </p>
                <RunTrace plan={live.plan} steps={live.steps} />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-sev-high/30 bg-sev-high/[0.07] px-4 py-3 text-[13.5px] text-sev-high" role="alert">
              {error}
              <button type="button" onClick={dismissError} className="ml-2 underline">Dismiss</button>
            </div>
          )}
        </div>
        <div ref={endRef} />
      </div>

      {canAsk && (
        <div className={cn(scroll ? 'shrink-0 border-t border-border p-4' : 'mt-5')}>
          {!empty && !running && !question && <Suggestions title="Follow up" items={FOLLOW_UPS} onPick={send} compact />}
          {/* With a first-question button showing, the box only appears once there is something to follow up */}
          {!(empty && firstQuestion) && (
            <form
              onSubmit={e => { e.preventDefault(); send(question); }}
              className={cn('rounded-xl border border-border bg-input focus-within:border-accent/60', !empty && !running && !question && 'mt-2')}
            >
              <textarea
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(question); } }}
                placeholder={runs.length > 0 ? 'Ask a follow-up…' : actor ? `Ask about ${actor.split('@')[0]}'s activity…` : 'Ask about this person\'s activity…'}
                rows={scroll ? 3 : 2}
                disabled={running}
                className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[14px] text-primary placeholder:text-muted focus:outline-none disabled:opacity-60"
                aria-label="Your question"
              />
              <div className="flex items-center justify-between px-3 pb-3">
                <span className="text-[12px] text-muted">Ctrl/⌘ + Enter to send</span>
                <button
                  type="submit"
                  disabled={running || question.trim().length < 5}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-full bg-accent px-4 text-[14px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {running ? 'Investigating…' : 'Investigate'} {!running && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function Suggestions({ title, items, onPick, compact }: { title: string; items: string[]; onPick: (q: string) => void; compact?: boolean }) {
  return (
    <div className={cn(!compact && 'mb-5')}>
      <p className="text-[13px] text-muted">{title}</p>
      <div className={cn('mt-2 flex gap-2', compact ? 'flex-wrap' : 'flex-col')}>
        {items.map(q => (
          <button
            key={q}
            type="button"
            onClick={() => onPick(q)}
            className={cn(
              'border border-border text-left text-secondary transition-colors hover:border-accent/40 hover:text-primary',
              compact ? 'rounded-full px-3 py-1.5 text-[12.5px]' : 'rounded-lg px-3.5 py-2.5 text-[13.5px]',
            )}
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
