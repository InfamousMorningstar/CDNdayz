import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCounts, saveCounts, readCounts, combineHistory, activitySummary, STEP, WEEK, HOUR } from '../src/lib/population-engine.ts';
import { computeAnalytics } from '../src/lib/population-analytics.ts';

// Unit tests must never reach a remote store.
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.PVP_INGEST_KEY_DAYZ_BOX;
delete process.env.PVP_INGEST_KEY_FIVEM_BOX;
delete process.env.POPULATION_INGEST_KEY_DAYZ_BOX;
delete process.env.POPULATION_INGEST_KEY_FIVEM_BOX;
delete process.env.POPULATION_LOGS_FROM;
delete process.env.VERCEL;
process.env.NODE_ENV = 'test';
const now = Date.UTC(2026, 11, 19, 4);
const server = { id: 'namalsk', name: 'Namalsk' };
const row = { ts: now - STEP, players: 0, capacity: 60 };

test('only bounded aggregate data is accepted', () => {
  const ahead = { ...row, ts: now + STEP };
  for (const bad of [{ players: 61 }, { joins: 1 }, { leaves: -1, joins: 0 },
    { players: 0.25 }, { ts: now + STEP + 1 }, { capacity: -1 }, { ts: now - WEEK - 1 }]) {
    assert.deepEqual(parseCounts([row, { ...row, ...bad }, ahead, null], now),
      { samples: [row, ahead], accepted: 2, rejected: 2 });
  }
  assert.equal(parseCounts([row, { ...row, name: 'test' }], now), null);
  assert.equal(parseCounts(Array(97).fill(row), now), null);
  assert.equal(parseCounts({}, now), null);
});

test('overlapping readings, retries and partial-hour traffic stay distinct', async () => {
  const newer = { ...row, ts: row.ts + 1000, joins: 2, leaves: 1, players: 1 };
  assert.equal(await saveCounts(server.id, [row, newer], now), 2);
  assert.equal(await saveCounts(server.id, [newer, row], now), 0);
  const counts = await readCounts(server, now - HOUR, now);
  assert.equal(counts.length, 1);
  const query = { ...counts[0], timestamp: row.ts, source: 'query', playerCount: 19, joins: undefined, leaves: undefined };
  const history = combineHistory([query, { ...query, timestamp: row.ts - STEP }], counts);
  assert.deepEqual(history.map(s => s.playerCount), [19, 1]);
  const activity = activitySummary(history, now);
  assert.deepEqual([activity.latest.source, activity.joins, activity.leaves, activity.intervals], ['adm', 2, 1, 1]);
  assert.equal(activitySummary(history, now + HOUR).joins, null);
  assert.equal(activitySummary([], now).latest, null);
});

test('hourly data preserves extrema and averages count actual readings across gaps', () => {
  const sample = { serverId: server.id, serverName: server.name, timestamp: now - HOUR, playerCount: 0, maxPlayers: 0, status: 'online' };
  const result = computeAnalytics(server.id, server.name, [
    { ...sample, timestamp: now - 5 * HOUR, hourly: true, playerCount: 12, samples: 3, peak: 22, low: 4 }, sample,
    { ...sample, status: 'offline', timestamp: now },
  ], '6h');
  assert.deepEqual([result.avgPlayers, result.peakPlayers, result.lowestPlayers, result.dataPointCount, result.coverage], [9, 22, 0, 4, 6]);
  const overlapping = combineHistory([{ ...sample, hourly: true }], [{ ...sample, source: 'adm', timestamp: sample.timestamp + STEP }]);
  assert.equal(overlapping.length, 1);
});

test('authenticated report reaches analytics, excludes foreign servers and retries safely', async () => {
  const { registerHooks } = await import('node:module');
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'next/server') return next('next/server.js', context);
      if (specifier.startsWith('@/lib/')) {
        return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
      }
      if (specifier === './population-engine') return next('./population-engine.ts', context);
      return next(specifier, context);
    },
  });
  try {
    const { POST } = await import('../src/app/api/population/ingest/route.ts');
    const { GET } = await import('../src/app/api/population/intelligence/route.ts');
    const sample = { ...row, ts: Date.now() - 60000, players: 3, joins: 3, leaves: 0 };
    const post = (serverId, key, extra = {}) => {
      const body = JSON.stringify({ serverId, events: [sample], ...extra });
      return POST(new Request('http://localhost/api/population/ingest', {
        method: 'POST', body, headers: { 'x-ingest-key': key, 'content-length': String(body.length) },
      }));
    };
    assert.equal((await post('sakhal', 'test')).status, 503);
    process.env.POPULATION_INGEST_KEY_DAYZ_BOX = 'test';
    process.env.PVP_INGEST_KEY = 'separate';
    assert.equal((await post('sakhal', 'separate')).status, 401);
    assert.equal((await post('other', 'test')).status, 400);
    assert.equal((await post('sakhal', 'test', { playerId: 1 })).status, 400);
    const chunked = (body, headers = {}) => POST(new Request('http://localhost/api/population/ingest', {
      method: 'POST', body, headers: { 'x-ingest-key': 'test', ...headers },
    }));
    const batch = JSON.stringify({ serverId: 'sakhal', events: [sample, { ...sample, ts: Date.now() + 600000 }] });
    assert.deepEqual(await (await chunked(batch)).json(), { accepted: 1, rejected: 1 });
    assert.deepEqual(await (await post('sakhal', 'test')).json(), { accepted: 0, rejected: 1 });
    assert.equal((await chunked('é'.repeat(8200), { 'content-length': '1' })).status, 413);
    assert.equal((await chunked(batch, { 'content-length': '16385' })).status, 413);
    assert.equal((await chunked('{')).status, 400);
    const response = await GET({ nextUrl: new URL('http://localhost/api/population/intelligence?serverId=sakhal&range=6h') });
    const report = await response.json();
    assert.equal(response.status, 200);
    assert.equal(report.activity.latest.source, 'adm');
    assert.equal(report.activity.joins, 3);
    assert.equal(report.analytics.peakPlayers, 3);
    assert.equal(report.compareRows.length, 11);
    process.env.VERCEL = '1';
    const probe = await post('sakhal', 'test', { events: [] });
    assert.equal(probe.status, 200);
    assert.deepEqual(await probe.json(), { accepted: 0, rejected: 0 });
    assert.equal((await post('sakhal', 'test', { events: [], playerId: 1 })).status, 400);
    assert.equal((await post('sakhal', 'test')).status, 503);
  } finally {
    hook.deregister();
    delete process.env.POPULATION_INGEST_KEY_DAYZ_BOX;
    delete process.env.VERCEL;
  }
});

test('query snapshots fill gaps on both sides of cutover and retries skip the same slot', async t => {
  const { registerHooks } = await import('node:module');
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('@/lib/')) {
        return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
      }
      if (specifier === './population-engine') return next('./population-engine.ts', context);
      return next(specifier, context);
    },
  });
  t.after(() => {
    hook.deregister();
    delete process.env.POPULATION_LOGS_FROM;
    delete process.env.POPULATION_INGEST_KEY_FIVEM_BOX;
  });
  const { saveSnapshot, getSnapshots } = await import('../src/lib/population-store.ts');
  const at = Math.floor(Date.now() / HOUR) * HOUR - HOUR + 2 * STEP;
  const id = 'bitterroot';
  const query = { serverId: id, serverName: 'Bitterroot', timestamp: at, playerCount: 4, maxPlayers: 60, status: 'online' };
  process.env.POPULATION_INGEST_KEY_FIVEM_BOX = 'test';
  process.env.POPULATION_LOGS_FROM = new Date(at - STEP).toISOString();
  await saveSnapshot(query);
  await saveSnapshot({ ...query, timestamp: at + STEP });
  assert.deepEqual((await getSnapshots(id, at - HOUR)).map(s => s.timestamp), [at, at + STEP]);
  await saveCounts(id, [{ ...row, ts: at + STEP + 1000, players: 2 }], Date.now());
  for (const since of [at, at - HOUR]) {
    assert.deepEqual((await getSnapshots(id, since)).map(s => s.playerCount), [4, 2]);
  }
  process.env.POPULATION_INGEST_KEY_FIVEM_BOX = '  ';
  assert.deepEqual((await getSnapshots(id, at)).map(s => s.playerCount), [4, 4]);
  assert.equal(await saveSnapshot({ ...query, timestamp: at + STEP + 1000 }), false);
  const warn = t.mock.method(console, 'warn', () => {});
  process.env.POPULATION_LOGS_FROM = 'bad-date';
  for (let i = 0; i < 2; i++) assert.equal((await getSnapshots(id, at)).length, 2);
  assert.equal(warn.mock.callCount(), 1);
});
