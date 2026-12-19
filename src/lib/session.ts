import { SignJWT, jwtVerify } from 'jose';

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
