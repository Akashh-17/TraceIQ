import type { ReactNode } from 'react';
import { card } from './styles';
import { cn } from '@/lib/utils';

// A titled card: the building block of the settings-style pages (Connect data, Team, Settings).
export function Section({ title, description, actions, children, className }: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode; // buttons shown at the right of the title
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn(card, className)}>
      <header className={cn('flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6', !children && 'pb-5')}>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-primary">{title}</h2>
          {description && <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-secondary">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </header>
      {children && <div className="px-5 pb-5 pt-4 sm:px-6">{children}</div>}
    </section>
  );
}

// A one-line result message after saving something.
export function Notice({ type, children }: { type: 'success' | 'error'; children: ReactNode }) {
  return (
    <p
      role={type === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-lg px-3 py-2 text-[13px]',
        type === 'success' ? 'bg-status-resolved/10 text-status-resolved' : 'bg-sev-high/10 text-sev-high',
      )}
    >
      {children}
    </p>
  );
}

// What a page shows while its data loads.
export function Loading({ label }: { label: string }) {
  return (
    <div className="flex flex-1 items-center justify-center py-16" role="status">
      <p className="flex items-center gap-2.5 text-[13.5px] text-muted">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-accent" aria-hidden="true" />
        {label}
      </p>
    </div>
  );
}
