// node --experimental-strip-types scripts/population-backtest.mjs
import { histories, populationHours, hour, forecast } from './population-data.mjs';

const day = 24 * hour;
const august = Date.UTC(2026, 7, 1);
const october = Date.UTC(2026, 9, 1);
const tables = {};
function score(group, step, truth, point, guesses) {
  const table = tables[group] ??= {};
  const r = table[step] ??= { n: 0, covered: 0, width: 0, errors: {} };
  r.n++;
  r.covered += Number(point.low <= truth && truth <= point.high);
  r.width += point.high - point.low;
  for (const [key, prediction] of Object.entries({ ...guesses, model: point.players })) {
    r.errors[key] = (r.errors[key] ?? 0) + Math.abs(prediction - truth);
  }
}

for (const { rows, generatedAt } of histories) {
  const { hours } = populationHours(rows, generatedAt);
  const actual = new Map(hours.map(p => [p.timestamp, p.playerCount]));
  const total = new Float64Array(24), n = new Float64Array(24);
  let raw = 0;
  for (let i = 0; i < hours.length; i++) {
    const { timestamp: t, playerCount: last } = hours[i];
    if (t > october) break;
    while (raw < rows.length && rows[raw].timestamp < t + hour) {
      const p = rows[raw++];
      const h = new Date(p.timestamp).getUTCHours();
      total[h] += p.playerCount * (p.samples ?? 1);
      n[h] += p.samples ?? 1;
    }
    if (t - hours[0].timestamp < 14 * day) continue;
    const trained = hours.slice(Math.max(0, i - 56 * 24), i + 1);
    const { points } = forecast(trained, t, last);
    for (const p of points) {
      const at = p.timestamp;
      const step = (at - t) / hour;
      const truth = actual.get(at), yesterday = actual.get(at - day), week = actual.get(at - 7 * day);
      if (truth == null || yesterday == null || week == null) continue;
      const h = at / hour % 24;
      const naive = { last, yesterday, week, old: Math.round(total[h] / n[h]), mean: total[h] / n[h] };
      score('April to September', step, truth, p, naive);
      score(at < august ? 'April to July' : 'August to September', step, truth, p, naive);
    }
    // Shift the origin by 23 hours to cover different times of day.
    if (t < august || t / hour % 23 || hours[i - 3].timestamp !== t - 3 * hour) continue;
    const earlier = hours.filter(row => row.timestamp < t - 3 * hour - 93 * day);
    cold('Simulated 93-day gap', earlier, hours.slice(i - 3, i + 1), actual);
  }
  const dec = hours.filter(p => p.timestamp > october);
  if (dec.length >= 5) cold('December restart', hours.filter(p => p.timestamp < october), dec.slice(0, 4), actual, generatedAt);
}

function cold(group, before, fresh, actual, end = Infinity) {
  if (!before.length) return;
  const { timestamp: t, playerCount: last } = fresh.at(-1);
  const trained = [...before, ...fresh];
  const { points } = forecast(trained, t, last);
  for (const p of points) {
    const step = (p.timestamp - t) / hour;
    const truth = actual.get(p.timestamp);
    if (truth == null || p.timestamp + hour > end) continue;
    const same = trained.filter(row => (p.timestamp - row.timestamp) % day === 0);
    const mean = same.reduce((sum, row) => sum + row.playerCount, 0) / same.length;
    score(group, step, truth, p, { last, mean });
  }
}

for (const [group, rows] of Object.entries(tables)) {
  const results = Object.entries(rows).map(([step, { n, covered, width, errors }]) => ({
    step, n, ...Object.fromEntries(Object.entries(errors).map(([key, sum]) => [key, +(sum / n).toFixed(3)])),
    cover: (100 * covered / n).toFixed(1) + '%', width: (width / n).toFixed(2),
  }));
  console.log('## ' + group + '\n');
  console.log('| ' + Object.keys(results[0]).join(' | ') + ' |');
  console.log('|' + ' ---: |'.repeat(Object.keys(results[0]).length));
  for (const row of results) console.log('| ' + Object.values(row).join(' | ') + ' |');
  console.log();
}
