import type { PopulationSnapshot } from '@/types/intelligence';

export type CountSample = {
  ts: number;
  players: number;
  capacity: number;
  joins?: number;
  leaves?: number;
};

export const STEP = 300_000;
export const HOUR = 12 * STEP;
export const WEEK = 168 * HOUR;
const YEAR = 8760 * HOUR;
const slot = (ts: number, width: number) => Math.floor(ts / width) * width;

function count(value: unknown, max: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

// Do not accept raw player records, coordinates or any extra fields.
export function parseCounts(input: unknown, now: number) {
  if (!Array.isArray(input) || input.length > 96) return null;
  const samples: CountSample[] = [];
  for (const row of input) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    if (Object.keys(row).some(k => !['ts','players','capacity','joins','leaves'].includes(k))) return null;
    if (!Number.isSafeInteger(row.ts) || row.ts <= 0 || row.ts > now + STEP ||
      !count(row.players,1000) || !count(row.capacity,1000) ||
      (row.capacity > 0 && row.players > row.capacity) ||
      ((row.joins !== undefined || row.leaves !== undefined) && (!count(row.joins,10000) || !count(row.leaves,10000)))) continue;
    if (row.ts >= now - WEEK) samples.push(row);
  }
  return { samples, accepted: samples.length, rejected: input.length - samples.length };
}

// Score = five-minute slot. Members are compact CSV with time in seconds.
// One atomic write handles retries, late batches, hourly rollups and retention.
// Touch at most twelve raw records per changed hour, never rewrite the history.
export const SAVE_COUNTS = `
local raw, hours = KEYS[1], KEYS[2]
local changed = {}
local n = 0
local cutoff = tonumber(ARGV[1])
for i = 3, #ARGV do
  local ts = tonumber(string.match(ARGV[i], '^%d+'))
  local slot = math.floor(ts / 300) * 300
  local current = redis.call('ZRANGEBYSCORE', raw, slot, slot)[1]
  if slot >= cutoff and (not current or tonumber(string.match(current, '^%d+')) < ts) then
    redis.call('ZREMRANGEBYSCORE', raw, slot, slot)
    redis.call('ZADD', raw, slot, ARGV[i])
    changed[math.floor(slot / 3600) * 3600] = true
    n = n + 1
  end
end
for hour in pairs(changed) do
  local points = redis.call('ZRANGEBYSCORE', raw, hour, hour+3599)
  local total, capacity, peak, low = 0, 0, 0, 1000
  for _,row in ipairs(points) do
    local _,p,c = string.match(row, '^(%d+),(%d+),(%d+)')
    local players = tonumber(p)
    total = total + players
    peak = math.max(peak, players)
    low = math.min(low, players)
    capacity = math.max(capacity, tonumber(c))
  end
  local summary = table.concat({hour,math.floor(total/#points+0.5),capacity,peak,low,#points},',')
  redis.call('ZREMRANGEBYSCORE', hours, hour, hour)
  redis.call('ZADD', hours, hour, summary)
end
redis.call('ZREMRANGEBYSCORE', raw, '-inf', cutoff-1)
redis.call('ZREMRANGEBYSCORE', hours, '-inf', tonumber(ARGV[2])-1)
redis.call('EXPIRE', raw, 691200)
redis.call('EXPIRE', hours, 31622400)
return n
`;

const keys = (id: string) => ['cdn:counts:{'+id+'}:raw','cdn:counts:{'+id+'}:hours'];
const configured = () => Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
const local = globalThis as typeof globalThis & { cdnCounts?: Map<string, Map<number, CountSample>> };
const memory = local.cdnCounts ??= new Map<string, Map<number, CountSample>>();

export async function saveCounts(id: string, samples: CountSample[], now: number) {
  if (!samples.length) return 0;
  const cutoff = slot(now - WEEK,HOUR);
  if (configured()) {
    const { kv } = await import('@vercel/kv');
    return kv.eval<(number | string)[], number>(SAVE_COUNTS, keys(id), [cutoff/1000, slot(now-YEAR,HOUR)/1000,
      ...samples.map(s => [Math.floor(s.ts/1000),s.players,s.capacity,s.joins ?? '',s.leaves ?? ''].join(','))]);
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('Population storage unavailable');
  const rows = memory.get(id) ?? new Map<number,CountSample>();
  let accepted = 0;
  for (const s of samples) {
    const at = slot(s.ts, STEP);
    if ((rows.get(at)?.ts ?? 0) < s.ts) {
      rows.set(at,s);
      accepted++;
    }
  }
  for (const at of rows.keys()) if (at < cutoff) rows.delete(at);
  memory.set(id,rows);
  return accepted;
}

type Target = {id:string; name:string};
function snapshot(server:Target,s:CountSample): PopulationSnapshot {
  return {serverId:server.id,serverName:server.name,source:'adm',timestamp:s.ts,playerCount:s.players,
    maxPlayers:s.capacity,status:'online',joins:s.joins,leaves:s.leaves};
}

export async function readCounts(server:Target, since:number, now:number): Promise<PopulationSnapshot[]> {
  if (!configured()) return [...(memory.get(server.id)?.values() ?? [])]
    .filter(s=>s.ts >= since && s.ts <= now).map(s=>snapshot(server,s));
  const { kv } = await import('@vercel/kv');
  const [rawKey,hourKey] = keys(server.id);
  const boundary = slot(now-WEEK,HOUR);
  const [raw,hours] = await Promise.all([
    kv.zrange<string[]>(rawKey, Math.max(boundary,slot(since,STEP))/1000, Math.floor(now/1000), {byScore:true}),
    since < boundary ? kv.zrange<string[]>(hourKey,Math.ceil(since/1000),boundary/1000-1,{byScore:true}) : [],
  ]);
  return [
    ...hours.map(row=>{
      const [ts,players,capacity,peak,low,samples] = row.split(',').map(Number);
      return {...snapshot(server,{ts:ts*1000,players,capacity}),peak,low,samples,hourly:true};
    }),
    ...raw.map(row=>{
      const [time,p,c,j,l] = row.split(',');
      return snapshot(server,{ts:Number(time)*1000,players:Number(p),capacity:Number(c),
        joins:j ? Number(j) : undefined,leaves:l ? Number(l) : undefined});
    }).filter(s=>s.timestamp >= since && s.timestamp <= now),
  ];
}

// Keep old history and fill gaps with scheduled queries during the transition.
export function combineHistory(legacy: PopulationSnapshot[], counts: PopulationSnapshot[]) {
  const slots = new Map<number,PopulationSnapshot>();
  const hours = new Set(counts.map(s=>slot(s.timestamp,HOUR)));
  const rolled = new Set(counts.filter(s=>s.hourly).map(s=>s.timestamp));
  for (const row of legacy) {
    const hour = slot(row.timestamp,HOUR);
    if (rolled.has(hour) || (row.hourly && hours.has(hour))) continue;
    slots.set(slot(row.timestamp,STEP),row);
  }
  for (const row of counts) slots.set(slot(row.timestamp,STEP),row);
  return [...slots.values()].sort((a,b)=>a.timestamp-b.timestamp);
}

export function activitySummary(history: PopulationSnapshot[], now:number) {
  const latest = history.at(-1);
  const traffic = history.filter(s=>s.timestamp>now-HOUR && s.joins!==undefined && s.leaves!==undefined);
  return {
    latest: latest ? {ts:latest.timestamp,players:latest.playerCount,capacity:latest.maxPlayers,source:latest.source ?? 'query',status:latest.status} : null,
    joins: traffic.length ? traffic.reduce((sum,s)=>sum+s.joins!,0) : null,
    leaves: traffic.length ? traffic.reduce((sum,s)=>sum+s.leaves!,0) : null,
    intervals:traffic.length,
    recent: history.filter(s=>s.timestamp>now-HOUR && s.status==='online').length,
  };
}
