// GET /api/pvp/stats?period=daily|weekly|monthly|alltime&limit=20
//
// Sends two lists: `players` counts AI kills, `playersPvPOnly` is players only.
// The toggle on the page picks which one to show.

import { NextRequest, NextResponse } from 'next/server';
import {
  getEvents,
  getStoreInfo,
  cachedLeaderboard,
  pvpServerIds,
} from '@/lib/pvp-store';
import { publicPlayerId } from '@/lib/session';
import { aggregate, periodCutoff, formatAIDisplayName } from '@/lib/pvp-aggregate';
import type { LeaderboardPeriod, LongestShotRecord, PvPEvent } from '@/types/pvp';

const VALID_PERIODS: LeaderboardPeriod[] = ['daily', 'weekly', 'monthly', 'alltime'];

// Cache the biggest list once and cut it down, instead of caching every limit.
const MAX_LIMIT = 200;

interface LeaderboardPayload {
  generatedAt: number;
  eventCount: number;
  players: ReturnType<typeof buildRoster>;
  playersPvPOnly: ReturnType<typeof buildRoster>;
  overall: {
    totalKills: number;
    totalKillsPvPOnly: number;
    playersOnline: number;
    longestShot: Omit<LongestShotRecord, 'killerId'> | null;
  };
  topMarksmen: unknown[];
  recentKills: unknown[];
}

function buildRoster(agg: ReturnType<typeof aggregate>) {
  return agg.players.slice(0, MAX_LIMIT).map((p, idx) => ({ ...p, playerId: publicPlayerId(p.playerId), rank: idx + 1 }));
}

/** The slow part. Only runs when there is nothing cached. */
async function computeLeaderboard(
  period: LeaderboardPeriod,
  now: number,
): Promise<LeaderboardPayload> {
  const cutoff = periodCutoff(period, now);

  const perServer = await Promise.all(
    pvpServerIds.map((id) => getEvents(id, cutoff)),
  );
  const allEvents: PvPEvent[] = perServer.flat();

  // Everything, AI included.
  const agg = aggregate(allEvents, period, now);
  const ranked = buildRoster(agg);

  // Players only. Keep the connects though, playtime needs them.
  const pvpOnlyEvents = allEvents.filter(
    (e) => e.kind !== 'kill' || (!e.killerIsAI && !e.victimIsAI),
  );
  const aggPvPOnly = aggregate(pvpOnlyEvents, period, now);
  const rankedPvPOnly = buildRoster(aggPvPOnly);

  // Longest shots, ranked separately from kills.
  const topMarksmen = [...agg.players]
    .filter((p) => p.longestShot > 0)
    .sort((a, b) => b.longestShot - a.longestShot)
    .slice(0, 10)
    .map((p, idx) => ({
      rank: idx + 1,
      playerId: publicPlayerId(p.playerId),
      playerName: p.playerName,
      distance: p.longestShot,
      weapon: p.longestShotWeapon ?? 'Unknown',
      victim: p.longestShotVictim ?? 'Unknown',
      ts: p.longestShotTs ?? p.lastSeenTs,
    }));

  // Latest kills first, for the live feed.
  const recentKills = allEvents
    .filter((e) => e.kind === 'kill' && (e.killerName || e.killerIsAI) && (e.victimName || e.victimIsAI))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 25)
    .map((e) => ({
      id: e.id,
      ts: e.ts,
      serverId: e.serverId,
      killerName: e.killerIsAI ? formatAIDisplayName(e.killerFaction) : (e.killerName ?? 'Unknown'),
      victimName: e.victimIsAI ? formatAIDisplayName(e.victimFaction) : (e.victimName ?? 'Unknown'),
      weapon: e.weapon ?? 'Unknown',
      distance: typeof e.distance === 'number' ? e.distance : null,
      headshot: e.headshot === true,
    }));

  const record = agg.longestShot;
  return {
    generatedAt: now,
    eventCount: allEvents.length,
    players: ranked,
    playersPvPOnly: rankedPvPOnly,
    overall: {
      totalKills: agg.totalKills,
      totalKillsPvPOnly: aggPvPOnly.totalKills,
      playersOnline: agg.playersOnline,
      longestShot: record && {
        distance: record.distance, killerName: record.killerName, victimName: record.victimName,
        weapon: record.weapon, ts: record.ts, serverId: record.serverId,
      },
    },
    topMarksmen,
    recentKills,
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (getStoreInfo().backend === 'unavailable') {
    return NextResponse.json({ error: 'PvP storage unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
  const periodParam = req.nextUrl.searchParams.get('period') ?? 'weekly';
  const period: LeaderboardPeriod = VALID_PERIODS.includes(periodParam as LeaderboardPeriod)
    ? (periodParam as LeaderboardPeriod)
    : 'weekly';

  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? 50);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), MAX_LIMIT)
    : 50;

  // The limit doesn't change what gets cached, only how much we send back.
  let cacheHit = true;
  const payload = await cachedLeaderboard(period, () => {
    cacheHit = false;
    return computeLeaderboard(period, Date.now());
  });

  const body = {
    period,
    ...payload,
    players: payload.players.slice(0, limit),
    playersPvPOnly: payload.playersPvPOnly.slice(0, limit),
  };

  return NextResponse.json(body, {
    headers: {
      // Let Vercel answer most of these. People get the last copy right away while
      // a new one loads behind it.
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      'x-leaderboard-cache': cacheHit ? 'hit' : 'miss',
      'x-leaderboard-age': String(Math.max(0, Date.now() - payload.generatedAt)),
    },
  });
}
