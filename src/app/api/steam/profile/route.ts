import { profileSnapshot } from '@/lib/pvp-profile';
import { profileEvents, pvpServerIds } from '@/lib/pvp-store';
import { hiddenPlayers } from '@/lib/pvp-visibility';
import { allowed, ownGet, privateHeaders, signedInPlayer, steamError, steamKV } from '@/lib/steam-session';

async function load() {
  if (!await allowed('scans', 12)) return null;
  const kv = await steamKV();
  const batches = await Promise.all(pvpServerIds.map(id => profileEvents(kv, id)));
  return profileSnapshot(batches.flat(), Date.now());
}

// Share the read, never the answer. Names get checked on every request.
const CACHE_MS = 30_000;
let recent: { until: number; data: ReturnType<typeof load> } | undefined;

function snapshot() {
  if (!recent || recent.until <= Date.now()) {
    const data = load();
    recent = { until: Date.now() + CACHE_MS, data };
    const clear = () => { if (recent?.data === data) recent = undefined; };
    data.catch(clear);
    setTimeout(clear, CACHE_MS).unref();
  }
  return recent.data;
}

export async function GET(req: Request) {
  if (!ownGet(req)) return steamError(403);
  const id = await signedInPlayer(req);
  if (!id) return steamError(401);
  try {
    if (!await allowed('profile', 20, req)) return steamError(429);
    const view = await snapshot();
    if (!view) return steamError(429);
    return Response.json(view(id, await hiddenPlayers()), { headers: privateHeaders });
  } catch {
    return steamError(503);
  }
}
