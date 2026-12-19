import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export function matchesSecret(provided: unknown, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return typeof provided === 'string' && timingSafeEqual(digest(provided), digest(expected));
}

const fallbackSalt = randomBytes(32);

/** Short stable code for telling players apart in public, without exposing their game ID. */
export function publicPlayerId(gameId: string) {
  return createHmac('sha256', process.env.CDN_SESSION_SECRET || fallbackSalt)
    .update('player:' + gameId).digest('hex').slice(0, 12);
}

// Bound the actual request stream even when Content-Length is missing or incorrect.
export async function readIngestText(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, bytes).toString('utf8');
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

function key() {
  const value = process.env.CDN_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('Missing CDN session configuration');
  return new TextEncoder().encode(value);
}

export function issueAdminSession() {
  return new SignJWT({}).setProtectedHeader({ alg: 'HS256' })
    .setIssuer('cdn-dayz').setAudience('admin').setSubject('admin')
    .setIssuedAt().setExpirationTime('1h').sign(key());
}

// HttpOnly keeps the session away from page scripts. The __Host- prefix makes
// browsers insist on HTTPS and this exact host; plain http dev cannot use it.
const secure = () => process.env.NODE_ENV === 'production';
const cookieName = () => secure() ? '__Host-cdn-admin' : 'cdn-admin';

/** Set-Cookie value for a session, or with no token, for signing out. */
export function adminCookie(token = '') {
  return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 3600 : 0}${secure() ? '; Secure' : ''}`;
}

/** Browsers attach cookies on their own, so changes must come from our own pages. */
export function isSameOrigin(req: Request) {
  try {
    return new URL(req.headers.get('origin') ?? '').host === req.headers.get('host');
  } catch {
    return false;
  }
}

export async function verifyAdminSession(req: Request) {
  if (req.method !== 'GET' && !isSameOrigin(req)) return false;
  const prefix = cookieName() + '=';
  const token = req.headers.get('cookie')?.split('; ').find(part => part.startsWith(prefix))?.slice(prefix.length);
  if (!token) return false;
  try {
    await jwtVerify(token, key(), {
      issuer: 'cdn-dayz', audience: 'admin', subject: 'admin', algorithms: ['HS256'], requiredClaims: ['sub', 'exp'],
    });
    return true;
  } catch {
    return false;
  }
}
