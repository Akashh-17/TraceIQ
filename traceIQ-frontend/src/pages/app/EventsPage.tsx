import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Download, ScrollText, Search, SearchX } from 'lucide-react';
import { eventsApi } from '../../api/events.api';
import { DateRangeFilter, type DateRangeDays, daysToFromDate } from '../../components/shared/DateRangeFilter';
import { EventsTable } from '../../components/events/EventsTable';
import { EventDetailDrawer } from '../../components/events/EventDetailDrawer';
import { EmptyState } from '../../components/shared/EmptyState';
import { LoadError } from '../../components/shared/LoadError';
import { Pagination } from '../../components/ui/Pagination';
import { Loading } from '../../components/ui/Section';
import { button, card, field } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';
import { canExportEvents } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export function EventsPage() {
  const [cursor, setCursor]               = useState<string | undefined>(undefined);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  // Exporting is for auditors and admins; the server refuses it for everyone else.
  const canExport = canExportEvents(useAuthStore(state => state.user?.role));

  const [actorFilter, setActorFilter]   = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [dateRange, setDateRange]       = useState<DateRangeDays>(null);
  const [appliedFilters, setAppliedFilters] = useState({ actor: '', action: '', dateRange: null as DateRangeDays });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['events', cursor, appliedFilters],
    queryFn: () => eventsApi.getEvents({
      cursor,
      actor:  appliedFilters.actor  || undefined,
      action: appliedFilters.action || undefined,
      from:   daysToFromDate(appliedFilters.dateRange),
      limit: 20,
    }),
  });

  // Changing a filter starts again from the first page.
  const resetPages = () => {
    setCursor(undefined);
    setCursorHistory([]);
  };

  const applyFilters = () => {
    resetPages();
    setAppliedFilters({ actor: actorFilter.trim(), action: actionFilter.trim(), dateRange });
  };

  const isFiltered = !!(appliedFilters.actor || appliedFilters.action || appliedFilters.dateRange);
  const clearFilters = () => {
    setActorFilter('');
    setActionFilter('');
    setDateRange(null);
    resetPages();
    setAppliedFilters({ actor: '', action: '', dateRange: null });
  };

  const exportMutation = useMutation({
    mutationFn: () => eventsApi.exportCsv({
      actor:  appliedFilters.actor  || undefined,
      action: appliedFilters.action || undefined,
      from:   daysToFromDate(appliedFilters.dateRange),
    }),
  });

  const handleNext = () => {
    if (data?.meta?.nextCursor) {
      setCursorHistory(h => [...h, cursor ?? '']);
      setCursor(data.meta.nextCursor);
    }
  };

  const handlePrev = () => {
    const h = [...cursorHistory];
    const prev = h.pop();
    setCursorHistory(h);
    setCursor(prev === '' ? undefined : prev);
  };

  const events = data?.data ?? [];

  return (
    <div className="flex flex-col gap-4 animate-blur-fade-in">
      {/* Filters. Typing doesn't search until you press Enter or Search, so the list doesn't jump. */}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={e => { e.preventDefault(); applyFilters(); }}
        role="search"
      >
        <DateRangeFilter value={dateRange} onChange={days => {
          setDateRange(days);
          resetPages();
          setAppliedFilters(f => ({ ...f, dateRange: days }));
        }} />
        <label className="relative w-full sm:w-56">
          <span className="sr-only">Person</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="text"
            placeholder="Person's email"
            value={actorFilter}
            onChange={e => setActorFilter(e.target.value)}
            className={cn(field, 'pl-9')}
          />
        </label>
        <label className="relative w-full sm:w-52">
          <span className="sr-only">Action</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="text"
            placeholder="Action, e.g. LOGIN_FAILED"
            value={actionFilter}
            onChange={e => setActionFilter(e.target.value)}
            className={cn(field, 'pl-9 font-mono text-[13px]')}
          />
        </label>
        <button type="submit" className={button.secondary}>Search</button>
        {canExport && <button
          type="button"
          onClick={() => exportMutation.mutate()}
          disabled={exportMutation.isPending || events.length === 0}
          className={cn(button.ghost, 'sm:ml-auto')}
          title="Download every event that matches these filters"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {exportMutation.isPending ? 'Exporting…' : 'Export CSV'}
        </button>}
      </form>

      {isLoading ? (
        <Loading label="Loading events…" />
      ) : error && !data ? (
        <LoadError error={error} what="the audit log" onRetry={() => refetch()} />
      ) : events.length === 0 ? (
        isFiltered ? (
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="No events match these filters"
            description="Try a different person or action, or a wider time range."
            action={{ label: 'Clear filters', onClick: clearFilters }}
          />
        ) : (
          <EmptyState
            icon={<ScrollText className="h-5 w-5" />}
            title="No events yet"
            description="Every action your services report shows up here, newest first. Connect a service to start recording."
            action={{ label: 'Connect data', to: '/integration' }}
          />
        )
      ) : (
        <div>
          <div className={cn(card, 'overflow-hidden')}>
            <EventsTable data={events} onRowClick={ev => setSelectedEventId(ev.id)} />
          </div>
          <Pagination
            hasPrev={cursorHistory.length > 0}
            hasNext={!!data?.meta?.nextCursor}
            onPrev={handlePrev}
            onNext={handleNext}
          />
        </div>
      )}

      <EventDetailDrawer eventId={selectedEventId} onClose={() => setSelectedEventId(null)} />
    </div>
  );
}
