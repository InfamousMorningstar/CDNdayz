// GET /api/population/history/namalsk?range=1d
// Raw readings for one server. Ranges: 6h, 1d, 7d, 30d, 90d, 6m, 1y.

import { NextRequest, NextResponse } from 'next/server';
import { getSnapshots } from '@/lib/population-store';
import { servers } from '@/lib/servers';
import { TIME_RANGE_OPTIONS } from '@/types/intelligence';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ serverId: string }> },
) {
  const { serverId } = await params;
  const server = servers.find(item => item.id === serverId);
  if (!server) return NextResponse.json({ error: 'Unknown server' }, { status: 404 });
  const raw = request.nextUrl.searchParams.get('range') ?? '1d';
  const option = TIME_RANGE_OPTIONS.find(item => item.value === raw);
  const range = option?.value ?? '1d';
  const days = option?.days ?? 1;
  const now = Date.now();
  const since = now - days * 86_400_000;

  try {
    const rows = await getSnapshots(serverId, since, now, days < 7);
    const snapshots = rows.map(({ timestamp, playerCount, maxPlayers, status, source, hourly, peak, low, samples, joins, leaves }) =>
      ({ serverId, serverName: server.name, timestamp, playerCount, maxPlayers, status, source, hourly, peak, low, samples, joins, leaves }));
    return NextResponse.json(
      { serverId, range, snapshots },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } },
    );
  } catch (err) {
    console.error(`[population/history] Error for ${serverId}:`, err);
    return NextResponse.json({ error: 'Failed to fetch history' }, {
      status: 500, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
