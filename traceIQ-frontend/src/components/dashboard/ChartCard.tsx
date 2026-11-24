import type { ReactNode } from 'react';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

// The frame every dashboard chart sits in: a title, an optional note, and the chart.
export function ChartCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className={cn(card, 'flex h-[300px] flex-col overflow-hidden')}>
      <div className="flex items-baseline justify-between gap-3 px-5 pt-4">
        <h3 className="text-[14px] font-medium text-primary">{title}</h3>
        {note && <span className="text-[12px] text-muted">{note}</span>}
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2 pt-3">{children}</div>
    </div>
  );
}

// Tooltip shared by the charts: a label and one line per series.
export function ChartTooltip({ active, payload, label, unit }: {
  active?: boolean;
  payload?: { dataKey: string; value: number; color?: string; fill?: string }[];
  label?: string;
  unit?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-elevated px-3 py-2 shadow-[var(--shadow-card)]">
      <p className="text-[12px] font-medium text-primary">{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} className="mt-1 text-[12px] text-secondary">
          {payload.length > 1 && <span style={{ color: p.fill ?? p.color }}>■ </span>}
          {p.value.toLocaleString()} {unit ?? (payload.length > 1 ? p.dataKey.toLowerCase() : '')}
        </p>
      ))}
    </div>
  );
}

// Axis styling used by every chart.
export const axisProps = {
  stroke: 'var(--muted)',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;
