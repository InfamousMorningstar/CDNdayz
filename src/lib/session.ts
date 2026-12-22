import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export function matchesSecret(provided: unknown, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return typeof provided === 'string' && timingSafeEqual(digest(provided), digest(expected));
}

const fallbackSalt = randomBytes(32);

/** Short code to tell players apart without showing their game ID. */
export function publicPlayerId(gameId: string) {
  return createHmac('sha256', process.env.CDN_SESSION_SECRET || fallbackSalt)
    .update('player:' + gameId).digest('hex').slice(0, 12);
}

// Count what really comes in. Content-Length can be missing or wrong.
export async function readIngestText(request: Request | Response, maxBytes: number): Promise<string | null> {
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

// HttpOnly so scripts on the page can't read it. __Host- makes the browser insist on
// HTTPS and this exact site, which is why local http uses another name.
const secure = () => process.env.NODE_ENV === 'production';
const cookieName = () => secure() ? '__Host-cdn-admin' : 'cdn-admin';

/** The cookie to set. No token means sign out. */
export function adminCookie(token = '') {
  return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 3600 : 0}${secure() ? '; Secure' : ''}`;
}

/** Browsers send cookies by themselves, so make sure the request came from our own page. */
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
