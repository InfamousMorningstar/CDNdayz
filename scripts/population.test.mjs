import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Make sure tests never touch the real database.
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
const sample = (timestamp, playerCount, extra = {}) => ({
  serverId: server.id, serverName: server.name, status: 'online', maxPlayers: 60, timestamp, playerCount, ...extra,
});

test('a partial log hour leaves room for empty query readings', () => {
  const hour = now - HOUR;
  const log = sample(hour, 4, { hourly: true, source: 'adm', samples: 3, low: 3, peak: 6 });
  for (const query of [[sample(hour, 0, { hourly: true, samples: 4 })],
    [sample(hour, 0), sample(hour + 6 * STEP, 0)]]) {
    const rows = combineHistory(query, [log]);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].playerCount, rows[0].low, rows[0].peak], [1, 0, 6]);
  }
});

test('a later restart wins its slot and an old rollup is never live', () => {
  const restart = sample(now, 0, { status: 'restarting' });
  const log = sample(now - HOUR, 4, { source: 'adm', hourly: true, samples: 2 });
  assert.equal(activitySummary([log], now).latest, null);
  const rows = combineHistory([sample(now + 1000, 0, { status: 'restarting' })], [{ ...restart, source: 'adm', status: 'online' }]);
  assert.equal(activitySummary(rows, now + 1000).latest.status, 'restarting');
});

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

const { preparePopulation, summarizePopulation } = await import('../src/lib/population-analytics.ts');
const series = (length, count, end = now) => Array.from({ length }, (_, i) =>
  sample(end - (length - i) * HOUR, count(i), { hourly: true, samples: 3 }));

test('time matters more than how often a feed checks', () => {
  const history = [sample(now - 2 * HOUR, 0, { hourly: true, samples: 2 }),
    ...Array.from({ length: 12 }, (_, i) => sample(now - HOUR + (i + 0.5) * STEP, 2, { source: 'adm' }))];
  const data = preparePopulation(history, now);
  const stats = summarizePopulation(data, '6h', now);
  assert.equal(stats.avgPlayers, 1);
  assert.equal(stats.hoursSeen, 2);
  assert.equal(stats.hoursTotal, 6);
  assert.equal(stats.dataPointCount, 14);
  const irregular = preparePopulation([sample(now - HOUR, 6), sample(now - HOUR + STEP, 0),
    sample(now - HOUR + 5 * STEP, 0)], now);
  assert.equal(irregular.hours[0].minutes, 35);
  assert.equal(summarizePopulation(irregular, '1d', now).avgPlayers, 0.4);
});

test('even a very quiet server stays distinct from an empty one', async () => {
  const { averageLabel } = await import('../src/lib/population-local.ts');
  const data = preparePopulation(series(48, i => i === 1 ? 1 : 0), now);
  assert.equal(averageLabel(summarizePopulation(data, '7d', now).avgPlayers), '<0.1');
  assert.equal(averageLabel(0), 0);
  assert.equal(averageLabel(0.4), 0.4);
});

test('closing an hour cannot depend on a later query', async () => {
  const { populationHours } = await import('../src/lib/population-analytics.ts');
  const last = [sample(now - 4 * STEP, 0), sample(now - STEP, 4)];
  assert.deepEqual(populationHours(last, now).hours[0],
    populationHours([...last, sample(now + 1000, 9)], now + HOUR).hours[0]);
});

test('missing, restart and offline are different from zero', () => {
  const missing = [sample(now - STEP, 8, { status: 'offline' }), sample(now, 0, { status: 'restarting' }), sample(now + 1, 6)];
  for (const rows of [missing, []]) {
    const data = preparePopulation(rows, now);
    assert.equal(summarizePopulation(data, '1d', now).avgPlayers, null);
    assert.deepEqual(data.outlook.points, []);
    assert.equal(data.trend, null);
  }
  const data = preparePopulation([sample(now, 0)], now);
  assert.equal(summarizePopulation(data, '1d', now).avgPlayers, 0);
  assert.equal(data.outlook.normal, null);
});

test('trend needs two matching weeks and refuses a break', () => {
  const weeks = series(336, i => i < 168 ? 1 : 2);
  const data = preparePopulation(weeks, now);
  assert.equal(data.trend.direction, 'up');
  assert.equal(data.trend.pairs, 168);
  assert.equal(preparePopulation(weeks.filter((_, i) => i < 180 || i > 215), now).trend, null);
  const same = series(336, i => i % 24 < 6 ? 3 : 0);
  assert.equal(preparePopulation(same.filter((_, i) => i < 168 || i % 24 > 2), now).trend.direction, 'stable');
});

test('older hours fill in a cold start and fade away', () => {
  const old = series(672, () => 6, now - 93 * 24 * HOUR);
  const recent = series(4, () => 1);
  const cold = preparePopulation([...old, ...recent, sample(now, 1)], now);
  assert.equal(cold.outlook.basis, 'older');
  assert.equal(cold.outlook.points.length, 24);
  assert.equal(cold.outlook.points[0].timestamp, now + HOUR);
  assert.ok(cold.outlook.points.every(p => p.low >= 0 && p.low <= p.players && p.players <= p.high));
  assert.ok(cold.gap && !cold.trend);
  assert.equal(summarizePopulation(cold, '6h', now).avgPlayers, 1);
  assert.equal(preparePopulation(old, now).outlook.points.length, 0);
  assert.equal(preparePopulation([...recent, sample(now, 1)], now).outlook.points.length, 0);
  const fresh = [...series(21 * 24, () => 1), sample(now, 1)];
  assert.deepEqual(preparePopulation([...old, ...fresh], now).outlook, preparePopulation(fresh, now).outlook);
});

test('normal excludes the current spike and needs a fresh online count', () => {
  const weeks = series(336, () => 2);
  for (const [players, label] of [[6, 'busy'], [2, 'normal'], [0, 'quiet']]) {
    const data = preparePopulation([...weeks, sample(now, players)], now);
    assert.equal(data.outlook.normal, label);
  }
  for (const latest of [sample(now - HOUR, 9), sample(now, 0, { status: 'restarting' })]) {
    assert.equal(preparePopulation([...weeks, latest], now).outlook.normal, null);
  }
  const capped = preparePopulation([...weeks, sample(now, 2, { maxPlayers: 2 })], now);
  assert.ok(capped.outlook.points.every(p => p.high <= 2 && p.high >= p.players));
});

test('old counts are gone from the forecast after two weeks back', () => {
  const first = series(28 * 24, () => 15, now - 120 * 24 * HOUR);
  const next = [...series(14 * 24, () => 0), sample(now, 0)];
  const data = preparePopulation([...first, ...next], now);
  assert.equal(data.outlook.basis, 'recent');
  assert.deepEqual(data.outlook, preparePopulation(next, now).outlook);
  assert.equal(data.trend.direction, 'stable');
});

test('an isolated outage is not a zero or a bridge between readings', async () => {
  const { chartBuckets } = await import('../src/lib/population-local.ts');
  const { computeAnalytics } = await import('../src/lib/population-analytics.ts');
  const data = preparePopulation([sample(now - 4 * HOUR, 8), sample(now - HOUR, 0, { status: 'offline' }), sample(now, 2)], now);
  const report = computeAnalytics('namalsk', data, '7d', now);
  const points = chartBuckets(report.snapshots, '7d', now);
  assert.deepEqual(points.slice(-5).map(p => p.players), [8, null, null, null, 2]);
  assert.equal(report.peakPlayers, 8);
  assert.equal(report.peakAt, now - 4 * HOUR);
});

test('local times skip spring forward and keep both fall hours', async t => {
  const original = process.env.TZ;
  process.env.TZ = 'America/New_York';
  t.after(() => { if (original) process.env.TZ = original; else delete process.env.TZ; });
  const { chartBuckets, localWeek, tonight } = await import('../src/lib/population-local.ts');
  const spring = Date.UTC(2026, 2, 8, 6);
  const fall = Date.UTC(2026, 10, 1, 5);
  const rows = chartBuckets([], '7d', spring + 2 * HOUR);
  assert.deepEqual(rows.slice(-3).map(p => new Date(p.ts).getHours()), [1, 3, 4]);
  const fallRows = chartBuckets([[fall, 1, 60, 1], [fall + HOUR, 3, 60, 3]], '7d', fall + HOUR);
  assert.deepEqual(fallRows.slice(-2).map(p => p.players), [1, 3]);
  assert.equal(localWeek([[fall, 1], [fall + HOUR, 3]])[0], null);
  assert.equal(localWeek([[fall, 1], [fall + HOUR, 3], [fall - WEEK, 4]])[0], 3);
  for (const start of [spring, fall]) {
    const days = chartBuckets([], '90d', start + 2 * 24 * HOUR);
    assert.ok(days.every(d => new Date(d.ts).getHours() === 0));
  }
  const at = Date.UTC(2026, 6, 7, 21);
  const points = Array.from({ length: 24 }, (_, i) => ({ timestamp: at + (i + 1) * HOUR, players: i + 1, estimate: i + 1 }));
  assert.equal(tonight(points, at).timestamp, Date.UTC(2026, 6, 8, 3));
  assert.equal(tonight(points.map((p, i) => ({ ...p, players: 2, estimate: 1.8 + i / 50 })), at).timestamp,
    Date.UTC(2026, 6, 8, 3));
  assert.equal(tonight([], at), null);
});

test('server names come from the roster and private fields cannot leak out of old rows', async () => {
  const { saveSnapshot } = await import('../src/lib/population-store.ts');
  const { ingestEvents } = await import('../src/lib/pvp-store.ts');
  const { GET } = await import('../src/app/api/population/history/[serverId]/route.ts');
  const { GET: intelligence } = await import('../src/app/api/population/intelligence/route.ts?privacy');
  const serverId = 'walking-dead';
  const event = { id: 'private event', playerId: 'private id', playerName: 'private name',
    serverId, ts: Date.now() - 10000, kind: 'connect' };
  await ingestEvents(serverId, [event, event, { ...event, id: 'private quit', kind: 'disconnect' },
    { ...event, id: 'private future', ts: Date.now() + STEP }, { ...event, id: 'private old', ts: Date.now() - HOUR - STEP }]);
  await saveSnapshot(sample(Date.now() - STEP, 5, {
    serverId, serverName: 'old label', playerId: 'private id', playerName: 'private name',
  }));
  const req = { nextUrl: new URL('http://localhost/?serverId=' + serverId) };
  const raw = await (await GET(req, { params: Promise.resolve({ serverId }) })).json();
  const report = await (await intelligence(req)).json();
  assert.equal(raw.snapshots[0].serverName, 'Hashima Hardcore');
  assert.deepEqual([report.activity.joins, report.activity.leaves, report.activity.intervals], [1, 1, 0]);
  assert.equal(report.activity.latest.players, 5);
  assert.equal(report.compareRows.find(row => row.serverId === serverId).serverName, 'Hashima Hardcore');
  assert.doesNotMatch(JSON.stringify([raw, report]), /playerId|playerName|private|old label/);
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
    const comparison = report.compareRows.find(r => r.serverId === 'sakhal');
    assert.deepEqual([comparison.serverName, comparison.avgPlayers, comparison.peakPlayers], ['Sakhal', 3, 3]);
    assert.deepEqual(comparison.latest, report.activity.latest);
    const other = await (await GET({ nextUrl: new URL('http://localhost/?serverId=deerisle&range=6h') })).json();
    assert.equal(other.analytics.serverId, 'deerisle');
    assert.equal(other.analytics.dataPointCount, 0);
    assert.equal(other.activity.latest, null);
    assert.deepEqual(other.compareRows, report.compareRows);
    assert.equal(other.generatedAt, report.generatedAt);
    const year = await (await GET({ nextUrl: new URL('http://localhost/?serverId=sakhal&range=1y') })).json();
    assert.equal(year.generatedAt, report.generatedAt);
    assert.deepEqual(year.analytics.outlook, report.analytics.outlook);
    assert.equal(year.analytics.timeRange, '1y');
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
