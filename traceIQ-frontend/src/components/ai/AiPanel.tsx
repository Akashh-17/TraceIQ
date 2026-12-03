import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { detectionsApi } from '../../api/detections.api';
import { investigationsApi } from '../../api/investigations.api';
import { actorsApi } from '../../api/users.api';
import { canRunAi } from '@/lib/permissions';
import { InvestigatorThread } from './InvestigatorThread';
import { cn } from '@/lib/utils';

/*
 * The AI investigator, available from every page (top bar, Ctrl/⌘+K, an alert, an event,
 * a person's profile). Pick a person, ask a question in plain English, watch it work, get a
 * report whose findings cite the events they come from. Follow-ups continue the conversation.
 */

export function AiPanel() {
  const { open, actor, threadId, session, setActor, newConversation, closeAi } = useAiPanel();
  const role = useAuthStore(state => state.user?.role);
  const qc = useQueryClient();

  // Continuing a past conversation (from the Investigations page): load what was said.
  const { data: past, isLoading: loadingPast } = useQuery({
    queryKey: ['investigations', 'thread', threadId],
    queryFn: () => investigationsApi.list({ threadId: threadId!, limit: 20 }),
    enabled: !!threadId && !!actor,
  });

  // Escape closes the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAi(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeAi]);

  const allowed = canRunAi(role);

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
          'fixed inset-y-0 right-0 z-[200] flex w-full flex-col border-l border-border bg-surface shadow-[var(--shadow-card)] sm:w-[480px]',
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
              <p className="text-[12px] text-muted">Reads your real data, shows its work</p>
            </div>
          </div>
          <button type="button" onClick={closeAi} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-primary" aria-label="Close AI investigator">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!allowed ? (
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
              <button type="button" onClick={newConversation} className="text-[13px] text-accent hover:underline">New</button>
              <button type="button" onClick={() => setActor(null)} className="text-[13px] text-accent hover:underline">Change</button>
            </div>

            {threadId && loadingPast ? (
              <div className="flex flex-1 items-center justify-center text-muted"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></div>
            ) : (
              // A new person, a new conversation or a different past thread starts this fresh.
              <InvestigatorThread
                key={`${actor}|${threadId ?? 'new'}|${session}`}
                actor={actor}
                canAsk
                scroll
                initialRuns={past ? [...past.data].reverse() : undefined}
                onFinished={() => {
                  qc.invalidateQueries({ queryKey: ['investigations'] }); // the history shows it too
                  qc.invalidateQueries({ queryKey: ['risk'] });
                }}
              />
            )}

            <div className="shrink-0 border-t border-border-muted px-4 py-2 text-right">
              <Link to="/investigations" onClick={closeAi} className="text-[12.5px] text-muted hover:text-primary">All investigations →</Link>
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
