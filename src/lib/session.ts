import { createHash, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export function matchesSecret(provided: unknown, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return typeof provided === 'string' && timingSafeEqual(digest(provided), digest(expected));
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

export async function verifyAdminToken(req: Request) {
  const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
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
