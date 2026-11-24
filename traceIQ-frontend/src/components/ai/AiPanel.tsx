import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Loader2, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { detectionsApi, investigationApi } from '../../api/detections.api';
import { actorsApi } from '../../api/users.api';
import { canRunAi } from '@/lib/permissions';
import { ReportView, type Report } from './ReportView';
import { cn } from '@/lib/utils';

/*
 * The AI investigator, available from every page (top bar, Ctrl/⌘+K, an alert, an event,
 * a person's profile). Pick a person, ask a question in plain English, get a report.
 */

const SUGGESTED_QUESTIONS = [
  'Why did this person trigger an alert?',
  'Summarise what they did in the last 24 hours.',
  'Did they export an unusual amount of data?',
];

// What the investigator does, shown while it works (it usually takes 5–15 seconds).
const STEPS = ['Reading their alerts', 'Searching their activity', 'Writing the report'];

const panelButton =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';

export function AiPanel() {
  const { open, actor, setActor, closeAi } = useAiPanel();
  const role = useAuthStore(state => state.user?.role);
  const qc = useQueryClient();

  const [question, setQuestion] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);

  // An investigation takes several seconds; if the person changes meanwhile, the old
  // answer must not appear under the new person's name.
  const currentActor = useRef(actor);
  useEffect(() => {
    currentActor.current = actor;
    setReport(null);
    setError(null);
    setLoading(false);
    setQuestion('');
  }, [actor]);

  // Escape closes the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAi(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeAi]);

  // Move through the progress steps while waiting.
  useEffect(() => {
    if (!loading) return;
    setStep(0);
    const timer = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 2800);
    return () => clearInterval(timer);
  }, [loading]);

  const investigate = async () => {
    const text = question.trim();
    if (!actor || !text || loading) return;
    const requestedFor = actor;
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const data = await investigationApi.investigate(actor, text);
      if (currentActor.current === requestedFor) setReport(data);
      qc.invalidateQueries({ queryKey: ['investigations'] }); // the history page shows it too
    } catch (err: any) {
      if (currentActor.current === requestedFor) {
        setError(err.response?.data?.message ?? 'The investigation could not be completed. Try again in a moment.');
      }
    } finally {
      if (currentActor.current === requestedFor) setLoading(false);
    }
  };

  const askAnother = () => {
    setReport(null);
    setError(null);
    setQuestion('');
  };

  return (
    <>
      {/* On phones the panel covers the page, so tapping outside it closes it */}
      {open && <div className="fixed inset-0 z-[199] bg-black/40 sm:hidden" onClick={closeAi} aria-hidden="true" />}

      <aside
        role="dialog"
        aria-label="AI investigator"
        aria-hidden={!open}
        // While closed (slid off-screen) nothing inside can be tabbed to or clicked.
        inert={!open}
        className={cn(
          'fixed inset-y-0 right-0 z-[200] flex w-full flex-col border-l border-border bg-surface shadow-[var(--shadow-card)] sm:w-[460px]',
          'transition-transform duration-300 ease-out',
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
        )}
      >
        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold text-primary">AI investigator</p>
              <p className="text-[12px] text-muted">Reads your real data, explains what happened</p>
            </div>
          </div>
          <button type="button" onClick={closeAi} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary" aria-label="Close AI investigator">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!canRunAi(role) ? (
          <div className="p-6 text-[14px] leading-relaxed text-secondary">
            Your role can view investigations but can't run new ones. Ask a workspace admin for auditor access.
          </div>
        ) : !actor ? (
          open && <PersonPicker onPick={setActor} />
        ) : (
          <>
            {/* Who it's about */}
            <div className="flex items-center gap-3 border-b border-border px-5 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[13px] font-semibold uppercase text-accent" aria-hidden="true">
                {actor[0]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] text-muted">Investigating</p>
                <p className="truncate font-mono text-[13px] text-primary" title={actor}>{actor}</p>
              </div>
              <button type="button" onClick={() => setActor(null)} disabled={loading} className="text-[13px] text-accent hover:underline disabled:opacity-50">
                Change
              </button>
            </div>

            {/* The conversation: question, progress, report */}
            <div className="flex-1 overflow-y-auto px-5 py-5">
              {!report && !loading && !error && (
                <div>
                  <p className="text-[13px] text-muted">Try asking</p>
                  <div className="mt-2 flex flex-col gap-2">
                    {SUGGESTED_QUESTIONS.map(q => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuestion(q)}
                        className="rounded-lg border border-border px-3.5 py-2.5 text-left text-[13.5px] text-secondary transition-colors hover:border-accent/40 hover:text-primary"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(loading || report || error) && question && (
                <div className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-[14px] text-white">
                  {question}
                </div>
              )}

              {loading && (
                <ol className="mt-5 flex flex-col gap-3" aria-live="polite">
                  {STEPS.map((label, i) => (
                    <li key={label} className={cn('flex items-center gap-3 text-[13.5px]', i <= step ? 'text-primary' : 'text-muted')}>
                      {i < step
                        ? <Check className="h-4 w-4 text-status-resolved" aria-hidden="true" />
                        : i === step
                          ? <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                          : <span className="h-4 w-4 rounded-full border border-border" aria-hidden="true" />}
                      {label}
                    </li>
                  ))}
                </ol>
              )}

              {error && (
                <div className="mt-5 rounded-lg border border-sev-high/30 bg-sev-high/[0.07] px-4 py-3 text-[13.5px] text-sev-high" role="alert">
                  {error}
                </div>
              )}

              {report && (
                <div className="mt-5 rounded-xl border border-border p-4">
                  <ReportView report={report} />
                </div>
              )}
            </div>

            {/* Ask */}
            <div className="shrink-0 border-t border-border p-4">
              {report || error ? (
                <div className="flex gap-2">
                  <button type="button" onClick={askAnother} className={cn(panelButton, 'flex-1 bg-primary text-on-ink hover:opacity-90')}>
                    Ask another question
                  </button>
                  <Link to="/investigations" onClick={closeAi} className={cn(panelButton, 'border border-border text-primary hover:bg-hover hover:no-underline')}>
                    History
                  </Link>
                </div>
              ) : (
                <form
                  onSubmit={e => { e.preventDefault(); void investigate(); }}
                  className="rounded-xl border border-border bg-input focus-within:border-accent/60"
                >
                  <textarea
                    value={question}
                    onChange={e => setQuestion(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void investigate(); } }}
                    placeholder="Ask about this person's activity…"
                    rows={3}
                    disabled={loading}
                    className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[14px] text-primary placeholder:text-muted focus:outline-none disabled:opacity-60"
                    aria-label="Your question"
                  />
                  <div className="flex items-center justify-between px-3 pb-3">
                    <span className="text-[12px] text-muted">Ctrl/⌘ + Enter to send</span>
                    <button type="submit" disabled={loading || !question.trim()} className={cn(panelButton, 'h-9 bg-accent text-white hover:opacity-90')}>
                      {loading ? 'Investigating…' : 'Investigate'} {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}

// Choosing who to investigate: search by email, or start from people with open alerts.
function PersonPicker({ onPick }: { onPick: (actor: string) => void }) {
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  // Wait until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 200);
    return () => clearTimeout(timer);
  }, [text]);

  const { data: people = [], isLoading } = useQuery({
    queryKey: ['actors', 'search', term],
    queryFn: () => actorsApi.search(term),
  });

  // The people most worth investigating: those with open alerts.
  const { data: openAlerts } = useQuery({
    queryKey: ['detections', 'open-for-ai'],
    queryFn: () => detectionsApi.getDetections({ status: 'OPEN', limit: 20 }),
    enabled: term === '',
  });
  const flagged = [...new Set<string>((openAlerts?.data ?? []).map((d: { actor: string }) => d.actor))].slice(0, 4);
  // Don't list someone twice: people already shown under open alerts are left out here.
  const others = people.map(p => p.actor).filter(p => term !== '' || !flagged.includes(p));
  // Only when everyone active is already listed above is there nothing more to show.
  const hideOthers = term === '' && others.length === 0 && flagged.length > 0;

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="border-b border-border p-4">
        <label className="flex h-10 items-center gap-2 rounded-lg border border-border bg-input px-3 focus-within:border-accent/60">
          <Search className="h-4 w-4 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && people[0]) onPick(people[0].actor); }}
            placeholder="Search people by email"
            className="flex-1 bg-transparent text-[14px] text-primary placeholder:text-muted focus:outline-none"
            aria-label="Search people by email"
          />
        </label>
        <p className="mt-2 text-[12.5px] text-muted">Who should the AI investigate?</p>
      </div>

      <div className="flex flex-col gap-5 p-4">
        {term === '' && flagged.length > 0 && (
          <PeopleList title="People with open alerts" people={flagged} onPick={onPick} flagged />
        )}
        {!hideOthers && (
          <PeopleList
            title={term ? 'Matches' : 'Recently active'}
            people={others}
            onPick={onPick}
            empty={isLoading ? 'Searching…' : term ? `Nobody matching “${term}”.` : 'No activity yet. Connect a service to see people here.'}
          />
        )}
      </div>
    </div>
  );
}

function PeopleList({ title, people, onPick, flagged, empty }: {
  title: string; people: string[]; onPick: (actor: string) => void; flagged?: boolean; empty?: string;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{title}</p>
      {people.length === 0 && empty && <p className="py-2 text-[13.5px] text-muted">{empty}</p>}
      <ul className="flex flex-col">
        {people.map(person => (
          <li key={person}>
            <button
              type="button"
              onClick={() => onPick(person)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-hover"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-elevated text-[12px] font-semibold uppercase text-secondary" aria-hidden="true">
                {person[0]}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-primary">{person}</span>
              {flagged && <ShieldAlert className="h-4 w-4 shrink-0 text-sev-high" aria-label="Has open alerts" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
