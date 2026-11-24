import { cn } from '@/lib/utils';

export type DateRangeDays = 1 | 7 | 30 | null;

const PRESETS: { label: string; days: DateRangeDays }[] = [
  { label: 'All time', days: null },
  { label: '30 days',  days: 30 },
  { label: '7 days',   days: 7 },
  { label: '24 hours', days: 1 },
];

// Converts a day count to an ISO date string for the 'from' query param.
// Returns undefined (no filter) when days is null.
export function daysToFromDate(days: DateRangeDays): string | undefined {
  if (days === null) return undefined;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

interface DateRangeFilterProps {
  value: DateRangeDays;
  onChange: (days: DateRangeDays) => void;
}

// A segmented control: one of four time ranges is always selected.
export function DateRangeFilter({ value, onChange }: DateRangeFilterProps) {
  return (
    <div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-border bg-surface p-0.5" role="group" aria-label="Time range">
      {PRESETS.map(p => (
        <button
          key={p.label}
          type="button"
          onClick={() => onChange(p.days)}
          aria-pressed={value === p.days}
          className={cn(
            'h-full whitespace-nowrap rounded-full px-3 text-[13px] transition-colors',
            value === p.days ? 'bg-hover font-medium text-primary shadow-[inset_0_0_0_1px_var(--line)]' : 'text-muted hover:text-primary',
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
