import { hiddenKey } from '@/lib/pvp-visibility';
import { readIngestText } from '@/lib/session';
import { allowed, ownPost, privateHeaders, signedInPlayer, steamError, steamKV } from '@/lib/steam-session';

export async function POST(req: Request) {
  if (!ownPost(req)) return steamError(403);
  const id = await signedInPlayer(req);
  if (!id) return steamError(401);
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return steamError(415);
  }

  const body = await readIngestText(req, 128).catch(() => null);
  if (body === null) return steamError(413);
  // One boolean. Don't let duplicate keys slip through JSON.parse.
  const match = /^\s*\{\s*"hidden"\s*:\s*(true|false)\s*\}\s*$/.exec(body);
  if (!match) return steamError(400);
  const hidden = match[1] === 'true';
  try {
    if (!await allowed('visibility', 6, req)) return steamError(429);
    const kv = await steamKV();
    const changed = hidden ? await kv.sadd(hiddenKey, id) : await kv.srem(hiddenKey, id);
    if (changed !== 0 && changed !== 1) return steamError(503);
    return Response.json({ hidden }, { headers: privateHeaders });
  } catch {
    return steamError(503);
  }
}
