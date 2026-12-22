import { ingestMachineFor } from '@/lib/servers';
import { matchesSecret } from '@/lib/session';

function ingestKeys() {
  return [
    { feed: 'pvp', scope: 'legacy', key: process.env.PVP_INGEST_KEY?.trim() },
    { feed: 'pvp', scope: 'dayz-box', key: process.env.PVP_INGEST_KEY_DAYZ_BOX?.trim() },
    { feed: 'pvp', scope: 'fivem-box', key: process.env.PVP_INGEST_KEY_FIVEM_BOX?.trim() },
    { feed: 'population', scope: 'dayz-box', key: process.env.POPULATION_INGEST_KEY_DAYZ_BOX?.trim() },
    { feed: 'population', scope: 'fivem-box', key: process.env.POPULATION_INGEST_KEY_FIVEM_BOX?.trim() },
  ] as const;
}

export function hasPopulationIngestKey() {
  return ingestKeys().some(entry => entry.feed === 'population' && entry.key);
}

export function authenticateIngest(feed: 'pvp' | 'population' | 'season', request: Request) {
  const provided = request.headers.get('x-ingest-key') ?? '';
  const keys = ingestKeys().filter(entry => entry.key);
  const forFeed = (entry: typeof keys[number]) => feed === 'season'
    ? entry.feed === 'pvp' && entry.scope !== 'legacy'
    : entry.feed === feed;
  let scope: typeof keys[number]['scope'] | undefined;
  // Check every key even after a match, so the timing doesn't give anything away.
  for (const entry of keys) {
    if (matchesSecret(provided, entry.key!) && forFeed(entry)) scope = entry.scope;
  }
  if (new Set(keys.map(entry => entry.key)).size !== keys.length || !keys.some(forFeed)) {
    return { status: 503, error: 'Ingest unavailable' } as const;
  }
  if (!scope) return { status: 401, error: 'Unauthorized' } as const;
  return {
    status: 200,
    allows: (serverId: string) => scope === 'legacy' || ingestMachineFor(serverId) === scope,
  } as const;
}
