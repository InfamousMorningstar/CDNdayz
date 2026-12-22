// node --experimental-strip-types scripts/population-bench.mjs
import { registerHooks } from 'node:module';
import { servers } from '../src/lib/servers.ts';

const raw = new Map();
let commands = 0;
let bytes = 0;
function read(key) {
  const body = raw.get(key) ?? 'null';
  bytes += body.length;
  return JSON.parse(body);
}
globalThis.benchStore = {
  get(key) { commands++; return read(key); },
  mget(...keys) { commands++; return keys.map(read); },
  zrange(key) { commands++; return read(key); },
  eval() { commands++; return [0, 0]; },
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier === '@vercel/kv') return next('data:text/javascript,export const kv = globalThis.benchStore', context);
    if (specifier === './population-engine') return next('./population-engine.ts', context);
    if (specifier.startsWith('@/')) return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    return next(specifier, context);
  },
});
process.env.KV_REST_API_URL = 'http://127.0.0.1';
process.env.KV_REST_API_TOKEN = 'fake';
process.env.POPULATION_INGEST_KEY_DAYZ_BOX = 'fake';
const { GET } = await import('../src/app/api/population/intelligence/route.ts');
const hour = 3600000;
let clock = Date.UTC(2026, 11, 20, 12, 0, 30);
Date.now = () => clock;
const start = clock - 30000;
for (const { id, name } of servers) {
  const server = { serverId: id, serverName: name };
  const key = 'cdn:pop:' + id;
  const logs = 'cdn:counts:{' + id + '}';
  const bucket = hourStart => ({ ...server, hourStart, sumPlayers: 12, sampleCount: 5, maxPlayers: 60,
    onlineCount: 5, restartingCount: 0, offlineCount: 0 });
  raw.set(key + ':hourly', JSON.stringify(Array.from({ length: 8760 }, (_, i) => bucket(start - (8760 - i) * hour))));
  raw.set(key + ':hourly:current', JSON.stringify(bucket(start)));
  raw.set(key, JSON.stringify(Array.from({ length: 2016 }, (_, i) => ({ ...server, timestamp: start - (2015 - i) * 720000,
    playerCount: i % 7, maxPlayers: 60, status: 'online' }))));
  raw.set(logs + ':raw', JSON.stringify(Array.from({ length: 2016 }, (_, i) => [start / 1000 - (2015 - i) * 300, i % 8, 60, 1, 1].join(','))));
  raw.set(logs + ':hours', JSON.stringify(Array.from({ length: 8591 }, (_, i) => [start / 1000 - (8759 - i) * 3600, i % 8, 60, 9, 0, 12].join(','))));
}
async function measure(range) {
  bytes = commands = 0;
  const t = performance.now();
  const response = await GET({ nextUrl: new URL('http://localhost/?range=' + range) });
  const body = await response.text();
  if (!response.ok || JSON.parse(body).compareRows.length !== 11) throw new Error(body);
  console.log(range, commands, 'commands,', Math.round(bytes / 1024), 'KiB read,', Math.round(body.length / 1024), 'KiB sent,',
    (performance.now() - t).toFixed(1), 'ms');
}
await measure('1y');
await measure('1y');
await measure('1d');
clock += 5 * 60000;
await measure('1y');
