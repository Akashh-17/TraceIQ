import { cn } from '@/lib/utils';

const pill = 'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[12px] font-medium';

const SEVERITY: Record<string, { label: string; cls: string }> = {
  HIGH:   { label: 'High',   cls: 'bg-sev-high/12 text-sev-high' },
  MEDIUM: { label: 'Medium', cls: 'bg-sev-med/12 text-sev-med' },
  LOW:    { label: 'Low',    cls: 'bg-sev-low/12 text-sev-low' },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const s = SEVERITY[severity];
  return <span className={cn(pill, s?.cls ?? 'bg-hover text-secondary')}>{s?.label ?? severity}</span>;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  OPEN:         { label: 'Open',         cls: 'bg-sev-high/12 text-sev-high' },
  ACKNOWLEDGED: { label: 'Acknowledged', cls: 'bg-status-ack/12 text-status-ack' },
  RESOLVED:     { label: 'Resolved',     cls: 'bg-status-resolved/12 text-status-resolved' },
};

// Where an alert is in its life: just raised, someone's looking at it, or dealt with.
export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status];
  return <span className={cn(pill, s?.cls ?? 'bg-hover text-secondary')}>{s?.label ?? status}</span>;
}

// An action code your service sent, e.g. LOGIN_FAILED. Shown as-is (it's data), in mono.
// Failures and deletions are red so they stand out in a long list.
export function ActionBadge({ action }: { action: string }) {
  const isDanger = ['FAILED', 'DELETED', 'DENIED', 'LOCKED'].some(word => action.includes(word));
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-[12px]',
        isDanger ? 'bg-sev-high/10 text-sev-high' : 'bg-hover text-secondary',
      )}
    >
      {action}
    </span>
  );
}
