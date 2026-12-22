import { aggregate, combatantName } from '@/lib/pvp-aggregate';
import type { PvPEvent } from '@/types/pvp';

const DAY = 86_400_000;
const minutes = (ms: number) => Math.round(ms / 60_000);
const midnight = (ts: number) => Math.floor(ts / DAY) * DAY;

function activity(now: number) {
  const first = midnight(now) - 83 * DAY;
  const end = first + 84 * DAY;
  const days = new Map<number, { ms: number; kills: number }>();

  function day(ts: number) {
    const key = midnight(ts);
    const row = days.get(key) ?? { ms: 0, kills: 0 };
    days.set(key, row);
    return row;
  }

  return {
    kill(ts: number) {
      if (ts >= first && ts < end) day(ts).kills++;
    },
    play(start: number, stop: number) {
      let from = Math.max(start, first);
      while (from < Math.min(stop, end)) {
        const until = Math.min(stop, midnight(from) + DAY);
        day(from).ms += until - from;
        from = until;
      }
    },
    list() {
      return [...days].sort(([a], [b]) => a - b).map(([ts, row]) => ({
        day: new Date(ts).toISOString().slice(0, 10), playtime: minutes(row.ms), kills: row.kills,
      }));
    },
  };
}

function recentEvent(e: PvPEvent, kill: boolean, hidden: ReadonlySet<string>) {
  return {
    ts: e.ts, serverId: e.serverId, kind: kill ? 'kill' : 'death',
    other: combatantName(e, kill ? 'victim' : 'killer', hidden),
    weapon: e.weapon ?? 'Unknown', distance: e.distance ?? null, headshot: e.headshot === true,
  };
}

function details(events: PvPEvent[], id: string, hidden: ReadonlySet<string>, now: number) {
  const mine = events.filter(e => e.kind === 'kill'
    ? (!e.killerIsAI && e.killerId === id) || (!e.victimIsAI && e.victimId === id)
    : e.playerId === id).sort((a, b) => a.ts - b.ts);
  const servers = new Map<string, { ms: number; sessions: number; kills: number; deaths: number; lastSeen: number }>();
  const weapons = new Map<string, number>();
  const days = activity(now);
  const recent: ReturnType<typeof recentEvent>[] = [];
  let name: string | null = null;
  let onlineServerId: string | null = null;
  let shot: PvPEvent | undefined;
  let sessions = 0;
  let aiKills = 0;

  for (const e of mine) {
    const row = servers.get(e.serverId) ?? { ms: 0, sessions: 0, kills: 0, deaths: 0, lastSeen: 0 };
    servers.set(e.serverId, row);
    row.lastSeen = e.ts;
    if (e.kind !== 'kill') {
      name = e.playerName ?? name;
      continue;
    }
    const kill = !e.killerIsAI && e.killerId === id;
    name = (kill ? e.killerName : e.victimName) ?? name;
    if (kill) {
      row.kills++;
      if (e.victimIsAI) aiKills++;
      days.kill(e.ts);
      const weapon = e.weapon ?? 'Unknown';
      weapons.set(weapon, (weapons.get(weapon) ?? 0) + 1);
      if ((e.distance ?? 0) > (shot?.distance ?? 0)) shot = e;
    }
    if (!e.victimIsAI && e.victimId === id) row.deaths++;
    recent.push(recentEvent(e, kill, hidden));
    if (recent.length > 12) recent.shift();
  }

  // Let the scoreboard handle reconnects, missed disconnects and quiet servers.
  const stats = aggregate(mine, 'alltime', now, {
    onSession(playerId, serverId, start, end, live) {
      if (playerId !== id) return;
      const row = servers.get(serverId)!;
      row.ms += end - start;
      row.sessions++;
      sessions++;
      if (live) onlineServerId = serverId;
      days.play(start, end);
    },
  }).players.find(p => p.playerId === id);
  const kills = stats?.kills ?? 0;
  return {
    name: stats?.playerName ?? name, hidden: hidden.has(id), generatedAt: now,
    since: mine[0]?.ts ?? null, lastSeen: mine.at(-1)?.ts ?? null, onlineServerId,
    totals: {
      playtime: stats?.playtime ?? 0, sessions, kills, playerKills: kills - aiKills, aiKills,
      deaths: stats?.deaths ?? 0, headshots: stats?.headshots ?? 0,
    },
    longestShot: shot ? {
      distance: stats?.longestShot, weapon: shot.weapon ?? 'Unknown',
      victim: combatantName(shot, 'victim', hidden), ts: shot.ts, serverId: shot.serverId,
    } : null,
    servers: [...servers].sort(([, a], [, b]) => b.ms - a.ms)
      .map(([serverId, { ms, ...row }]) => ({ serverId, playtime: minutes(ms), ...row })),
    weapons: [...weapons].sort(([, a], [, b]) => b - a).slice(0, 6).map(([name, kills]) => ({ name, kills })),
    days: days.list(), recent: recent.reverse(),
  };
}

export function profileSnapshot(events: PvPEvent[], now: number) {
  const order = aggregate(events, 'alltime', now).players.map(p => p.playerId);
  return (id: string, hidden: ReadonlySet<string>) => {
    const ranked = order.filter(player => !hidden.has(player));
    const index = ranked.indexOf(id);
    const rank = index < 0 ? null : { place: index + 1, of: ranked.length };
    return { ...details(events, id, hidden, now), rank };
  };
}
