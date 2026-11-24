import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { format } from 'date-fns';
import { ChartCard, ChartTooltip, axisProps } from './ChartCard';

export function EventsPerHourChart({ data }: { data: { hour: string; count: number }[] }) {
  const formatted = data?.map(d => ({ time: format(new Date(d.hour), 'HH:mm'), count: d.count })) ?? [];

  return (
    <ChartCard title="Events per hour" note="Last 24 hours">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 4, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="events-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="time" {...axisProps} minTickGap={24} />
          <YAxis {...axisProps} allowDecimals={false} />
          <Tooltip content={<ChartTooltip unit="events" />} cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }} />
          <Area type="monotone" dataKey="count" stroke="var(--accent)" strokeWidth={1.75} fill="url(#events-fill)" />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
