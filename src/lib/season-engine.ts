import { seasonAt, type Season } from '@/lib/season-calendar';
import { mapKeys, type Facts, type Numbers, type Summary } from '@/lib/season-input';
import { seasonStyle } from '@/lib/season-style';

const dayMs = 86400000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
type Activity = { seconds: number; kills: number; deaths: number };
type Server = Activity & { sessions: number; samples: number; builds: number; placements: number };
export type Totals = Facts & {
  since: number; last: number; days: Record<string, Activity>; servers: Record<string, Server>;
};

function better<T extends { at: number }>(a: T | undefined, b: T, score: (v: T) => number[]) {
  if (!a) return b;
  const left = score(a);
  const right = score(b);
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? a : b;
  }
  if (a.at !== b.at) return a.at < b.at ? a : b;
  return JSON.stringify(a) <= JSON.stringify(b) ? a : b;
}

function blank(at: number): Totals {
  return { since: at, last: at, days: {}, servers: {} };
}

// Only validated counters and records are copied. Never retain the transport
// envelope, DayZ id, or an event list in the player document.
export function mergeSummary(previous: Totals | null, serverId: string, r: Summary) {
  const data = previous ? structuredClone(previous) : blank(r.ts);
  data.since = Math.min(data.since, r.ts);
  data.last = Math.max(data.last, r.last);
  for (const key of mapKeys) {
    if (!r[key]) continue;
    const target: Numbers = data[key] ??= {};
    for (const [label, value] of Object.entries(r[key])) {
      target[label] = key === 'first' ? Math.min(target[label] ?? value, value)
        : Math.round(((target[label] ?? 0) + value) * 100) / 100;
    }
  }
  const n = r.counts ?? {};
  const day = data.days[dayOf(r.ts)] ??= { seconds: 0, kills: 0, deaths: 0 };
  const server = data.servers[serverId] ??= {
    seconds: 0, kills: 0, deaths: 0, sessions: 0, samples: 0, builds: 0, placements: 0,
  };
  for (const target of [day, server]) {
    target.seconds += Object.values(r.hours ?? {}).reduce((a, b) => a + b, 0);
    target.kills += (n.playerKills ?? 0) + (n.aiKills ?? 0);
    target.deaths += n.deaths ?? 0;
  }
  for (const key of ['sessions', 'samples', 'builds', 'placements'] as const) server[key] += n[key] ?? 0;
  for (const [weapon, stats] of Object.entries(r.weapons ?? {})) {
    data.weapons ??= {};
    const w = data.weapons[weapon] ??= { kills: 0 };
    w.kills += stats.kills;
    if (stats.longest !== undefined) w.longest = Math.max(w.longest ?? 0, stats.longest);
  }
  for (const [cause, example] of Object.entries(r.examples ?? {})) {
    data.examples ??= {};
    data.examples[cause] = better(data.examples[cause], example, d => [Number(!!d.assist), d.distance ?? -1]);
  }
  if (r.shot) data.shot = better(data.shot, r.shot, s => [s.distance]);
  if (r.firstKill) data.firstKill = better(data.firstKill, r.firstKill, k => [-k.at]);
  if (r.longestRecovery) data.longestRecovery = better(data.longestRecovery, r.longestRecovery, k => [k.seconds]);
  if (r.longestLife) data.longestLife = better(data.longestLife, r.longestLife, l => [l.seconds]);
  if (r.shortestLife) data.shortestLife = better(data.shortestLife, r.shortestLife, l => [-l.seconds]);
  if (r.longestSession) data.longestSession = better(data.longestSession, r.longestSession, s => [s.seconds]);
  if (r.best) data.best = better(data.best, r.best, s => [s.kills, -s.deaths, s.seconds]);
  return data;
}

function numbers(data: Totals) {
  const n = data.counts ?? {};
  const playerKills = n.playerKills ?? 0;
  const aiKills = n.aiKills ?? 0;
  const kills = playerKills + aiKills;
  const headshots = n.headshots ?? 0;
  const seconds = Object.values(data.hours ?? {}).reduce((a, b) => a + b, 0);
  return {
    seconds: seconds || (n.finished ? 0 : null), days: Object.keys(data.days).length,
    sessions: n.sessions ?? 0, finished: n.finished ?? 0, kills, playerKills, aiKills, headshots,
    headshotRate: kills ? Math.round(1000 * headshots / kills) / 10 : null,
    distantKills: n.distantKills ?? 0, deaths: n.deaths ?? 0, knockouts: n.knockouts ?? 0,
    recoveries: n.recoveries ?? 0, placements: n.placements ?? null, builds: n.builds ?? null,
  };
}

export function comparisonScores(data: Totals) {
  const { days, seconds, kills } = numbers(data);
  return days >= 3 && seconds !== null && seconds >= 10800 ? { seconds, kills } : null;
}

// Compare with everyone else in the same season. Never send a rank, cohort size,
// exact tail or another player's score. Count half of the other ties.
export function percentile(total: number, below: number, tied: number) {
  if (total < 50 || tied < 1 || below < 0 || below + tied > total) return null;
  const midpoint = 100 * (below + (tied - 1) / 2) / (total - 1);
  return Math.max(5, Math.min(95, Math.round(midpoint / 5) * 5));
}

function activity(data: Totals, season: Season, now: number) {
  let longest = 0, run = 0, last = -Infinity;
  let worstDay: { day: string; deaths: number } | null = null;
  let end: string | null = null;
  for (const day of Object.keys(data.days).sort()) {
    const { deaths } = data.days[day];
    const ms = Date.parse(day);
    run = ms === last + dayMs ? run + 1 : 1;
    if (run > longest) {
      longest = run;
      end = day;
    }
    last = ms;
    if (deaths > (worstDay?.deaths ?? 0)) worstDay = { day, deaths };
  }
  const current = now < season.end && last >= Math.floor(now / dayMs) * dayMs - dayMs ? run : 0;
  return { streak: { longest, end, current }, worstDay };
}

function changeFrom(previous: Totals | null, totals: ReturnType<typeof numbers>, season: Season) {
  if (!previous) return null;
  const before = numbers(previous);
  const change = (key: keyof typeof totals) => {
    const a = totals[key], b = before[key];
    return a === null || b === null ? null : Math.round((a - b) * 10) / 10;
  };
  return {
    season: seasonAt(season.start - 1).id, seconds: change('seconds'), days: change('days'),
    sessions: change('sessions'), kills: change('kills'), playerKills: change('playerKills'),
    aiKills: change('aiKills'), deaths: change('deaths'), recoveries: change('recoveries'),
    headshotRate: change('headshotRate'), placements: change('placements'), builds: change('builds'),
  };
}

function story(data: Totals, { streak, worstDay }: ReturnType<typeof activity>) {
  const moments: { type: string; at: number; facts: object }[] = [];
  function add(type: string, at: number, facts: object = {}) {
    moments.push({ type, at, facts });
  }
  const { first, shot, best, longestLife, shortestLife, longestRecovery } = data;
  if (first?.connect) add('firstConnect', first.connect);
  if (first?.kill && first.kill !== shot?.at) add('firstKill', first.kill, data.firstKill);
  if (longestRecovery) add('longestRecovery', longestRecovery.at, longestRecovery);
  else if (first?.recover) add('firstRecovery', first.recover);
  if (shot) add('longestShot', shot.at, shot);
  const examples = Object.values(data.examples ?? {}).sort((a, b) => a.at - b.at || a.cause.localeCompare(b.cause));
  const death = examples.find(d => d.assist) ?? examples.find(d => d.animal) ?? examples[0];
  if (death) add(death.assist ? 'assistedDeath' : 'death', death.at, death);
  if (longestLife && longestLife.at !== death?.at) add('longestLife', longestLife.at, longestLife);
  if (best && best.kills) add('bestSession', best.at, best);
  if (shortestLife && shortestLife.at !== longestLife?.at && shortestLife.at !== death?.at) {
    add('shortestLife', shortestLife.at, shortestLife);
  }
  if (first?.built) add('firstBuild', first.built);
  if (worstDay && worstDay.deaths >= 2) add('worstDay', Date.parse(worstDay.day), worstDay);
  if (streak.end && streak.longest >= 3) add('streak', Date.parse(streak.end), { days: streak.longest });
  return moments.slice(0, 8).sort((a, b) => a.at - b.at);
}

export type Percentiles = { seconds: number; kills: number } | null;

export function seasonView(season: Season, now: number, seasons: string[], value: Totals | null,
  previous: Totals | null, percentiles: Percentiles) {
  const data = value ?? blank(season.start);
  const totals = numbers(data);
  const hoursUtc = totals.seconds === null ? null : Array.from({ length: 24 }, (_, i) => data.hours?.[i] ?? 0);
  const nightSeconds = hoursUtc?.slice(0, 6).reduce((a, b) => a + b, 0) ?? 0;
  const style = seasonStyle({ ...totals, nightSeconds, seconds: totals.seconds ?? 0 });
  const servers = Object.entries(data.servers).map(([serverId, s]) => ({
    serverId, seconds: s.seconds || null, sessions: s.sessions, kills: s.kills, deaths: s.deaths,
    samples: s.samples || null, placements: s.placements || null, builds: s.builds || null,
  })).sort((a, b) => (b.seconds ?? 0) - (a.seconds ?? 0) || a.serverId.localeCompare(b.serverId));
  const weapons = Object.entries(data.weapons ?? {}).map(([weapon, w]) => ({
    weapon, kills: w.kills, longest: w.longest ?? null,
  })).sort((a, b) => b.kills - a.kills || a.weapon.localeCompare(b.weapon));
  const days = activity(data, season, now);
  const calendar = Object.entries(data.days).map(([day, d]) => ({ day, ...d })).sort((a, b) => a.day.localeCompare(b.day));
  return {
    season: season.id, start: season.start, end: season.end, expires: season.expires,
    inProgress: now < season.end, empty: !value, seasons, since: value?.since ?? null, last: value?.last ?? null,
    totals, hoursUtc, calendar, ...days, servers, mostPlayed: servers[0]?.seconds ? servers[0] : null,
    causes: data.causes ?? {}, animals: data.animals ?? {}, assists: data.assists ?? {}, examples: data.examples ?? {},
    taken: data.taken ?? {}, dealt: data.dealt ?? {}, ammoTaken: data.ammoTaken ?? {}, ammoDealt: data.ammoDealt ?? {},
    weapons, favouriteWeapon: weapons.find(w => w.weapon !== 'other') ?? null, longestShot: data.shot ?? null,
    factions: data.factions ?? {}, placed: data.placed ?? null, built: data.built ?? null,
    longestLife: data.longestLife ?? null, shortestLife: data.shortestLife ?? null,
    firstKill: data.firstKill ?? null, longestRecovery: data.longestRecovery ?? null,
    best: data.best ?? null, longestSession: data.longestSession ?? null, first: data.first ?? {},
    style, moments: story(data, days), percentiles: comparisonScores(data) ? percentiles : null,
    change: value ? changeFrom(previous, totals, season) : null,
  };
}
