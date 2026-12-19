"use client";

import { useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TIME_RANGE_OPTIONS, type ServerAnalytics, type TimeRange } from '@/types/intelligence';

const minutes: Record<TimeRange, number> = {
  '6h': 5, '1d': 15, '7d': 60, '30d': 360, '90d': 1440, '6m': 2880, '1y': 4320,
};

const spoken: Record<TimeRange, string> = {
  '6h': '6 hours', '1d': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days', '6m': '6 months', '1y': 'year',
};

export function PopulationChart({ analytics, end }: { analytics: ServerAnalytics; end: number }) {
  const { snapshots, timeRange, avgPlayers } = analytics;
  const rows = useMemo(() => {
    const width = minutes[timeRange] * 60_000;
    const days = TIME_RANGE_OPTIONS.find(item => item.value === timeRange)!.days;
    // Buckets of 6 hours or more start at local midnight so a bar labelled
    // "Dec 17" covers Dec 17 in the viewer's time zone, matching the labels.
    let start = Math.floor((end - days * 86_400_000) / width) * width;
    if (width >= 6 * 3_600_000) {
      const midnight = new Date(end - days * 86_400_000);
      midnight.setHours(0, 0, 0, 0);
      start = midnight.getTime();
    }
    const buckets = Array.from({ length: Math.floor((end - start) / width) + 1 }, (_, i) =>
      ({ ts: start + i * width, total: 0, count: 0, peak: 0 }));
    for (const point of snapshots) {
      const bucket = buckets[Math.floor((point.timestamp - start) / width)];
      if (!bucket) continue;
      const n = point.samples ?? 1;
      bucket.total += point.playerCount * n;
      bucket.count += n;
      bucket.peak = Math.max(bucket.peak, point.peak ?? point.playerCount);
    }
    return buckets.map(({ ts, total, count, peak }) => ({
      ts, players: count ? Math.round(total / count) : null, peak, count,
    }));
  }, [snapshots, timeRange, end]);

  const short = timeRange === '6h' || timeRange === '1d';
  const tick = new Intl.DateTimeFormat(undefined, short
    ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  const ticks = timeRange === '7d'
    ? rows.filter(row => new Date(row.ts).getHours() === 0).map(row => row.ts)
    : undefined;
  const stamp = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const axis = { fontSize: 11, fill: 'var(--v2-muted)' };
  const filled = rows.filter(row => row.players !== null);
  const label = spoken[timeRange];
  const summary = filled.length
    ? `Players over the last ${label}: average ${avgPlayers}, highest ${Math.max(...filled.map(row => row.peak))}, ${filled.length} of ${rows.length} periods with readings.`
    : `No player readings in the last ${label}.`;
  return (
    <div className="si-chart" role="img" aria-label={summary}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 14, right: 10, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="si-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--v2-online)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--v2-online)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--v2-line)" />
          <XAxis dataKey="ts" ticks={ticks} tickFormatter={ts => tick.format(ts)} tick={axis} minTickGap={44}
            axisLine={false} tickLine={false} tickMargin={8} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false}
            domain={[0, (max: number) => Math.max(5, Math.ceil(max / 5) * 5)]} />
          <Tooltip cursor={{ stroke: 'var(--v2-muted)', strokeDasharray: '3 4' }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as typeof rows[number] | undefined;
              if (!active || row?.players == null) return null;
              return <div className="si-tooltip">
                <small>{stamp.format(row.ts)}</small>
                <strong>{row.players} {row.players === 1 ? 'player' : 'players'}</strong>
                {row.count > 1 && <small>Peak {row.peak} · {row.count} readings</small>}
              </div>;
            }} />
          <ReferenceLine y={avgPlayers} stroke="var(--v2-muted)" strokeDasharray="4 5" />
          <Area type="linear" dataKey="players" isAnimationActive={false} connectNulls={false}
            stroke="var(--v2-online)" strokeWidth={2.25} fill="url(#si-fill)"
            dot={props => {
              const { cx, cy, index, payload } = props;
              const isolated = rows[index - 1]?.players == null && rows[index + 1]?.players == null;
              return <circle key={index} cx={cx} cy={cy} r={isolated && payload.players !== null ? 3 : 0} fill="var(--v2-online)" />;
            }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
