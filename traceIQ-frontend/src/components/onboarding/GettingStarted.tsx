import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, X, ArrowRight } from 'lucide-react';
import { dashboardApi } from '../../api/dashboard.api';
import { usersApi } from '../../api/users.api';
import { investigationApi } from '../../api/detections.api';
import { api } from '../../api/axios';
import { useAuthStore } from '../../store/auth.store';
import { useAiPanel } from '../../store/ai.store';
import { canRunAi, isAdmin } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// The getting-started checklist on the Overview page, for whoever set up the workspace.
// Every tick comes from real data (an event arrived, a teammate exists, an investigation
// ran), so it can't say "done" when it isn't. Hidden for good once you close it.

interface Step {
  title: string;
  hint: string;
  done: boolean;
  action?: { label: string; to?: string; onClick?: () => void; disabled?: boolean };
}

export function GettingStarted() {
  const user = useAuthStore(state => state.user);
  const token = useAuthStore(state => state.token);
  const setAuth = useAuthStore(state => state.setAuth);
  const openAi = useAiPanel(state => state.openAi);

  const show = !!user && !user.hasCompletedOnboarding && isAdmin(user.role);

  // Same query as the dashboard, so this costs no extra request.
  const { data: stats } = useQuery({ queryKey: ['dashboard', 'stats'], queryFn: dashboardApi.getStats, enabled: show });
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: usersApi.listUsers, enabled: show });
  const { data: history } = useQuery({
    queryKey: ['investigations', 'first'],
    queryFn: () => investigationApi.listHistory({ limit: 1 }),
    enabled: show && canRunAi(user?.role),
  });

  if (!show || !stats) return null;

  const hasEvents = (stats.totalEvents ?? 0) > 0;

  const steps: Step[] = [
    { title: 'Create your workspace', hint: 'Done when you signed up.', done: true },
    {
      title: 'Send your first event',
      hint: 'Copy your API key and post one event from any service.',
      done: hasEvents,
      action: { label: 'Connect data', to: '/integration' },
    },
    {
      title: 'Invite a teammate',
      hint: 'Give an analyst or auditor their own sign-in.',
      done: (users?.length ?? 0) > 1,
      action: { label: 'Invite', to: '/users' },
    },
  ];
  if (canRunAi(user?.role)) {
    steps.push({
      title: 'Ask the AI about someone',
      hint: hasEvents ? 'Pick a person and ask what they did.' : 'Needs some events first.',
      done: (history?.data?.length ?? 0) > 0,
      action: { label: 'Ask AI', onClick: () => openAi(), disabled: !hasEvents },
    });
  }

  const doneCount = steps.filter(s => s.done).length;
  const allDone = doneCount === steps.length;

  const dismiss = () => {
    api.patch('/api/v1/users/me/onboarding').catch(() => {});
    if (user && token) setAuth(token, { ...user, hasCompletedOnboarding: true });
  };

  return (
    <section className="rounded-2xl border border-border bg-surface" aria-labelledby="getting-started">
      <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
        <div>
          <h2 id="getting-started" className="text-[16px] font-semibold tracking-[-0.01em] text-primary">
            {allDone ? 'You’re all set' : 'Get started with TraceIQ'}
          </h2>
          <p className="mt-1 text-[13.5px] text-secondary">
            {allDone ? 'Everything is connected. You can close this.' : `${doneCount} of ${steps.length} done`}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="-mr-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-primary"
          aria-label="Close the checklist"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Progress */}
      <div className="mx-5 mt-4 h-1 overflow-hidden rounded-full bg-hover sm:mx-6" aria-hidden="true">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>

      <ol className="mt-2 divide-y divide-border px-5 pb-2 sm:px-6">
        {steps.map(step => (
          <li key={step.title} className="flex items-center gap-4 py-3.5">
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                step.done ? 'border-accent bg-accent text-on-ink' : 'border-border-strong',
              )}
              aria-hidden="true"
            >
              {step.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('text-[14px]', step.done ? 'text-muted line-through decoration-1' : 'font-medium text-primary')}>
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </p>
              {!step.done && <p className="mt-0.5 text-[12.5px] text-muted">{step.hint}</p>}
            </div>
            {!step.done && step.action && (
              step.action.to ? (
                <Link
                  to={step.action.to}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] text-primary transition-colors hover:bg-hover hover:no-underline"
                >
                  {step.action.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={step.action.onClick}
                  disabled={step.action.disabled}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] text-primary transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {step.action.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
