// node --experimental-strip-types scripts/season-fixtures.mjs [--check]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('@/')) return next(new URL('../src/' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  },
});
const { seasonAt } = await import('../src/lib/season-calendar.ts');
const { parseSeasonBatch } = await import('../src/lib/season-input.ts');
const { mergeSummary, seasonView, percentile } = await import('../src/lib/season-engine.ts');
const script = fileURLToPath(new URL('./season-samples.py', import.meta.url));
const batches = JSON.parse(execFileSync('python', ['-B', script], { encoding: 'utf8' }));
const now = Date.UTC(2026, 10, 16, 12);
const season = seasonAt(now);

function project(input, id) {
  let totals = null;
  for (const batch of input) {
    const parsed = parseSeasonBatch(JSON.stringify(batch), now);
    assert.ok(parsed, 'Parser output rejected for ' + batch.events[0].ts);
    for (const row of parsed.events) {
      assert.equal(seasonAt(row.ts).id, id);
      totals = mergeSummary(totals, batch.serverId, row);
    }
  }
  return totals;
}
for (const sample of ['busy', 'new', 'empty']) {
  const totals = project(batches[sample] ?? [], season.id);
  const previous = sample === 'busy' ? project(batches.previous, '2026-summer') : null;
  const scores = previous ? { seconds: percentile(201, 153, 1), kills: percentile(201, 176, 3) } : null;
  const list = previous ? [season.id, '2026-summer'] : totals ? [season.id] : [];
  const data = seasonView(season, now, list, totals, previous, scores);
  const file = new URL('./fixtures/season-' + sample + '.json', import.meta.url);
  const json = JSON.stringify(data, null, 2) + '\n';
  if (process.argv.includes('--check')) assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), data);
  else writeFileSync(file, json);
  console.log(sample, Buffer.byteLength(JSON.stringify(totals)), 'bytes of counters', data.totals);
}
