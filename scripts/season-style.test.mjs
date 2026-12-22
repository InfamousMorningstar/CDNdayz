import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonStyle } from '../src/lib/season-style.ts';

const empty = {
  seconds: 0, days: 0, sessions: 0, playerKills: 0, aiKills: 0, headshots: 0, distantKills: 0,
  deaths: 0, knockouts: 0, recoveries: 0, nightSeconds: 0, placements: null, builds: null,
};
const time = { seconds: 10800, days: 3, sessions: 3 };
const score = values => seasonStyle({ ...empty, ...values });

test('empty and tiny samples have no style, facts or measured axes', () => {
  const pending = {
    style: null, facts: [],
    axes: { pvp: null, range: null, headshots: null, recovery: null, night: null },
  };
  assert.deepEqual(score({}), pending);
  assert.deepEqual(score({
    seconds: 300, days: 1, sessions: 1, nightSeconds: 300, playerKills: 9, headshots: 9,
    distantKills: 9, knockouts: 4, recoveries: 4, builds: 9, placements: 4,
  }), pending);
});

for (const [style, input, facts] of [
  ['nail-hoarder', { builds: 10, placements: 5 }, { builds: 10, placements: 5 }],
  ['ridge-runner', { playerKills: 4, aiKills: 6, distantKills: 3 }, { distantKills: 3, kills: 10 }],
  ['helmet-tester', { playerKills: 4, aiKills: 6, headshots: 5 }, { headshots: 5, kills: 10 }],
  ['second-wind', { knockouts: 5, recoveries: 4 }, { recoveries: 4, knockouts: 5 }],
  ['night-shift', { ...time, nightSeconds: 6480 }, { nightSeconds: 6480, seconds: 10800, days: 3 }],
  ['player-hunter', { playerKills: 9, aiKills: 3 }, { playerKills: 9, kills: 12 }],
  ['bot-patrol', { playerKills: 3, aiKills: 9 }, { aiKills: 9, kills: 12 }],
  ['mixed-bag', { playerKills: 5, aiKills: 5 }, { playerKills: 5, aiKills: 5 }],
  ['long-haul', { ...time, seconds: 21600 }, { seconds: 21600, sessions: 3 }],
  ['regular', { ...time, days: 5, sessions: 5 }, { days: 5, sessions: 5 }],
]) {
  test(`${style} shows the numbers that earned it at the cutoff`, () => {
    const result = score(input);
    assert.equal(result.style, style);
    assert.deepEqual(result.facts, Object.entries(facts).map(([key, value]) => ({ key, value })));
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  });
}

test('a rounded percentage cannot unlock a style early', () => {
  const result = score({
    ...time, playerKills: 149, aiKills: 51, distantKills: 59, headshots: 99,
    nightSeconds: 6479, knockouts: 200, recoveries: 159,
  });
  assert.deepEqual(result.axes, { pvp: 75, range: 30, headshots: 50, recovery: 80, night: 60 });
  assert.equal(result.style, 'mixed-bag');
  assert.equal(score({ playerKills: 51, aiKills: 149 }).style, 'mixed-bag');
});

test('measured zeroes and perfect scores stay distinct from missing samples', () => {
  assert.deepEqual(score({ ...time, aiKills: 10, knockouts: 5 }).axes,
    { pvp: 0, range: 0, headshots: 0, recovery: 0, night: 0 });
  assert.deepEqual(score({
    ...time, playerKills: 10, headshots: 10, distantKills: 10, knockouts: 5, recoveries: 5,
    nightSeconds: 10800,
  }).axes, { pvp: 100, range: 100, headshots: 100, recovery: 100, night: 100 });
});

test('inconsistent counts leave just the affected percentages unknown', () => {
  const result = score({
    ...time, playerKills: 10, distantKills: 11, headshots: 11, knockouts: 5, recoveries: 6,
    nightSeconds: 10801,
  });
  assert.deepEqual(result.axes, { pvp: 100, range: null, headshots: null, recovery: null, night: null });
  assert.equal(result.style, 'player-hunter');
});

test('one missing or small building count cannot earn a building style', () => {
  for (const input of [{ builds: 10 }, { placements: 5 }, { builds: 9, placements: 5 }, { builds: 10, placements: 4 }]) {
    assert.equal(score(input).style, null);
    assert.equal(score({ ...input, aiKills: 10 }).style, 'bot-patrol');
  }
});

test('time labels need enough recorded hours, days and sessions', () => {
  for (const patch of [{ seconds: 10799 }, { days: 2 }, { sessions: 2 }]) {
    const result = score({ ...time, nightSeconds: 8000, ...patch });
    assert.equal(result.axes.night, null);
    assert.equal(result.style, null);
  }
  assert.equal(score({ ...time, seconds: 21599 }).style, null);
  assert.equal(score({ ...time, days: 4, sessions: 5 }).style, null);
  assert.equal(score({ ...time, days: 5, sessions: 4 }).style, null);
});

test('overlapping styles resolve in a stable order', () => {
  const input = {
    seconds: 36000, nightSeconds: 30000, sessions: 5, days: 5, builds: 10, placements: 5,
    playerKills: 10, distantKills: 5, headshots: 7, knockouts: 5, recoveries: 4,
  };
  for (const [style, remove] of [
    ['nail-hoarder', 'builds'], ['ridge-runner', 'distantKills'], ['helmet-tester', 'headshots'],
    ['second-wind', 'recoveries'], ['night-shift', 'nightSeconds'], ['player-hunter', 'playerKills'],
    ['long-haul', 'seconds'],
  ]) {
    const result = score(input);
    assert.equal(result.style, style);
    assert.deepEqual(score(input), result);
    input[remove] = 0;
  }
});
