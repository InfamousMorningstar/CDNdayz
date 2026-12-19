// src/lib/pvp-aggregate.ts
//
// Pure aggregation of raw PvP events into per-player rollups for the
// leaderboard. No I/O — given a list of events, returns ranked players.

import type { PvPEvent, PlayerAggregate, LeaderboardPeriod, LongestShotRecord } from '@/types/pvp';

export function periodCutoff(period: LeaderboardPeriod, now = Date.now()): number {
  switch (period) {
    case 'daily':   return now - 24 * 60 * 60 * 1000;
    case 'weekly':  return now - 7  * 24 * 60 * 60 * 1000;
    case 'monthly': return now - 30 * 24 * 60 * 60 * 1000;
    case 'alltime': return 0;
  }
}

/**
 * Render the display name used for an AI side in kill feeds and marksmanship
 * records. AI individual names are never shown — only the faction (if known).
 */
export function formatAIDisplayName(faction?: string): string {
  return faction ? `AI (${faction})` : 'AI';
}

/** Render either the player's real name or an AI faction label. */
function victimDisplay(ev: PvPEvent): string {
  if (ev.victimIsAI) return formatAIDisplayName(ev.victimFaction);
  return ev.victimName ?? 'Unknown';
}

// Expire idle players even when the entire server goes quiet.
const STALE_ONLINE_MS = 30 * 60 * 1000;

// Only estimate playtime when a disconnect is missing.
const MAX_SESSION_MS = 12 * 60 * 60 * 1000;

interface MutablePlayer {
  playerId: string;
  playerName: string;
  kills: number;
  deaths: number;
  headshots: number;
  playtimeMs: number;
  lastSeenTs: number;
  openSessionStart: number | null;
  longestShot: number;
  longestShotWeapon?: string;
  longestShotVictim?: string;
  longestShotTs?: number;
}

function ensure(map: Map<string, MutablePlayer>, id: string, name: string, ts: number): MutablePlayer {
  let p = map.get(id);
  if (!p) {
    p = {
      playerId: id,
      playerName: name,
      kills: 0,
      deaths: 0,
      headshots: 0,
      playtimeMs: 0,
      lastSeenTs: ts,
      openSessionStart: null,
      longestShot: 0,
    };
    map.set(id, p);
  }
  if (name && name !== p.playerName) p.playerName = name; // keep latest seen
  if (ts > p.lastSeenTs) p.lastSeenTs = ts;
  return p;
}

interface AggregateResult {
  players: PlayerAggregate[];
  longestShot: LongestShotRecord | null;
  totalKills: number;
  playersOnline: number;
}

/**
 * Aggregate raw events into a ranked leaderboard plus marksmanship records.
 *
 * @param events  Events across one or more servers, in any order.
 * @param period  Time window — events older than the cutoff are ignored.
 * @param now     Override "now" for testing; defaults to Date.now().
 */
export function aggregate(
  events: PvPEvent[],
  period: LeaderboardPeriod,
  now: number = Date.now(),
): AggregateResult {
  const cutoff = periodCutoff(period, now);
  const sorted = events
    .filter((e) => e.ts >= cutoff)
    .sort((a, b) => a.ts - b.ts);

  const players = new Map<string, MutablePlayer>();
  let overallLongest: LongestShotRecord | null = null;

  for (const ev of sorted) {
    if (ev.kind === 'kill') {
      // Skip AI-vs-AI entirely (UI scope is player engagements only).
      if (ev.killerIsAI && ev.victimIsAI) continue;

      if (!ev.killerIsAI && ev.killerId && ev.killerName) {
        const killer = ensure(players, ev.killerId, ev.killerName, ev.ts);
        killer.kills += 1;
        if (ev.headshot) killer.headshots += 1;
        const dist = typeof ev.distance === 'number' ? ev.distance : 0;
        if (dist > killer.longestShot) {
          killer.longestShot = dist;
          killer.longestShotWeapon = ev.weapon;
          killer.longestShotVictim = victimDisplay(ev);
          killer.longestShotTs = ev.ts;
        }
        if (dist > 0 && (overallLongest === null || dist > overallLongest.distance)) {
          overallLongest = {
            distance: dist,
            killerId: ev.killerId,
            killerName: ev.killerName,
            victimName: victimDisplay(ev),
            weapon: ev.weapon ?? 'Unknown',
            ts: ev.ts,
            serverId: ev.serverId,
          };
        }
      }
      if (!ev.victimIsAI && ev.victimId && ev.victimName) {
        const victim = ensure(players, ev.victimId, ev.victimName, ev.ts);
        victim.deaths += 1;
      }
    } else if (ev.kind === 'connect') {
      if (!ev.playerId || !ev.playerName) continue;
      const p = ensure(players, ev.playerId, ev.playerName, ev.ts);
      // A reconnect closes the previous unpaired session.
      if (p.openSessionStart !== null) {
        p.playtimeMs += Math.min(MAX_SESSION_MS, ev.ts - p.openSessionStart);
      }
      p.openSessionStart = ev.ts;
    } else if (ev.kind === 'disconnect') {
      if (!ev.playerId || !ev.playerName) continue;
      const p = ensure(players, ev.playerId, ev.playerName, ev.ts);
      if (p.openSessionStart !== null) {
        p.playtimeMs += Math.max(0, ev.ts - p.openSessionStart);
        p.openSessionStart = null;
      }
    }
  }

  const result: PlayerAggregate[] = [];
  let totalKills = 0;
  let playersOnline = 0;
  for (const p of players.values()) {
    let isLive = false;
    if (p.openSessionStart !== null) {
      const sessionAge = Math.max(0, now - p.openSessionStart);
      p.playtimeMs += Math.min(MAX_SESSION_MS, sessionAge);
      isLive = sessionAge < MAX_SESSION_MS && now - p.lastSeenTs < STALE_ONLINE_MS;
    }
    // Skip ghost players with no meaningful activity.
    if (p.kills === 0 && p.deaths === 0 && p.playtimeMs === 0) continue;
    totalKills += p.kills;

    if (isLive) playersOnline += 1;

    result.push({
      playerId: p.playerId,
      playerName: p.playerName,
      kills: p.kills,
      deaths: p.deaths,
      headshots: p.headshots,
      playtime: Math.round(p.playtimeMs / 60_000),
      lastSeenTs: p.lastSeenTs,
      isOnline: isLive,
      longestShot: Math.round(p.longestShot * 10) / 10,
      longestShotWeapon: p.longestShotWeapon,
      longestShotVictim: p.longestShotVictim,
      longestShotTs: p.longestShotTs,
    });
  }

  // Rank by kills desc, then by K/D desc as tie-breaker.
  result.sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    const akd = a.deaths === 0 ? a.kills : a.kills / a.deaths;
    const bkd = b.deaths === 0 ? b.kills : b.kills / b.deaths;
    return bkd - akd;
  });

  return { players: result, longestShot: overallLongest, totalKills, playersOnline };
}
