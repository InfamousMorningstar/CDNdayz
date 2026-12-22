import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { randomBytes } from 'node:crypto';
import { adminCookie, issueAdminSession, verifyAdminSession } from '../src/lib/session.ts';

const site = 'https://www.cdndayz.com';
const endpoint = 'https://steamcommunity.com/openid/login';
const ns = 'http://specs.openid.net/auth/2.0';
const vector = '76561197960265728';
const identity = 'https://steamcommunity.com/openid/id/' + vector;
const me = 'JCNShusG41ALBHLwqmAu5wINMUMVGiGONjUqccYdh4I=';
const ip = '192.0.2.3';
const valid = 'ns:' + ns + '\nis_valid:true\n';
const secret = randomBytes(48).toString('hex');
const store = new Map();
const hidden = new Set();
const calls = [];
let rows = [];
let fetches = [];
let reply;

const kv = {
  get(key) { return store.get(key) ?? null; },
  set(key, value, options) {
    if (options?.nx && store.has(key)) return null;
    store.set(key, value);
    return 'OK';
  },
  eval(script, [key], args) {
    if (script.includes('INCR')) {
      const count = (store.get(key) ?? 0) + 1;
      store.set(key, count);
      return count;
    }
    if (script.includes('migration') || script.includes('pending')) return 0;
    throw new Error('Unexpected script ' + args);
  },
  smembers() { return [...hidden]; },
  sadd(key, id) { hidden.add(id); return 1; },
  srem(key, id) { return Number(hidden.delete(id)); },
  zrange(key) { return rows.filter(e => key.includes('{' + e.serverId + '}')).map(e => 'id:' + e.id); },
  hmget(key, ...ids) { return Object.fromEntries(rows.filter(e => ids.includes('id:' + e.id)).map(e => ['id:' + e.id, e])); },
};
globalThis.fakeKV = new Proxy(kv, {
  get(target, method) {
    if (!(method in target)) return undefined;
    return (...args) => {
      calls.push([method, ...args]);
      return target[method](...args);
    };
  },
});
registerHooks({
  resolve(name, context, next) {
    if (name === '@vercel/kv') return next('data:text/javascript,export const kv = globalThis.fakeKV', context);
    if (name === 'next/server') return next('next/server.js', context);
    if (name.startsWith('@/')) return next(new URL('../src/' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  },
});
globalThis.fetch = async (url, init) => {
  fetches.push([url, init]);
  return reply();
};

beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: 'production', CDN_SESSION_SECRET: secret,
    KV_REST_API_URL: 'https://kv.invalid', KV_REST_API_TOKEN: 'test' });
  store.clear();
  hidden.clear();
  calls.length = 0;
  rows = [];
  fetches = [];
  reply = () => new Response(valid);
});

function request(path, cookie = '', headers = {}, body) {
  return new Request(site + '/api/steam/' + path, { headers: {
    host: 'www.cdndayz.com', 'x-forwarded-for': ip, cookie, ...headers,
  }, ...(body !== undefined && { method: 'POST', body }) });
}
const route = name => import('../src/app/api/steam/' + name + '/route.ts');
const cookies = res => res.headers.getSetCookie();
const pair = set => set.split(';')[0];
const location = res => res.headers.get('location');
function privateResponse(res) {
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
}
async function start(headers = {}) {
  const res = await (await route('login')).GET(request('login', '', headers));
  privateResponse(res);
  const url = new URL(location(res));
  const target = new URL(url.searchParams.get('openid.return_to'));
  return { url, target, cookie: pair(cookies(res)[0]), res };
}
function assertion({ target }, change = {}) {
  const params = new URLSearchParams({
    state: target.searchParams.get('state'),
    'openid.ns': ns, 'openid.mode': 'id_res', 'openid.op_endpoint': endpoint,
    'openid.identity': identity, 'openid.claimed_id': identity,
    'openid.return_to': target.href, 'openid.assoc_handle': '123456789',
    'openid.response_nonce': new Date().toISOString().slice(0, 19) + 'Z' + randomBytes(8).toString('hex'),
    'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': Buffer.alloc(20, 1).toString('base64'), ...change,
  });
  return params;
}
async function finish(login, params = assertion(login), headers = {}) {
  const res = await (await route('return')).GET(request('return?' + params, login.cookie, headers));
  assert.equal(res.status, 303);
  privateResponse(res);
  assert.doesNotMatch(JSON.stringify([...res.headers]), new RegExp(vector + '|openid|JCNShus'));
  assert.equal(await res.text(), '');
  return res;
}
async function signedIn() {
  const res = await finish(await start());
  assert.equal(location(res), site + '/profile');
  return pair(cookies(res).find(c => !c.includes('Max-Age=0')));
}
async function profile(cookie, headers) {
  const res = await (await route('profile')).GET(request('profile', cookie, headers));
  privateResponse(res);
  return res;
}
async function post(action, cookie, body = '', headers = {}) {
  const res = await (await route(action)).POST(request(action, cookie, {
    origin: site, 'content-type': 'application/json', ...headers,
  }, body));
  privateResponse(res);
  return res;
}

test('Steam proves the vector, only a new encrypted player cookie comes back', async () => {
  const login = await start({ 'x-forwarded-host': 'bad.invalid' });
  const { url, target, res, cookie } = login;
  assert.equal(url.origin + url.pathname, endpoint);
  assert.equal(url.searchParams.get('openid.ns'), ns);
  assert.equal(url.searchParams.get('openid.mode'), 'checkid_setup');
  assert.equal(new URL(url.searchParams.get('openid.realm')).origin, site);
  assert.equal(url.searchParams.get('openid.claimed_id'), ns + '/identifier_select');
  assert.equal(url.searchParams.get('openid.identity'), ns + '/identifier_select');
  assert.equal(target.origin + target.pathname, site + '/api/steam/return');
  assert.ok(target.searchParams.get('state').length >= 32);
  assert.ok(!url.href.includes(cookie.split('=')[1]));
  const result = await finish(login, assertion(login), { cookie: cookie + '; __Host-cdn-player=planted' });
  assert.equal(location(result), site + '/profile');
  assert.equal(fetches.length, 1);
  const [[to, init]] = fetches;
  assert.equal(String(to), endpoint);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.ok(init.signal instanceof AbortSignal);
  const body = new URLSearchParams(init.body);
  assert.equal(body.get('openid.mode'), 'check_authentication');
  assert.equal(body.get('openid.claimed_id'), identity);
  assert.equal(body.get('openid.return_to'), target.href);
  assert.ok(!body.has('state'));
  assert.ok(cookies(result).some(c => c.startsWith(cookie.split('=')[0] + '=;') && c.includes('Max-Age=0')));
  const session = cookies(result).find(c => !c.includes('Max-Age=0'));
  for (const set of [cookies(res)[0], session]) {
    assert.match(set, /^__Host-/);
    for (const flag of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(set.includes(flag));
    assert.doesNotMatch(set, /Domain=|planted|JCNShus/);
  }
  assert.ok(Number(cookies(res)[0].match(/Max-Age=(\d+)/)[1]) <= 600);
  assert.ok(Number(session.match(/Max-Age=(\d+)/)[1]) <= 604800);
  assert.equal(pair(session).split('.').length, 5);
  assert.doesNotMatch(JSON.stringify(calls), /76561197960265728|JCNShus|192\.0\.2\.3/);
  const save = await post('visibility', pair(session), '{"hidden":true}');
  assert.equal(save.status, 200);
  assert.deepEqual(await save.json(), { hidden: true });
  assert.deepEqual([...hidden], [me]);
});

test('state binds one browser, expires and only one concurrent callback can win', async t => {
  const login = await start();
  const other = await start();
  const params = assertion(login);
  for (const cookie of ['', other.cookie, login.cookie + '; ' + login.cookie, login.cookie + 'z']) {
    assert.equal(location(await finish({ cookie }, params)), site + '/profile?signin=failed');
  }
  assert.equal(fetches.length, 0);
  const outcomes = await Promise.all([finish(login, params), finish(login, params)]);
  assert.deepEqual(outcomes.map(location).sort(), [site + '/profile', site + '/profile?signin=failed']);
  assert.equal(fetches.length, 1);
  assert.equal(location(await finish(other, assertion(other, {
    'openid.response_nonce': params.get('openid.response_nonce'),
  }))), site + '/profile?signin=failed');
  const old = await start();
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 601000);
  assert.equal(location(await finish(old)), site + '/profile?signin=failed');
});

test('cancel consumes state, callbacks never redirect to user input', async () => {
  const login = await start();
  const params = new URLSearchParams(login.target.search);
  params.set('openid.ns', ns);
  params.set('openid.mode', 'cancel');
  assert.equal(location(await finish(login, params)), site + '/profile?signin=cancelled');
  assert.equal(location(await finish(login)), site + '/profile?signin=failed');
  const bad = await start();
  assert.equal(location(await finish(bad, assertion(bad, { next: '//bad.invalid' }))), site + '/profile?signin=failed');
  assert.equal(fetches.length, 0);
});

test('wrong site, unsigned or ambiguous assertions fail before Steam', async () => {
  const login = await start();
  const params = assertion(login);
  const wrong = 'https://bad.invalid';
  const cases = [
    { state: 'x' }, { 'openid.ns': ns + '/' }, { 'openid.mode': 'check_authentication' },
    { 'openid.return_to': wrong + login.target.pathname + login.target.search },
    { 'openid.return_to': login.target.href + '&x=1' }, { 'openid.op_endpoint': wrong },
    { 'openid.claimed_id': wrong }, { 'openid.identity': wrong },
    { 'openid.response_nonce': '2024-02-31T24:00:00Zx' },
    { 'openid.response_nonce': new Date(Date.now() - 301000).toISOString().slice(0, 19) + 'Zold' },
    { 'openid.response_nonce': new Date(Date.now() + 120000).toISOString().slice(0, 19) + 'Zfuture' },
    { 'openid.sig': '' }, { 'openid.assoc_handle': 'x\nis_valid:true' },
    { 'openid.assoc_handle': 'x'.repeat(600) }, { 'openid.unknown': 'yes' },
    { 'openid.signed': params.get('openid.signed') + ',identity' },
    { 'openid.signed': params.get('openid.signed') + ',unknown' },
  ];
  for (const field of ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle']) {
    cases.push({ 'openid.signed': params.get('openid.signed').split(',').filter(f => f !== field).join(',') });
  }
  for (const id of [identity + '/', identity + '?x', identity.replace('https:', 'http:'),
    identity.replace('.com', '.com.bad.invalid'), identity.replace(vector, '99999999999999999')]) {
    cases.push({ 'openid.identity': id, 'openid.claimed_id': id });
  }
  const queries = cases.map(c => assertion(login, c));
  for (const [key, value] of params) {
    const dup = new URLSearchParams(params);
    dup.append(key, value);
    queries.push(dup);
    const missing = new URLSearchParams(params);
    missing.delete(key);
    queries.push(missing);
  }
  queries.push(params + '&%73tate=x', params + '&x=' + 'a'.repeat(9000));
  for (const q of queries) {
    assert.equal(location(await finish(login, q)), site + '/profile?signin=failed');
  }
  assert.equal(fetches.length, 0);
});

test('verification errors, redirects, oversized streams and misleading text all fail closed', async t => {
  const errors = t.mock.method(console, 'error', () => {});
  const responses = [
    () => new Response('ns:' + ns + '\nis_valid:false\n'),
    () => new Response('is_valid:true\n'), () => new Response(valid + 'is_valid:false\n'),
    () => new Response(valid.replace('is_valid', 'not_is_valid')),
    () => new Response(valid.replace(ns, ns + '/bad')), () => new Response(valid + 'extra:1\n'),
    () => new Response(valid, { status: 500 }), () => Response.redirect('https://bad.invalid'),
    () => new Response(valid, { headers: { 'content-length': '9999999' } }),
    () => new Response(valid + ' '.repeat(10000), { headers: { 'content-length': '1' } }),
    () => { throw new Error(identity); }, () => { throw new DOMException('Timeout', 'TimeoutError'); },
  ];
  for (const [i, fake] of responses.entries()) {
    reply = fake;
    const login = await start({ 'x-forwarded-for': '192.0.2.' + (i + 10) });
    const result = await finish(login);
    assert.equal(location(result), site + '/profile?signin=failed');
    assert.ok(cookies(result).every(c => c.includes('Max-Age=0')));
  }
  assert.equal(fetches.length, responses.length);
  assert.equal(errors.mock.callCount(), 0);
});

test('wrong hosts, cross-site login and prefetch never start a flow', async () => {
  const { GET } = await route('login');
  for (const headers of [{ host: 'www.cdndayz.com.bad.invalid' }, { host: 'cdndayz.com' },
    { 'sec-fetch-site': 'cross-site' }, { origin: 'https://bad.invalid' }, { purpose: 'prefetch' },
    { 'sec-purpose': 'prefetch' }]) {
    const result = await GET(request('login', '', headers));
    assert.equal(result.status, 403);
    assert.equal(location(result), null);
  }
  assert.equal(calls.length, 0);
  const login = await start();
  const result = await finish(login, assertion(login), { host: 'bad.invalid' });
  assert.equal(location(result), site + '/profile?signin=failed');
  assert.equal(fetches.length, 0);
});

test('login is throttled, even with a different forwarded chain, and unavailable without KV or a secret', async () => {
  const { GET } = await route('login');
  for (let i = 0; i < 10; i++) await start({ 'x-forwarded-for': ip + ', proxy' + i });
  const limited = await GET(request('login'));
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
  assert.doesNotMatch(JSON.stringify(calls), /192\.0\.2\.3/);
  const pending = await start({ 'x-forwarded-for': '192.0.2.52' });
  process.env.KV_REST_API_TOKEN = '';
  assert.equal((await GET(request('login'))).status, 503);
  assert.equal(location(await finish(pending)), site + '/profile?signin=failed');
  assert.equal(fetches.length, 0);
  process.env.KV_REST_API_TOKEN = 'test';
  process.env.CDN_SESSION_SECRET = 'short';
  assert.equal((await GET(request('login'))).status, 503);
});

test('forged, expired, duplicated and admin cookies cannot read or write a profile', async t => {
  const session = await signedIn();
  const name = session.split('=')[0];
  const token = session.slice(name.length + 1);
  const admin = await issueAdminSession();
  assert.equal(await verifyAdminSession(request('profile', pair(adminCookie(token)))), false);
  assert.equal(await verifyAdminSession(request('profile', session)), false);
  const before = calls.length;
  const denied = async cookie => {
    const response = await profile(cookie);
    assert.equal(response.status, 401);
    assert.deepEqual(Object.keys(await response.json()), ['error']);
    assert.equal((await post('visibility', cookie, '{"hidden":true}')).status, 401);
  };
  for (const cookie of ['', pair(adminCookie(admin)), name + '=' + admin, session + '; ' + session,
    name + '=' + token.replace(/\.\.([^.])/, (_, c) => '..' + (c === 'a' ? 'b' : 'a')), session + 'a'.repeat(600)]) {
    await denied(cookie);
  }
  process.env.CDN_SESSION_SECRET = randomBytes(48).toString('hex');
  await denied(session);
  process.env.CDN_SESSION_SECRET = secret;
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 7 * 86400000 + 1000 });
  await denied(session);
  assert.equal(calls.length, before);
});

test('only our page can change visibility or clear cookies, only for the signed in player', async () => {
  const session = await signedIn();
  for (const headers of [{ origin: '' }, { origin: 'null' }, { origin: 'https://bad.invalid' },
    { origin: 'http://www.cdndayz.com' }, { origin: 'https://cdndayz.com' },
    { origin: 'https://bad.invalid', host: 'bad.invalid' }, { 'sec-fetch-site': 'cross-site' }]) {
    for (const action of ['visibility', 'logout']) {
      const res = await post(action, session, '{"hidden":true}', headers);
      assert.equal(res.status, 403);
      assert.deepEqual(cookies(res), []);
    }
  }
  for (const body of ['', 'null', '[]', '{"hidden":"false"}', '{"hidden":1}', '{"hidden":true,"id":"somebody"}',
    '{"hidden":false,"hidden":true}', ' '.repeat(4096) + '{"hidden":true}']) {
    const res = await post('visibility', session, body, { 'content-length': '1' });
    assert.ok([400, 413].includes(res.status));
  }
  assert.equal((await post('visibility', session, '{"hidden":true}', { 'content-type': 'text/plain' })).status, 415);
  assert.equal(hidden.size, 0);
  for (const value of [true, true, false]) {
    const res = await post('visibility', session, JSON.stringify({ hidden: value }));
    assert.deepEqual(await res.json(), { hidden: value });
    assert.deepEqual([...hidden], value ? [me] : []);
  }
  process.env.KV_REST_API_URL = '';
  assert.equal((await post('visibility', session, '{"hidden":true}')).status, 503);
  const logout = await post('logout', session);
  assert.equal(logout.status, 204);
  assert.ok(cookies(logout).some(c => c.startsWith(session.split('=')[0] + '=;')));
  assert.ok(cookies(logout).every(c => c.includes('Max-Age=0') && !c.includes('admin')));
});

const base = Date.UTC(2026, 0, 16);
const minute = 60_000;
const connect = (id, offset, kind = 'connect', serverId = 'namalsk') => ({
  id, serverId, ts: base + offset * minute, kind, playerId: me, playerName: 'Fox',
});
const kill = (id, offset, extra = {}) => ({
  id, ts: base + offset * minute, serverId: 'namalsk', kind: 'kill',
  killerId: me, killerName: 'Fox', victimId: 'opponent', victimName: 'Wolf',
  weapon: 'M4', distance: 150, headshot: true, ...extra,
});
const events = [
  connect('start', -10), kill('first', -5), kill('second', 1, {
    victimIsAI: true, victimName: 'Bot', victimFaction: 'Police', distance: 5, headshot: false,
  }), kill('third', 2, { killerId: 'opponent', killerName: 'Wolf', victimId: me, victimName: 'Fox', distance: 99 }),
  connect('end', 15, 'disconnect'), connect('restart', 20, 'connect', 'banov-scifi'),
];

test('the profile uses scoreboard order and session times, splits midnight and redacts opponents', async () => {
  const { profileSnapshot } = await import('../src/lib/pvp-profile.ts');
  const now = base + 25 * minute;
  const view = profileSnapshot([...events].reverse(), now);
  const data = view(me, new Set());
  assert.deepEqual(data, {
    name: 'Fox', hidden: false, generatedAt: now, since: base - 10 * minute,
    lastSeen: base + 20 * minute, onlineServerId: 'banov-scifi',
    totals: { playtime: 30, sessions: 2, kills: 2, playerKills: 1, aiKills: 1, deaths: 1, headshots: 1 },
    longestShot: { distance: 150, weapon: 'M4', victim: 'Wolf', ts: base - 5 * minute, serverId: 'namalsk' },
    rank: { place: 1, of: 2 },
    servers: [
      { serverId: 'namalsk', playtime: 25, sessions: 1, kills: 2, deaths: 1, lastSeen: base + 15 * minute },
      { serverId: 'banov-scifi', playtime: 5, sessions: 1, kills: 0, deaths: 0, lastSeen: base + 20 * minute },
    ],
    weapons: [{ name: 'M4', kills: 2 }],
    days: [{ day: '2026-01-15', playtime: 10, kills: 1 }, { day: '2026-01-16', playtime: 20, kills: 1 }],
    recent: [
      { ts: base + 2 * minute, serverId: 'namalsk', kind: 'death', other: 'Wolf', weapon: 'M4', distance: 99, headshot: true },
      { ts: base + minute, serverId: 'namalsk', kind: 'kill', other: 'AI (Police)', weapon: 'M4', distance: 5, headshot: false },
      { ts: base - 5 * minute, serverId: 'namalsk', kind: 'kill', other: 'Wolf', weapon: 'M4', distance: 150, headshot: true },
    ],
  });
  const masked = view(me, new Set(['opponent']));
  assert.equal(masked.longestShot.victim, 'Hidden player');
  assert.equal(masked.recent[0].other, 'Hidden player');
  assert.equal(masked.recent[2].other, 'Hidden player');
  assert.deepEqual(masked.rank, { place: 1, of: 1 });
  assert.doesNotMatch(JSON.stringify(masked), /Wolf|JCNShus|opponent|76561197960265728/);
  const other = view('opponent', new Set([me]));
  assert.equal(other.name, 'Wolf');
  assert.equal(other.longestShot.victim, 'Hidden player');
  assert.deepEqual(other.rank, { place: 1, of: 1 });
  const mine = view(me, new Set([me]));
  assert.equal(mine.hidden, true);
  assert.equal(mine.rank, null);
  assert.deepEqual(mine.totals, data.totals);
});

test('no history, the 84 day boundary, quiet sessions and list limits', async () => {
  const { profileSnapshot } = await import('../src/lib/pvp-profile.ts');
  const sample = [
    connect('a', -84 * 1440), connect('b', -83 * 1440 - 10), connect('c', -83 * 1440 + 5, 'disconnect'),
    ...Array.from({ length: 15 }, (_, i) => kill('x' + i, i, { weapon: 'weapon' + i })),
    connect('d', 20),
  ];
  const now = base + 60 * minute;
  const view = profileSnapshot(sample, now);
  const data = view(me, new Set());
  assert.equal(data.weapons.length, 6);
  assert.equal(data.recent.length, 12);
  assert.equal(data.recent[0].ts, base + 14 * minute);
  assert.equal(data.onlineServerId, null);
  assert.equal(data.totals.playtime, 720 + 15 + 40);
  assert.deepEqual(data.days, [
    { day: '2025-10-25', playtime: 5, kills: 0 }, { day: '2026-01-16', playtime: 40, kills: 15 },
  ]);
  assert.deepEqual(view('missing', new Set()), {
    name: null, hidden: false, generatedAt: now, since: null, lastSeen: null, onlineServerId: null,
    totals: { playtime: 0, sessions: 0, kills: 0, playerKills: 0, aiKills: 0, deaths: 0, headshots: 0 },
    longestShot: null, rank: null, servers: [], weapons: [], days: [], recent: [],
  });
});

test('a warm leaderboard cannot put names back, even through a victim field or an old cache entry', async t => {
  const { GET } = await import('../src/app/api/pvp/stats/route.ts');
  const stats = () => GET({ nextUrl: new URL(site + '/api/pvp/stats?period=alltime') });
  rows = events;
  const session = await signedIn();
  const publicCopy = await (await stats()).json();
  assert.equal(publicCopy.overall.longestShot.killerName, 'Fox');
  assert.equal(publicCopy.overall.totalKills, 2 + 1);
  assert.equal(publicCopy.overall.totalKillsPvPOnly, 2);
  const stale = new Map(store);
  assert.equal((await post('visibility', session, '{"hidden":true}')).status, 200);
  for (let i = 0; i < 2; i++) {
    const result = await stats();
    assert.doesNotMatch(result.headers.get('cache-control'), /stale-while-revalidate/);
    const data = await result.json();
    assert.doesNotMatch(JSON.stringify(data), /Fox|JCNShus|opponent|76561197960265728/);
    for (const list of [data.players, data.playersPvPOnly, data.topMarksmen]) {
      assert.deepEqual(list.map(p => [p.playerName, p.rank]), [['Wolf', 1]]);
      assert.equal(list[0].longestShotVictim ?? list[0].victim, 'Hidden player');
    }
    assert.equal(data.overall.longestShot.killerName, 'Hidden player');
    assert.equal(data.overall.totalKills, publicCopy.overall.totalKills);
    assert.equal(data.overall.playersOnline, publicCopy.overall.playersOnline);
    assert.equal(data.recentKills[0].victimName, 'Hidden player');
    assert.equal(data.recentKills[1].killerName, 'Hidden player');
    assert.equal(data.recentKills[1].victimName, 'AI (Police)');
    for (const [key, value] of stale) store.set(key, value);
  }
  hidden.add('opponent');
  const both = await (await stats()).json();
  assert.equal(both.overall.longestShot.victimName, 'Hidden player');
  assert.deepEqual(both.players, []);
  t.mock.method(kv, 'smembers', () => { throw new Error('offline'); });
  const unavailable = await stats();
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
});

test('warm profiles see new privacy choices, share a bounded read and stop on storage errors', async t => {
  rows = events;
  const session = await signedIn();
  const results = await Promise.all([profile(session), profile(session)]);
  for (const result of results) {
    assert.equal(result.status, 200);
    assert.equal((await result.json()).name, 'Fox');
  }
  const { pvpServerIds } = await import('../src/lib/pvp-store.ts');
  const scans = () => calls.filter(([name]) => name === 'zrange').length;
  assert.equal(scans(), pvpServerIds.length);
  assert.ok(!JSON.stringify(calls).includes(me));
  hidden.add('opponent');
  const fresh = await (await profile(session)).json();
  assert.equal(fresh.longestShot.victim, 'Hidden player');
  assert.equal(fresh.recent[0].other, 'Hidden player');
  assert.equal(scans(), pvpServerIds.length);
  const fail = t.mock.method(kv, 'smembers', () => { throw new Error(identity); });
  assert.equal((await profile(session)).status, 503);
  fail.mock.restore();
  let status;
  for (let i = 0; i < 30; i++) status = (await profile(session)).status;
  assert.equal(status, 429);
  assert.equal(scans(), pvpServerIds.length);
});

test('Next skips callback URLs in dev logs and keeps the stricter referrer policy', async () => {
  const { default: config } = await import('../next.config.mjs');
  const ignored = config.logging?.incomingRequests?.ignore ?? [];
  assert.ok(ignored.some(rule => rule.test('/api/steam/return?openid.identity=private')));
  const routes = await config.headers();
  const steam = routes.findLast(r => r.source === '/api/steam/:path*');
  assert.equal(steam?.headers.find(h => h.key === 'Referrer-Policy')?.value, 'no-referrer');
});

test('unsolicited profile requests do no scans and invalid cookie encodings fail closed', async () => {
  const session = await signedIn();
  const before = calls.length;
  assert.equal((await profile(session, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await profile(session + '!')).status, 401);
  assert.equal(calls.length, before);
});

test('verification stops reading an oversized stream, even without Content-Length', async () => {
  const login = await start();
  let cancelled = false;
  let chunks = 0;
  reply = () => new Response(new ReadableStream({
    pull(controller) {
      if (++chunks > 10) return controller.close();
      controller.enqueue(new Uint8Array(512));
    },
    cancel() { cancelled = true; },
  }));
  assert.equal(location(await finish(login)), site + '/profile?signin=failed');
  assert.equal(cancelled, true);
  assert.ok(chunks <= 4);
});

test('read-only scans never kick off a migration or fetch more than 25 batches per server', async t => {
  const { profileEvents } = await import('../src/lib/pvp-store.ts');
  const marker = 'cdn:pvp:events:{namalsk}:migration';
  store.set(marker, 'pending');
  await assert.rejects(profileEvents(globalThis.fakeKV, 'namalsk'));
  store.clear();
  store.set('cdn:pvp:events:namalsk', [events[0]]);
  assert.deepEqual(await profileEvents(globalThis.fakeKV, 'namalsk'), [events[0]]);
  store.set(marker, 'ready');
  t.mock.method(kv, 'zrange', (key, start, end) => Array.from({ length: 30000 }, (_, i) => 'id:' + i).slice(start, end === -1 ? undefined : end + 1));
  await profileEvents(globalThis.fakeKV, 'namalsk');
  assert.equal(calls.filter(([name]) => name === 'hmget').length, 25);
  assert.ok(calls.every(([name]) => ['get', 'zrange', 'hmget'].includes(name)));
});

test('a change during a cold refresh cannot publish the old names', async t => {
  const { GET } = await import('../src/app/api/pvp/stats/route.ts');
  rows = events;
  const read = kv.hmget;
  t.mock.method(kv, 'hmget', (...args) => {
    hidden.add(me);
    return read(...args);
  });
  const stats = () => GET({ nextUrl: new URL(site + '/api/pvp/stats?period=weekly') });
  const first = await stats();
  assert.doesNotMatch(await first.text(), /Fox/);
  if (first.status !== 200) assert.equal(first.headers.get('cache-control'), 'no-store');
  const next = await stats();
  assert.equal(next.status, 200);
  assert.doesNotMatch(await next.text(), /Fox/);
});

test('a changed signature is checked as sent, failure burns the state, and replay keys expire', async () => {
  const login = await start();
  const params = assertion(login);
  const original = params.get('openid.sig');
  params.set('openid.sig', Buffer.alloc(20, 2).toString('base64'));
  reply = () => new Response(new URLSearchParams(fetches.at(-1)[1].body).get('openid.sig') === original
    ? valid : 'ns:' + ns + '\nis_valid:false\n');
  assert.equal(location(await finish(login, params)), site + '/profile?signin=failed');
  params.set('openid.sig', original);
  assert.equal(location(await finish(login, params)), site + '/profile?signin=failed');
  assert.equal(fetches.length, 1);
  await signedIn();
  for (const [, , , options] of calls.filter(([method]) => method === 'set')) {
    assert.ok(options.nx && options.ex >= 360 && options.ex <= 600);
  }
});

test('many addresses cannot force unlimited Steam checks or cold profile reads', async t => {
  const login = await start();
  const count = kv.eval;
  t.mock.method(kv, 'eval', (script, [key], args) => key.endsWith(':all') ? 999 : count(script, [key], args));
  assert.equal(location(await finish(login)), site + '/profile?signin=failed');
  assert.equal(fetches.length, 0);
  const { newSession } = await import('../src/lib/steam-session.ts');
  const { GET } = await import('../src/app/api/steam/profile/route.ts?cold');
  assert.equal((await GET(request('profile', pair(await newSession(me))))).status, 429);
  assert.ok(!calls.some(([method]) => method === 'zrange'));
});
