import { NextRequest, NextResponse } from 'next/server';
import { activitySummary, latestReading } from '@/lib/population-engine';
import { getSnapshots } from '@/lib/population-store';
import { servers } from '@/lib/servers';
import { computeAnalytics, summarizePopulation } from '@/lib/population-analytics';
import type { ServerAnalytics, TimeRange } from '@/types/intelligence';

const RANGE_DAYS: Record<TimeRange, number> = {
  '6h': 0.25,
  '1d': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '6m': 182,
  '1y': 365,
};

async function report(range: TimeRange, now: number) {
  const since = now - RANGE_DAYS[range] * 86_400_000;
  const reports = await Promise.all(servers.map(async server => {
    const history = await getSnapshots(server.id, since);
    const summary = summarizePopulation(history, range);
    let details: { analytics: ServerAnalytics; activity: ReturnType<typeof activitySummary> } | undefined;
    return {
      row: {
        serverId: server.id,
        serverName: server.name,
        avgPlayers: summary.dataPointCount ? summary.avgPlayers : null,
        peakPlayers: summary.dataPointCount ? summary.peakPlayers : null,
        coverage: summary.coverage,
        latest: latestReading(history),
      },
      // Build each chart, trend and forecast only when that server is selected.
      details: () => details ??= {
        analytics: computeAnalytics(server.id, summary, now),
        activity: activitySummary(history, now),
      },
    };
  }));

  const compareRows = reports.map(r => r.row).sort((a, b) => (b.avgPlayers ?? -1) - (a.avgPlayers ?? -1));
  return { reports, compareRows, generatedAt: now };
}

// Switching servers within the same range can reuse the network-wide read.
let recent: { range: TimeRange; until: number; data: ReturnType<typeof report> } | undefined;

export async function GET(request: NextRequest) {
  const serverId = request.nextUrl.searchParams.get('serverId') ?? servers[0]?.id;
  const rawRange = request.nextUrl.searchParams.get('range') ?? '1d';
  const range = (Object.hasOwn(RANGE_DAYS, rawRange) ? rawRange : '1d') as TimeRange;
  const index = servers.findIndex(s => s.id === serverId);
  if (index < 0) return NextResponse.json({ error: 'Unknown server' }, { status: 404 });

  try {
    const now = Date.now();
    if (!recent || recent.range !== range || recent.until <= now) {
      recent = { range, until: now + 30_000, data: report(range, now) };
    }
    const { reports, compareRows, generatedAt } = await recent.data;
    return NextResponse.json(
      { serverId, range, ...reports[index].details(), compareRows, generatedAt },
      { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' } },
    );
  } catch {
    recent = undefined;
    return NextResponse.json({ error: 'Failed to load server history' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
