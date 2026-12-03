import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '../../api/dashboard.api';
import { detectionsApi } from '../../api/detections.api';
import { KpiCard } from '../../components/dashboard/KpiCard';
import { EventsPerHourChart } from '../../components/dashboard/EventsPerHourChart';
import { DetectionTrendChart } from '../../components/dashboard/DetectionTrendChart';
import { ActionDistributionChart, TopActorsChart } from '../../components/dashboard/DashboardCharts';
import { LiveFeed } from '../../components/dashboard/LiveFeed';
import { TopRiskCard } from '../../components/dashboard/TopRiskCard';
import { GettingStarted } from '../../components/onboarding/GettingStarted';
import { WaitingForEvents } from '../../components/onboarding/WaitingForEvents';
import { LoadError } from '../../components/shared/LoadError';
import { useAuthStore } from '../../store/auth.store';
import { canViewEvents } from '@/lib/permissions';

export function DashboardPage() {
  const seesEvents = canViewEvents(useAuthStore(state => state.user?.role));

  const { data: stats, isLoading: statsLoading, error: statsError, refetch: refetchStats } = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: dashboardApi.getStats,
    // A brand-new workspace checks every 5s, so the dashboard appears as soon as the first event
    // lands; after that every 30s, so the numbers keep up with new events.
    refetchInterval: query => ((query.state.data?.totalEvents ?? 0) === 0 ? 5000 : 30_000),
  });

  // The charts refresh too (every 60s), so they keep up with the numbers above them.
  const { data: trends, isLoading: trendsLoading } = useQuery({
    queryKey: ['dashboard', 'trends'],
    queryFn: dashboardApi.getTrends,
    refetchInterval: 60_000,
  });

  const { data: detectionTrend, isLoading: detectionTrendLoading } = useQuery({
    queryKey: ['dashboard', 'detectionTrend'],
    queryFn: dashboardApi.getDetectionTrend,
    refetchInterval: 60_000,
  });

  // Same query (and cache) as the sidebar's alert badge.
  const { data: alerts } = useQuery({
    queryKey: ['detections', 'summary'],
    queryFn: detectionsApi.summary,
    refetchInterval: 15_000,
  });

  const loading = statsLoading || trendsLoading || detectionTrendLoading;

  if (loading) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true">
        <div className="grid grid-cols-2 gap-4 2xl:grid-cols-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-[118px] rounded-2xl skeleton" />)}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {[...Array(4)].map((_, i) => <div key={i} className="h-[300px] rounded-2xl skeleton opacity-60" />)}
        </div>
      </div>
    );
  }

  // Couldn't load (and nothing loaded earlier to fall back on): say so, rather than
  // showing the "no events yet" screen, which would be untrue.
  if (statsError && !stats) {
    return <LoadError error={statsError} what="the overview" onRetry={() => refetchStats()} />;
  }

  // No events yet: charts of zeros help nobody, so show what to do instead.
  if ((stats?.totalEvents ?? 0) === 0) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6 animate-blur-fade-in">
        <GettingStarted />
        <WaitingForEvents />
      </div>
    );
  }

  const failedLogins: number = stats?.failedLoginsToday ?? 0;
  const openAlerts: number = alerts?.open ?? 0;
  const openAlertsCard = (
    <KpiCard
      title="Open alerts"
      value={openAlerts.toLocaleString()}
      tone={openAlerts > 0 ? 'danger' : 'default'}
      hint={openAlerts > 0 ? (seesEvents ? 'Need a look → Detections' : 'Need a look') : 'Nothing needs a look'}
    />
  );

  return (
    // Side by side on wide screens; on narrower ones the live feed moves below the
    // content, otherwise its fixed width would squeeze the numbers and charts.
    <div className="flex flex-col gap-6 animate-blur-fade-in lg:h-full lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-6 lg:overflow-y-auto lg:pr-1">
        <GettingStarted />

        <div className="grid grid-cols-2 gap-4 2xl:grid-cols-4">
          <KpiCard
            title="Events recorded"
            value={(stats?.totalEvents ?? 0).toLocaleString()}
            hint={`From ${(stats?.uniqueActors ?? 0).toLocaleString()} people`}
          />
          <KpiCard title="Events today" value={(stats?.eventsToday ?? 0).toLocaleString()} hint="Since midnight" />
          <KpiCard
            title="Failed logins today"
            value={failedLogins.toLocaleString()}
            tone={failedLogins > 0 ? 'danger' : 'default'}
            hint={failedLogins > 0 ? 'Wrong passwords and blocked sign-ins' : 'None so far'}
          />
          {/* Viewers see the count but not the alerts page */}
          {seesEvents ? (
            <Link to="/detections" className="rounded-2xl hover:no-underline focus-visible:outline-2 focus-visible:outline-accent">
              {openAlertsCard}
            </Link>
          ) : openAlertsCard}
        </div>

        {/* Who to look at first (names people, so only for roles that may read the audit log) */}
        {seesEvents && <TopRiskCard />}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <EventsPerHourChart data={trends ?? []} />
          <DetectionTrendChart data={detectionTrend ?? []} />
          <ActionDistributionChart data={stats?.topActions ?? []} />
          <TopActorsChart data={stats?.topActors ?? []} />
        </div>
      </div>

      {/* The live feed lists people's individual actions: only for roles that may read the audit log */}
      {seesEvents && (
        <div className="flex h-[440px] w-full shrink-0 flex-col lg:h-auto lg:w-80">
          <LiveFeed />
        </div>
      )}
    </div>
  );
}
