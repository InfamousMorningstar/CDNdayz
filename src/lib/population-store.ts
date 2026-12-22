import { getKV } from '@/lib/kv';
import { servers } from '@/lib/servers';
import { hasPopulationIngestKey } from '@/lib/ingest-auth';
import { readCounts, combineHistory, STEP, WEEK, HOUR } from './population-engine';
import type { PopulationSnapshot } from '@/types/intelligence';
export { getStoreInfo as getPopulationStoreInfo } from '@/lib/kv';

// Keep a week of 5 minute readings and a year of hourly ones.
const MAX_SNAPSHOTS_PER_SERVER = 2_016;
const MAX_HOURLY_AGG_PER_SERVER = 8_760; // 24 * 365

const KV_KEY_PREFIX = 'cdn:pop:';

// No database locally, so just keep it in memory.
const memoryStore = new Map<string, PopulationSnapshot[]>();
const memoryHourlyStore = new Map<string, HourlyAggregate[]>();
const memoryCurrentHourStore = new Map<string, HourlyAggregate>();

interface HourlyAggregate {
  hourStart: number;
  serverId: string;
  serverName: string;
  sumPlayers: number;
  sampleCount: number;
  maxPlayers: number;
  onlineCount: number;
  restartingCount: number;
  offlineCount: number;
  peak?: number;
  low?: number;
}

function storeKey(serverId: string): string {
  return `${KV_KEY_PREFIX}${serverId}`;
}

/** Finished hours. Only changes once an hour. */
function hourlyStoreKey(serverId: string): string {
  return `${KV_KEY_PREFIX}${serverId}:hourly`;
}

/** The hour we're in right now. Kept separate so each save is tiny instead of
    rewriting a whole year of hours every 5 minutes. */
function currentHourKey(serverId: string): string {
  return `${KV_KEY_PREFIX}${serverId}:hourly:current`;
}

function getHourStart(timestamp: number): number {
  return Math.floor(timestamp / 3_600_000) * 3_600_000;
}

function newBucket(snapshot: PopulationSnapshot): HourlyAggregate {
  return {
    hourStart: getHourStart(snapshot.timestamp),
    serverId: snapshot.serverId,
    serverName: snapshot.serverName,
    sumPlayers: snapshot.status === 'online' ? snapshot.playerCount : 0,
    peak: snapshot.status === 'online' ? snapshot.playerCount : undefined,
    low: snapshot.status === 'online' ? snapshot.playerCount : undefined,
    sampleCount: 1,
    maxPlayers: snapshot.maxPlayers,
    onlineCount: snapshot.status === 'online' ? 1 : 0,
    restartingCount: snapshot.status === 'restarting' ? 1 : 0,
    offlineCount: snapshot.status === 'offline' ? 1 : 0,
  };
}

function foldIntoBucket(bucket: HourlyAggregate, snapshot: PopulationSnapshot): void {
  bucket.serverName = snapshot.serverName;
  if (snapshot.status === 'online') {
    bucket.sumPlayers += snapshot.playerCount;
    bucket.peak = Math.max(bucket.peak ?? 0, snapshot.playerCount);
    bucket.low = Math.min(bucket.low ?? Infinity, snapshot.playerCount);
  }
  bucket.sampleCount += 1;
  bucket.maxPlayers = Math.max(bucket.maxPlayers, snapshot.maxPlayers);
  if (snapshot.status === 'online') bucket.onlineCount += 1;
  if (snapshot.status === 'restarting') bucket.restartingCount += 1;
  if (snapshot.status === 'offline') bucket.offlineCount += 1;
}

/** Finished hours plus the current one. The current hour can briefly be in both,
    so make sure it only counts once. */
function mergeHourly(
  sealed: HourlyAggregate[],
  current: HourlyAggregate | null,
): HourlyAggregate[] {
  if (!current) return sealed;
  if (sealed.some((b) => b.hourStart === current.hourStart)) return sealed;
  return [...sealed, current];
}

function statusFromAggregate(agg: HourlyAggregate): PopulationSnapshot['status'] {
  if (agg.onlineCount >= agg.restartingCount && agg.onlineCount >= agg.offlineCount) {
    return 'online';
  }
  if (agg.restartingCount >= agg.offlineCount) {
    return 'restarting';
  }
  return 'offline';
}

function hourlyToSnapshots(hourly: HourlyAggregate[]): PopulationSnapshot[] {
  return hourly.map((agg) => ({
    serverId: agg.serverId,
    serverName: agg.serverName,
    timestamp: agg.hourStart,
    hourly: true,
    samples: agg.onlineCount,
    ...(agg.onlineCount < agg.sampleCount ? { minutes: 60 * agg.onlineCount / agg.sampleCount } : {}),
    playerCount: agg.sumPlayers / Math.max(agg.onlineCount, 1),
    peak: agg.peak,
    low: agg.low,
    maxPlayers: agg.maxPlayers,
    status: agg.onlineCount > 0 ? 'online' : statusFromAggregate(agg),
  }));
}

// Save the reading and the hour together. If two runs overlap, one of them
// skips or tries again.
const SAVE_SNAPSHOT = `
local last = tonumber(redis.call('GET', KEYS[1]) or '-1')
if last >= tonumber(ARGV[1]) then return 0 end
if last ~= tonumber(ARGV[2]) then return -1 end
redis.call('MSET', KEYS[1], ARGV[1], KEYS[2], ARGV[3], KEYS[3], ARGV[4])
if ARGV[5] then redis.call('SET', KEYS[4], ARGV[5]) end
return 1
`;

/** False if we already have this 5 minute slot. */
export async function saveSnapshot(snapshot: PopulationSnapshot): Promise<boolean> {
  const kv = await getKV();
  const rawKey = storeKey(snapshot.serverId);
  const hourlyKey = hourlyStoreKey(snapshot.serverId);
  const currentKey = currentHourKey(snapshot.serverId);
  const slot = Math.floor(snapshot.timestamp / STEP);
  const inSlot = (row: PopulationSnapshot) => Math.floor(row.timestamp / STEP) === slot;

  if (kv) {
    try {
      // Don't load the finished hours here, we only need them when the hour changes.
      const slotKey = rawKey + ':last-slot';
      const [raw, current, last] = await kv.mget<[PopulationSnapshot[] | null, HourlyAggregate | null, number | null]>(
        rawKey, currentKey, slotKey,
      );

      const existingRaw: PopulationSnapshot[] = raw ?? [];
      if ((last ?? -1) >= slot || existingRaw.some(inSlot)) return false;
      existingRaw.push(snapshot);
      const trimmedRaw = existingRaw.slice(-MAX_SNAPSHOTS_PER_SERVER);

      const hourStart = getHourStart(snapshot.timestamp);
      const args: (number | string)[] = [slot, last ?? -1, JSON.stringify(trimmedRaw)];

      if (current && current.hourStart === hourStart) {
        // Same hour as last time, so just update the small one.
        foldIntoBucket(current, snapshot);
        args.push(JSON.stringify(current));
      } else {
        // New hour. Put the old one away and start fresh.
        const sealed = (await kv.get<HourlyAggregate[]>(hourlyKey)) ?? [];
        if (current && !sealed.some((b) => b.hourStart === current.hourStart)) {
          sealed.push(current);
        }
        args.push(JSON.stringify(newBucket(snapshot)), JSON.stringify(sealed.slice(-MAX_HOURLY_AGG_PER_SERVER)));
      }

      const saved = await kv.eval<typeof args, number>(SAVE_SNAPSHOT, [slotKey, rawKey, currentKey, hourlyKey], args);
      return saved === -1 ? saveSnapshot(snapshot) : saved === 1;
    } catch (err) {
      console.error(`[population-store] KV write failed for ${snapshot.serverId}:`, err);
      throw new Error(
        `[population-store] KV write failed for ${snapshot.serverId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  // Same thing but in memory.
  const existingRaw = memoryStore.get(snapshot.serverId) ?? [];
  if (existingRaw.some(inSlot)) return false;
  existingRaw.push(snapshot);
  memoryStore.set(snapshot.serverId, existingRaw.slice(-MAX_SNAPSHOTS_PER_SERVER));

  const hourStart = getHourStart(snapshot.timestamp);
  const current = memoryCurrentHourStore.get(snapshot.serverId);

  if (current && current.hourStart === hourStart) {
    foldIntoBucket(current, snapshot);
  } else {
    const sealed = memoryHourlyStore.get(snapshot.serverId) ?? [];
    if (current && !sealed.some((b) => b.hourStart === current.hourStart)) {
      sealed.push(current);
    }
    memoryHourlyStore.set(snapshot.serverId, sealed.slice(-MAX_HOURLY_AGG_PER_SERVER));
    memoryCurrentHourStore.set(snapshot.serverId, newBucket(snapshot));
  }
  return true;
}

/** Everything for a server since `sinceTimestamp` (ms), oldest first. */
async function getLegacySnapshots(
  serverId: string,
  sinceTimestamp: number,
  now: number,
  rawOnly: boolean,
): Promise<PopulationSnapshot[]> {
  const kv = await getKV();
  // Even at one check per slot the raw list covers the last week.
  if (kv && rawOnly) {
    const rows = await kv.get<PopulationSnapshot[]>(storeKey(serverId));
    return (rows ?? []).filter(s => s.timestamp >= sinceTimestamp && s.timestamp <= now)
      .sort((a, b) => a.timestamp - b.timestamp);
  }
  const [raw, sealed, current] = kv
    ? await kv.mget<[PopulationSnapshot[] | null, HourlyAggregate[] | null, HourlyAggregate | null]>(
        storeKey(serverId), hourlyStoreKey(serverId), currentHourKey(serverId),
      )
    : [memoryStore.get(serverId), memoryHourlyStore.get(serverId), memoryCurrentHourStore.get(serverId)];

  // The hourly number already includes these, so don't count them twice.
  const rawSnapshots = [...(raw ?? [])].sort((a, b) => a.timestamp - b.timestamp);
  const oldestRawHour = getHourStart(rawSnapshots[0]?.timestamp ?? Infinity);
  const hourly = mergeHourly(sealed ?? [], current ?? null)
    .filter(b => b.hourStart >= sinceTimestamp && b.hourStart <= now && b.hourStart < oldestRawHour)
    .sort((a, b) => a.hourStart - b.hourStart);
  return [...hourlyToSnapshots(hourly), ...rawSnapshots.filter(s => s.timestamp >= sinceTimestamp && s.timestamp <= now)];
}

let warnedAboutCutover = false;

export async function getSnapshots(serverId: string, since: number, now = Date.now(), rawOnly = false): Promise<PopulationSnapshot[]> {
  const server = servers.find(item => item.id === serverId);
  if (!server) return [];
  const cutover = process.env.POPULATION_LOGS_FROM;
  if (cutover && !warnedAboutCutover && !Number.isFinite(Date.parse(cutover))) {
    console.warn('[population-store] Invalid POPULATION_LOGS_FROM. Use a UTC ISO timestamp.');
    warnedAboutCutover = true;
  }
  if (!hasPopulationIngestKey()) return getLegacySnapshots(serverId, since, now, rawOnly);

  // Readings we took ourselves can still fill gaps in the log data.
  const [legacy, counts] = await Promise.all([
    getLegacySnapshots(serverId, since, now, rawOnly),
    readCounts(server, since, now),
  ]);
  return combineHistory(legacy, counts);
}

const archives = new Map<string, { until: number; rows: PopulationSnapshot[] }>();

export async function intelligenceHistory(serverId: string, now: number) {
  const until = getHourStart(now - WEEK);
  const since = now - 365 * 24 * HOUR;
  const cached = archives.get(serverId);
  if (cached?.until === until) {
    const recent = await getSnapshots(serverId, until, now, true);
    return cached.rows.filter(row => row.timestamp >= since).concat(recent);
  }
  const rows = await getSnapshots(serverId, since, now);
  archives.set(serverId, { until, rows: rows.filter(row => row.timestamp < until) });
  return rows;
}
