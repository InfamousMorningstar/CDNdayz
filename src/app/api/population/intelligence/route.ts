import { NextRequest, NextResponse } from 'next/server';
import { activitySummary } from '@/lib/population-engine';
import { getSnapshots } from '@/lib/population-store';
import { servers } from '@/lib/servers';
import { computeAnalytics } from '@/lib/population-analytics';
import type { TimeRange } from '@/types/intelligence';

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
    return {
      analytics: computeAnalytics(server.id, server.name, history, range),
      activity: activitySummary(history, now),
    };
  }));

  const compareRows = reports.map(({ analytics: a, activity }) => ({
    serverId: a.serverId,
    serverName: a.serverName,
    avgPlayers: a.dataPointCount ? a.avgPlayers : null,
    peakPlayers: a.dataPointCount ? a.peakPlayers : null,
    coverage: a.coverage,
    latest: activity.latest,
  })).sort((a, b) => (b.avgPlayers ?? -1) - (a.avgPlayers ?? -1));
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
      { serverId, range, ...reports[index], compareRows, generatedAt },
      { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' } },
    );
  } catch {
    recent = undefined;
    return NextResponse.json({ error: 'Failed to load server history' }, { status: 503 });
  }
}
