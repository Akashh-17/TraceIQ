import { Check, Loader2, TriangleAlert } from 'lucide-react';
import type { LiveStep } from './useInvestigation';
import { cn } from '@/lib/utils';

// What the investigator did, step by step: the plan it made, then each thing it ran.
// Shown live while it works, and again (from the saved record) when you review a finished run.
export function RunTrace({ plan, steps, className }: { plan: string[]; steps: LiveStep[]; className?: string }) {
  return (
    <div className={className}>
      {plan.length > 0 && (
        <div className="mb-3">
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Plan</p>
          <ol className="mt-1.5 flex flex-col gap-1">
            {plan.map((p, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-relaxed text-secondary">
                <span className="font-mono text-[12px] leading-[21px] text-muted">{i + 1}</span>
                <span>{p}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <ol className="flex flex-col gap-2.5" aria-live="polite">
        {steps.map(s => (
          <li key={s.id} className="flex items-start gap-3 text-[13.5px]">
            <span className="mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center">
              {s.status === 'running'
                ? <Loader2 className="h-4 w-4 animate-spin text-accent" aria-label="Running" />
                : s.status === 'error'
                  ? <TriangleAlert className="h-4 w-4 text-sev-med" aria-label="Problem" />
                  : <Check className="h-4 w-4 text-status-resolved" aria-label="Done" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block break-words', s.status === 'running' ? 'text-primary' : 'text-secondary')}>{s.label}</span>
              {s.detail && <span className="block text-[12.5px] text-muted">{s.detail}</span>}
            </span>
            {s.ms !== undefined && s.status !== 'running' && (
              <span className="mt-0.5 shrink-0 font-mono text-[11.5px] text-muted">{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toFixed(1)} s`}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
