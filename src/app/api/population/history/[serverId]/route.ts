/**
 * GET /api/population/history/[serverId]?range=1d
 *
 * Returns raw snapshots for one server within the requested time window.
 * The intelligence endpoint computes analytics separately.
 *
 * Query params:
 *   range — one of: 6h | 1d | 7d | 30d | 90d | 6m | 1y   (default: 1d)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSnapshots } from '@/lib/population-store';
import type { TimeRange } from '@/types/intelligence';

const RANGE_DAYS: Record<TimeRange, number> = {
  '6h':  0.25,
  '1d':  1,
  '7d':  7,
  '30d': 30,
  '90d': 90,
  '6m':  182,
  '1y':  365,
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ serverId: string }> },
) {
  const { serverId } = await params;
  const raw = request.nextUrl.searchParams.get('range') ?? '1d';
  const range = (Object.hasOwn(RANGE_DAYS, raw) ? raw : '1d') as TimeRange;

  const days = RANGE_DAYS[range];
  const since = Date.now() - days * 24 * 60 * 60 * 1000;

  try {
    const snapshots = await getSnapshots(serverId, since);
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
