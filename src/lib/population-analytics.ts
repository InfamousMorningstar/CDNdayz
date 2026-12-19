import type { PopulationSnapshot, ServerAnalytics, TimeRange } from '@/types/intelligence';

const MIN_TREND_SNAPSHOTS = 10;
const TREND_THRESHOLD_PERCENT = 8;
const MIN_HOURLY_SAMPLES = 2;
const MIN_RELIABLE_HOUR_BUCKETS = 3;

type Bucket = { total: number; count: number };

// Hourly summaries represent a variable number of five-minute observations.
function add(bucket: Bucket, row: PopulationSnapshot) {
  const weight = row.samples ?? 1;
  bucket.total += row.playerCount * weight;
  bucket.count += weight;
}

function average(bucket: Bucket) {
  return bucket.count ? Math.round(bucket.total / bucket.count) : null;
}

export function summarizePopulation(history: PopulationSnapshot[], timeRange: TimeRange) {
  const online = history.filter(s => s.status === 'online' || s.playerCount > 0);
  const readings = { total: 0, count: 0 };
  let peakPlayers = 0;
  for (const row of online) {
    add(readings, row);
    peakPlayers = Math.max(peakPlayers, row.peak ?? row.playerCount);
  }
  const expected = { '6h': 72, '1d': 288, '7d': 2016, '30d': 8640, '90d': 25920, '6m': 52416, '1y': 105120 };
  return {
    online, timeRange, peakPlayers, avgPlayers: average(readings) ?? 0,
    dataPointCount: readings.count,
    coverage: Math.min(100, Math.round(100 * readings.count / expected[timeRange])),
  };
}

function calcTrend(online: PopulationSnapshot[]): {
  direction: ServerAnalytics['trendDirection'];
  percent: number;
} {
  if (online.length < MIN_TREND_SNAPSHOTS) {
    return { direction: 'insufficient', percent: 0 };
  }

  const start = online[0].timestamp;
  const middle = start + Math.floor((online[online.length - 1].timestamp - start) / 2);
  const first = { total: 0, count: 0 };
  const second = { total: 0, count: 0 };
  for (const row of online) add(row.timestamp < middle ? first : second, row);
  if (!first.count || !second.count) return { direction: 'insufficient', percent: 0 };
  // Compare exact averages. Rounding 1.49 and 1.52 first would report +100%.
  const firstAvg = first.total / first.count;
  const secondAvg = second.total / second.count;

  if (firstAvg === 0) return { direction: secondAvg ? 'insufficient' : 'stable', percent: 0 };

  const pct = ((secondAvg - firstAvg) / firstAvg) * 100;
  if (pct > TREND_THRESHOLD_PERCENT) {
    return { direction: 'up', percent: Math.round(pct) };
  }
  if (pct < -TREND_THRESHOLD_PERCENT) {
    return { direction: 'down', percent: Math.round(Math.abs(pct)) };
  }
  return { direction: 'stable', percent: Math.round(Math.abs(pct)) };
}

function patterns(online: PopulationSnapshot[], now: number) {
  const week = Array.from({ length: 7 * 24 }, () => ({ total: 0, count: 0 }));
  const hours = new Map<number, Bucket>();
  for (const row of online) {
    const date = new Date(row.timestamp);
    const hour = date.getUTCHours();
    const bucket = hours.get(hour) ?? { total: 0, count: 0 };
    add(bucket, row);
    hours.set(hour, bucket);
    add(week[date.getUTCDay() * 24 + hour], row);
  }

  const cells = week.map((bucket, i) => ({
    day: Math.floor(i / 24),
    hour: i % 24,
    avgPlayers: bucket.count >= MIN_HOURLY_SAMPLES ? average(bucket) : null,
  }));
  const hasEnoughData = cells.filter(c => c.avgPlayers !== null).length >= 17;

  const hourly = new Map<number, number>();
  for (const [hour, bucket] of hours) {
    if (bucket.count >= MIN_HOURLY_SAMPLES) hourly.set(hour, average(bucket)!);
  }
  const ranked = [...hourly].sort((a, b) => b[1] - a[1]);
  const reliable = ranked.length >= MIN_RELIABLE_HOUR_BUCKETS;
  const forecast: ServerAnalytics['forecast'] = [];
  const current = new Date(now).getUTCHours();
  for (let hourOffset = 1; hourOffset <= 6; hourOffset++) {
    const hour = (current + hourOffset) % 24;
    const predictedPlayers = hourly.get(hour);
    if (predictedPlayers === undefined) continue;
    const label = (hour % 12 || 12) + (hour < 12 ? 'am' : 'pm');
    forecast.push({ hourOffset, label, predictedPlayers });
  }

  return {
    busiestHour: reliable ? ranked[0][0] : null,
    quietestHour: reliable ? ranked[ranked.length - 1][0] : null,
    heatmapData: { cells, hasEnoughData },
    forecast,
  };
}

export function computeAnalytics(
  serverId: string,
  { online, ...summary }: ReturnType<typeof summarizePopulation>,
  now: number,
): ServerAnalytics {
  const sorted = [...online].sort((a, b) => a.timestamp - b.timestamp);
  const { direction, percent } = calcTrend(sorted);
  return {
    serverId,
    ...summary,
    snapshots: sorted.map(({ timestamp, playerCount, samples, peak }) => ({ timestamp, playerCount, samples, peak })),
    lowestPlayers: sorted.length ? Math.min(...sorted.map(s => s.low ?? s.playerCount)) : 0,
    trendDirection: direction,
    trendPercent: percent,
    ...patterns(sorted, now),
  };
}
