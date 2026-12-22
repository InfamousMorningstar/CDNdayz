// GET /api/pvp/stats?period=daily|weekly|monthly|alltime&limit=20
//
// Sends two lists: `players` counts AI kills, `playersPvPOnly` is players only.
// The toggle on the page picks which one to show.

import { NextRequest, NextResponse } from 'next/server';
import {
  getEvents,
  cachedLeaderboard,
  pvpServerIds,
} from '@/lib/pvp-store';
import { publicPlayerId } from '@/lib/session';
import { aggregate, periodCutoff, combatantName } from '@/lib/pvp-aggregate';
import { hiddenPlayers, leaderboardScope } from '@/lib/pvp-visibility';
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
  hidden: ReadonlySet<string>,
): Promise<LeaderboardPayload> {
  const cutoff = periodCutoff(period, now);

  const perServer = await Promise.all(
    pvpServerIds.map((id) => getEvents(id, cutoff)),
  );
  const allEvents: PvPEvent[] = perServer.flat();

  // Everything, AI included.
  const agg = aggregate(allEvents, period, now, { hidden });
  const ranked = buildRoster(agg);

  // Players only. Keep the connects though, playtime needs them.
  const pvpOnlyEvents = allEvents.filter(
    (e) => e.kind !== 'kill' || (!e.killerIsAI && !e.victimIsAI),
  );
  const aggPvPOnly = aggregate(pvpOnlyEvents, period, now, { hidden });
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
      killerName: combatantName(e, 'killer', hidden),
      victimName: combatantName(e, 'victim', hidden),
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
  let payload: LeaderboardPayload;
  try {
    const hidden = await hiddenPlayers();
    const scope = leaderboardScope(period, hidden);
    payload = await cachedLeaderboard(scope, async () => {
      cacheHit = false;
      const data = await computeLeaderboard(period, Date.now(), hidden);
      // Someone could have hidden their name while we read the logs.
      if (scope !== leaderboardScope(period, await hiddenPlayers())) throw new Error('Visibility changed');
      return data;
    });
  } catch {
    return NextResponse.json({ error: 'PvP storage unavailable' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  const body = {
    period,
    ...payload,
    players: payload.players.slice(0, limit),
    playersPvPOnly: payload.playersPvPOnly.slice(0, limit),
  };

  return NextResponse.json(body, {
    headers: {
      // Don't keep showing old names while the next copy loads.
      'Cache-Control': 'public, max-age=0, s-maxage=60, must-revalidate',
      'x-leaderboard-cache': cacheHit ? 'hit' : 'miss',
      'x-leaderboard-age': String(Math.max(0, Date.now() - payload.generatedAt)),
    },
  });
}
