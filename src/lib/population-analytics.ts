import { activitySummary, HOUR } from '@/lib/population-engine';
import { forecast, lastBreak, weeklyTrend } from '@/lib/population-forecast';
import { isFresh } from '@/lib/population-local';
import { TIME_RANGE_OPTIONS, type PeriodStats, type PopulationSnapshot,
  type ServerAnalytics, type TimeRange } from '@/types/intelligence';

type Point = {
  timestamp: number;
  playerCount: number;
  minutes: number;
  samples: number;
  peak: number;
  peakAt: number;
  partial: boolean;
};

export const hourStart = (ts: number) => Math.floor(ts / HOUR) * HOUR;
const periodStart = (range: TimeRange, now: number) =>
  now - TIME_RANGE_OPTIONS.find(item => item.value === range)!.days * 24 * HOUR;

// Stop at the midpoint between checks. Don't stretch one reading across a missing afternoon.
function duration(rows: PopulationSnapshot[], i: number, now: number) {
  const row = rows[i];
  if (row.hourly) return row.minutes ?? (row.source === 'adm' ? (row.samples ?? 1) * 5 : 60);
  const at = row.timestamp;
  const start = hourStart(at);
  const reach = row.source === 'adm' ? 150_000 : 600_000;
  const prev = rows[i - 1]?.timestamp ?? -Infinity;
  const next = rows[i + 1]?.timestamp ?? Infinity;
  const left = Math.max(start, at - reach, prev >= start ? (prev + at) / 2 : start);
  const right = Math.min(now, at + reach, next < start + HOUR ? (at + next) / 2 : start + HOUR);
  return Math.max(1 / 60, (right - left) / 60_000);
}

export function populationHours(rows: PopulationSnapshot[], now: number) {
  const readings: Point[] = [];
  const hours: Point[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.status !== 'online' || row.timestamp > now || row.samples === 0) continue;
    const { timestamp, playerCount } = row;
    const at = hourStart(timestamp);
    const minutes = duration(rows, i, now);
    const peak = row.peak ?? playerCount;
    const samples = row.samples ?? 1;
    const point = { timestamp, playerCount, minutes, peak, samples, peakAt: timestamp,
      partial: !!row.hourly && row.peak === undefined && samples > 1 };
    if (timestamp >= now - 24 * HOUR) readings.push(point);
    const hour = hours.at(-1);
    if (!hour || hour.timestamp !== at) {
      hours.push(row.hourly ? point : { ...point, timestamp: at });
      continue;
    }
    hour.playerCount += (playerCount - hour.playerCount) * minutes / (hour.minutes + minutes);
    hour.minutes += minutes;
    hour.samples += samples;
    if (peak > hour.peak) {
      hour.peak = peak;
      hour.peakAt = timestamp;
    }
  }
  return { readings, hours };
}

export function preparePopulation(history: PopulationSnapshot[], now: number) {
  const rows = history.filter(s => s.timestamp <= now);
  const activity = activitySummary(rows, now);
  const { latest } = activity;
  const live = latest?.status === 'online' && isFresh(latest, now) ? latest.players : null;
  const { hours, readings } = populationHours(rows, now);
  const origin = hourStart(now);
  const split = lastBreak(hours);
  const gap = split ? { before: hours[split - 1].timestamp, after: hours[split].timestamp } : null;
  return { hours, readings, activity, gap, trend: weeklyTrend(hours.slice(-337), origin),
    outlook: forecast(hours, origin, live, latest?.capacity, split) };
}

type Data = ReturnType<typeof preparePopulation>;

function period(data: Data, range: TimeRange, now: number) {
  const since = periodStart(range, now);
  const points = range === '1d' || range === '6h' ? data.readings : data.hours;
  return points.filter(p => p.timestamp >= since);
}

export function summarizePopulation(data: Data, range: TimeRange, now: number): PeriodStats {
  const hoursTotal = (now - periodStart(range, now)) / HOUR;
  let sum = 0, minutes = 0, hoursSeen = 0, dataPointCount = 0;
  let last = -1, partialPeaks = false;
  let highest: Point | undefined;
  for (const point of period(data, range, now)) {
    const hour = Math.min(hoursTotal - 1, Math.floor((now - point.timestamp) / HOUR));
    if (last !== hour) hoursSeen++;
    last = hour;
    sum += point.playerCount * point.minutes;
    minutes += point.minutes;
    dataPointCount += point.samples;
    if (!highest || point.peak >= highest.peak) highest = point;
    partialPeaks ||= point.partial;
  }
  const mean = minutes ? sum / minutes : null;
  return { avgPlayers: mean === null || mean < 0.05 ? mean : Math.round(10 * mean) / 10,
    peakPlayers: highest?.peak ?? null, peakAt: highest?.peakAt ?? null,
    hoursSeen, hoursTotal, partialPeaks, dataPointCount };
}

export function computeAnalytics(serverId: string, data: Data, timeRange: TimeRange, now: number): ServerAnalytics {
  const { gap, trend, outlook, hours } = data;
  const older = gap && outlook.basis === 'older';
  const end = older ? gap.before + HOUR : hourStart(now);
  const start = Math.max(end - 56 * 24 * HOUR, !older && gap ? gap.after : 0);
  return {
    serverId, timeRange, ...summarizePopulation(data, timeRange, now), trend, outlook,
    gap: gap && (older || periodStart(timeRange, now) < gap.after) ? gap : null,
    snapshots: period(data, timeRange, now).map(p => [p.timestamp, +p.playerCount.toFixed(3), +p.minutes.toFixed(2), p.peak]),
    patterns: hours.filter(p => p.timestamp >= start && p.timestamp < end && p.minutes >= 15)
      .map(p => [p.timestamp, +p.playerCount.toFixed(2)]),
  };
}
