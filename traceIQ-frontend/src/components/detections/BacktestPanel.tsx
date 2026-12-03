import { Link } from 'react-router-dom';
import { FlaskConical, TriangleAlert } from 'lucide-react';
import type { BacktestResult } from '../../api/rules.api';
import { RelativeTime } from '../shared/RelativeTime';
import { SeverityBadge } from '../shared/Badges';
import { cn } from '@/lib/utils';

// Turns the numbers into a verdict an admin can act on before switching a rule on.
function verdict(result: BacktestResult): { tone: 'ok' | 'warn'; text: string } {
  const { alertCount, days, byActor } = result;
  if (alertCount === 0) {
    return { tone: 'ok', text: 'It would not have fired. That is fine if the behaviour should be rare; if you expected alerts, loosen the rule.' };
  }
  const top = byActor[0];
  if (top && alertCount >= 5 && top.alerts / alertCount >= 0.5) {
    return { tone: 'warn', text: `More than half of the alerts come from ${top.actor}. If that is a service account or a scheduled job, add it to “Ignore these people”.` };
  }
  if (alertCount / days > 3) {
    return { tone: 'warn', text: 'That is more than 3 alerts a day, which people will start to ignore. Raise the threshold or narrow the rule.' };
  }
  return { tone: 'ok', text: 'A manageable number of alerts. Open a few of them below to check they are the ones you want.' };
}

// What a rule WOULD have done over past events. Nothing here was saved or sent to anyone.
export function BacktestPanel({ result }: { result: BacktestResult }) {
  const v = verdict(result);
  return (
    <div className="rounded-xl border border-border bg-base/40 p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-[13px] font-medium text-accent">
        <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Backtest · last {result.days} days
      </p>
      <p className="mt-2 text-[15px] text-primary">
        Would have raised <span className="font-semibold">{result.alertCount.toLocaleString()}</span> {result.alertCount === 1 ? 'alert' : 'alerts'}
        <span className="text-[13px] text-muted"> · checked {result.eventsScanned.toLocaleString()} events</span>
      </p>
      {result.truncated && (
        <p className="mt-2 flex items-start gap-2 text-[12.5px] text-warn">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Too many events to check them all, so this covers only the oldest part of the period.
        </p>
      )}
      <p className={cn('mt-2 text-[13px] leading-relaxed', v.tone === 'warn' ? 'text-warn' : 'text-secondary')}>{v.text}</p>

      {result.byActor.length > 0 && (
        <>
          <p className="mt-4 text-[13px] font-medium text-muted">Who it would have flagged</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {result.byActor.slice(0, 5).map(a => (
              <li key={a.actor} className="flex items-center justify-between gap-3 text-[13px]">
                <Link to={`/actors/${encodeURIComponent(a.actor)}`} className="truncate font-mono text-secondary hover:text-primary">{a.actor}</Link>
                <span className="shrink-0 tabular-nums text-muted">{a.alerts} {a.alerts === 1 ? 'alert' : 'alerts'}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {result.samples.length > 0 && (
        <>
          <p className="mt-4 text-[13px] font-medium text-muted">Most recent</p>
          <ul className="mt-2 flex flex-col divide-y divide-border-muted">
            {result.samples.slice(0, 6).map((s, i) => (
              <li key={i} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={s.severity} />
                  <span className="font-mono text-[12.5px] text-secondary">{s.actor}</span>
                  <span className="text-[12.5px] text-muted"><RelativeTime date={s.triggeredAt} /></span>
                </div>
                <p className="text-[12.5px] leading-relaxed text-muted">{s.description}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
