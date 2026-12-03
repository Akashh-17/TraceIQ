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
  INVESTIGATING: { label: 'Investigating', cls: 'bg-status-ack/12 text-status-ack' },
  RESOLVED:     { label: 'Resolved',     cls: 'bg-status-resolved/12 text-status-resolved' },
};

// Where an alert or incident is in its life: just raised, someone's looking at it, or dealt with.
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

const RISK: Record<string, { label: string; ring: string; text: string }> = {
  CRITICAL: { label: 'Critical', ring: 'border-sev-high', text: 'text-sev-high' },
  HIGH:     { label: 'High',     ring: 'border-sev-high/70', text: 'text-sev-high' },
  ELEVATED: { label: 'Elevated', ring: 'border-sev-med', text: 'text-sev-med' },
  LOW:      { label: 'Low',      ring: 'border-border-strong', text: 'text-secondary' },
};

// A person's risk score, 0 to 100, as a ring: the colour says how worried to be, the number
// says how much. `size="sm"` is for rows in a list, `md` for a page header.
export function RiskRing({ score, band, size = 'sm' }: { score: number; band: string; size?: 'sm' | 'md' }) {
  const r = RISK[band] ?? RISK['LOW']!;
  return (
    <span
      role="img"
      aria-label={`Risk ${score} out of 100, ${r.label.toLowerCase()}`}
      title={`Risk ${score} of 100 · ${r.label}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border-[3px] font-mono font-semibold tabular-nums',
        r.ring, r.text,
        size === 'md' ? 'h-12 w-12 text-[15px]' : 'h-9 w-9 text-[12.5px]',
      )}
    >
      {score}
    </span>
  );
}

// The MITRE ATT&CK tactic a rule looks for (e.g. Exfiltration). Outlined, so it reads as a
// label rather than a status.
export function TacticTag({ tactic }: { tactic: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-md border border-border px-1.5 py-0.5 text-[12px] text-secondary">
      {tactic}
    </span>
  );
}
