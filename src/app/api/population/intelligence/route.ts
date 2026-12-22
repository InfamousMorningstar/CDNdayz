import { NextRequest, NextResponse } from 'next/server';
import { intelligenceHistory } from '@/lib/population-store';
import { servers } from '@/lib/servers';
import { countTraffic } from '@/lib/pvp-store';
import { computeAnalytics, preparePopulation, summarizePopulation } from '@/lib/population-analytics';
import { TIME_RANGE_OPTIONS, type Comparison, type TimeRange } from '@/types/intelligence';

async function network(now: number) {
  const data = await Promise.all(servers.map(async server =>
    preparePopulation(await intelligenceHistory(server.id, now), now)));
  const comparisons = new Map<TimeRange, Comparison[]>();
  const traffic = new Map<string, ReturnType<typeof countTraffic>>();
  return async (index: number, range: TimeRange) => {
    let compareRows = comparisons.get(range);
    if (!compareRows) {
      compareRows = data.map((item, i) => {
        const { avgPlayers, peakPlayers } = summarizePopulation(item, range, now);
        return {
          serverId: servers[i].id, serverName: servers[i].name, avgPlayers, peakPlayers,
          latest: item.activity.latest, basis: item.outlook.basis, forecast: item.outlook.points,
        };
      });
      comparisons.set(range, compareRows);
    }
    const serverId = servers[index].id;
    const activity = data[index].activity;
    if (!activity.intervals && !traffic.has(serverId)) {
      traffic.set(serverId, countTraffic(serverId, now).catch(() => null));
    }
    const counts = await traffic.get(serverId);
    return {
      serverId, range, compareRows, generatedAt: now, activity: { ...activity, ...counts },
      analytics: computeAnalytics(serverId, data[index], range, now),
    };
  };
}

// Share the history even if they switch servers or change the chart.
let recent: { until: number; data: ReturnType<typeof network> } | undefined;

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const serverId = query.get('serverId') ?? servers[0]?.id;
  const range = TIME_RANGE_OPTIONS.find(option => option.value === query.get('range'))?.value ?? '1d';
  const index = servers.findIndex(s => s.id === serverId);
  if (index < 0) return NextResponse.json({ error: 'Unknown server' }, { status: 404 });

  const now = Date.now();
  if (!recent || recent.until <= now) recent = { until: now + 120_000, data: network(now) };
  const pending = recent;
  try {
    const report = await pending.data;
    return NextResponse.json(await report(index, range), {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' },
    });
  } catch {
    if (pending === recent) recent = undefined;
    return NextResponse.json({ error: 'Failed to load server history' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
