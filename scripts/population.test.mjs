import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { computeAnalytics, summarizePopulation } from '../src/lib/population-analytics.ts';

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
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier.startsWith('@/')) {
      return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    }
    if (specifier === './population-engine') return next('./population-engine.ts', context);
    return next(specifier, context);
  },
});

const { parseCounts, saveCounts, readCounts, combineHistory, activitySummary, STEP, WEEK, HOUR } =
  await import('../src/lib/population-engine.ts');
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
  assert.deepEqual(activity, {
    latest: { ts: newer.ts, players: 1, capacity: 60, source: 'adm', status: 'online' },
    joins: 2, leaves: 1, intervals: 1,
  });
  assert.equal(activitySummary(history, now + HOUR).joins, null);
  assert.equal(activitySummary([], now).latest, null);
});

test('hourly data preserves extrema and averages count actual readings across gaps', () => {
  const sample = { serverId: server.id, serverName: server.name, timestamp: now - HOUR, playerCount: 0, maxPlayers: 0, status: 'online' };
  const result = computeAnalytics(server.id, summarizePopulation([
    { ...sample, timestamp: now - 5 * HOUR, hourly: true, playerCount: 12, samples: 3, peak: 22, low: 4 }, sample,
    { ...sample, status: 'offline', timestamp: now },
  ], '6h'), now);
  assert.deepEqual([result.avgPlayers, result.peakPlayers, result.lowestPlayers, result.dataPointCount, result.coverage], [9, 22, 0, 4, 6]);
  const overlapping = combineHistory([{ ...sample, hourly: true }], [{ ...sample, source: 'adm', timestamp: sample.timestamp + STEP }]);
  assert.equal(overlapping.length, 1);
});

test('weekly patterns and chart keep only displayed fields and weight hourly samples', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    serverId: server.id, serverName: server.name, timestamp: now - (24 - i) * HOUR,
    status: 'online', playerCount: i, maxPlayers: 60, samples: 3, hourly: true, peak: i + 2,
  }));
  const result = computeAnalytics(server.id, summarizePopulation(rows, '7d'), now);
  assert.deepEqual(Object.keys(result).sort(), [
    'avgPlayers', 'busiestHour', 'coverage', 'dataPointCount', 'forecast', 'heatmapData',
    'lowestPlayers', 'peakPlayers', 'quietestHour', 'serverId', 'snapshots', 'timeRange',
    'trendDirection', 'trendPercent',
  ]);
  assert.deepEqual(result.snapshots[0], { timestamp: now - 24 * HOUR, playerCount: 0, samples: 3, peak: 2 });
  const { cells, hasEnoughData } = result.heatmapData;
  assert.equal(hasEnoughData, true);
  assert.equal(cells.length, 168);
  assert.deepEqual(cells[5 * 24 + 4], { day: 5, hour: 4, avgPlayers: 0 });
  assert.deepEqual(cells[0], { day: 0, hour: 0, avgPlayers: null });
  assert.deepEqual([result.busiestHour, result.quietestHour, result.trendDirection], [3, 4, 'up']);
  assert.equal(result.forecast.length, 6);
  assert.deepEqual(result.forecast[0], { hourOffset: 1, label: '5am', predictedPlayers: 1 });
});

test('authenticated report reaches analytics, excludes foreign servers and retries safely', async () => {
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
    assert.deepEqual(report.compareRows.find(r => r.serverId === 'sakhal'), {
      serverId: 'sakhal', serverName: 'CDN-Sakhal', latest: report.activity.latest,
      coverage: 1, avgPlayers: 3, peakPlayers: 3,
    });
    const other = await (await GET({ nextUrl: new URL('http://localhost/?serverId=deerisle&range=6h') })).json();
    assert.equal(other.analytics.serverId, 'deerisle');
    assert.equal(other.analytics.dataPointCount, 0);
    assert.equal(other.activity.latest, null);
    assert.deepEqual(other.compareRows, report.compareRows);
    assert.equal(other.generatedAt, report.generatedAt);
    process.env.VERCEL = '1';
    const probe = await post('sakhal', 'test', { events: [] });
    assert.equal(probe.status, 200);
    assert.deepEqual(await probe.json(), { accepted: 0, rejected: 0 });
    assert.equal((await post('sakhal', 'test', { events: [], playerId: 1 })).status, 400);
    assert.equal((await post('sakhal', 'test')).status, 503);
  } finally {
    delete process.env.POPULATION_INGEST_KEY_DAYZ_BOX;
    delete process.env.VERCEL;
  }
});

test('query snapshots fill gaps on both sides of cutover and retries skip the same slot', async t => {
  t.after(() => {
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

test('small changes are not exaggerated by rounding the averages first', () => {
  const at = Date.UTC(2026, 0, 1);
  // Averages of 1.475 and 1.525 round to 1 and 2, which once reported +100%.
  const rows = Array.from({ length: 80 }, (_, i) => ({ serverId: 'namalsk', serverName: 'Namalsk', status: 'online',
    timestamp: at + i * STEP, maxPlayers: 60, playerCount: i % 40 < (i < 40 ? 19 : 21) ? 2 : 1 }));
  const result = computeAnalytics('namalsk', summarizePopulation(rows, '1d'), at + 80 * STEP);
  assert.deepEqual([result.trendDirection, result.trendPercent], ['stable', 3]);
});
