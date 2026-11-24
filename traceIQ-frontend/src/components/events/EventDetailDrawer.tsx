import { useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { eventsApi } from '../../api/events.api';
import { useAiPanel } from '../../store/ai.store';
import { useAuthStore } from '../../store/auth.store';
import { canRunAi } from '@/lib/permissions';
import { ActionBadge } from '../shared/Badges';
import { RelativeTime } from '../shared/RelativeTime';
import { CopyButton } from '../shared/CopyButton';
import { Loading } from '../ui/Section';
import { button } from '../ui/styles';
import { cn } from '@/lib/utils';

interface DrawerProps {
  eventId: string | null;
  onClose: () => void;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-b border-border-muted py-2.5 last:border-b-0">
      <dt className="w-24 shrink-0 text-[13px] text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-[13.5px] text-primary">{children}</dd>
    </div>
  );
}

function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[13px] font-medium text-muted">{children}</h3>
      {action}
    </div>
  );
}

// One event, opened from the audit log: who did what to which resource, its raw details,
// and what the same person did around the same time.
export function EventDetailDrawer({ eventId, onClose }: DrawerProps) {
  const openAi = useAiPanel(state => state.openAi);
  const aiAllowed = canRunAi(useAuthStore(state => state.user?.role));

  const { data: event, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => eventsApi.getEventById(eventId!),
    enabled: !!eventId,
  });

  const { data: related } = useQuery({
    queryKey: ['event', eventId, 'related'],
    queryFn: () => eventsApi.getRelatedEvents(eventId!),
    enabled: !!eventId,
  });

  // Escape closes it.
  useEffect(() => {
    if (!eventId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventId, onClose]);

  if (!eventId) return null;

  return (
    <div className="fixed inset-0 z-[180] bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="Event details"
        className="absolute inset-y-0 right-0 flex w-full flex-col border-l border-border bg-surface shadow-[var(--shadow-card)] sm:w-[480px]"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-primary">Event details</p>
            {event && <p className="text-[12.5px] text-muted"><RelativeTime date={event.createdAt} /></p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-primary"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {isLoading ? (
          <Loading label="Loading event…" />
        ) : !event ? (
          <p className="flex flex-1 items-center justify-center text-[13.5px] text-muted">This event no longer exists.</p>
        ) : (
          <div className="flex flex-1 flex-col gap-7 overflow-y-auto p-5">
            <div>
              <ActionBadge action={event.action} />
              {/* The plain-English version written when the event was stored */}
              {event.nlRepresentation && (
                <p className="mt-3 text-[14.5px] leading-relaxed text-primary">{event.nlRepresentation}</p>
              )}
            </div>

            <dl>
              <DetailRow label="Person">
                <Link
                  to={`/actors/${encodeURIComponent(event.actor)}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 break-all font-mono text-[13px] text-accent"
                >
                  {event.actor} <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </DetailRow>
              <DetailRow label="Resource">
                {event.resourceType} <span className="font-mono text-[13px] text-secondary">{event.resourceId}</span>
              </DetailRow>
              <DetailRow label="Service">
                <span className="font-mono text-[13px]">{event.sourceService}</span>
              </DetailRow>
            </dl>

            <div>
              <Heading action={<CopyButton text={JSON.stringify(event.metadata, null, 2)} />}>Details sent with it</Heading>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-border bg-input px-4 py-3 font-mono text-[12.5px] leading-relaxed text-primary">
                {JSON.stringify(event.metadata, null, 2)}
              </pre>
            </div>

            <div>
              <Heading>Same person, 30 minutes either side</Heading>
              {related?.length > 0 ? (
                <ol className="rounded-xl border border-border">
                  {related.map((r: { id: string; action: string; createdAt: string }) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 border-b border-border-muted px-3 py-2 last:border-b-0">
                      <ActionBadge action={r.action} />
                      <span className="text-[12.5px] text-muted"><RelativeTime date={r.createdAt} /></span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-[13px] text-muted">Nothing else from this person around then.</p>
              )}
            </div>
          </div>
        )}

        {event && aiAllowed && (
          <footer className="shrink-0 border-t border-border p-4">
            <button
              type="button"
              className={cn(button.ai, 'w-full')}
              onClick={() => { onClose(); openAi(event.actor); }}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Ask AI about this person
            </button>
          </footer>
        )}
      </aside>
    </div>
  );
}
