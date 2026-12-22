import { finishLogin } from '@/lib/steam-openid';
import { newSession, onSite, privateHeaders, setCookie, stateCookie, steamSite } from '@/lib/steam-session';

export async function GET(req: Request) {
  const headers = new Headers(privateHeaders);
  headers.set('Set-Cookie', setCookie(stateCookie));
  let path = '/profile?signin=failed';
  try {
    const result = req.method === 'GET' && onSite(req) && await finishLogin(req);
    if (result === 'cancelled') {
      path = '/profile?signin=cancelled';
    } else if (result) {
      headers.append('Set-Cookie', await newSession(result));
      path = '/profile';
    }
  } catch {
    // Don't log the callback. It has their Steam ID in it.
  }
  headers.set('Location', steamSite + path);
  return new Response(null, { status: 303, headers });
}
