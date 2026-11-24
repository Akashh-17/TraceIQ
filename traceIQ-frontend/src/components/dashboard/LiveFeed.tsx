import { useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../../api/axios';
import { card } from '../ui/styles';
import { cn } from '@/lib/utils';

const fetchRecentEvents = async () => {
  const { data } = await api.get('/api/v1/events', { params: { limit: 20 } });
  return data.data ?? [];
};

// Red for failures, amber for exports and deletions, plain for everything else.
function toneOf(action: string): 'danger' | 'warning' | 'normal' {
  if (['FAILED', 'DENIED', 'LOCKED'].some(w => action?.includes(w))) return 'danger';
  if (['EXPORTED', 'DELETED'].some(w => action?.includes(w))) return 'warning';
  return 'normal';
}

const DOT = { danger: 'bg-sev-high', warning: 'bg-sev-med', normal: 'bg-border-strong' };
const TEXT = { danger: 'text-sev-high', warning: 'text-sev-med', normal: 'text-primary' };

export function LiveFeed() {
  const listRef = useRef<HTMLOListElement>(null);

  const { data: events = [], dataUpdatedAt } = useQuery({
    queryKey: ['liveFeed'],
    queryFn: fetchRecentEvents,
    refetchInterval: 5000,
    staleTime: 0,
  });

  // New events arrive at the top, so jump back up when the list refreshes.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [dataUpdatedAt]);

  return (
    <section className={cn(card, 'flex h-full flex-col overflow-hidden')} aria-labelledby="live-title">
      <header className="flex items-center gap-2.5 border-b border-border px-5 py-4">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-status-resolved opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-status-resolved" />
        </span>
        <h3 id="live-title" className="flex-1 text-[14px] font-medium text-primary">Live activity</h3>
        <span className="text-[12px] text-muted">Every 5s</span>
      </header>

      <ol ref={listRef} className="flex-1 overflow-y-auto">
        {events.length === 0 ? (
          <li className="px-5 py-8 text-center text-[13px] text-muted">Nothing yet. New events appear here as they arrive.</li>
        ) : (
          events.map((e: { id: string; action: string; actor: string; createdAt: string }) => {
            const tone = toneOf(e.action);
            return (
              <li key={e.id} className="flex items-start gap-3 border-b border-border-muted px-5 py-2.5 last:border-b-0">
                <span className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', DOT[tone])} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate font-mono text-[12.5px]', TEXT[tone])}>{e.action}</p>
                  <p className="truncate text-[12.5px] text-muted">{e.actor}</p>
                </div>
                <time className="mt-0.5 shrink-0 font-mono text-[11.5px] text-muted" dateTime={e.createdAt}>
                  {e.createdAt ? format(new Date(e.createdAt), 'HH:mm:ss') : ''}
                </time>
              </li>
            );
          })
        )}
      </ol>
    </section>
  );
}
