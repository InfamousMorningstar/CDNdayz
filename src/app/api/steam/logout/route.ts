import { ownPost, playerCookie, privateHeaders, setCookie, stateCookie, steamError } from '@/lib/steam-session';

export async function POST(req: Request) {
  if (!ownPost(req)) return steamError(403);
  const headers = new Headers(privateHeaders);
  headers.append('Set-Cookie', setCookie(playerCookie));
  headers.append('Set-Cookie', setCookie(stateCookie));
  return new Response(null, { status: 204, headers });
}
