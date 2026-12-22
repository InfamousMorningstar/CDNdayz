import { TIME_RANGE_OPTIONS, type ChartPoint, type ForecastPoint, type PatternPoint, type Reading, type TimeRange } from '@/types/intelligence';

const HOUR = 3_600_000;

export function averageLabel(value: number | null) {
  if (value === null) return '–';
  return value > 0 && value < 0.05 ? '<0.1' : +value.toFixed(1);
}

export function isFresh(latest: Reading, now: number) {
  return latest.ts <= now && now - latest.ts <= (latest.source === 'adm' ? 12 : 30) * 60_000;
}

export function tonight(points: ForecastPoint[], now: number) {
  const start = new Date(now).setHours(18, 0, 0, 0);
  const end = new Date(now).setHours(24, 0, 0, 0);
  const evening = points.filter(p => p.timestamp >= Math.max(start, now) && p.timestamp < end);
  if (evening.length < Math.floor((end - Math.max(now, start)) / HOUR)) return null;
  return evening.sort((a, b) => b.estimate - a.estimate)[0] ?? null;
}

export function bestTime(points: ForecastPoint[], now: number) {
  const next = points.filter(p => p.timestamp >= now && p.timestamp < now + 24 * HOUR);
  if (next.length < 18) return null;
  const best = next.reduce((a, b) => a.estimate >= b.estimate ? a : b);
  return next.some(p => p.players < best.players) ? best : null;
}

// Count a repeated hour in autumn once for that date.
export function localWeek(points: PatternPoint[]) {
  const days = Array.from({ length: 84 }, () => new Map<number, { sum: number; n: number }>());
  for (const [ts, players] of points) {
    const date = new Date(ts);
    const cell = days[date.getDay() * 12 + Math.floor(date.getHours() / 2)];
    const key = date.setHours(0, 0, 0, 0);
    const day = cell.get(key) ?? { sum: 0, n: 0 };
    day.sum += players;
    day.n++;
    cell.set(key, day);
  }
  return days.map(cell => {
    if (cell.size < 2) return null;
    let sum = 0;
    for (const day of cell.values()) sum += day.sum / day.n;
    return sum / cell.size;
  });
}

const minutes: Record<TimeRange, number> = {
  '6h': 15, '1d': 30, '7d': 60, '30d': 360, '90d': 1440, '6m': 2880, '1y': 4320,
};

export function chartBuckets(points: ChartPoint[], range: TimeRange, now: number) {
  const width = minutes[range];
  const days = TIME_RANGE_OPTIONS.find(item => item.value === range)!.days;
  const start = new Date(now - days * 24 * HOUR);
  if (width >= 360) start.setHours(0, 0, 0, 0);
  else start.setMinutes(Math.floor(start.getMinutes() / width) * width, 0, 0);
  const buckets = [];
  let i = 0;
  for (let ts = +start; ts <= now;) {
    // A local day can have 23 or 25 hours.
    const end = width >= 360 ? new Date(ts).setMinutes(width) : ts + width * 60_000;
    let sum = 0, time = 0, peak = 0;
    while (i < points.length && points[i][0] < end) {
      const [, count, duration, high] = points[i++];
      sum += count * duration;
      time += duration;
      peak = Math.max(peak, high);
    }
    buckets.push({ ts, players: time ? sum / time : null, peak });
    ts = end;
  }
  return buckets;
}
