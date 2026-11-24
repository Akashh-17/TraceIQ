import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { ChartCard, ChartTooltip, axisProps } from './ChartCard';

// Long labels (emails, action codes) are cut so the bars keep their room.
const shorten = (v: string) => (v.length > 20 ? `${v.slice(0, 20)}…` : v);

// A horizontal bar chart of "name → count", used for top actions and top people.
function RankingChart({ data, labelKey, color, unit }: {
  data: Record<string, string | number>[];
  labelKey: string;
  color: string;
  unit: string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
        <XAxis type="number" {...axisProps} allowDecimals={false} />
        <YAxis type="category" dataKey={labelKey} {...axisProps} width={150} tickFormatter={shorten}
          tick={{ fontFamily: 'var(--font-mono)', fontSize: 11 }} />
        <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: 'var(--hover)' }} />
        <Bar dataKey="count" fill={color} radius={[0, 4, 4, 0]} barSize={12} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ActionDistributionChart({ data }: { data: { action: string; count: number }[] }) {
  return (
    <ChartCard title="Most common actions" note="All time">
      <RankingChart data={data} labelKey="action" color="var(--accent)" unit="events" />
    </ChartCard>
  );
}

export function TopActorsChart({ data }: { data: { actor: string; count: number }[] }) {
  return (
    <ChartCard title="Most active people" note="All time">
      <RankingChart data={data} labelKey="actor" color="var(--sev-low)" unit="events" />
    </ChartCard>
  );
}
