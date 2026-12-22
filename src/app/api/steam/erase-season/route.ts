import { retainedSeasons } from '@/lib/season-calendar';
import { eraseSeason } from '@/lib/season-store';
import { readIngestText } from '@/lib/session';
import { allowed, ownPost, privateHeaders, signedInPlayer, steamError, steamKV } from '@/lib/steam-session';

export async function POST(req: Request) {
  if (!ownPost(req)) return steamError(403);
  const id = await signedInPlayer(req);
  if (!id) return steamError(401);
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return steamError(415);
  }
  if (new URL(req.url).search) return steamError(400);
  const body = await readIngestText(req, 128).catch(() => null);
  if (body === null) return steamError(413);
  // Require an explicit choice. No defaults, duplicate keys or player selectors.
  const all = /^\s*\{\s*"all"\s*:\s*true\s*\}\s*$/.test(body);
  const single = /^\s*\{\s*"season"\s*:\s*"([0-9]{4}-[a-z]+)"\s*\}\s*$/.exec(body);
  const seasons = retainedSeasons(Date.now()).filter(s => all || s.id === single?.[1]);
  if (!seasons.length) return steamError(400);
  try {
    if (!await allowed('erase-season', 6, req)) return steamError(429);
    const kv = await steamKV();
    await Promise.all(seasons.map(s => eraseSeason(kv, s, id)));
    return Response.json({ erased: seasons.map(s => s.id) }, { headers: privateHeaders });
  } catch {
    return steamError(503);
  }
}
