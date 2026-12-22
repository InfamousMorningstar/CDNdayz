import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { servers } from '../src/lib/servers.ts';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    return next(specifier, context);
  },
});
export const { preparePopulation, populationHours, computeAnalytics, summarizePopulation } =
  await import('../src/lib/population-analytics.ts');
export const { forecast } = await import('../src/lib/population-forecast.ts');
export const hour = 3600000;
export const histories = servers.map(({ id, name }) => {
  const { generatedAt, analytics, activity } = JSON.parse(readFileSync(new URL('../film/history/' + id + '.json', import.meta.url)));
  // The export only kept the source for the last reading.
  const rows = analytics.snapshots.map(p => ({
    serverId: id, serverName: name, status: 'online', maxPlayers: activity.latest?.capacity ?? 0,
    source: p.timestamp === activity.latest?.ts ? activity.latest.source : 'query', hourly: p.samples != null, ...p,
  }));
  return { id, name, generatedAt, rows, activity };
});
