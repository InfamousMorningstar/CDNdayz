// node --experimental-strip-types --test scripts/redis.integration.mjs
// Needs an empty throwaway Redis behind a local Upstash adapter. Don't point it at the real one.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { afterEach, test } from 'node:test';

const url = new URL(process.env.REDIS_TEST_URL ?? 'http://127.0.0.1:8079');
if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) {
  throw new Error('REDIS_TEST_URL must be a local HTTP(S) endpoint on 127.0.0.1 or localhost');
}
const fetchLocal = globalThis.fetch;
globalThis.fetch = (input, options) => {
  assert.equal(new URL(input instanceof Request ? input.url : input).origin, url.origin);
  return fetchLocal(input, { ...options, redirect: 'error' });
};

delete process.env.KV_URL;
delete process.env.POPULATION_LOGS_FROM;
Object.assign(process.env, {
  NODE_ENV: 'test',
  KV_REST_API_URL: url.href,
  KV_REST_API_TOKEN: 'test',
  PVP_INGEST_KEY: 'test-pvp',
  PVP_INGEST_KEY_DAYZ_BOX: '',
  PVP_INGEST_KEY_FIVEM_BOX: '',
  POPULATION_INGEST_KEY_DAYZ_BOX: 'test-counts',
  POPULATION_INGEST_KEY_FIVEM_BOX: '',
  CRON_SECRET: 'test-cron',
  ADMIN_PASSWORD: 'test-password',
  CDN_SESSION_SECRET: 'local-integration-tests-only-never-use-in-production',
});

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier === './population-engine') return next('./population-engine.ts', context);
    if (specifier === '@/lib/query-servers') {
      // Don't ping the real game servers. Everything else here is the real code.
      const source = `export const queryAllServers = async () => [
        { id: 'namalsk', name: 'Namalsk', status: 'online', players: 4, maxPlayers: 60 }
      ];`;
      return next('data:text/javascript,' + encodeURIComponent(source), context);
    }
    if (specifier.startsWith('@/')) {
      // Acts like a second server, so it gets its own copy of the route.
      const suffix = specifier === '@/lib/pvp-store' && context.parentURL.endsWith('?peer') ? '?peer' : '';
      return next(new URL('../src/' + specifier.slice(2) + '.ts' + suffix, import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});

const { kv } = await import('@vercel/kv');
assert.equal(await kv.dbsize(), 0, 'Refusing to run unless Redis DBSIZE is 0');

// Put a prefix on every key so tests never touch anything else. Only the keys
// change, the rest goes through as is. Never clean up by scanning the DB.
const namespace = 'integration:' + randomUUID() + ':';
const writes = new Set();
function scoped(command) {
  const [op] = command;
  const copy = command.slice();
  const start = op === 'eval' ? 3 : 1;
  const end = op === 'eval' ? start + Number(command[2])
    : op === 'mget' || op === 'del' ? command.length : 2;
  for (let i = start; i < end; i++) {
    assert.match(command[i], /^cdn:/);
    if (op === 'set' || op === 'eval') writes.add(command[i]);
    copy[i] = namespace + command[i];
  }
  return copy;
}

// Watch finished commands so tests can race each other or cut an import off halfway.
// The SDK sends single commands and batches, so handle both.
let onReply;
kv.use(async (request, send) => {
  const pipeline = Array.isArray(request.body[0]);
  const commands = pipeline ? request.body : [request.body];
  const body = pipeline ? commands.map(scoped) : scoped(request.body);
  const response = await send({ ...request, body });
  if (onReply) {
    const replies = pipeline ? response : [response];
    for (const [i, command] of commands.entries()) {
      if (!replies[i].error) await onReply(command, replies[i].result);
    }
  }
  return response;
});

afterEach(async () => {
  onReply = undefined;
  if (writes.size) await kv.del(...writes);
  writes.clear();
});

const { getEvents, ingestEvents, countTraffic, cachedLeaderboard } = await import('../src/lib/pvp-store.ts');
const { POST: ingestPvP } = await import('../src/app/api/pvp/ingest/route.ts');
const stats = await import('../src/app/api/pvp/stats/route.ts');
const peer = await import('../src/app/api/pvp/stats/route.ts?peer');
const { GET: collect } = await import('../src/app/api/population/snapshot/route.ts');
const { getSnapshots, saveSnapshot } = await import('../src/lib/population-store.ts');
const { POST: ingestCounts } = await import('../src/app/api/population/ingest/route.ts');
const { readCounts, saveCounts } = await import('../src/lib/population-engine.ts');
const { POST: signIn } = await import('../src/app/api/admin/auth/route.ts');
const { saveSeasonBatch, readSeason, eraseSeason } = await import('../src/lib/season-store.ts');
const { retainedSeasons } = await import('../src/lib/season-calendar.ts');

const serverId = 'namalsk';
const server = { id: serverId, name: 'Namalsk' };
const now = Date.UTC(2026, 11, 19, 12);
const step = 300_000;
const hour = 3_600_000;
const week = 168 * hour;
const legacy = 'cdn:pvp:events:' + serverId;
const prefix = `cdn:pvp:events:{${serverId}}`;
const index = prefix + ':index';
const bodies = prefix + ':bodies';
const marker = prefix + ':migration';
const lock = marker + ':lock';

function request(body, headers, method = 'POST') {
  return new Request('http://localhost/', { method, headers, body: JSON.stringify(body) });
}

async function json(response) {
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  return data;
}

// Let everything finish before cleaning up, even if one failed.
async function concurrent(count, run) {
  const results = await Promise.allSettled(Array.from({ length: count }, (_, i) => run(i)));
  const failure = results.find(r => r.status === 'rejected');
  if (failure) throw failure.reason;
  return results.map(r => r.value);
}

function event(id, ts = now - 1000) {
  return { serverId, id, ts, kind: 'connect', playerId: 'synthetic-a', playerName: 'Test A' };
}

const pvp = events => ingestPvP(request({ serverId, events }, { 'x-ingest-key': 'test-pvp' })).then(json);
const totals = (accepted, duplicates = 0, rejected = 0) => ({ accepted, duplicates, rejected, backend: 'kv' });
async function checkSize(expected) {
  assert.equal(await kv.zcard(index), expected, 'timestamp index');
  assert.equal(await kv.hlen(bodies), expected, 'event bodies');
}

async function checkTTL(key, maximum) {
  const seconds = await kv.ttl(key);
  // Docker's clock can jump back a bit while this runs, so give it a few seconds.
  assert.ok(seconds > 0 && seconds <= maximum + 10, `${key} TTL was ${seconds}s`);
}

test('season CAS, replay, comparison indexes, fixed expiry and erase marker survive Redis round trips', async () => {
  const seasons = retainedSeasons(Date.now());
  const season = seasons[1];
  const id = 'A'.repeat(43) + '=';
  const events = [0, 1, 2].map(i => {
    const ts = season.start + i * 86400000;
    return { playerId: id, source: ts, ts, last: ts + hour, bucket: ts + hour,
      hours: { 0: 3600 }, counts: { sessions: 1 } };
  });
  const send = () => saveSeasonBatch(kv, { serverId, events });
  const results = await concurrent(3, send);
  assert.equal(results.reduce((n, r) => n + r.accepted, 0), 3);
  const read = () => readSeason(kv, id, seasons, season, Date.now());
  const view = await read();
  assert.equal(view.totals.seconds, 10800);
  assert.deepEqual(view.seasons, [season.id]);
  assert.equal(view.percentiles, null);
  const keys = [...writes].filter(k => k.startsWith('cdn:season:'));
  assert.equal(keys.length, 3);
  const maxTTL = (season.expires - Date.now()) / 1000;
  for (const key of keys) await checkTTL(key, maxTTL);
  const indexes = keys.filter(k => /:(kills|seconds)$/.test(k));
  assert.equal(indexes.length, 2);
  for (const index of indexes) assert.equal(await kv.zcard(index), 1);
  await eraseSeason(kv, season, id);
  assert.equal((await send()).accepted, 0);
  assert.equal((await read()).empty, true);
  for (const index of indexes) assert.equal(await kv.zcard(index), 0);
  const player = keys.find(k => !indexes.includes(k));
  assert.equal(await kv.hlen(player), 1);
  await checkTTL(player, maxTTL);
});

test('empty history completes migration once and accepts a later first event', async t => {
  t.mock.method(Date, 'now', () => now);
  assert.deepEqual(await getEvents(serverId), []);
  assert.equal(await kv.get(marker), 'ready');
  await checkSize(0);
  assert.deepEqual(await pvp([event('first')]), totals(1));
  assert.deepEqual(await getEvents(serverId), [event('first')]);
});

test('PvP preserves exact IDs and original bodies, orders by time and includes the cutoff', async t => {
  t.mock.method(Date, 'now', () => now);
  const cutoff = now - 24 * hour;
  const rows = ['0', '0007', '7', '9007199254740993', '雪-🦌'].map((id, i) => event(id, cutoff - 1 + i));
  assert.deepEqual(await pvp([...rows].reverse().concat(rows[0])), totals(5, 1));
  assert.deepEqual(await pvp([rows[1], { ...rows[2], ts: now, playerName: 'Changed' }]), totals(0, 2));
  assert.deepEqual(await getEvents(serverId), rows);
  assert.deepEqual(await getEvents(serverId, cutoff), rows.slice(1));
  assert.deepEqual(await getEvents(serverId, now), []);
  await checkSize(5);
});

test('traffic only returns totals from the last hour', async () => {
  const left = { ...event('left'), kind: 'disconnect' };
  await ingestEvents(serverId, [event('a'), event('a'), event('b'), left, event('old', now - hour), event('future', now + 1)]);
  assert.deepEqual(await countTraffic(serverId, now), { joins: 2, leaves: 1 });
  await ingestEvents(serverId, Array.from({ length: 500 }, (_, i) => event('extra' + i)));
  assert.equal(await countTraffic(serverId, now), null);
});

test('20 overlapping PvP requests accept exactly the union of their batches', async t => {
  t.mock.method(Date, 'now', () => now);
  const rows = Array.from({ length: 115 }, (_, i) => event(String(i), now - 200 + i));
  const replies = await concurrent(20, i => pvp([...rows.slice(i * 5, i * 5 + 20), null]));
  let accepted = 0;
  let duplicates = 0;
  for (const reply of replies) {
    assert.deepEqual(reply, totals(reply.accepted, 20 - reply.accepted, 1));
    accepted += reply.accepted;
    duplicates += reply.duplicates;
  }
  assert.deepEqual([accepted, duplicates], [115, 285]);
  await checkSize(115);
  assert.deepEqual(await getEvents(serverId), rows);
});

test('the 25,000 newest PvP events survive eviction in both index and hash', async t => {
  t.mock.method(Date, 'now', () => now);
  const row = i => event(String(i), now - 25_000 + i);
  for (let start = 0; start < 25_000; start += 1000) {
    const batch = Array.from({ length: 1000 }, (_, i) => row(start + i));
    assert.deepEqual(await pvp(batch), totals(1000));
  }
  assert.deepEqual(await pvp([row(25_000), row(-1), row(1)]), totals(2, 1));
  await checkSize(25_000);
  const history = await getEvents(serverId);
  assert.equal(history.length, 25_000);
  for (const [i, saved] of history.entries()) assert.deepEqual(saved, row(i + 1));
});

test('concurrent first readers import only valid legacy rows, including old history, once', async () => {
  const old = event('old', 1);
  const recent = event('新');
  await kv.set(legacy, [recent, null, { ...old, extra: 'discard' }, { ...old, playerName: 'Duplicate' },
    { ...recent, id: 'wrong', serverId: 'sakhal' }, event('', 1), event('bad-time', 0),
    { ...old, id: 'missing', playerId: '' }, { id: 'bad-kill', serverId, kind: 'kill', ts: 1 }]);
  let imports = 0;
  onReply = ([op, key]) => { if (op === 'get' && key === legacy) imports++; };
  const histories = await concurrent(8, () => getEvents(serverId));
  for (const history of histories) assert.deepEqual(history, [old, recent]);
  assert.equal(imports, 1);
  assert.equal(await kv.get(marker), 'ready');
  await checkSize(2);
});

test('an interrupted migration resumes past a populated index once the lease expires', async () => {
  const rows = Array.from({ length: 503 }, (_, i) => event(String(i), i + 1));
  await kv.set(legacy, rows);
  onReply = command => {
    if (command[0] === 'eval' && command[4] === bodies) throw new Error('interrupted after commit');
  };
  await assert.rejects(getEvents(serverId), /interrupted after commit/);
  onReply = undefined;
  assert.equal(await kv.get(marker), 'pending');
  await checkSize(500);
  await checkTTL(lock, 30);
  assert.equal(await kv.pexpire(lock, 1), 1);
  assert.deepEqual(await getEvents(serverId), rows);
  assert.equal(await kv.get(marker), 'ready');
  await checkSize(503);
});

test('an ingest arriving between migration chunks preserves both history and new events', async t => {
  t.mock.method(Date, 'now', () => now);
  const rows = Array.from({ length: 501 }, (_, i) => event(String(i), now - 2000 + i));
  const fresh = event('arrived-during-import');
  await kv.set(legacy, rows);
  const waiting = Promise.withResolvers();
  let writer;
  let result;
  onReply = async (command, reply) => {
    if (command[0] !== 'eval') return;
    if (command[5] === lock && Number(reply) === -1) waiting.resolve('blocked');
    if (command[4] === bodies && !writer) {
      // Pause the import after the first chunk until Redis has turned the other writer away.
      // The clashing ID is in a chunk that hasn't been imported yet.
      writer = pvp([fresh, { ...rows[500], playerName: 'Changed' }]);
      assert.equal(await Promise.race([waiting.promise, writer]), 'blocked');
    }
  };
  try {
    await getEvents(serverId);
  } finally {
    // Don't leave a writer hanging if the import fails.
    result = await writer;
  }
  assert.deepEqual(result, totals(1, 1));
  assert.deepEqual(await getEvents(serverId), [...rows, fresh]);
  await checkSize(502);
});

async function leaderboard(route, limit) {
  const nextUrl = new URL(`http://localhost/api/pvp/stats?period=daily&limit=${limit}`);
  const response = await route.GET({ nextUrl });
  return { cache: response.headers.get('x-leaderboard-cache'), data: await json(response) };
}

test('two leaderboard instances share one cold computation across roster limits', async t => {
  let clock = now;
  t.mock.method(Date, 'now', () => clock);
  await kv.set('cdn:pvp:leaderboard:daily', {
    computedAt: now, payload: { players: [{ playerId: 'raw-id' }], playersPvPOnly: [] },
  });
  const cutoff = now - 24 * hour;
  const kill = { serverId, kind: 'kill', killerId: 'synthetic-a', killerName: 'Test A',
    victimId: 'synthetic-b', victimName: 'Test B', id: 'included', ts: cutoff };
  assert.deepEqual(await pvp([kill, { ...kill, id: 'outside', ts: cutoff - 1 }]), totals(2));
  const results = await concurrent(12, i => leaderboard(i % 2 ? peer : stats, 1 + i % 2));
  assert.equal(results.filter(r => r.cache === 'miss').length, 1);
  assert.equal(results.filter(r => r.cache === 'hit').length, 11);
  for (const [i, { data }] of results.entries()) {
    assert.equal(data.generatedAt, now);
    assert.equal(data.eventCount, 1);
    assert.equal(data.overall.totalKills, 1);
    assert.equal(data.players.length, 1 + i % 2);
    assert.equal(data.players[0].playerName, 'Test A');
    assert.deepEqual(data.recentKills.map(k => k.id), ['included']);
  }
  const key = 'cdn:pvp:leaderboard:v2:daily';
  assert.equal((await kv.get(key)).payload.players.length, 2);
  await pvp([{ ...kill, id: 'later', ts: now }]);
  const cached = await leaderboard(peer, 2);
  assert.equal(cached.cache, 'hit');
  assert.equal(cached.data.eventCount, 1);

  // Move our clock past the refresh time while Redis still holds the lock.
  // Readers should get the old data until the lock runs out.
  clock += 61_000;
  const stale = await leaderboard(stats, 2);
  assert.equal(stale.cache, 'hit');
  assert.equal(stale.data.generatedAt, now);
  assert.equal(await kv.pexpire(key + ':refresh', 0), 1);
  const refreshed = await leaderboard(peer, 2);
  assert.equal(refreshed.cache, 'miss');
  assert.equal(refreshed.data.generatedAt, clock);
  assert.deepEqual(refreshed.data.recentKills.map(k => k.id), ['later']);
});

test('a failed cold refresher leaves an expiring lease that another caller can reclaim', async () => {
  const key = 'cdn:pvp:leaderboard:v2:weekly';
  const lease = key + ':refresh';
  await assert.rejects(cachedLeaderboard('weekly', async () => { throw new Error('crash'); }), /crash/);
  assert.equal(await kv.get(key), null);
  await checkTTL(lease, 15);
  let blocked = false;
  onReply = async ([op, name], result) => {
    if (op === 'set' && name === lease && result === null && !blocked) {
      blocked = true;
      assert.equal(await kv.pexpire(lease, 1), 1);
    }
  };
  let computations = 0;
  const results = await concurrent(6, () => cachedLeaderboard('weekly', async () => ({ run: ++computations })));
  assert.equal(blocked, true);
  assert.equal(computations, 1);
  for (const result of results) assert.deepEqual(result, { run: 1 });
  assert.deepEqual((await kv.get(key)).payload, { run: 1 });
});

const rawSnapshots = 'cdn:pop:' + serverId;
const sealed = rawSnapshots + ':hourly';
const current = sealed + ':current';
const rawCounts = `cdn:counts:{${serverId}}:raw`;
const hours = `cdn:counts:{${serverId}}:hours`;
const sample = (ts, players, capacity = 60) => ({ ts, players, capacity });
const report = events => ingestCounts(request({ serverId, events }, { 'x-ingest-key': 'test-counts' })).then(json);

test('concurrent snapshot collectors commit one slot and seal each hour only once', async t => {
  let clock = now - 2 * step;
  t.mock.method(Date, 'now', () => clock);
  const gather = async () => {
    const req = new Request('http://localhost/', { headers: { authorization: 'Bearer test-cron' } });
    const response = await json(await collect(req));
    assert.equal(response.storage.backend, 'kv');
    assert.equal(response.results.length, 1);
    return response.results[0];
  };
  for (const time of [now - 2 * step, now - step, now]) {
    clock = time;
    const results = await concurrent(10, gather);
    assert.equal(results.filter(r => r.saved && !r.skipped).length, 1);
    assert.equal(results.filter(r => r.skipped && !r.saved).length, 9);
    clock += 1000;
    assert.equal((await gather()).skipped, true);
  }
  const raw = await kv.get(rawSnapshots);
  assert.deepEqual(raw.map(r => r.timestamp), [now - 2 * step, now - step, now]);
  const bucket = { serverId, serverName: 'Namalsk', hourStart: now, sumPlayers: 4, sampleCount: 1,
    maxPlayers: 60, onlineCount: 1, offlineCount: 0, restartingCount: 0, peak: 4, low: 4 };
  assert.deepEqual(await kv.get(current), bucket);
  assert.deepEqual(await kv.get(sealed), [{ ...bucket, hourStart: now - hour, sumPlayers: 8,
    sampleCount: 2, onlineCount: 2 }]);
  assert.deepEqual(await getSnapshots(serverId, now - hour), raw);

  // Pretend time moved on, so the old hour replaces both readings.
  await kv.set(rawSnapshots, raw.slice(-1));
  const history = await getSnapshots(serverId, now - hour);
  assert.deepEqual(history, [{ ...raw[0], timestamp: now - hour, hourly: true, samples: 2, peak: 4, low: 4 }, raw[2]]);
});

test('ADM readings replace overlapping query slots and summaries without double counting', async t => {
  let clock = now;
  t.mock.method(Date, 'now', () => clock);
  const query = { serverId, serverName: 'Namalsk', status: 'online', playerCount: 3, maxPlayers: 60 };
  const at = now - hour;
  for (const timestamp of [at, at + step, now]) {
    assert.equal(await saveSnapshot({ ...query, timestamp }), true);
  }
  assert.deepEqual(await report([sample(at + 1000, 9)]), { accepted: 1, rejected: 0 });
  const read = async () => (await getSnapshots(serverId, at)).map(r => [r.timestamp, r.playerCount, !!r.hourly]);
  assert.deepEqual(await read(), [[at + 1000, 9, false], [at + step, 3, false], [now, 3, false]]);
  clock += week;
  assert.deepEqual(await read(), [[at, 3.5, true], [now, 3, false]]);
});

test('late and out-of-order counts update only newer slots and rebuild the hourly statistics', async t => {
  t.mock.method(Date, 'now', () => now);
  const at = now - 2 * hour;
  const first = sample(at, 17, 90);
  const newer = { ...sample(at + 2000, 9), joins: 2, leaves: 1 };
  const late = sample(at + 3 * step, 4);
  const last = sample(at + 11 * step, 20, 70);
  assert.deepEqual(await report([last, first]), { accepted: 2, rejected: 0 });
  assert.deepEqual(await report([newer, late, first, last, sample(now - week - 1000, 1)]),
    { accepted: 2, rejected: 3 });
  assert.deepEqual(await report([late, { ...newer, players: 30 }, sample(at + 1000, 21)]),
    { accepted: 0, rejected: 3 });
  const rows = await readCounts(server, at, now);
  assert.deepEqual(rows.map(r => [r.timestamp, r.playerCount, r.maxPlayers, r.source]), [
    [at + 2000, 9, 60, 'adm'], [late.ts, 4, 60, 'adm'], [last.ts, 20, 70, 'adm'],
  ]);
  assert.deepEqual([rows[0].joins, rows[0].leaves], [2, 1]);
  assert.deepEqual(await readCounts(server, at + 2001, now), rows.slice(1));
  assert.equal(await kv.zcard(rawCounts), 3);
  assert.equal(await kv.zcard(hours), 1);
  const rolled = await readCounts(server, at, now + week);
  assert.deepEqual(rolled.map(r => [r.timestamp, r.hourly, r.playerCount, r.maxPlayers, r.peak, r.low, r.samples]),
    [[at, true, 11, 70, 20, 4, 3]]);
});

test('counts have one-second precision: the same second is a repeat, the next second is newer', async t => {
  t.mock.method(Date, 'now', () => now);
  // Logs only have whole seconds, so this is expected.
  const at = now - step;
  assert.deepEqual(await report([sample(at + 100, 2)]), { accepted: 1, rejected: 0 });
  assert.deepEqual(await report([sample(at + 900, 8)]), { accepted: 0, rejected: 1 });
  assert.deepEqual(await report([sample(at + 1000, 9)]), { accepted: 1, rejected: 0 });
  const rows = await readCounts(server, at, now);
  assert.deepEqual(rows.map(r => r.playerCount), [9]);
});

test('population writes prune raw and hourly records at their respective week and year boundaries', async () => {
  const yearAgo = now - 8760 * hour;
  const weekAgo = now - week;
  assert.equal(await saveCounts(serverId, [sample(yearAgo - hour, 1), sample(yearAgo, 2)], yearAgo), 2);
  assert.equal(await saveCounts(serverId, [sample(weekAgo - hour, 3), sample(weekAgo, 4)], weekAgo), 2);
  assert.equal(await saveCounts(serverId, [sample(now, 5)], now), 1);
  assert.equal(await kv.zcard(rawCounts), 2);
  assert.equal(await kv.zcard(hours), 4);
  await checkTTL(rawCounts, 8 * 86400);
  await checkTTL(hours, 366 * 86400);
  const history = await readCounts(server, 0, now);
  assert.deepEqual(history.map(r => [r.timestamp, r.playerCount, !!r.hourly]), [
    [yearAgo, 2, true], [weekAgo - hour, 3, true], [weekAgo, 4, false], [now, 5, false],
  ]);
});

const sameOrigin = { origin: 'http://localhost', host: 'localhost' };
const login = (ip, password) => signIn(request({ password }, { ...sameOrigin, 'x-forwarded-for': ip }));

test('20 wrong logins consume exactly five attempts, with a TTL and a reset on success', async () => {
  const ip = '192.0.2.11';
  const key = 'cdn:admin:login:' + ip;
  const attempts = await concurrent(20, i => login(ip, 'wrong-' + i));
  assert.equal(attempts.filter(r => r.status === 401).length, 5);
  const blocked = attempts.filter(r => r.status === 429);
  assert.equal(blocked.length, 15);
  for (const response of blocked) {
    const retry = Number(response.headers.get('retry-after'));
    assert.ok(retry > 0 && retry <= 910);
  }
  assert.equal(await kv.get(key), 5);
  await checkTTL(key, 900);
  assert.equal((await login(ip, 'test-password')).status, 429);
  assert.equal(await kv.pexpire(key, 0), 1);
  assert.equal((await login(ip, 'wrong')).status, 401);
  assert.equal(await kv.get(key), 1);
  assert.equal((await login(ip, 'test-password')).status, 200);
  assert.equal(await kv.get(key), null);
  assert.equal((await login(ip, 'wrong')).status, 401);
  assert.equal(await kv.get(key), 1);
  await checkTTL(key, 900);
});

test('authenticated news and wipe dates round-trip through Redis and public reads', async () => {
  const response = await login('192.0.2.12', 'test-password');
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  const news = [{ id: '007', type: 'event', message: 'Synthetic event — 雪', date: 'Friday' }];
  const wipe = { nextWipeWindow: 'January', windowEndsOn: '2099-01-07', wipeCycleMonths: 3,
    estimatedDaysUntilWipe: 0, lastWipeDate: '2098-10-03', notes: 'Test schedule' };
  for (const [path, key, value] of [['news-ticker', 'cdn:news-feed', news], ['wipe-dates', 'cdn:wipe-dates', wipe]]) {
    const { PUT, GET } = await import(`../src/app/api/${path}/route.ts`);
    await json(await PUT(request(value, { ...sameOrigin, cookie }, 'PUT')));
    assert.deepEqual(await kv.get(key), value);
    assert.deepEqual(await json(await GET(new Request('http://localhost/api/' + path))), value);
  }
});
