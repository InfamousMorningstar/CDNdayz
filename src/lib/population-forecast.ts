import type { Outlook, Trend } from '@/types/intelligence';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Hour = { timestamp: number; playerCount: number; minutes: number };

export function lastBreak(hours: Hour[]) {
  for (let i = hours.length - 1; i > 0; i--) {
    if (hours[i].timestamp - hours[i - 1].timestamp > DAY) return i;
  }
  return 0;
}

export function weeklyTrend(hours: Hour[], origin: number): Trend | null {
  const week = 168 * HOUR;
  const seen = new Map<number, number>();
  let previous = 0, current = 0, last = origin - 2 * week;
  const days = Array(7).fill(0);
  for (const row of hours) {
    const at = row.timestamp;
    if (at < origin - 2 * week || at >= origin || row.minutes < 15) continue;
    if (at - last > 12 * HOUR) return null;
    last = at;
    seen.set(at, row.playerCount);
    const earlier = seen.get(at - week);
    if (earlier === undefined) continue;
    days[Math.floor((origin - at - HOUR) / DAY)]++;
    previous += earlier;
    current += row.playerCount;
  }
  const pairs = days.reduce((sum, n) => sum + n, 0);
  if (pairs < 112 || days.some(n => n < 12) || origin - last > 12 * HOUR) return null;
  previous /= pairs;
  current /= pairs;
  const change = current - previous;
  const steady = Math.abs(change) < Math.max(0.25, previous * 0.12);
  return { direction: steady ? 'stable' : change > 0 ? 'up' : 'down', previous, current, pairs };
}

function profile(hours: Hour[], end: number, from: number, to: number) {
  const total = new Float64Array(24);
  const weight = new Float64Array(24);
  for (let i = to - 1; i >= from; i--) {
    const { timestamp, minutes, playerCount } = hours[i];
    if (timestamp < end - 56 * DAY) break;
    if (timestamp >= end) continue;
    const h = (timestamp / HOUR) % 24;
    const w = Math.min(1, minutes / 30) * 2 ** ((timestamp - end) / (7 * DAY));
    total[h] += w * playerCount;
    weight[h] += w;
  }
  // Borrow a little from either side of an hour.
  return Array.from(total, (sum, h) => {
    const left = (h + 23) % 24, right = (h + 1) % 24;
    const n = weight[h] + (weight[left] + weight[right]) / 2;
    return { mean: n ? (sum + (total[left] + total[right]) / 2) / n : 0, days: n / 2 };
  });
}

function recentScale(hours: Hour[], baseline: (number | null)[], origin: number, split: number, older: boolean) {
  // A server can be a lot quieter after a break. Let the first few hours reset the level.
  let observed = 0, expected = 0;
  for (let i = hours.length - 1; i >= split && hours[i].timestamp > origin - 48 * HOUR; i--) {
    const base = baseline[hours[i].timestamp / HOUR % 24];
    if (base === null) continue;
    observed += hours[i].playerCount;
    expected += base;
  }
  const priorCount = older ? 3 : 30;
  return Math.min(2, (observed + priorCount) / (expected + priorCount));
}

export function forecast(hours: Hour[], origin: number, live: number | null, capacity = 0, split = lastBreak(hours)): Outlook {
  const empty: Outlook = { basis: live === null ? 'stale' : 'limited', normal: null, usual: null, points: [] };
  if (live === null || hours.length - split < 3) return empty;
  const recent = profile(hours, origin, split, hours.length);
  const age = (origin - hours[split].timestamp) / DAY;
  const prior = split && age < 14 ? profile(hours, hours[split - 1].timestamp + HOUR, 0, split) : null;
  const baseline = recent.map(({ mean, days }, h) => {
    const old = prior?.[h];
    const priorDays = old && old.days >= 3 ? 2 * (1 - age / 14) : 0;
    if (days < 2 && !priorDays) return null;
    return (mean * days + (old?.mean ?? 0) * priorDays) / (days + priorDays);
  });
  const hour = origin / HOUR % 24;
  const usual = baseline[hour];
  if (usual === null) return empty;

  const older = !!prior && prior.some(p => p.days >= 3);
  const scale = recentScale(hours, baseline, origin, split, older);
  const deviation = live - usual;
  const threshold = Math.max(1, Math.sqrt(usual + 0.5));
  const normal = deviation > threshold ? 'busy' : deviation < -threshold ? 'quiet' : 'normal';
  const limit = capacity > 0 ? capacity : Infinity;
  const points: Outlook['points'] = [];
  for (let step = 1; step <= 24; step++) {
    const mean = baseline[(hour + step) % 24];
    if (mean === null) continue;
    // Who's on now matters less as the night goes on.
    const momentum = Math.exp(-step / 2.5);
    const count = (mean * scale - 0.3) * (1 - momentum) + (live + (mean - usual) * scale * 0.5) * momentum;
    const keepLast = older && step === 1;
    const estimate = Math.min(limit, Math.max(0, keepLast ? live : count));
    const spread = (older ? 1.65 : 1.3) * Math.sqrt(estimate + 0.6);
    points.push({
      timestamp: origin + step * HOUR,
      estimate: +estimate.toFixed(2),
      players: keepLast ? estimate : Math.round(estimate),
      low: Math.max(0, Math.round(estimate - spread)),
      high: Math.min(limit, Math.round(estimate + spread)),
    });
  }
  return { basis: older ? 'older' : 'recent', normal, usual, points };
}
