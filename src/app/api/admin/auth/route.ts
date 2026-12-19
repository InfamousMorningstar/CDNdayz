import { adminCookie, isSameOrigin, issueAdminSession, matchesSecret, verifyAdminSession } from '@/lib/session';
import { NextRequest, NextResponse } from 'next/server';

const MAX_FAILURES = 5;
const WINDOW_SECONDS = 15 * 60;
const attempts = new Map<string, { count: number; until: number }>();

// Check and record the attempt atomically, including under concurrent logins.
const LOGIN_ATTEMPT = `
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then
  return math.max(1, redis.call('TTL', KEYS[1]))
end
if ARGV[3] == '1' then
  redis.call('DEL', KEYS[1])
elseif redis.call('INCR', KEYS[1]) == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[2])
end
return 0
`;

async function retryAfter(ip: string, valid: boolean): Promise<number> {
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
        const { kv } = await import('@vercel/kv');
        return kv.eval<number[], number>(LOGIN_ATTEMPT, [`cdn:admin:login:${ip}`],
            [MAX_FAILURES, WINDOW_SECONDS, valid ? 1 : 0]);
    }

    const now = Date.now();
    // Fixed windows expire in insertion order.
    for (const [key, entry] of attempts) {
        if (entry.until > now) break;
        attempts.delete(key);
    }
    const entry = attempts.get(ip) ?? { count: 0, until: now + WINDOW_SECONDS * 1000 };
    if (entry.count >= MAX_FAILURES) return Math.ceil((entry.until - now) / 1000);
    if (valid) attempts.delete(ip);
    else attempts.set(ip, { ...entry, count: entry.count + 1 });
    return 0;
}

/** The page cannot read the HttpOnly cookie, so it asks whether it is signed in. */
export async function GET(request: NextRequest) {
    return NextResponse.json(
        { signedIn: await verifyAdminSession(request) },
        { headers: { 'Cache-Control': 'private, no-store' } }
    );
}

/** Sign out. */
export async function DELETE(request: NextRequest) {
    if (!isSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    return NextResponse.json({ signedIn: false }, { headers: { 'Set-Cookie': adminCookie() } });
}

export async function POST(request: NextRequest) {
    if (!isSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    try {
        const { password } = await request.json();

        // Get admin password from environment variable
        const adminPassword = process.env.ADMIN_PASSWORD;

        if (!adminPassword || (process.env.CDN_SESSION_SECRET?.length ?? 0) < 32) {
            return NextResponse.json(
                { error: 'Admin not configured' },
                { status: 500 }
            );
        }

        const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim()
            || request.headers.get('x-real-ip')?.trim() || 'unknown';
        const valid = matchesSecret(password, adminPassword);
        const wait = await retryAfter(ip, valid).catch(() => null);
        if (wait === null) {
            return NextResponse.json({ error: 'Login unavailable' }, { status: 503 });
        }
        if (wait > 0) {
            return NextResponse.json(
                { error: 'Too many login attempts' },
                { status: 429, headers: { 'Retry-After': String(wait) } }
            );
        }
        if (!valid) {
            return NextResponse.json(
                { error: 'Invalid password' },
                { status: 401 }
            );
        }

        const token = await issueAdminSession();

        return NextResponse.json({ signedIn: true }, { headers: { 'Set-Cookie': adminCookie(token) } });
    } catch {
        return NextResponse.json(
            { error: 'Authentication failed' },
            { status: 400 }
        );
    }
}
