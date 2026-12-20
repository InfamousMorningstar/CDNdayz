// Saves kills and connects in Redis, or in memory if you run it locally.
// The leaderboard maths is in pvp-aggregate.ts.

import type { VercelKV } from '@vercel/kv';
import { getKV } from '@/lib/kv';
import { parsePvPEvent, type PvPEvent } from '@/types/pvp';
import { servers } from '@/lib/servers';
export { getStoreInfo } from '@/lib/kv';

// Old server IDs. Keep them so their history still works.
export const pvpServerIds = [
  ...servers.map((server) => server.id),
  'banov-scifi',
  'chernarus-hardcore',
  'livonia-snow',
  'takistan-pvp',
];

const KV_KEY_PREFIX = 'cdn:pvp:events:';
const MAX_EVENTS_PER_SERVER = 25_000;
const memoryStore = new Map<string, PvPEvent[]>();

// Sorted by time, but the ID is the key, so sending the same event twice can't
// change it. When it fills up, the oldest go and their data goes with them.
const SAVE_EVENTS = `
local index, bodies = KEYS[1], KEYS[2]
local accepted = 0
for i = 2, #ARGV, 3 do
  local id = ARGV[i]
  if redis.call('ZADD', index, 'NX', ARGV[i+1], id) == 1 then
    redis.call('HSET', bodies, id, ARGV[i+2])
    accepted = accepted + 1
  end
end
local excess = redis.call('ZCARD', index) - tonumber(ARGV[1])
if excess > 0 then
  local old = redis.call('ZRANGE', index, 0, excess-1)
  redis.call('ZREMRANGEBYRANK', index, 0, excess-1)
  for _,id in ipairs(old) do redis.call('HDEL', bodies, id) end
end
return accepted
`;

function appendEvents(kv: VercelKV, keys: string[], events: PvPEvent[]) {
  // The KV client turns IDs that look like numbers into numbers. The prefix stops that.
  const args = events.flatMap(e => ['id:' + e.id, e.ts, JSON.stringify(e)]);
  return kv.eval<(number | string)[], number>(SAVE_EVENTS, keys, [MAX_EVENTS_PER_SERVER, ...args]);
}

// Marks an import as not finished, so if it dies halfway the next request picks it up.
const NEEDS_MIGRATION = `
local state = redis.call('GET', KEYS[2])
if state == 'ready' then return 0 end
if not state and redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
if not redis.call('SET', KEYS[3], '1', 'NX', 'EX', 30) then return -1 end
redis.call('SET', KEYS[2], 'pending')
return 1
`;

async function eventKeys(kv: VercelKV, serverId: string) {
  const prefix = `${KV_KEY_PREFIX}{${serverId}}`;
  const keys = [prefix + ':index', prefix + ':bodies'];
  const marker = prefix + ':migration';
  const claim = () => kv.eval<[], number>(NEEDS_MIGRATION, [keys[0], marker, marker + ':lock'], []);
  let state = await claim();
  while (state === -1) {
    await new Promise(resolve => setTimeout(resolve, 500));
    state = await claim();
  }
  if (state === 0) return keys;

  const legacy = await kv.get<unknown[]>(KV_KEY_PREFIX + serverId) ?? [];
  for (let i = 0; i < legacy.length; i += 500) {
    const batch = legacy.slice(i, i + 500).map(e => parsePvPEvent(e, serverId)).filter(e => e !== null);
    if (batch.length) await appendEvents(kv, keys, batch);
  }
  await kv.set(marker, 'ready');
  return keys;
}

interface IngestResult {
  accepted: number;
  duplicates: number;
  rejected: number;
}

export async function ingestEvents(serverId: string, incoming: PvPEvent[]): Promise<IngestResult> {
  const events = incoming.filter(e => e.serverId === serverId && e.id && e.ts && e.kind);
  const rejected = incoming.length - events.length;
  if (!events.length) return { accepted: 0, duplicates: 0, rejected };

  const kv = await getKV();
  let accepted = 0;
  if (kv) {
    accepted = await appendEvents(kv, await eventKeys(kv, serverId), events);
  } else {
    // No await in between, so nothing can sneak in.
    const all = memoryStore.get(serverId) ?? [];
    const ids = new Set(all.map(e => e.id));
    for (const event of events) {
      if (ids.has(event.id)) continue;
      ids.add(event.id);
      all.push(event);
      accepted++;
    }
    all.sort((a, b) => a.ts - b.ts);
    memoryStore.set(serverId, all.slice(-MAX_EVENTS_PER_SERVER));
  }
  return { accepted, duplicates: events.length - accepted, rejected };
}

/** Only loads the period you asked for. */
export async function getEvents(serverId: string, sinceTs = 0): Promise<PvPEvent[]> {
  const kv = await getKV();
  if (!kv) return (memoryStore.get(serverId) ?? []).filter(e => e.ts >= sinceTs);

  const [index, bodies] = await eventKeys(kv, serverId);
  const ids = await kv.zrange<string[]>(index, sinceTs, '+inf', { byScore: true });
  const events: PvPEvent[] = [];
  for (let i = 0; i < ids.length; i += 1000) {
    const batch = ids.slice(i, i + 1000);
    const rows = await kv.hmget<Record<string, PvPEvent>>(bodies, ...batch);
    for (const id of batch) {
      if (rows?.[id]) events.push(rows[id]);
    }
  }
  return events;
}

// The saved leaderboard. v2 because the old ones could have game IDs in them.
const LEADERBOARD_KEY_PREFIX = 'cdn:pvp:leaderboard:v2:';

/** How long a saved one is good for. If it's already being updated, use the old one. */
const LEADERBOARD_TTL_MS = 60 * 1000;

interface CachedLeaderboard<T> {
  computedAt: number;
  payload: T;
}

const leaderboardMemoryCache = new Map<string, CachedLeaderboard<unknown>>();

function leaderboardKey(period: string): string {
  return `${LEADERBOARD_KEY_PREFIX}${period}`;
}

const refreshing = new Map<string, Promise<unknown>>();

/** Only one refresh at a time for each period. */
export async function cachedLeaderboard<T>(period: string, compute: () => Promise<T>): Promise<T> {
  const cached = await getCachedLeaderboard<T>(period);
  if (cached) return cached;
  const pending = refreshing.get(period);
  if (pending) return pending as Promise<T>;

  const refresh = async () => {
    const kv = await getKV();
    if (kv) {
      const lock = leaderboardKey(period) + ':refresh';
      // The lock runs out by itself, so if whoever had it crashed the next one takes over.
      let delay = 100;
      while (!await kv.set(lock, '1', { nx: true, ex: 15 })) {
        const stale = await getCachedLeaderboard<T>(period, 5 * 60_000);
        if (stale) return stale;
        await new Promise(resolve => setTimeout(resolve, delay));
        delay = Math.min(1000, delay * 2);
      }
      const published = await getCachedLeaderboard<T>(period);
      if (published) return published;
    }
    const payload = await compute();
    await setCachedLeaderboard(period, payload);
    return payload;
  };
  const work = refresh().finally(() => refreshing.delete(period));
  refreshing.set(period, work);
  return work;
}

/** The saved leaderboard, or null if there isn't one or it's too old. */
async function getCachedLeaderboard<T>(
  period: string,
  ttlMs: number = LEADERBOARD_TTL_MS,
): Promise<T | null> {
  const key = leaderboardKey(period);
  const kv = await getKV();

  let entry: CachedLeaderboard<T> | null | undefined;
  if (kv) {
    entry = await kv.get<CachedLeaderboard<T>>(key);
  } else {
    entry = leaderboardMemoryCache.get(key) as CachedLeaderboard<T> | undefined;
  }

  if (!entry || typeof entry.computedAt !== 'number') return null;
  if (Date.now() - entry.computedAt > ttlMs) return null;
  return entry.payload;
}

async function setCachedLeaderboard<T>(
  period: string,
  payload: T,
): Promise<void> {
  const key = leaderboardKey(period);
  const entry: CachedLeaderboard<T> = { computedAt: Date.now(), payload };

  const kv = await getKV();
  if (kv) {
    // Show the new one now even if the next refresh has to wait.
    try {
      await kv.set(key, entry);
    } catch (err) {
      console.error(`[pvp-store] Failed to cache leaderboard "${period}":`, err);
    }
    return;
  }
  leaderboardMemoryCache.set(key, entry);
}
