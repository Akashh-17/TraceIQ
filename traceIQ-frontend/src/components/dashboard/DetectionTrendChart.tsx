import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { format, parseISO } from 'date-fns';
import { ChartCard, ChartTooltip, axisProps } from './ChartCard';

export function DetectionTrendChart({ data }: { data: { date: string; HIGH: number; MEDIUM: number; LOW: number }[] }) {
  const formatted = data?.map(d => ({
    date: format(parseISO(d.date), 'MMM d'),
    High: d.HIGH,
    Medium: d.MEDIUM,
    Low: d.LOW,
  })) ?? [];

  return (
    <ChartCard title="Alerts by severity" note="Last 7 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={formatted} margin={{ top: 4, right: 12, left: -18, bottom: 0 }}>
          <XAxis dataKey="date" {...axisProps} />
          <YAxis {...axisProps} allowDecimals={false} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--hover)' }} />
          {/* itemSorter null keeps High, Medium, Low in severity order instead of alphabetical */}
          <Legend itemSorter={null} iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 12, color: 'var(--muted)' }} />
          <Bar dataKey="High" stackId="a" fill="var(--sev-high)" />
          <Bar dataKey="Medium" stackId="a" fill="var(--sev-med)" />
          <Bar dataKey="Low" stackId="a" fill="var(--sev-low)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
