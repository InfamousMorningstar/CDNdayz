import { createHash, randomBytes } from 'node:crypto';
import { matchesSecret, readIngestText } from '@/lib/session';
import { allowed, cookie, setCookie, stateCookie, steamKV, steamSite, tag } from '@/lib/steam-session';

const ENDPOINT = 'https://steamcommunity.com/openid/login';
const NS = 'http://specs.openid.net/auth/2.0';
const STATE_SECONDS = 600;
const required = ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle'];
const fields = new Set([...required, 'ns', 'mode', 'sig', 'signed']);

function returnTo(state: string) {
  return steamSite + '/api/steam/return?state=' + state;
}

export function beginLogin() {
  // Only the browser gets the random part. Steam gets its tag.
  const seed = Date.now() + '.' + randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    'openid.ns': NS,
    'openid.mode': 'checkid_setup',
    'openid.claimed_id': NS + '/identifier_select',
    'openid.identity': NS + '/identifier_select',
    'openid.realm': steamSite + '/',
    'openid.return_to': returnTo(tag('state', seed)),
  });
  return { location: ENDPOINT + '?' + query, cookie: setCookie(stateCookie, seed, STATE_SECONDS) };
}

function freshNonce(nonce: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ[!-~]{1,235}$/.test(nonce)) return false;
  const stamp = nonce.slice(0, 20);
  const time = Date.parse(stamp);
  const age = Date.now() - time;
  return age >= -60_000 && age <= 300_000 && new Date(time).toISOString() === stamp.slice(0, 19) + '.000Z';
}

function parseReturn(req: Request) {
  if (req.url.length > 4096) return null;
  const seed = cookie(req, stateCookie);
  if (!/^\d{13}\.[\w-]{43}$/.test(seed)) return null;
  const age = Date.now() - Number(seed.slice(0, 13));
  if (age < 0 || age >= STATE_SECONDS * 1000) return null;
  const url = new URL(req.url);
  if (url.pathname !== '/api/steam/return') return null;
  const query = url.searchParams;
  const state = tag('state', seed);
  if (!matchesSecret(query.get('state'), state)) return null;

  const seen = new Set<string>();
  for (const [key, value] of query) {
    if (seen.has(key) || !/^[!-~]{1,255}$/.test(value)) return null;
    if (key !== 'state' && (!key.startsWith('openid.') || !fields.has(key.slice(7)))) return null;
    seen.add(key);
  }
  query.delete('state');
  const get = (name: string) => query.get('openid.' + name) ?? '';
  if (get('ns') !== NS) return null;
  if (get('mode') === 'cancel' && query.size === 2) return { state, cancelled: true } as const;
  if (get('mode') !== 'id_res' || query.size !== fields.size || get('op_endpoint') !== ENDPOINT ||
      get('return_to') !== returnTo(state) || get('claimed_id') !== get('identity') ||
      !freshNonce(get('response_nonce')) || !/^[a-zA-Z0-9+/]+={0,2}$/.test(get('sig'))) return null;

  const signed = get('signed').split(',');
  if (new Set(signed).size !== signed.length || signed.some(name => !fields.has(name) || name === 'sig') ||
      required.some(name => !signed.includes(name))) return null;

  const id = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(get('identity'))?.[1];
  // Public individual accounts have a 32 bit account number.
  if (!id || id < '76561197960265728' || id > '76561202255233023') return null;
  return { state, cancelled: false, id, query, nonce: get('response_nonce') } as const;
}

async function confirmed(query: URLSearchParams) {
  query.set('openid.mode', 'check_authentication');
  const response = await fetch(ENDPOINT, {
    method: 'POST', body: query, redirect: 'error', cache: 'no-store', credentials: 'omit',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(4000),
  });
  if (response.status !== 200 || response.redirected || Number(response.headers.get('content-length')) > 1024) {
    await response.body?.cancel();
    return false;
  }
  const body = await readIngestText(response, 1024);
  if (!body) return false;
  const lines = body.replace(/\r?\n$/, '').split(/\r?\n/);
  return lines.length === 2 && lines.includes('ns:' + NS) && lines.includes('is_valid:true');
}

export async function finishLogin(req: Request) {
  const proof = parseReturn(req);
  if (!proof) return null;

  // Claim it first so two copies can't both make it to Steam.
  const kv = await steamKV();
  const once = (use: string, value: string) =>
    kv.set('cdn:steam:' + use + ':' + tag(use, value), '1', { nx: true, ex: STATE_SECONDS });
  if (await once('used', proof.state) !== 'OK') return null;
  if (proof.cancelled) return 'cancelled';
  if (!await allowed('verify', 60)) return null;
  if (!await confirmed(proof.query) || await once('nonce', proof.nonce) !== 'OK') return null;
  return createHash('sha256').update(proof.id, 'ascii').digest('base64url') + '=';
}
