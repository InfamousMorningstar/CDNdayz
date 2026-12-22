import { beginLogin } from '@/lib/steam-openid';
import { allowed, ownGet, privateHeaders, steamError } from '@/lib/steam-session';

export async function GET(req: Request) {
  if (!ownGet(req)) return steamError(403);
  try {
    if (!await allowed('login', 10, req)) return steamError(429);
    const { location, cookie } = beginLogin();
    return new Response(null, { status: 303, headers: { ...privateHeaders, location, 'Set-Cookie': cookie } });
  } catch {
    return steamError(503);
  }
}
