import { retainedSeasons } from '@/lib/season-calendar';
import { readSeason } from '@/lib/season-store';
import { allowed, ownGet, privateHeaders, signedInPlayer, steamError, steamKV } from '@/lib/steam-session';

export async function GET(req: Request) {
  if (!ownGet(req)) return steamError(403);
  const id = await signedInPlayer(req);
  if (!id) return steamError(401);
  const query = new URL(req.url).searchParams;
  if (query.size > 1 || (query.size && !query.has('season'))) return steamError(400);
  const now = Date.now();
  const seasons = retainedSeasons(now);
  const season = query.size ? seasons.find(s => s.id === query.get('season')) : seasons[0];
  if (!season) return steamError(400);
  try {
    if (!await allowed('season', 20, req)) return steamError(429);
    const data = await readSeason(await steamKV(), id, seasons, season, now);
    return Response.json(data, { headers: privateHeaders });
  } catch {
    return steamError(503);
  }
}
