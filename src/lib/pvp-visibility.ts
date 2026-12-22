import { createHash } from 'node:crypto';
import { getKV } from '@/lib/kv';

export const hiddenKey = 'cdn:pvp:hidden';

export async function hiddenPlayers() {
  const kv = await getKV();
  const ids = kv ? await kv.smembers<string[]>(hiddenKey) : [];
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('Bad hidden list');
  return new Set(ids);
}

// Old saves and late refreshes only work for the same set of players.
export function leaderboardScope(period: string, hidden: Set<string>) {
  if (!hidden.size) return period;
  const hash = createHash('sha256').update(JSON.stringify([...hidden].sort())).digest('hex');
  return period + ':' + hash;
}
