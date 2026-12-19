/**
 * GET /api/pvp/stats?period=daily|weekly|monthly|alltime&limit=20
 *
 * Returns the ranked PvP leaderboard.
 *
 * The roster is computed twice — `players` includes kills/deaths against AI,
 * `playersPvPOnly` counts only Player↔Player engagements. The client picks
 * which to render via a roster toggle.
 *
 * The CDN caches responses. A shared KV cache and refresh lock let different
 * roster limits reuse the same aggregation for each period.
 */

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

// Rosters are cached at the maximum requestable size and sliced down per
// request, so every `limit` shares one cache entry.
const MAX_LIMIT = 200;

/** Shape stored in the leaderboard cache — the full response minus slicing. */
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

/**
 * Load each server's events within the period and assemble the payload.
 * Only called on a cache miss.
 */
async function computeLeaderboard(
  period: LeaderboardPeriod,
  now: number,
): Promise<LeaderboardPayload> {
  const cutoff = periodCutoff(period, now);

  // Pull events for every known server in parallel.
  const perServer = await Promise.all(
    pvpServerIds.map((id) => getEvents(id, cutoff)),
  );
  const allEvents: PvPEvent[] = perServer.flat();

  // Roster A: all kills (Player↔Player and Player↔AI).
  const agg = aggregate(allEvents, period, now);
  const ranked = buildRoster(agg);

  // Roster B: Player↔Player only. Strip AI-involved kills, keep
  // connect/disconnect events so playtime stays accurate.
  const pvpOnlyEvents = allEvents.filter(
    (e) => e.kind !== 'kill' || (!e.killerIsAI && !e.victimIsAI),
  );
  const aggPvPOnly = aggregate(pvpOnlyEvents, period, now);
  const rankedPvPOnly = buildRoster(aggPvPOnly);

  // Top marksmen by longestShot (separate ranking from kill leaderboard).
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

  // Most recent kills (newest first) — drives the live kill-feed panel.
  // Includes Player↔AI engagements (AI-vs-AI is filtered upstream by the parser).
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

  // Only the normalized period identifies a roster. Slice limits after lookup.
  let cacheHit = true;
  const payload = await cachedLeaderboard(period, () => {
    cacheHit = false;
    return computeLeaderboard(period, Date.now());
  });

  // Rosters are cached at MAX_LIMIT; narrow to what this request asked for.
  const body = {
    period,
    ...payload,
    players: payload.players.slice(0, limit),
    playersPvPOnly: payload.playersPvPOnly.slice(0, limit),
  };

  return NextResponse.json(body, {
    headers: {
      // Most reads should be served by the CDN without invoking a function.
      // stale-while-revalidate keeps the page instant while a refresh runs.
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      'x-leaderboard-cache': cacheHit ? 'hit' : 'miss',
      'x-leaderboard-age': String(Math.max(0, Date.now() - payload.generatedAt)),
    },
  });
}
