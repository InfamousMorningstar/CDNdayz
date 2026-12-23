import { createHash } from 'node:crypto';
import type { VercelKV } from '@vercel/kv';
import { seasonAt, type Season } from '@/lib/season-calendar';
import { comparisonScores, mergeSummary, percentile, seasonView, type Totals } from '@/lib/season-engine';
import type { SeasonBatch, Summary } from '@/lib/season-input';

type Document = { version: number; totals: Totals };

function keys(season: Season, id: string) {
  // v3 because we counted every death again from the logs.
  const prefix = 'cdn:season:v3:{' + season.id + '}:';
  // Stable across session-secret changes. An erase must survive key rotation.
  const member = createHash('sha256').update(prefix + id).digest('base64url');
  return { member, player: prefix + member, indexes: [prefix + 'seconds', prefix + 'kills'] };
}

// One hash per player per season. A marker, the new totals and both scores
// change together. If another server got here first, re-read and merge again.
const SAVE = `
local key = KEYS[1]
local version = tonumber(redis.call('HGET', key, 'version') or '0')
if version == -1 then return 0 end
local through = tonumber(redis.call('HGET', key, ARGV[4]) or '0')
if through > tonumber(ARGV[8]) then return 0 end
if version ~= tonumber(ARGV[3]) then return -1 end
if version >= 16384 then return -2 end
redis.call('HSET', key, 'version', version + 1, 'data', ARGV[5], ARGV[4], ARGV[9])
redis.call('EXPIREAT', key, ARGV[2])
if tonumber(ARGV[6]) >= 0 then
  for i = 2, 3 do
    redis.call('ZADD', KEYS[i], ARGV[i+4], ARGV[1])
    redis.call('EXPIREAT', KEYS[i], ARGV[2])
  end
end
return 1
`;

async function save(kv: VercelKV, serverId: string, row: Summary) {
  const season = seasonAt(row.ts);
  const { player, member, indexes } = keys(season, row.playerId);
  // A replay test needs equality only. Don't leave a readable activity log in hash fields.
  const identity = [member, serverId, row.source, row.bucket, Math.floor(row.ts / 86400000)].join(':');
  const marker = 'w:' + createHash('sha256').update(identity).digest('base64url').slice(0, 22);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await kv.hget<Document>(player, 'data');
    const version = current?.version ?? 0;
    const totals = mergeSummary(current?.totals ?? null, serverId, row);
    const raw = JSON.stringify({ version: version + 1, totals });
    if (Buffer.byteLength(raw) > 65536) throw new Error('Season document too large');
    const scores = comparisonScores(totals);
    const result = await kv.eval<(number | string)[], number>(SAVE, [player, ...indexes],
      [member, season.expires / 1000, version, marker, raw, scores?.seconds ?? -1, scores?.kills ?? -1,
        row.after ?? 0, row.through ?? 1]);
    if (result === 0 || result === 1) return result;
    if (result !== -1) throw new Error('Season write failed');
  }
  throw new Error('Concurrent season writes');
}

export async function saveSeasonBatch(kv: VercelKV, batch: SeasonBatch) {
  // Avoid racing ourselves when draining a backlog. Other players can progress independently.
  const groups = new Map<string, Summary[]>();
  for (const row of batch.events) {
    const group = groups.get(row.playerId) ?? [];
    group.push(row);
    groups.set(row.playerId, group);
  }
  const counts = await Promise.all([...groups.values()].map(async rows => {
    let count = 0;
    for (const row of rows) count += await save(kv, batch.serverId, row);
    return count;
  }));
  const accepted = counts.reduce((a, b) => a + b, 0);
  return { accepted, duplicates: batch.events.length - accepted, rejected: 0 };
}

// No rank lists or scans. A tie has the same result for everyone in it.
const COMPARE = `
local result = {}
for _,key in ipairs(KEYS) do
  local score = redis.call('ZSCORE', key, ARGV[1])
  if not score then return {} end
  table.insert(result, redis.call('ZCARD', key))
  table.insert(result, redis.call('ZCOUNT', key, '-inf', '(' .. score))
  table.insert(result, redis.call('ZCOUNT', key, score, score))
end
return result
`;

async function compare(kv: VercelKV, season: Season, id: string) {
  const { member, indexes } = keys(season, id);
  const result = await kv.eval<string[], number[]>(COMPARE, indexes, [member]);
  if (result.length !== 6 || !result.every(Number.isSafeInteger)) return null;
  const seconds = percentile(result[0], result[1], result[2]);
  const kills = percentile(result[3], result[4], result[5]);
  return seconds === null || kills === null ? null : { seconds, kills };
}

export async function readSeason(kv: VercelKV, id: string, seasons: Season[], season: Season, now: number) {
  const previous = seasonAt(season.start - 1);
  const rows = await Promise.all(seasons.map(async s => {
    const { player } = keys(s, id);
    if (s.id === season.id || s.id === previous.id) {
      const doc = await kv.hget<Document>(player, 'data');
      return { exists: !!doc, data: doc?.totals ?? null };
    }
    return { exists: !!await kv.hexists(player, 'data'), data: null };
  }));
  const available = seasons.filter((_, i) => rows[i].exists).map(s => s.id);
  const data = rows[seasons.findIndex(s => s.id === season.id)].data;
  const before = rows[seasons.findIndex(s => s.id === previous.id)]?.data ?? null;
  const percentiles = data && comparisonScores(data) ? await compare(kv, season, id) : null;
  return seasonView(season, now, available, data, before, percentiles);
}

// Keep just a refusal marker, even for seasons still waiting in a parser queue.
const ERASE = `
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], 'version', -1)
redis.call('EXPIREAT', KEYS[1], ARGV[2])
for i = 2, 3 do redis.call('ZREM', KEYS[i], ARGV[1]) end
return 1
`;

export async function eraseSeason(kv: VercelKV, season: Season, id: string) {
  const { member, player, indexes } = keys(season, id);
  const result = await kv.eval<(string | number)[], number>(ERASE, [player, ...indexes], [member, season.expires / 1000]);
  if (result !== 1) throw new Error('Season erasure failed');
}
