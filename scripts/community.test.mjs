// Run with Node 22.17+ using node --experimental-strip-types --test scripts/community.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { SignJWT } from 'jose';
import { adminCookie, issueAdminSession, verifyAdminSession } from '../src/lib/session.ts';
import { starter, systems, bill, encode, decode, slot } from '../src/lib/blueprint.ts';
import { getGameAddress, getLauncherUrl, servers } from '../src/lib/servers.ts';

delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.CDN_SESSION_SECRET = randomBytes(48).toString('hex');

test('All game connections use game ports, all DZSA links use matching query ports', () => {
  assert.equal(servers.length,11);
  assert.equal(new Set(servers.map(s=>s.map)).size,9);
  for (const s of servers) {
    assert.equal(getGameAddress(s), s.host+':'+s.gamePort);
    assert.equal(getLauncherUrl(s), 'https://join.dayzsalauncher.com/'+s.host+':'+(s.gamePort+1));
  }
});

test('Wood recipes, shared edges and plan serialization', () => {
  for (const s of systems) assert.deepEqual(decode(encode(starter(s))),starter(s));
  assert.equal(decode('1009999'),null);
  assert.equal(decode('1200000'),null);
  assert.deepEqual(bill(starter('Vanilla')),{Logs:16,Planks:144,Nails:288,'Metal wire':1});
  assert.deepEqual(bill(starter('BBP')),{Logs:8,Planks:124,Nails:250});
  const wall = {x:0,z:0,turn:1,level:0,kind:'Wall'};
  assert.equal(slot(wall),slot({...wall,x:1,turn:3,kind:'Door'}));
});

test('Admin sessions expire and require the right audience', async () => {
  const token = await issueAdminSession();
  const check = value => verifyAdminSession(new Request('http://localhost/', {headers:{cookie:'theme=x; '+adminCookie(value).split(';')[0]}}));
  const fixture = (audience, seconds) => new SignJWT({}).setProtectedHeader({alg:'HS256'})
    .setIssuer('cdn-dayz').setSubject('admin').setAudience(audience)
    .setExpirationTime(Math.floor(Date.now()/1000)+seconds)
    .sign(new TextEncoder().encode(process.env.CDN_SESSION_SECRET));
  assert.equal(await check(token), true);
  assert.equal(await check(await fixture('other', 60)), false);
  assert.equal(await check(await fixture('admin', -30)), false);
  assert.equal(await verifyAdminSession(new Request('http://localhost/')), false);
});
