import labels from '../../parser/season-labels.json' with { type: 'json' };
import { seasonAt } from '@/lib/season-calendar';
import { servers } from '@/lib/servers';

const countKeys = ['sessions', 'finished', 'samples', 'playerKills', 'aiKills', 'headshots',
  'distantKills', 'knockouts', 'recoveries', 'placements', 'builds', 'deaths'];
const firstKeys = ['connect', 'kill', 'death', 'placed', 'built', 'recover', 'ko'];
const maps = {
  counts: countKeys, hours: Array.from({ length: 24 }, (_, i) => String(i)),
  causes: labels.causes, animals: labels.animals, assists: labels.causes,
  factions: labels.factions, ammoTaken: labels.ammo, ammoDealt: labels.ammo,
  placed: labels.items, built: labels.items, taken: labels.zones, dealt: labels.zones, first: firstKeys,
};
export const mapKeys = Object.keys(maps) as (keyof typeof maps)[];
export type Numbers = Record<string, number>;
export type Weapon = { kills: number; longest?: number };
export type Life = { at: number; seconds: number };
export type Run = Life & { kills: number; deaths: number };
export type Kill = {
  at: number; target: 'ai' | 'player'; weapon: string; distance?: number; headshot: boolean; faction?: string;
};
export type Shot = Kill & { distance: number };
export type Death = {
  at: number; cause: string; evidence: string; weapon?: string; animal?: string; ammo?: string;
  zone?: string; distance?: number; faction?: string; assist?: string; assistAnimal?: string;
};
export type Facts = Partial<Record<keyof typeof maps, Numbers>> & {
  weapons?: Record<string, Weapon>; examples?: Record<string, Death>; shot?: Shot; firstKill?: Kill;
  longestRecovery?: Life;
  longestLife?: Life; shortestLife?: Life; best?: Run; longestSession?: Run;
};
export type Summary = Facts & {
  playerId: string; source: number; bucket: number; ts: number; last: number; after?: number; through?: number;
};
export type SeasonBatch = { serverId: string; events: Summary[] };

const day = 86400000;
const windowMs = 900000;
const fields = ['playerId', 'source', 'bucket', 'ts', 'last', 'after', 'through', ...mapKeys, 'weapons', 'examples', 'shot',
  'longestLife', 'shortestLife', 'best', 'longestSession', 'longestRecovery', 'firstKill'];

function only(value: unknown, keys: string[]): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length > 0 && Object.keys(value).every(k => keys.includes(k));
}

function amount(value: number, min = 1, max = 100000, scale = 1) {
  return Number.isFinite(value) && value >= min && value <= max && Math.round(value * scale) / scale === value;
}

function metres(value: number) {
  return amount(value, 0, 10000, 10);
}

function optional(choices: string[], value?: string) {
  return value === undefined || choices.includes(value);
}

function sum(map?: Numbers) {
  return Object.values(map ?? {}).reduce((a, b) => a + b, 0);
}

function validDeath(d: Death, cause: string) {
  if (!only(d, ['at', 'cause', 'evidence', 'weapon', 'animal', 'ammo', 'zone', 'distance', 'faction',
    'assist', 'assistAnimal']) || cause !== d.cause || !labels.evidence.includes(d.evidence)) return false;
  const sources = ['player', 'ai', 'infected', 'animal', 'fall', 'barbedWire'];
  if (d.evidence === 'explicit' && !['suicide', 'respawn', 'player', 'ai', 'infected', 'animal', 'fall', 'barbedWire'].includes(cause)) return false;
  if (d.evidence === 'stats' && !['starvation', 'bleeding', 'dehydration', 'drowning'].includes(cause)) return false;
  if (['fatalHit', 'recentHit'].includes(d.evidence) && !sources.includes(cause)) return false;
  return (cause === 'unknown') === (d.evidence === 'unknown') &&
    (cause === 'animal') === (d.animal !== undefined) && (d.assist === 'animal') === (d.assistAnimal !== undefined) &&
    optional(labels.animals, d.animal) && optional(labels.animals, d.assistAnimal) &&
    optional(labels.ammo, d.ammo) && optional(labels.zones, d.zone) && optional(labels.weapons, d.weapon) &&
    optional(sources, d.assist) && optional(labels.factions, d.faction) && (d.distance === undefined || metres(d.distance));
}

function validSummary(r: Summary, now: number) {
  if (!only(r, fields) ||
    typeof r.playerId !== 'string' || !/^[\w-]{43}=$/.test(r.playerId)) return false;
  const progress = r.after !== undefined || r.through !== undefined;
  if (progress && (!amount(r.after!, 0, 999999) || !amount(r.through!, r.after! + 1, 1000000))) return false;
  const facts = Object.keys(r).length - (progress ? 7 : 5);
  if (facts <= 0) return false;
  const { source, bucket, ts, last, counts: n = {} } = r;
  if (![source, bucket, ts, last].every(t => Number.isSafeInteger(t) && t % 1000 === 0 && t > 0) ||
    source > ts || ts > last || last > now + 300000 || bucket > now + 300000 || bucket % windowMs ||
    ts < bucket - day || last >= bucket + windowMs || Math.floor(ts / day) !== Math.floor(last / day) ||
    seasonAt(ts).expires <= now) return false;
  if (last < bucket && (!r.hours || facts !== 1)) return false;
  const when = (t: number) => Number.isSafeInteger(t) && t % 1000 === 0 && t >= Math.max(ts, bucket) && t <= last;
  for (const key of mapKeys) {
    const map = r[key];
    if (map === undefined) continue;
    if (!only(map, maps[key])) return false;
    for (const [name, value] of Object.entries(map)) {
      if (key === 'hours') {
        const start = ts - ts % day + Number(name) * 3600000;
        const span = Math.min(last + 1000, start + 3600000) - Math.max(start, ts);
        if (!amount(value, 1, span / 1000)) return false;
      } else if (key === 'first') {
        if (!when(value)) return false;
      } else if (key === 'taken' || key === 'dealt') {
        if (!amount(value, 0.01, 1e9, 100)) return false;
      } else if (!amount(value)) return false;
    }
  }
  const kills = (n.aiKills ?? 0) + (n.playerKills ?? 0);
  if ((n.headshots ?? 0) > kills || (n.distantKills ?? 0) > kills ||
    sum(r.causes) !== (n.deaths ?? 0) || sum(r.assists) > (n.deaths ?? 0) ||
    sum(r.animals) !== (r.causes?.animal ?? 0) || sum(r.factions) !== (n.aiKills ?? 0) ||
    sum(r.placed) !== (n.placements ?? 0) || sum(r.built) !== (n.builds ?? 0)) return false;
  if (r.examples !== undefined && !only(r.examples, labels.causes)) return false;
  for (const [key, d] of Object.entries(r.examples ?? {})) {
    if (!r.causes?.[key] || !validDeath(d, key) || !when(d.at) ||
      (d.animal && !r.animals?.[d.animal]) || (d.assist && !r.assists?.[d.assist])) return false;
  }
  if (r.weapons !== undefined && !only(r.weapons, labels.weapons)) return false;
  let total = 0;
  let longest = -1;
  for (const w of Object.values(r.weapons ?? {})) {
    if (!only(w, ['kills', 'longest']) || !amount(w.kills)) return false;
    total += w.kills;
    if (w.longest !== undefined) {
      if (!metres(w.longest)) return false;
      longest = Math.max(longest, w.longest);
    }
  }
  if (total !== kills || (longest >= 0) !== (r.shot !== undefined) ||
    (longest >= 300) !== !!n.distantKills) return false;
  for (const s of [r.shot, r.firstKill]) {
    if (s === undefined) continue;
    if (!only(s, ['at', 'target', 'weapon', 'distance', 'headshot', 'faction']) ||
      !when(s.at) || !['ai', 'player'].includes(s.target) || !n[s.target + 'Kills'] ||
      typeof s.headshot !== 'boolean' || (s.headshot && !n.headshots) || !labels.weapons.includes(s.weapon) ||
      !r.weapons?.[s.weapon] || (s.distance !== undefined && (!metres(s.distance) ||
        s.distance > (r.weapons[s.weapon].longest ?? -1))) ||
      (s.target === 'ai') !== (s.faction !== undefined) || !optional(labels.factions, s.faction) ||
      (s.faction && !r.factions?.[s.faction])) return false;
  }
  if ((r.shot && r.shot.distance !== longest) || (r.firstKill && r.firstKill.at !== r.first?.kill)) return false;
  const duration = (x: Life) => when(x.at) && amount(x.seconds, 0,
    Math.min(86400, (x.at - Math.max(source, seasonAt(ts).start)) / 1000));
  for (const life of [r.longestLife, r.shortestLife]) {
    if (life !== undefined && (!only(life, ['at', 'seconds']) || !duration(life) || !n.deaths)) return false;
  }
  const ko = r.longestRecovery;
  if (ko !== undefined && (!only(ko, ['at', 'seconds']) || !duration(ko) || ko.seconds > 600 || !n.recoveries)) return false;
  for (const run of [r.best, r.longestSession]) {
    if (run !== undefined && (!only(run, ['at', 'seconds', 'kills', 'deaths']) || !duration(run) ||
      !amount(run.kills, 0) || !amount(run.deaths, 0) || !n.finished)) return false;
  }
  return true;
}

// JSON.parse silently keeps the last duplicate. Check decoded keys at every depth
// so even an overwritten name or an escaped spelling can't pass as a label.
function uniqueKeys(text: string) {
  const stack: Set<string>[] = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token === '{') stack.push(new Set());
    else if (token === '}') stack.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1));
      const keys = stack[stack.length - 1];
      if (keys.has(key)) return false;
      keys.add(key);
    }
  }
  return true;
}

export function parseSeasonBatch(text: string, now: number): SeasonBatch | null {
  try {
    const body = JSON.parse(text);
    if (!only(body, ['serverId', 'events']) || !servers.some(s => s.id === body.serverId) ||
      !Array.isArray(body.events) || !body.events.length || body.events.length > 32 ||
      !body.events.every((r: Summary) => validSummary(r, now)) || !uniqueKeys(text)) return null;
    return body;
  } catch {
    return null;
  }
}
