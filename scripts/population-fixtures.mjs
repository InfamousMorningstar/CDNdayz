// node --experimental-strip-types scripts/population-fixtures.mjs today|full|empty
import { mkdirSync, writeFileSync } from 'node:fs';
import { histories, computeAnalytics, preparePopulation, summarizePopulation, hour } from './population-data.mjs';
import { TIME_RANGE_OPTIONS } from '../src/types/intelligence.ts';

const mode = process.argv[2] ?? 'today';
if (!['today', 'full', 'empty'].includes(mode)) throw new Error('Expected today, full or empty');
const directory = new URL('../film/fixtures/', import.meta.url);
mkdirSync(directory, { recursive: true });
const now = Date.now();
const cutoff = mode === 'full' ? Date.UTC(2026, 8, 17, 19, 18) : histories[0].generatedAt;
const data = histories.map(({ rows, activity }) => {
  // Replay the export as if its last check just ran.
  const replay = mode === 'empty' ? [] : rows.filter(r => r.timestamp <= cutoff)
    .map(r => ({ ...r, timestamp: r.timestamp + (r.hourly ? Math.round((now - cutoff) / hour) * hour : now - cutoff) }));
  const result = preparePopulation(replay, now);
  if (mode === 'today') result.activity = { ...activity, latest: result.activity.latest };
  return result;
});
for (const { value: range } of TIME_RANGE_OPTIONS) {
  const compareRows = data.map((item, i) => {
    const { avgPlayers, peakPlayers } = summarizePopulation(item, range, now);
    return { serverId: histories[i].id, serverName: histories[i].name, avgPlayers, peakPlayers,
      latest: item.activity.latest, basis: item.outlook.basis, forecast: item.outlook.points };
  });
  for (const [i, { id: serverId }] of histories.entries()) {
    const report = { serverId, range, generatedAt: now, compareRows, activity: data[i].activity,
      analytics: computeAnalytics(serverId, data[i], range, now) };
    writeFileSync(new URL(serverId + '.' + range + '.json', directory), JSON.stringify(report));
  }
}
