import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';

let app, base, dir;
const PW = 'correct-horse-battery';
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'exam-'));
  app = createApp({ publicDir: 'public', dataDir: dir, proxyHops: 1, adminUsername: 'boss', adminPassword: 'admin-password-123' });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => { app.close(); rmSync(dir, { recursive: true, force: true }); });

class Client {
  static n = 0;
  cookie = '';
  ip = `10.0.0.${++Client.n}`;
  async req(method, path, body, headers = {}) {
    const isBuf = Buffer.isBuffer(body);
    const res = await fetch(base + path, {
      method,
      headers: { 'X-Requested-With': 'exam-app', 'X-Forwarded-For': this.ip, ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : isBuf ? body : JSON.stringify(body),
    });
    const sc = res.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : await res.arrayBuffer() };
  }
}
const register = async (name) => { const c = new Client(); const r = await c.req('POST', '/api/register', { username: name, password: PW, consent: true }); assert.equal(r.status, 201); return c; };
// Minimal JPEG with an APP1 (EXIF) segment containing fake GPS text, then SOS and EOI.
const exifJpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe1, 0x00, 0x0a]), Buffer.from('GPSDATA!'), Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]), Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9])]);

test('seed: hidden point 5 is not public, the other 34 are', async () => {
  const r = await new Client().req('GET', '/api/centres/evere');
  assert.equal(r.status, 200);
  assert.equal(r.body.points.length, 34);
  assert.ok(!r.body.points.some(p => p.id === 5));
});

test('state-changing requests need the CSRF header', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('registration needs consent and a strong password; cookie flags are set', async () => {
  const c = new Client();
  assert.equal((await c.req('POST', '/api/register', { username: 'anna', password: PW })).status, 400);
  assert.equal((await c.req('POST', '/api/register', { username: 'anna', password: 'short', consent: true })).status, 400);
  const ok = await c.req('POST', '/api/register', { username: 'anna', password: PW, consent: true });
  assert.equal(ok.status, 201);
  const sc = ok.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  assert.equal((await new Client().req('POST', '/api/register', { username: 'ANNA', password: PW, consent: true })).status, 409);
  assert.equal((await c.req('GET', '/api/me')).body.user.username, 'anna');
});

test('login throttling stops password guessing', async () => {
  await register('bob');
  const c = new Client();
  for (let i = 0; i < 8; i++) assert.equal((await c.req('POST', '/api/login', { username: 'bob', password: 'wrong-password-1' })).status, 401);
  assert.equal((await c.req('POST', '/api/login', { username: 'bob', password: PW })).status, 429);
});

test('contribution flow: submit with photo, moderate, publish; EXIF is stripped', async () => {
  const user = await register('carla');
  assert.equal((await new Client().req('POST', '/api/submissions', { kind: 'hazard', payload: {} })).status, 401);

  const bad = await user.req('POST', '/api/photos', Buffer.from('not a jpeg at all'), { 'Content-Type': 'image/jpeg' });
  assert.equal(bad.status, 415);
  const up = await user.req('POST', '/api/photos', exifJpeg(), { 'Content-Type': 'image/jpeg' });
  assert.equal(up.status, 201);
  const photoId = up.body.id;

  // photo is private until approved
  assert.equal((await new Client().req('GET', `/photos/${photoId}.jpg`)).status, 404);
  assert.equal((await user.req('GET', `/photos/${photoId}.jpg`)).status, 200);

  assert.equal((await user.req('POST', '/api/submissions', { kind: 'hazard', payload: { lat: 10, lon: 10, text: { nl: 'x' } } })).status, 400);
  const sub = await user.req('POST', '/api/submissions', { kind: 'hazard', payload: { lat: 50.85, lon: 4.41, text: { nl: 'Let op de fietsers', en: '', fr: '' }, photos: [photoId] } });
  assert.equal(sub.status, 201);
  assert.ok(!(await new Client().req('GET', '/api/centres/evere')).body.points.some(p => p.text.nl === 'Let op de fietsers'));

  assert.equal((await user.req('GET', '/api/mod/submissions')).status, 403);
  const admin = new Client();
  assert.equal((await admin.req('POST', '/api/login', { username: 'boss', password: 'admin-password-123' })).status, 200);
  const q = await admin.req('GET', '/api/mod/submissions');
  assert.ok(q.body.some(s => s.id === sub.body.id && s.author === 'carla'));

  const ap = await admin.req('POST', `/api/mod/submissions/${sub.body.id}`, { action: 'approve', payload: { text: { nl: 'Let op de fietsers', en: 'Watch out for cyclists', fr: '' } } });
  assert.equal(ap.status, 200);
  const pub = (await new Client().req('GET', '/api/centres/evere')).body.points.find(p => p.id === ap.body.id);
  assert.equal(pub.text.en, 'Watch out for cyclists');
  assert.deepEqual(pub.photos, [`/photos/${photoId}.jpg`]);
  const img = await new Client().req('GET', `/photos/${photoId}.jpg`);
  assert.equal(img.status, 200);
  assert.ok(!Buffer.from(img.body).includes('GPSDATA!'));
  assert.equal((await admin.req('POST', `/api/mod/submissions/${sub.body.id}`, { action: 'reject' })).status, 409);
});

test('routes: validate, approve and publish a polyline', async () => {
  const user = await register('dirk');
  assert.equal((await user.req('POST', '/api/submissions', { kind: 'route', payload: { name: 'R', coords: [[50.85, 4.41]] } })).status, 400);
  const sub = await user.req('POST', '/api/submissions', { kind: 'route', payload: { name: 'Route A', coords: [[50.85, 4.41], [50.86, 4.42]] } });
  assert.equal(sub.status, 201);
  const admin = new Client(); await admin.req('POST', '/api/login', { username: 'boss', password: 'admin-password-123' });
  assert.equal((await admin.req('POST', `/api/mod/submissions/${sub.body.id}`, { action: 'approve' })).status, 200);
  const routes = (await new Client().req('GET', '/api/centres/evere')).body.routes;
  assert.equal(routes[0].name, 'Route A');
});

test('new users are limited to 5 submissions per day', async () => {
  const user = await register('erik');
  const p = { kind: 'hazard', payload: { lat: 50.85, lon: 4.41, text: { en: 'x' } } };
  for (let i = 0; i < 5; i++) assert.equal((await user.req('POST', '/api/submissions', p)).status, 201);
  assert.equal((await user.req('POST', '/api/submissions', p)).status, 429);
});

test('GDPR: export, and erasure removes the account and pending content but keeps approved content anonymously', async () => {
  const user = await register('fien');
  await user.req('POST', '/api/submissions', { kind: 'hazard', payload: { lat: 50.85, lon: 4.41, text: { en: 'pending one' } } });
  const approvedSub = await user.req('POST', '/api/submissions', { kind: 'hazard', payload: { lat: 50.85, lon: 4.42, text: { en: 'approved one' } } });
  const admin = new Client(); await admin.req('POST', '/api/login', { username: 'boss', password: 'admin-password-123' });
  await admin.req('POST', `/api/mod/submissions/${approvedSub.body.id}`, { action: 'approve' });

  const ex = await user.req('GET', '/api/me/export');
  assert.equal(ex.body.submissions.length, 2);
  assert.equal((await user.req('DELETE', '/api/me', { password: 'wrong-password-1' })).status, 403);
  assert.equal((await user.req('DELETE', '/api/me', { password: PW })).status, 200);
  assert.equal((await new Client().req('POST', '/api/login', { username: 'fien', password: PW })).status, 401);
  const pending = (await admin.req('GET', '/api/mod/submissions')).body;
  assert.ok(!pending.some(s => s.payload.text?.en === 'pending one'));
  assert.ok((await new Client().req('GET', '/api/centres/evere')).body.points.some(p => p.text.en === 'approved one'));
});

test('static files: security headers, no path traversal, healthz', async () => {
  const c = new Client();
  const r = await c.req('GET', '/');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await c.req('GET', '/../server/app.js')).status, 404);
  assert.equal((await c.req('GET', '/%2e%2e/server/app.js')).status, 404);
  assert.equal((await c.req('GET', '/healthz')).status, 200);
});
