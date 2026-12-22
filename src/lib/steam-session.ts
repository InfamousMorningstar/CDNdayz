import { createHmac } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';
import { getKV } from '@/lib/kv';

export const steamSite = process.env.NODE_ENV === 'development'
  ? 'http://localhost:3000' : 'https://www.cdndayz.com';

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

export function steamError(status: number) {
  const headers = new Headers(privateHeaders);
  if (status === 429) headers.set('Retry-After', '60');
  return Response.json({ error: status === 401 ? 'Signed out' : 'Request failed' }, { status, headers });
}

export function onSite(req: Request) {
  const host = req.headers.get('host');
  return req.url.length <= 4096 && new URL(req.url).origin === steamSite &&
    (host === null || host === new URL(steamSite).host);
}

export function ownGet(req: Request) {
  const source = req.headers.get('sec-fetch-site');
  const origin = req.headers.get('origin');
  return req.method === 'GET' && onSite(req) && (origin === null || origin === steamSite) &&
    (!source || source === 'same-origin' || source === 'none') && !req.headers.has('next-router-prefetch') &&
    !req.headers.get('sec-purpose')?.includes('prefetch') && req.headers.get('purpose') !== 'prefetch';
}

export function ownPost(req: Request) {
  const source = req.headers.get('sec-fetch-site');
  return onSite(req) && req.headers.get('origin') === steamSite && (!source || source === 'same-origin');
}

function key(use: string) {
  const secret = process.env.CDN_SESSION_SECRET;
  if (!secret || secret.trim().length < 32) throw new Error('Missing session secret');
  return createHmac('sha256', secret).update('cdn:steam:' + steamSite + ':' + use).digest();
}

export function tag(use: string, value: string) {
  return createHmac('sha256', key(use)).update(value).digest('base64url');
}

export const stateCookie = '__Host-cdn-steam-state';
export const playerCookie = '__Host-cdn-player';
const SESSION_SECONDS = 7 * 86400;

export function setCookie(name: string, value = '', seconds = 0) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}

export function cookie(req: Request, name: string) {
  const prefix = name + '=';
  const entries = req.headers.get('cookie')?.split(';').map(s => s.trim()).filter(s => s.startsWith(prefix));
  return entries?.length === 1 ? entries[0].slice(prefix.length) : '';
}

export async function newSession(dayzId: string) {
  const token = await new EncryptJWT({}).setProtectedHeader({ alg: 'dir', enc: 'A256GCM', typ: 'cdn-player' })
    .setSubject(dayzId).setIssuedAt().setExpirationTime(SESSION_SECONDS + 's').encrypt(key('player'));
  return setCookie(playerCookie, token, SESSION_SECONDS);
}

export async function signedInPlayer(req: Request) {
  const token = cookie(req, playerCookie);
  if (!token || token.length > 512) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 5 || parts.some(s => Buffer.from(s, 'base64url').toString('base64url') !== s)) return null;
    const { payload } = await jwtDecrypt(token, key('player'), {
      keyManagementAlgorithms: ['dir'], contentEncryptionAlgorithms: ['A256GCM'], typ: 'cdn-player',
      requiredClaims: ['sub', 'iat', 'exp'], maxTokenAge: SESSION_SECONDS,
    });
    return typeof payload.sub === 'string' && /^[\w-]{43}=$/.test(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function steamKV() {
  const kv = await getKV();
  if (!kv) throw new Error('Steam needs KV');
  return kv;
}

const COUNT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return n
`;

// Vercel sets this at the edge. Don't put the address in Redis.
export async function allowed(action: string, limit: number, req?: Request) {
  const ip = req?.headers.get('x-vercel-forwarded-for') || req?.headers.get('x-forwarded-for');
  const bucket = req ? tag('limit', ip?.split(',')[0].trim() || 'unknown') : 'all';
  const kv = await steamKV();
  const count = await kv.eval<[], number>(COUNT, [`cdn:steam:${action}:${bucket}`], []);
  return Number.isInteger(count) && count > 0 && count <= limit;
}
