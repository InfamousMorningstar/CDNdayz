import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import { randomBytes } from 'node:crypto';

// Model only the atomic Redis operations. The local integration suite exercises
// the scripts against Redis itself when a throwaway adapter is available.
const docs = new Map();
const scores = new Map();
const calls = [];
let limited, down, beforeWrite;
const kv = {
  hget(key, field) {
    calls.push(key);
    return structuredClone(docs.get(key)?.[field] ?? null);
  },
  hexists(key, field) { return Number(!!docs.get(key)?.[field]); },
  async eval(script, keys, args) {
    if (down) throw new Error('private storage error');
    if (script.includes('INCR')) return limited ? 100 : 1;
    const [key, ...indexes] = keys;
    calls.push(key);
    if (script.includes('ZCOUNT')) {
      return keys.flatMap(index => {
        const set = scores.get(index);
        const values = [...set.values()];
        const mine = set.get(args[0]);
        return [values.length, values.filter(n => n < mine).length, values.filter(n => n === mine).length];
      });
    }
    const [member, expiry, version, marker, raw, seconds, kills, after, through] = args;
    if (script.includes('ZREM')) {
      docs.set(key, { version: -1, expiry });
      for (const index of indexes) scores.get(index)?.delete(member);
      return 1;
    }
    if (beforeWrite) {
      const hook = beforeWrite;
      beforeWrite = null;
      await hook();
    }
    const doc = docs.get(key) ?? { version: 0, markers: new Map() };
    if (doc.version === -1 || (doc.markers.get(marker) ?? 0) > after) return 0;

    if (doc.version !== version) return -1;
    doc.markers.set(marker, through);
    docs.set(key, { ...doc, version: version + 1, data: JSON.parse(raw), expiry });
    if (seconds >= 0) indexes.forEach((index, i) => {
      if (!scores.has(index)) scores.set(index, new Map());
      scores.get(index).set(member, [seconds, kills][i]);
    });
    return 1;
  },
};
globalThis.seasonKV = kv;
registerHooks({
  resolve(name, context, next) {
    if (name === '@vercel/kv') return next('data:text/javascript,export const kv=globalThis.seasonKV', context);
    if (name.startsWith('@/')) return next(new URL('../src/' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  },
});
Object.assign(process.env, {
  NODE_ENV: 'production', CDN_SESSION_SECRET: randomBytes(48).toString('hex'),
  KV_REST_API_URL: 'https://kv.invalid', KV_REST_API_TOKEN: 'test', PVP_INGEST_KEY: 'legacy',
  PVP_INGEST_KEY_DAYZ_BOX: 'box', PVP_INGEST_KEY_FIVEM_BOX: 'second',
  POPULATION_INGEST_KEY_DAYZ_BOX: 'population', POPULATION_INGEST_KEY_FIVEM_BOX: '',
});
globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
const { newSession, steamSite: site } = await import('../src/lib/steam-session.ts');
const { seasonAt } = await import('../src/lib/season-calendar.ts');
const { POST: ingest } = await import('../src/app/api/season/ingest/route.ts');
const { GET } = await import('../src/app/api/steam/season/route.ts');
const { POST: erase } = await import('../src/app/api/steam/erase-season/route.ts');

const me = 'A'.repeat(43) + '=', someone = 'B'.repeat(43) + '=';
const cookie = (await newSession(me)).split(';')[0];
const ts = Math.floor(Date.now() / 900000) * 900000 - 900000;
const season = seasonAt(ts);
const row = { playerId: me, ts, source: ts, bucket: ts, last: ts, counts: { sessions: 1 }, first: { connect: ts } };
const json = { 'content-type': 'application/json' };
const post = (events = [row], key = 'box', serverId = 'namalsk', headers = {}) => ingest(
  new Request(site + '/api/season/ingest', { method: 'POST', headers: { ...json, 'x-ingest-key': key, ...headers },
    body: JSON.stringify({ serverId, events }) }));
const get = (query = '?season=' + season.id, headers = {}) => GET(
  new Request(site + '/api/steam/season' + query, { headers: { cookie, ...headers } }));
const remove = (body = JSON.stringify({ season: season.id }), headers = {}) => erase(
  new Request(site + '/api/steam/erase-season', { method: 'POST', headers: { ...json, cookie, origin: site, ...headers }, body }));

beforeEach(() => {
  docs.clear();
  scores.clear();
  calls.length = 0;
  limited = down = false;
  beforeWrite = null;
});

test('season feed requires the right scoped PvP key, JSON and a wholly valid bounded batch', async () => {
  for (const key of ['', 'legacy', 'population', 'bad']) assert.equal((await post([row], key)).status, 401);
  assert.equal((await post([row], 'second')).status, 403);
  assert.equal((await post([row], 'box', 'fake')).status, 400);
  assert.equal((await post([row], 'box', 'namalsk', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post([row, { ...row, pos: 'here' }])).status, 400);
  assert.equal((await post([{ ...row, chat: 'x'.repeat(262144) }])).status, 413);
  assert.equal(docs.size, 0);
  assert.equal((await post([row], 'second', 'deerisle')).status, 200);
});

test('owner only, strict queries and body, no-store even on errors, rate limits and outages', async () => {
  for (const [response, status] of [
    [await get('', { cookie: '' }), 401], [await remove('{}', { cookie: '' }), 401],
    [await get('', { origin: 'https://invalid.test' }), 403], [await remove('{}', { origin: '' }), 403],
    [await get('?playerId=' + someone), 400], [await get('?season=bad'), 400],
    [await get('?season=' + season.id + '&season=' + season.id), 400],
    [await remove('{"all":true,"all":true}'), 400], [await remove('{"playerId":"someone"}'), 400],
    [await remove('{}', { 'content-type': 'text/plain' }), 415], [await remove(' '.repeat(129)), 413],
  ]) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal((await (await get('')).json()).season, seasonAt(Date.now()).id);
  limited = true;
  assert.equal((await get()).status, 429);
  assert.equal((await remove()).status, 429);
  down = true;
  for (const response of [await get(), await remove(), await post()]) {
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /private storage error/);
  }
});

test('simultaneous retries, changed payloads, late arrivals and other servers cannot overwrite totals', async () => {
  const second = { ...row, source: row.source - 1000 };
  const responses = await Promise.all([post([row, row]), post([row]), post([second]), post([row], 'second', 'deerisle')]);
  const counts = await Promise.all(responses.map(r => r.json()));
  assert.equal(counts.reduce((s, r) => s + r.accepted, 0), 3);
  assert.equal((await (await post([{ ...row, counts: { sessions: 21 } }])).json()).accepted, 0);
  await post([{ ...row, playerId: someone, counts: { sessions: 42 } }]);
  const response = await get();
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const data = await response.json();
  assert.equal(data.totals.sessions, 3);
  assert.deepEqual(data.seasons, [season.id]);
  assert.equal(data.percentiles, null);
  assert.doesNotMatch(JSON.stringify([calls, [...docs], data]), /AAAAAAA|BBBBBBB|playerId|cdn:steam:|cdn:pvp:/i);
  assert.ok([...docs.values()].every(d => d.expiry === season.expires / 1000));
});

test('deleting a season wins against in-flight writes and replay, including when no data had arrived', async () => {
  beforeWrite = async () => { assert.equal((await remove()).status, 200); };
  assert.equal((await (await post()).json()).accepted, 0);
  assert.equal((await (await post()).json()).accepted, 0);
  const previous = seasonAt(season.start - 1);
  const past = { ...row, ts: previous.start, bucket: previous.start, source: previous.start,
    last: previous.start, first: { connect: previous.start } };
  assert.equal((await (await post([past])).json()).accepted, 1);
  assert.deepEqual((await (await get()).json()).seasons, [previous.id]);
  assert.equal((await remove('{"all":true}')).status, 200);
  assert.equal((await (await post([past])).json()).accepted, 0);
  assert.deepEqual((await (await get()).json()).seasons, []);
  assert.ok([...docs.values()].every(d => d.version === -1 && !d.data && !d.markers));
});

test('a late continuation adds only its own part, cold replay cannot count either part twice', async () => {
  const start = { ...row, after: 0, through: 1 };
  const tail = { playerId: me, source: ts, bucket: ts, ts, last: ts + 5000,
    after: 1, through: 3, hours: { [new Date(ts).getUTCHours()]: 5 }, counts: { finished: 1 } };
  const full = { ...tail, after: 0, counts: { sessions: 1, finished: 1 } };
  for (const [event, count] of [[start, 1], [tail, 1], [tail, 0], [full, 0]]) {
    assert.equal((await (await post([event])).json()).accepted, count);
  }
  const { totals } = await (await get()).json();
  assert.equal(totals.seconds, 5);
  assert.equal(totals.sessions, 1);
});

test('only eligible players contribute to percentiles and erasure removes both scores', async () => {
  const completed = seasonAt(season.start - 1);
  const query = '?season=' + completed.id;
  const events = [];
  for (let i = 0; i < 50; i++) {
    const id = i ? String(i).padStart(43, 'X') + '=' : me;
    for (let day = 0; day < 3; day++) {
      const start = completed.start + day * 86400000;
      events.push({ playerId: id, ts: start, last: start + 3600000, source: start,
        bucket: start + 3600000, counts: { sessions: 1 }, hours: { 0: 3600 } });
    }
  }
  for (let i = 0; i < 147; i += 21) assert.equal((await post(events.slice(i, i + 21))).status, 200);
  assert.equal((await (await get(query)).json()).percentiles, null);
  await post(events.slice(-3));
  assert.deepEqual((await (await get(query)).json()).percentiles, { seconds: 50, kills: 50 });
  await remove(JSON.stringify({ season: completed.id }));
  assert.deepEqual([...scores.values()].map(s => s.size), [49, 49]);
  assert.equal((await (await get(query)).json()).empty, true);
});
