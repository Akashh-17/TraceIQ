import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { riskApi } from '../../api/incidents.api';
import { RiskRing } from '../shared/Badges';
import { riskLabel } from '@/lib/incidents';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

// The people to look at first: highest risk score right now. Nothing is shown until someone
// actually has a score, so a quiet workspace is not cluttered with an empty box.
export function TopRiskCard() {
  const { data } = useQuery({ queryKey: ['risk', 'top'], queryFn: () => riskApi.top(5), refetchInterval: 30_000 });
  if (!data || data.length === 0) return null;

  return (
    <section className={cn(card, 'p-5')} aria-labelledby="top-risk-title">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="top-risk-title" className="text-[14px] font-medium text-primary">Highest-risk people</h3>
        <Link to="/detections" className="text-[12.5px] text-muted hover:text-primary">All incidents →</Link>
      </div>
      <ul className="mt-3 flex flex-col divide-y divide-border-muted">
        {data.map(p => (
          <li key={p.actor}>
            <Link
              to={`/actors/${encodeURIComponent(p.actor)}`}
              className="flex items-center gap-3 py-2.5 transition-colors hover:no-underline hover:opacity-80"
            >
              <RiskRing score={p.score} band={p.band} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[13px] text-primary">{p.actor}</p>
                <p className="text-[12px] text-muted">
                  {p.alertCount} {p.alertCount === 1 ? 'alert' : 'alerts'}
                  {p.distinctRules > 1 && ` from ${p.distinctRules} different rules`}
                </p>
              </div>
              <span className="shrink-0 text-[12.5px] text-secondary">{riskLabel(p.band)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
