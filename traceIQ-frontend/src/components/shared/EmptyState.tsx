import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

// What a page shows when it has nothing to list. It always says why it's empty and,
// where there is one, gives the next step as a button.

interface Action {
  label: string;
  to?: string;          // a page to go to…
  onClick?: () => void; // …or something to do here
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: Action;
  secondaryAction?: Action;
  children?: ReactNode;
}

const primaryCls =
  'inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-[13.5px] font-medium text-on-ink transition-opacity hover:no-underline hover:opacity-90';
const secondaryCls =
  'inline-flex h-9 items-center justify-center rounded-full border border-border px-4 text-[13.5px] text-secondary transition-colors hover:bg-hover hover:text-primary hover:no-underline';

function ActionButton({ action, primary }: { action: Action; primary: boolean }) {
  const cls = primary ? primaryCls : secondaryCls;
  if (action.to) return <Link to={action.to} className={cls}>{action.label}</Link>;
  return <button type="button" onClick={action.onClick} className={cls}>{action.label}</button>;
}

export function EmptyState({ icon, title, description, action, secondaryAction, children }: EmptyStateProps) {
  return (
    <div className="mx-auto my-10 flex w-full max-w-xl flex-col items-center rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      {icon && (
        <span className="mb-5 flex h-11 w-11 items-center justify-center rounded-full bg-accent/10 text-accent" aria-hidden="true">
          {icon}
        </span>
      )}
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-primary">{title}</h2>
      <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-secondary">{description}</p>
      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {action && <ActionButton action={action} primary />}
          {secondaryAction && <ActionButton action={secondaryAction} primary={false} />}
        </div>
      )}
      {children && <div className="mt-6 w-full text-left">{children}</div>}
    </div>
  );
}
