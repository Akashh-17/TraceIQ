import type { ReactNode } from 'react';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  title: string;
  value: string | number;
  hint?: ReactNode;      // one line under the number
  tone?: 'default' | 'danger';
}

export function KpiCard({ title, value, hint, tone = 'default' }: KpiCardProps) {
  return (
    // @container lets the number size itself to THIS card's width (cqw units), so a large
    // value like 243,728 always fits, whatever the screen size or grid layout.
    <div className={cn(card, '@container p-5')}>
      <p className="text-[13px] text-secondary">{title}</p>
      <p
        className={cn(
          'mt-3 text-[clamp(26px,14cqw,40px)] font-semibold leading-none tracking-[-0.03em] tabular-nums',
          tone === 'danger' ? 'text-sev-high' : 'text-primary',
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-2 truncate text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}
