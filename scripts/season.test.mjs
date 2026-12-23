import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('@/')) return next(new URL('../src/' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  },
});

const { seasonAt, retainedSeasons } = await import('../src/lib/season-calendar.ts');
const { parseSeasonBatch } = await import('../src/lib/season-input.ts');
const { mergeSummary, seasonView, percentile } = await import('../src/lib/season-engine.ts');
const now = Date.UTC(2027, 0, 21);
const ts = Date.UTC(2026, 11, 2);
const playerId = 'A'.repeat(43) + '=';
const row = { playerId, source: ts, bucket: ts, ts, last: ts + 60000,
  counts: { sessions: 1, playerKills: 1, headshots: 1, deaths: 1, placements: 1, builds: 1 },
  hours: { 0: 60 }, first: { connect: ts, kill: ts + 2000, death: ts + 5000 },
  causes: { infected: 1 }, assists: { animal: 1 }, examples: { infected: {
    cause: 'infected', at: ts + 5000, evidence: 'fatalHit', assist: 'animal', assistAnimal: 'Wolf',
    zone: 'Torso', ammo: 'MeleeSoldierInfected' } },
  shot: { at: ts + 2000, target: 'player', weapon: 'AK', distance: 10, headshot: true },
  weapons: { AK: { kills: 1, longest: 10 } }, taken: { Torso: 1.7 }, dealt: { Head: 24.2 },
  placed: { 'Workbench Kit': 1 }, built: { Base: 1 } };
const batch = (event = row) => ({ serverId: 'namalsk', events: [event] });
const parse = (input) => parseSeasonBatch(JSON.stringify(input), now);

test('seasons run from wipe to wipe, including leap day and the exact expiry boundary', () => {
  for (const [day, key] of [['2024-02-29', '2024-winter'], ['2024-03-31', '2024-winter'],
    ['2024-04-01', '2024-spring'], ['2024-07-01', '2024-summer'], ['2024-09-30', '2024-summer'],
    ['2024-10-01', '2024-autumn'], ['2024-12-31', '2024-autumn'], ['2025-01-01', '2025-winter']]) {
    assert.equal(seasonAt(Date.parse(day)).id, key);
  }
  const winter = seasonAt(now);
  assert.deepEqual(winter, { id: '2027-winter', start: Date.UTC(2027, 0), end: Date.UTC(2027, 3),
    expires: Date.UTC(2028, 4) });
  assert.equal(retainedSeasons(winter.expires - 1).at(-1).id, winter.id);
  assert.ok(!retainedSeasons(winter.expires).some(s => s.id === winter.id));
});

test('strict input rejects extra text, identifiers, nested unknowns, duplicates, invalid totals and times', () => {
  assert.deepEqual(parse(batch()), batch());
  for (const patch of [
    { name: 'Private' }, { playerId: '1'.repeat(17) }, { chat: 'hi' }, { position: [0, 1] },
    { source: ts + 1000 }, { bucket: ts + 1 }, { last: ts + 86400000 }, { ts: ts - 1 },
    { after: 1 }, { through: 1 }, { after: 0, through: 0 }, { after: -1, through: 3 },
    { after: 8, through: 7 }, { after: 0, through: 1000001 },
    { hours: { 24: 1 } }, { hours: { 0: 3601 } }, { counts: { deaths: -1 } },
    { first: { kill: ts - 1000 } }, { taken: { Torso: 0.001 } }, { taken: { unknown: 1 } },
    { dealt: { Head: '1' } }, { causes: {} }, { causes: { animal: 2 } }, { assists: { wolf: 1 } },
    { weapons: { Private: { kills: 1 } } }, { weapons: { AK: { kills: 2 } } },
    { shot: { ...row.shot, distance: 10001 } }, { shot: { ...row.shot, killer: 'Private' } },
    { firstKill: { ...row.shot, playerId } }, { firstKill: { ...row.shot, weapon: 'Secret' } },
    { longestRecovery: { at: ts + 3000, seconds: 2, name: 'Secret' } },
    { placed: { Private: 1 } }, { ammoTaken: { constructor: 1 } }, { factions: { Secret: 1 } },
    { examples: { infected: { ...row.examples.infected, assistAnimal: 'Secret' } } },
    { examples: { infected: { ...row.examples.infected, pos: '123' } } },
    { longestLife: { at: ts, seconds: 90000 } }, { best: { at: ts, seconds: 1, kills: 1, deaths: 0, name: 'A' } },
  ]) assert.equal(parse(batch({ ...row, ...patch })), null, JSON.stringify(patch));
  for (const bad of [undefined, {}, null, [], { ...batch(), name: 'x' }, batch(null),
    { ...batch(), events: Array(33).fill(row) }, { ...batch(), events: [] }, batch({ playerId, source: ts, ts, bucket: ts, last: ts })]) {
    assert.equal(parse(bad), null);
  }
  const json = JSON.stringify(batch());
  assert.equal(parseSeasonBatch(json.replace('"Torso":', '"Torso":"Private","Torso":'), now), null);
  assert.equal(parseSeasonBatch(json, ts - 3600000), null);
  assert.equal(parseSeasonBatch(json, Date.UTC(2028, 3)), null);
  assert.equal(parseSeasonBatch('{', now), null);
});

test('every death the parser can send gets in', () => {
  const at = ts + 5000;
  for (const [cause, evidence] of [['infected', 'explicit'], ['animal', 'explicit'], ['fall', 'explicit'], ['barbedWire', 'explicit'], ['drowning', 'stats']]) {
    const death = { ...row, assists: undefined, animals: cause === 'animal' ? { Wolf: 1 } : undefined, causes: { [cause]: 1 }, examples: { [cause]: { at, cause, evidence, ...(cause === 'animal' && { animal: 'Wolf' }) } } };
    assert.ok(parse({ serverId: 'namalsk', events: [death] }), cause);
  }
  const wrong = { ...row, assists: undefined, causes: { drowning: 1 }, examples: { drowning: { at, cause: 'drowning', evidence: 'explicit' } } };
  assert.equal(parse({ serverId: 'namalsk', events: [wrong] }), null);
});

test('the previous day may receive time but cannot receive combat from a later window', () => {
  const credit = { playerId, ts, last: ts + 1000, source: ts, bucket: ts + 86400000, hours: { 0: 2 } };
  assert.deepEqual(parse(batch(credit)), batch(credit));
  assert.equal(parse(batch({ ...credit, counts: { deaths: 1 } })), null);
});

const season = seasonAt(now);
const view = (data, previous = null) => seasonView(season, now, data ? [season.id] : [], data, previous, null);
test('order independent records, streaks, worst day, favourite and time on each server', () => {
  const make = (day, seconds, distance, kills) => {
    const start = ts + day * 86400000;
    const last = start + seconds * 1000;
    const run = { at: last, seconds, kills, deaths: 1 };
    return { playerId, source: ts, bucket: start, ts: start, last, counts: { sessions: 1, finished: 1,
      aiKills: kills, deaths: 1 }, first: { kill: last }, factions: { West: kills },
      causes: { unknown: 1 }, examples: { unknown: { at: last, cause: 'unknown', evidence: 'unknown' } },
      weapons: { M24: { kills, longest: distance } }, hours: { 0: seconds }, longestSession: run, best: run,
      longestLife: { at: last, seconds }, shortestLife: { at: last, seconds },
      shot: { at: last, distance, weapon: 'M24', headshot: false, target: 'ai', faction: 'West' } };
  };
  const rows = [row, make(0, 100, 20, 2), make(1, 300, 15, 1), make(3, 40, 25, 3)];
  const total = list => list.reduce((data, r) => mergeSummary(data, r === row ? 'namalsk' : 'sakhal', r), null);
  const result = view(total(rows), total([row]));
  assert.deepEqual(view(total([...rows].reverse()), total([row])), result);
  assert.equal(result.totals.seconds, 500);
  assert.equal(result.totals.days, 3);
  assert.equal(result.totals.headshotRate, 14.3);
  assert.equal(result.streak.longest, 2);
  assert.equal(result.streak.current, 0);
  assert.deepEqual(result.worstDay, { day: '2026-12-02', deaths: 2 });
  assert.equal(result.longestLife.seconds, 300);
  assert.equal(result.shortestLife.seconds, 40);
  assert.equal(result.best.kills, 3);
  assert.equal(result.longestSession.seconds, 300);
  assert.equal(result.mostPlayed.serverId, 'sakhal');
  assert.deepEqual(result.favouriteWeapon, { weapon: 'M24', kills: 6, longest: 25 });
  assert.equal(result.longestShot.distance, 25);
  assert.equal(result.factions.West, 6);
  assert.equal(result.first.kill, ts + 2000);
  assert.equal(result.change.kills, 6);
  assert.equal(result.change.season, '2026-autumn');
  assert.ok(result.moments.some(m => m.type === 'assistedDeath'));
  assert.ok(result.moments.length <= 8 && result.moments.every((m, i, a) => !i || a[i-1].at <= m.at));
  assert.doesNotMatch(JSON.stringify(result), /AAAA|playerId|source|bucket/);
});

test('empty, incomplete and finished seasons stay honest', () => {
  const data = mergeSummary(null, 'sakhal', { playerId, ts, last: ts, counts: { sessions: 1 }, first: { connect: ts } });
  for (const result of [view(null), view(data)]) {
    assert.equal(result.totals.placements, null);
    assert.equal(result.totals.builds, null);
    assert.equal(result.totals.seconds, null);
    assert.equal(result.totals.headshotRate, null);
    assert.equal(result.hoursUtc, null);
    assert.equal(result.worstDay, null);
    assert.equal(result.mostPlayed, null);
    assert.equal(result.change, null);
    assert.equal(result.inProgress, true);
  }
  assert.deepEqual(view(null).moments, []);
  assert.equal(view(data).empty, false);
  assert.equal(seasonView(season, season.end, [], null, null, null).inProgress, false);
});

test('percentiles compare peers, suppress small groups and use the middle of a tie', () => {
  assert.equal(percentile(49, 40, 2), null);
  assert.equal(percentile(50, 0, 50), 50);
  assert.equal(percentile(50, 0, 1), 5);
  assert.equal(percentile(50, 49, 1), 95);
  assert.equal(percentile(101, 69, 3), 70);
});

test('a matched recovery and the first kill carry story facts', () => {
  const input = batch({ ...row, counts: { ...row.counts, recoveries: 1 },
    longestRecovery: { at: ts + 30000, seconds: 23 }, firstKill: row.shot });
  assert.deepEqual(parse(input), input);
  const result = view(mergeSummary(null, 'namalsk', input.events[0]));
  assert.equal(result.firstKill.weapon, 'AK');
  assert.equal(result.longestRecovery.seconds, 23);
  assert.ok(result.moments.some(m => m.type === 'longestRecovery' && m.facts.seconds === 23));
});

test('fixtures are private and show three distinct states', () => {
  for (const status of ['busy', 'new', 'empty']) {
    const text = readFileSync(new URL('./fixtures/season-' + status + '.json', import.meta.url), 'utf8');
    assert.doesNotMatch(text, /[\w-]{43}=|\d{17}|playerId|steam|chat|pos=|name"/i);
    const view = JSON.parse(text);
    assert.equal(view.empty, status === 'empty');
    assert.equal(view.style.style === null, status !== 'busy');
    assert.equal(view.percentiles === null, status !== 'busy');
  }
});
