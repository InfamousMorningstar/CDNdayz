import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { adminCookie, issueAdminSession } from '../src/lib/session.ts';

delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.KV_URL;
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'correct';
process.env.CDN_SESSION_SECRET = randomBytes(48).toString('hex');
const machineKeys = {
  PVP_INGEST_KEY_DAYZ_BOX: ' dayz-pvp ',
  PVP_INGEST_KEY_FIVEM_BOX: 'fivem-pvp',
  POPULATION_INGEST_KEY_DAYZ_BOX: 'dayz-pop',
  POPULATION_INGEST_KEY_FIVEM_BOX: ' fivem-pop ',
};
for (const name of Object.keys(machineKeys)) delete process.env[name];
process.env.PVP_INGEST_KEY = 'pvp-test';
process.env.CRON_SECRET = 'snapshot-test';

const fakeKV = 'data:text/javascript,export const kv = new Map(); kv.mget = (...keys) => keys.map(k => kv.get(k))';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@vercel/kv' && context.parentURL.includes('/src/lib/')) return next(fakeKV, context);
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier === './population-engine') return next('./population-engine.ts', context);
    if (specifier === '@/lib/query-servers') {
      const source = `export const queryAllServers = async () => [
        { id: 'namalsk', name: 'Namalsk', status: 'online', players: 4, maxPlayers: 60 },
        { id: 'sakhal', status: 'online', get players() { throw new Error('unavailable'); } },
        { id: 'bitterroot', status: 'unknown' },
      ];`;
      return next('data:text/javascript,' + encodeURIComponent(source), context);
    }
    if (specifier.startsWith('@/')) {
      return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});

const request = (body, headers = {}) => new Request('http://localhost/', {
  method: 'POST', body: JSON.stringify(body), headers,
});

const sameOrigin = { origin: 'http://localhost', host: 'localhost' };
const adminHeaders = async () => ({ ...sameOrigin, cookie: adminCookie(await issueAdminSession()).split(';')[0] });

function configuredKV(t) {
  process.env.KV_REST_API_URL = 'https://kv.invalid';
  process.env.KV_REST_API_TOKEN = 'test';
  t.after(() => { delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; });
}

test('a fresh leaderboard from before public IDs is never reused', async t => {
  configuredKV(t);
  const { kv } = await import(fakeKV);
  const { cachedLeaderboard } = await import('../src/lib/pvp-store.ts');
  kv.set('cdn:pvp:leaderboard:daily', { computedAt: Date.now(), payload: { playerId: 'raw-id' } });
  const fresh = await cachedLeaderboard('daily', async () => ({ playerId: 'public-id' }));
  assert.deepEqual(fresh, { playerId: 'public-id' });
  assert.deepEqual(await cachedLeaderboard('daily', assert.fail), fresh);
});

test('GameDig totals take precedence over full, partial and empty rosters', async t => {
  const { GameDig } = await import('gamedig');
  const { queryAllServers } = await import('../src/lib/query-servers.ts');
  const cases = [
    [{ players: [{}, {}], numplayers: 2, maxplayers: 60, raw: { clients: 9, maxplayers: 99 } }, [2, 60]],
    [{ players: [{}], numplayers: 7, maxplayers: 50 }, [7, 50]],
    [{ players: [], numplayers: 12, maxplayers: '40' }, [12, 40]],
    [{ players: [], numplayers: 0, raw: { numplayers: 8, sv_maxclients: '35' } }, [0, 35]],
    [{ players: [{}, {}], numplayers: -1, maxplayers: 3.5, raw: { MaxPlayers: 55 } }, [2, 55]],
    [{ players: [], numplayers: ' ', maxplayers: NaN, raw: { players: '8', numplayers: 9.5 } }, [8, 0]],
    [{ players: [{}], maxplayers: 0, raw: { numplayers: '3', maxplayers: 45 } }, [3, 45]],
  ];
  let i = 0;
  t.mock.method(GameDig, 'query', async () => cases[i++]?.[0] ?? {});
  const statuses = await queryAllServers();
  assert.deepEqual(statuses.slice(0, cases.length).map(s => [s.players, s.maxPlayers]), cases.map(c => c[1]));
});

test('only orphaned sessions are capped and a quiet server cannot keep players online', async () => {
  const { aggregate } = await import('../src/lib/pvp-aggregate.ts');
  const hour = 3_600_000;
  const now = 100 * hour;
  const event = (kind, ago) => ({ kind, ts: now - ago * hour, playerId: 'a', playerName: 'A' });
  const start = ago => event('connect', ago);
  const end = ago => event('disconnect', ago);
  const sessions = [
    [start(48)],                     // missed disconnect
    [start(48), start(2), end(1)],   // reconnect closes an orphan
    [end(3)],                        // missed connect
    [start(3), end(1)],              // normal
    [start(15), end(1)],             // even long paired sessions are exact
    [start(0.5)],                    // no more events on the server
    [start(0.25)],
  ];
  assert.deepEqual(sessions.map(events => {
    const { players, playersOnline } = aggregate(events, 'alltime', now);
    return [players[0]?.playtime, players[0]?.isOnline, playersOnline];
  }), [
    [720, false, 0], [780, false, 0], [undefined, undefined, 0], [120, false, 0],
    [840, false, 0], [30, false, 0], [15, true, 1],
  ]);
});

test('the admin cookie is hidden from scripts, and other sites cannot use it', async t => {
  const { GET, POST, DELETE } = await import('../src/app/api/admin/auth/route.ts');
  const { PUT } = await import('../src/app/api/news-ticker/route.ts');
  const write = t.mock.method(fs, 'writeFile', async () => {});
  const signIn = await POST(request({ password: 'correct' }, { ...sameOrigin, 'x-forwarded-for': '192.0.2.9' }));
  const set = signIn.headers.get('set-cookie');
  assert.match(set, /^cdn-admin=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600$/);
  assert.deepEqual(await signIn.json(), { signedIn: true });
  const cookie = set.split(';')[0];
  const status = async headers => (await (await GET(new Request('http://localhost/', { headers }))).json()).signedIn;
  assert.equal(await status({ cookie }), true);
  assert.equal(await status({}), false);
  const save = headers => PUT(request([{ id: 1, type: 'info', message: 'Hi' }], headers));
  assert.equal((await save({ ...sameOrigin, cookie })).status, 200);
  for (const headers of [{ cookie }, { cookie, host: 'localhost', origin: 'null' },
    { cookie, host: 'localhost', origin: 'https://evil.example' }, sameOrigin,
    { ...sameOrigin, authorization: 'Bearer ' + cookie.split('=')[1] }]) {
    assert.equal((await save(headers)).status, 401);
  }
  assert.equal(write.mock.callCount(), 1);
  assert.equal((await DELETE(new Request('http://localhost/', { method: 'DELETE' }))).status, 403);
  const signOut = await DELETE(new Request('http://localhost/', { method: 'DELETE', headers: sameOrigin }));
  assert.match(signOut.headers.get('set-cookie'), /^cdn-admin=; .*Max-Age=0/);
  t.after(() => { process.env.NODE_ENV = 'test'; });
  process.env.NODE_ENV = 'production';
  assert.match(adminCookie('x'), /^__Host-cdn-admin=x; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure$/);
});

test('login throttles the first forwarded IP for 15 minutes, including correct guesses', async t => {
  const { POST } = await import('../src/app/api/admin/auth/route.ts');
  const login = (password, ip) => POST(request({ password }, { ...sameOrigin, 'x-forwarded-for': ip, 'x-real-ip': '192.0.2.2' }));
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 5; i++) assert.equal((await login('bad', '192.0.2.1, proxy')).status, 401);
  const blocked = await login('correct', '192.0.2.1, another');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '900');
  assert.equal((await login('correct', '')).status, 200);
  Date.now.mock.mockImplementation(() => now + 900000);
  assert.equal((await login('correct', '192.0.2.1')).status, 200);
});

test('admin writes reject excessive arrays and strings before persistence', async t => {
  const { PUT: news } = await import('../src/app/api/news-ticker/route.ts');
  const { PUT: dates } = await import('../src/app/api/wipe-dates/route.ts');
  const write = t.mock.method(fs, 'writeFile', async () => {});
  const headers = await adminHeaders();
  for (const data of [Array(51).fill({ message: 'hi' }), [{ message: 'x'.repeat(201) }], [{ message: 'hi', date: 'x'.repeat(501) }]]) {
    assert.equal((await news(request(data, headers))).status, 400);
  }
  const wipe = { nextWipeWindow: 'soon', windowEndsOn: '2099-12-30', wipeCycleMonths: 3,
    estimatedDaysUntilWipe: 0, lastWipeDate: '2025-01-01', notes: 'x'.repeat(2001) };
  assert.equal((await dates(request(wipe, headers))).status, 400);
  assert.equal(write.mock.callCount(), 0);
});

test('admin reads skip the CDN cache, public reads go stale for at most two minutes', async t => {
  const headers = await adminHeaders();
  const files = new Map();
  t.mock.method(fs, 'writeFile', async (path, text) => { files.set(path, text); });
  t.mock.method(fs, 'readFile', async path => files.get(path));
  const wipe = { nextWipeWindow: 'First week of January', windowEndsOn: '2099-01-07', wipeCycleMonths: 3,
    estimatedDaysUntilWipe: 0, lastWipeDate: '2026-10-03', notes: '' };
  for (const [name, body] of [['wipe-dates', wipe], ['news-ticker', [{ id: 1, type: 'info', message: 'Hello' }]]]) {
    const { GET, PUT } = await import(`../src/app/api/${name}/route.ts`);
    const url = 'https://www.cdndayz.com/api/' + name;
    assert.equal((await PUT(request(body, headers))).status, 200);
    const admin = await GET(new Request(url + '?fresh=1'));
    assert.equal(admin.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await admin.json(), body);
    const seconds = (await GET(new Request(url))).headers.get('cache-control').match(/\d+/g).map(Number);
    assert.ok(seconds[0] + seconds[1] <= 120);
  }
});

test('a failed database read is an uncached error, never bundled data', async t => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  configuredKV(t);
  for (const name of ['wipe-dates', 'news-ticker']) {
    const { GET } = await import(`../src/app/api/${name}/route.ts`);
    const response = await GET(new Request('https://www.cdndayz.com/api/' + name));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('failed population reads return uncached errors and the next request can recover', async t => {
  configuredKV(t);
  const { kv } = await import(fakeKV);
  t.mock.method(console, 'error', () => {});
  const read = t.mock.method(kv, 'get', () => { throw new Error('offline'); });
  const { GET: intelligence } = await import('../src/app/api/population/intelligence/route.ts');
  const { GET: history } = await import('../src/app/api/population/history/[serverId]/route.ts');
  const req = { nextUrl: new URL('http://localhost/?serverId=namalsk') };
  const responses = await Promise.all([intelligence(req), history(req, { params: Promise.resolve({ serverId: 'namalsk' }) })]);
  assert.deepEqual(responses.map(r => [r.status, r.headers.get('cache-control')]), [[503, 'no-store'], [500, 'no-store']]);
  read.mock.restore();
  kv.set('cdn:pop:namalsk', [{ timestamp: Date.now(), status: 'online', playerCount: 7, maxPlayers: 60 }]);
  assert.equal((await (await intelligence(req)).json()).activity.latest.players, 7);
});

test('store reports track configuration and production cannot write to memory directly', async t => {
  const { getStoreInfo, ingestEvents } = await import('../src/lib/pvp-store.ts');
  const { getPopulationStoreInfo, saveSnapshot } = await import('../src/lib/population-store.ts');
  const backends = async () => [(await getStoreInfo()).backend, (await getPopulationStoreInfo()).backend];
  t.after(() => { process.env.NODE_ENV = 'test'; });
  process.env.NODE_ENV = 'development';
  assert.deepEqual(await backends(), ['memory', 'memory']);
  process.env.NODE_ENV = 'production';
  assert.deepEqual(await backends(), ['unavailable', 'unavailable']);
  const serverId = 'namalsk';
  await assert.rejects(ingestEvents(serverId, [{ serverId, ts: Date.now(), id: 'a', kind: 'connect' }]));
  await assert.rejects(saveSnapshot({ serverId, timestamp: Date.now(), status: 'online', playerCount: 2 }));
  configuredKV(t);
  assert.deepEqual(await backends(), ['kv', 'kv']);
});

test('snapshot retries skip saved servers and report partial failures with HTTP 200', async t => {
  const { GET } = await import('../src/app/api/population/snapshot/route.ts');
  t.mock.method(Date, 'now', () => 1800000000000);
  assert.equal((await GET(request({}))).status, 401);
  for (const saved of [true, false]) {
    const response = await GET(request({}, { authorization: 'Bearer snapshot-test' }));
    assert.equal(response.status, 200);
    const { results } = await response.json();
    assert.deepEqual(results.map(r => [r.saved, r.skipped]), [[saved, !saved], [false, false], [false, true]]);
    assert.match(results[1].reason, /unavailable/);
  }
});

async function ingestRoutes(t) {
  Object.assign(process.env, machineKeys, { PVP_INGEST_KEY: ' pvp-test ' });
  t.after(() => {
    for (const name of Object.keys(machineKeys)) delete process.env[name];
    process.env.PVP_INGEST_KEY = 'pvp-test';
  });
  const { POST: pvp } = await import('../src/app/api/pvp/ingest/route.ts');
  const { POST: population } = await import('../src/app/api/population/ingest/route.ts');
  return { pvp, population };
}

test('production without KV refuses ingest, probes and snapshots and reports unavailable storage', async t => {
  const { pvp, population } = await ingestRoutes(t);
  const { GET: snapshot } = await import('../src/app/api/population/snapshot/route.ts');
  const { getStoreInfo } = await import('../src/lib/pvp-store.ts');
  const { getPopulationStoreInfo } = await import('../src/lib/population-store.ts');
  process.env.NODE_ENV = 'production';
  process.env.KV_REST_API_URL = 'https://kv.invalid'; // missing token
  t.after(() => { process.env.NODE_ENV = 'test'; delete process.env.KV_REST_API_URL; });
  const serverId = 'namalsk';
  const ts = Date.now();
  const statuses = [];
  for (const [post, key, sample] of [
    [pvp, 'dayz-pvp', { serverId, ts, id: 'no-kv', kind: 'connect', playerId: 'a', playerName: 'A' }],
    [population, 'dayz-pop', { ts, players: 1, capacity: 60 }],
  ]) {
    for (const events of [[], [sample]]) {
      statuses.push((await post(request({ serverId, events }, { 'x-ingest-key': key }))).status);
    }
  }
  statuses.push((await snapshot(request({}, { authorization: 'Bearer snapshot-test' }))).status);
  assert.deepEqual(statuses, [503, 503, 503, 503, 503]);
  assert.equal((await getStoreInfo()).backend, 'unavailable');
  assert.equal((await getPopulationStoreInfo()).backend, 'unavailable');
});

test('production without KV returns an uncached error for the leaderboard', async t => {
  const { GET } = await import('../src/app/api/pvp/stats/route.ts');
  process.env.NODE_ENV = 'production';
  t.after(() => { process.env.NODE_ENV = 'test'; });
  const response = await GET({ nextUrl: new URL('http://localhost/') });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('machine probes cover their host only, legacy PvP also covers retired servers', async t => {
  const { pvp, population } = await ingestRoutes(t);
  const { servers } = await import('../src/lib/servers.ts');
  const { pvpServerIds } = await import('../src/lib/pvp-store.ts');
  const dayzHost = servers.find(s => s.id === 'namalsk').host;
  assert.equal(servers.filter(s => s.host === dayzHost).length, 7);
  const probe = (post, key, serverId) => post(request({ serverId, events: [] }, { 'x-ingest-key': key }));
  for (const id of pvpServerIds) {
    const server = servers.find(s => s.id === id);
    assert.equal((await probe(pvp, 'pvp-test', id)).status, 200);
    for (const [post, feed] of [[pvp, 'pvp'], [population, 'pop']]) {
      for (const box of ['dayz', 'fivem']) {
        const response = await probe(post, box + '-' + feed, id);
        if (!server && post === population) {
          assert.equal(response.status, 400);
        } else if (server && (server.host === dayzHost) === (box === 'dayz')) {
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), post === pvp
            ? { accepted: 0, rejected: 0, duplicates: 0, backend: 'memory' }
            : { accepted: 0, rejected: 0 });
        } else {
          assert.equal(response.status, 403);
          assert.deepEqual(await response.json(), { error: 'Server not allowed for this key' });
        }
      }
    }
  }
  delete process.env.PVP_INGEST_KEY;
  assert.equal((await probe(pvp, 'pvp-test', 'namalsk')).status, 401);
  for (const [post, key] of [[pvp, 'dayz-pvp'], [population, 'dayz-pop']]) {
    const response = await probe(post, key, 'unknown');
    assert.equal(response.status, 400);
    assert.deepEqual(Object.keys(await response.json()), ['error']);
    assert.equal((await post(request({ serverId: 'deerisle', events: {} }, { 'x-ingest-key': key }))).status, 400);
  }
});

test('missing, foreign and duplicate keys fail before reading either request body', async t => {
  const { pvp, population } = await ingestRoutes(t);
  const check = async (post, key, status) => {
    const req = request('invalid batch', { 'x-ingest-key': key });
    const response = await post(req);
    assert.equal(req.bodyUsed, false);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /pvp-test|dayz-|fivem-|INGEST_KEY/);
  };
  await check(pvp, 'fivem-pop', 401);
  await check(population, 'pvp-test', 401);
  const names = [...Object.keys(machineKeys), 'PVP_INGEST_KEY'];
  for (const [i, name] of names.entries()) {
    for (const other of names.slice(i + 1)) {
      const original = process.env[name];
      process.env[name] = '  ' + process.env[other];
      await check(pvp, 'dayz-pvp', 503);
      await check(population, 'dayz-pop', 503);
      process.env[name] = original;
    }
  }
  for (const name of names) process.env[name] = '  ';
  await check(population, 'bad', 503);
  await check(pvp, 'bad', 503);
});

test('PvP accepts bounded parser events, drops junk, and caps actual UTF-8 bytes', async () => {
  const { POST } = await import('../src/app/api/pvp/ingest/route.ts');
  const { getEvents } = await import('../src/lib/pvp-store.ts');
  const serverId = 'namalsk';
  const now = Date.now();
  const kill = { serverId, id: 'one', ts: now, kind: 'kill', killerId: '1', killerName: 'One',
    victimId: '2', victimName: 'Two', distance: null, headshot: false };
  const post = (events, extra = {}) => POST(request({ serverId, events }, { 'x-ingest-key': 'pvp-test', ...extra }));
  assert.equal((await post([], { 'x-ingest-key': 'bad' })).status, 401);
  assert.equal((await post([], { 'content-length': '5000000' })).status, 413);
  assert.equal((await post(['é'.repeat(600000)], { 'content-length': '2' })).status, 413);
  const bad = [{ kind: 'bad' }, { ts: now + 301000 }, { ts: now - 30 * 86400000 }, { ts: 1.5 },
    { killerName: 'x'.repeat(65) }, { killerId: 1 }, { victimName: '' }, { distance: -1 },
    { distance: 1e9 }, { headshot: 'yes' }, { killerIsAI: 1 }, { id: '' }, { serverId: 'sakhal' }];
  const response = await post([{ ...kill, extra: 'private' }, kill, ...bad.map((b, i) => ({ ...kill, id: 'bad'+i, ...b })), null]);
  assert.deepEqual(await response.json(), { accepted: 1, duplicates: 1, rejected: bad.length + 1, backend: 'memory' });
  const [stored] = await getEvents(serverId);
  assert.equal('extra' in stored, false);
  assert.equal('distance' in stored, false);
});

test('concurrent PvP batches dedupe by ID, keep timestamp order and share one stats computation', async () => {
  const { ingestEvents, getEvents } = await import('../src/lib/pvp-store.ts');
  const { GET } = await import('../src/app/api/pvp/stats/route.ts');
  const serverId = 'sakhal';
  const ts = Date.now() - 10000;
  const event = { serverId, id: 'connect', kind: 'connect', ts, playerId: 'a', playerName: 'A' };
  const results = await Promise.all([
    ingestEvents(serverId, [event, { ...event, id: 'late', ts: ts + 2000 }]),
    ingestEvents(serverId, [{ ...event, playerName: 'Duplicate' }, { ...event, id: 'middle', ts: ts + 1000 }]),
  ]);
  assert.equal(results[0].accepted + results[1].accepted, 3);
  assert.deepEqual((await getEvents(serverId, ts + 1)).map(e => e.id), ['middle', 'late']);
  const reads = await Promise.all(['limit=1&debug=1', 'limit=3', 'other=2'].map(query =>
    GET({ nextUrl: new URL('http://localhost/?period=daily&' + query) })));
  assert.equal(reads.filter(r => r.headers.get('x-leaderboard-cache') === 'miss').length, 1);
  const payloads = await Promise.all(reads.map(r => r.json()));
  assert.equal(new Set(payloads.map(p => p.generatedAt)).size, 1);
  assert.equal(payloads[0].players.length, 1);
  assert.equal(payloads[1].period, 'daily');
});

test('public stats never contain a game ID', async () => {
  const { ingestEvents } = await import('../src/lib/pvp-store.ts');
  const { GET } = await import('../src/app/api/pvp/stats/route.ts');
  const base = { serverId: 'bitterroot', kind: 'kill', killerId: 'RAW-KILLER-ID', killerName: 'Ann',
    victimId: 'RAW-VICTIM-ID', victimName: 'Bob', weapon: 'M4A1', distance: 120 };
  await ingestEvents('bitterroot', [1, 2].map(n => ({ ...base, id: 'public-' + n, ts: Date.now() - n * 1000 })));
  const body = await (await GET({ nextUrl: new URL('http://localhost/?period=monthly') })).json();
  assert.doesNotMatch(JSON.stringify(body), /RAW-|killerId|victimId/);
  const ann = body.players.find(p => p.playerName === 'Ann');
  assert.match(ann.playerId, /^[0-9a-f]{12}$/);
  assert.equal(ann.kills, 2);
  assert.equal(body.topMarksmen[0].playerId, ann.playerId);
  assert.equal(body.overall.longestShot.killerName, 'Ann');
});

test('the PvP cap retains the newest 25,000 events and dedupes beyond the former ring', async () => {
  const { ingestEvents, getEvents } = await import('../src/lib/pvp-store.ts');
  const serverId = 'banov-scifi';
  const events = Array.from({ length: 25001 }, (_, i) => ({
    serverId, kind: 'connect', playerId: '1', playerName: 'One', id: String(i), ts: i + 1,
  }));
  await ingestEvents(serverId, events.slice(1));
  const { duplicates } = await ingestEvents(serverId, events.slice(0, 2));
  assert.equal(duplicates, 1);
  const history = await getEvents(serverId);
  assert.equal(history.length, 25000);
  assert.equal(history[0].id, '1');
  assert.equal(history.at(-1).id, '25000');
});

test('news keeps only HTTPS links and outbound lookups have timeouts', async t => {
  const { getOfficialDayZNews } = await import('../src/lib/dayz-news.ts');
  const { GET } = await import('../src/app/api/server-mods/route.ts');
  const urls = ['https://example.org/news', 'http://example.org/news', 'javascript:void(0)', 'broken',
    'https://example.org/patch', 'https://example.org/update', 'https://example.org/older'];
  const newsitems = urls.map((url, i) => ({ url, title: 'News', date: 1, gid: String(i) }));
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ appnews: { newsitems }, status: 0, result: {} }));
  assert.deepEqual(await getOfficialDayZNews(), [0, 4, 5].map(i => ({
    id: String(i), title: 'News', url: urls[i], publishedAt: '1970-01-01T00:00:01.000Z',
  })));
  await GET();
  assert.ok(fetch.mock.callCount() > 1);
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(new URL(url).protocol, 'https:');
    assert.ok(options.signal instanceof AbortSignal);
  }
});
