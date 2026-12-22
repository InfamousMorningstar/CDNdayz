// Turns the raw kill log into the leaderboard. No database stuff in here.

import type { PvPEvent, PlayerAggregate, LeaderboardPeriod, LongestShotRecord } from '@/types/pvp';

export function periodCutoff(period: LeaderboardPeriod, now = Date.now()): number {
  switch (period) {
    case 'daily':   return now - 24 * 60 * 60 * 1000;
    case 'weekly':  return now - 7  * 24 * 60 * 60 * 1000;
    case 'monthly': return now - 30 * 24 * 60 * 60 * 1000;
    case 'alltime': return 0;
  }
}

/** What to call an AI in the feed. We only ever show the faction. */
export function formatAIDisplayName(faction?: string): string {
  return faction ? `AI (${faction})` : 'AI';
}

export function combatantName(ev: PvPEvent, side: 'killer' | 'victim', hidden?: ReadonlySet<string>) {
  if (ev[`${side}IsAI`]) return formatAIDisplayName(ev[`${side}Faction`]);
  const id = ev[`${side}Id`];
  return id && hidden?.has(id) ? 'Hidden player' : ev[`${side}Name`] ?? 'Unknown';
}

// Nobody's done anything for a while, so count them as offline.
const STALE_ONLINE_MS = 30 * 60 * 1000;

// Only guess playtime if we never saw them leave.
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
  serverId: string;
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
      serverId: '',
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

interface AggregateOptions {
  hidden?: ReadonlySet<string>;
  onSession?: (playerId: string, serverId: string, start: number, end: number, live: boolean) => void;
}

/** Builds the leaderboard and the longest shots list.
    `now` is only there so tests can fake the time. */
export function aggregate(
  events: PvPEvent[],
  period: LeaderboardPeriod,
  now: number = Date.now(),
  { hidden, onSession }: AggregateOptions = {},
): AggregateResult {
  const cutoff = periodCutoff(period, now);
  const sorted = events
    .filter((e) => e.ts >= cutoff)
    .sort((a, b) => a.ts - b.ts);

  const players = new Map<string, MutablePlayer>();
  let overallLongest: LongestShotRecord | null = null;

  function closeSession(p: MutablePlayer, end: number, paired: boolean, live = false) {
    const start = p.openSessionStart;
    if (start === null) return;
    const length = Math.max(0, end - start);
    const counted = paired ? length : Math.min(MAX_SESSION_MS, length);
    p.playtimeMs += counted;
    onSession?.(p.playerId, p.serverId, start, start + counted, live);
    p.openSessionStart = null;
  }

  for (const ev of sorted) {
    if (ev.kind === 'kill') {
      // Two AI fighting each other, doesn't count.
      if (ev.killerIsAI && ev.victimIsAI) continue;

      if (!ev.killerIsAI && ev.killerId && ev.killerName) {
        const killer = ensure(players, ev.killerId, ev.killerName, ev.ts);
        killer.kills += 1;
        if (ev.headshot) killer.headshots += 1;
        const dist = typeof ev.distance === 'number' ? ev.distance : 0;
        if (dist > killer.longestShot) {
          killer.longestShot = dist;
          killer.longestShotWeapon = ev.weapon;
          killer.longestShotVictim = combatantName(ev, 'victim', hidden);
          killer.longestShotTs = ev.ts;
        }
        if (dist > 0 && (overallLongest === null || dist > overallLongest.distance)) {
          overallLongest = {
            distance: dist,
            killerId: ev.killerId,
            killerName: combatantName(ev, 'killer', hidden),
            victimName: combatantName(ev, 'victim', hidden),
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
      // They joined again and we never saw them leave, so close the old session.
      closeSession(p, ev.ts, false);
      p.openSessionStart = ev.ts;
      p.serverId = ev.serverId;
    } else if (ev.kind === 'disconnect') {
      if (!ev.playerId || !ev.playerName) continue;
      const p = ensure(players, ev.playerId, ev.playerName, ev.ts);
      closeSession(p, ev.ts, true);
    }
  }

  const result: PlayerAggregate[] = [];
  let totalKills = 0;
  let playersOnline = 0;
  for (const p of players.values()) {
    let isLive = false;
    if (p.openSessionStart !== null) {
      const sessionAge = Math.max(0, now - p.openSessionStart);
      isLive = sessionAge < MAX_SESSION_MS && now - p.lastSeenTs < STALE_ONLINE_MS;
      closeSession(p, now, false, isLive);
    }
    // Joined but did nothing, leave them off.
    if (p.kills === 0 && p.deaths === 0 && p.playtimeMs === 0) continue;
    totalKills += p.kills;

    if (isLive) playersOnline += 1;
    if (hidden?.has(p.playerId)) continue;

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

  // Most kills first, then K/D.
  result.sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    const akd = a.deaths === 0 ? a.kills : a.kills / a.deaths;
    const bkd = b.deaths === 0 ? b.kills : b.kills / b.deaths;
    return bkd - akd;
  });

  return { players: result, longestShot: overallLongest, totalKills, playersOnline };
}
