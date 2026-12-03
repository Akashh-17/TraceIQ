import { useLocation } from 'react-router-dom';
import { Menu, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { useAiPanel } from '../../store/ai.store';
import { canRunAi } from '@/lib/permissions';

// The page you're on, in plain words.
const PAGE_TITLES: { prefix: string; title: string; hint: string }[] = [
  { prefix: '/dashboard', title: 'Overview', hint: 'What happened across your company' },
  { prefix: '/events', title: 'Audit log', hint: 'Every action, searchable' },
  { prefix: '/detections/rules', title: 'Detection rules', hint: 'What counts as suspicious, and how often it fires' },
  { prefix: '/detections/alerts', title: 'Alerts', hint: 'Every alert the rules have raised' },
  { prefix: '/detections/incidents', title: 'Incident', hint: 'One case, from the first alert to the resolution' },
  { prefix: '/detections', title: 'Incidents', hint: 'Suspicious activity, grouped into cases that need a look' },
  { prefix: '/investigations', title: 'AI investigator', hint: 'Questions and the AI\'s reports' },
  { prefix: '/actors', title: 'Person', hint: 'Everything one person did' },
  { prefix: '/integration', title: 'Connect data', hint: 'Send events from your services' },
  { prefix: '/users', title: 'Team & access', hint: 'Who can see and change what' },
  { prefix: '/settings', title: 'Settings', hint: 'Your account and workspace' },
];

// ⌘K on a Mac, Ctrl K elsewhere.
const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { pathname } = useLocation();
  const role = useAuthStore(state => state.user?.role);
  const openAi = useAiPanel(state => state.openAi);
  const page = PAGE_TITLES.find(p => pathname.startsWith(p.prefix));

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-base/80 px-4 backdrop-blur-xl sm:px-8">
      <button
        type="button"
        onClick={onOpenMenu}
        className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-secondary hover:bg-hover hover:text-primary lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-primary">{page?.title ?? 'TraceIQ'}</p>
        {page && <p className="hidden truncate text-[12.5px] text-muted sm:block">{page.hint}</p>}
      </div>

      {/* The AI is one click (or keystroke) away from every page */}
      {canRunAi(role) && (
        <button
          type="button"
          onClick={() => openAi()}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-accent/40 bg-accent/10 pl-3 pr-2 text-[13.5px] font-medium text-accent transition-colors hover:bg-accent/15"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Ask AI
          <kbd className="hidden rounded-md border border-accent/30 px-1.5 py-0.5 font-mono text-[10.5px] font-normal text-accent/80 sm:inline">{shortcut}</kbd>
        </button>
      )}
    </header>
  );
}
