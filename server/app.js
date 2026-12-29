import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, createReadStream, statSync, unlinkSync } from 'node:fs';
import { join, normalize, extname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb, now, audit } from './db.js';
import * as A from './auth.js';
import { isJpeg, stripMetadata } from './jpeg.js';
import { validateHazard, validateRoute, validateCredentials, validateEmail } from './validate.js';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const err = (status, message) => Object.assign(new Error(message), { status });

export function createApp(opts = {}) {
  const root = resolve(opts.publicDir || 'public');
  const dataDir = resolve(opts.dataDir || 'data-store');
  const photoDir = join(dataDir, 'photos');
  mkdirSync(photoDir, { recursive: true });
  const db = openDb(join(dataDir, 'app.db'), join(root, 'data/evere.json'));
  const secure = !!opts.cookieSecure;
  const hops = opts.proxyHops ?? 0;
  const centre = JSON.parse(readFileSync(join(root, 'data/evere.json'), 'utf8')).centre;

  // First admin, created once from the environment.
  if (opts.adminUsername && opts.adminPassword && !db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
    db.prepare("INSERT INTO users(username,pw_hash,role,consent_at,created_at) VALUES(?,?, 'admin',?,?)")
      .run(opts.adminUsername, A.hashPassword(opts.adminPassword), now(), now());
  }
  A.cleanThrottle(db);
  const cleaner = setInterval(() => { A.cleanThrottle(db); db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now()); }, 3600e3);
  cleaner.unref();

  const headers = (extra = {}) => ({
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}), ...extra,
  });
  const json = (res, status, body, extra) => { res.writeHead(status, headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra })); res.end(JSON.stringify(body)); };

  function readBody(req, limit) {
    return new Promise((ok, fail) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > limit) { fail(err(413, 'too large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => ok(Buffer.concat(chunks)));
      req.on('error', fail);
    });
  }
  async function readJson(req) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw err(415, 'json required');
    try { return JSON.parse((await readBody(req, 200_000)).toString('utf8') || '{}'); } catch (e) { if (e.status) throw e; throw err(400, 'bad json'); }
  }

  const pointOut = (r) => ({ id: r.id, lat: r.lat, lon: r.lon, text: { nl: r.text_nl, en: r.text_en, fr: r.text_fr }, source: r.source,
    photos: db.prepare('SELECT id FROM photos WHERE point_id = ? ORDER BY created_at').all(r.id).map(p => `/photos/${p.id}.jpg`) });

  function publicData() {
    const points = db.prepare('SELECT * FROM points WHERE hidden = 0 AND centre = ? ORDER BY id').all('evere').map(pointOut);
    const routes = db.prepare('SELECT id,name,coords FROM routes WHERE hidden = 0 AND centre = ? ORDER BY id').all('evere').map(r => ({ id: r.id, name: r.name, coords: JSON.parse(r.coords) }));
    return { centre, points, routes };
  }

  const need = (u) => { if (!u) throw err(401, 'login required'); return u; };
  const needMod = (u) => { need(u); if (u.role === 'user') throw err(403, 'forbidden'); return u; };

  async function api(req, res, url, user) {
    const m = req.method, p = url.pathname;
    if (m !== 'GET' && m !== 'HEAD' && req.headers['x-requested-with'] !== 'exam-app') throw err(403, 'csrf');

    if (m === 'GET' && p === '/api/centres/evere') return json(res, 200, publicData());
    if (m === 'GET' && p === '/api/me') return json(res, 200, { user });

    if (m === 'POST' && p === '/api/register') {
      const ip = A.ipKey(db, A.clientIp(req, hops));
      if (A.tooMany(db, `reg:${ip}`, 5, 3600)) throw err(429, 'too many registrations');
      const body = await readJson(req);
      if (body.consent !== true) throw err(400, 'consent required');
      const { username, password } = validateCredentials(body);
      const email = validateEmail(body.email);
      A.hit(db, `reg:${ip}`);
      if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw err(409, 'username taken');
      const r = db.prepare('INSERT INTO users(username,pw_hash,email,consent_at,created_at) VALUES(?,?,?,?,?)').run(username, A.hashPassword(password), email, now(), now());
      const token = A.createSession(db, Number(r.lastInsertRowid));
      return json(res, 201, { user: { id: Number(r.lastInsertRowid), username, role: 'user' } }, { 'Set-Cookie': A.cookieHeader(token, secure) });
    }
    if (m === 'POST' && p === '/api/login') {
      const body = await readJson(req);
      const ip = A.ipKey(db, A.clientIp(req, hops));
      const uname = String(body.username || '').toLowerCase().slice(0, 40);
      if (A.tooMany(db, `login:ip:${ip}`, 20, 900) || A.tooMany(db, `login:u:${uname}`, 8, 900)) throw err(429, 'too many attempts');
      const row = db.prepare('SELECT * FROM users WHERE username = ?').get(uname);
      const pw = String(body.password || '').slice(0, 200);
      const ok = row ? A.verifyPassword(pw, row.pw_hash) : (A.burnTime(pw), false);
      if (!ok) { A.hit(db, `login:ip:${ip}`); A.hit(db, `login:u:${uname}`); throw err(401, 'invalid credentials'); }
      const token = A.createSession(db, row.id);
      return json(res, 200, { user: { id: row.id, username: row.username, role: row.role } }, { 'Set-Cookie': A.cookieHeader(token, secure) });
    }
    if (m === 'POST' && p === '/api/logout') {
      const t = A.parseCookies(req.headers.cookie).sid; if (t) A.destroySession(db, t);
      return json(res, 200, { ok: true }, { 'Set-Cookie': A.cookieHeader('', secure, 0) });
    }

    // GDPR: export and erase own data.
    if (m === 'GET' && p === '/api/me/export') {
      need(user);
      return json(res, 200, {
        user: db.prepare('SELECT id,username,email,role,consent_at,created_at FROM users WHERE id = ?').get(user.id),
        submissions: db.prepare('SELECT id,kind,payload,status,note,created_at FROM submissions WHERE user_id = ?').all(user.id),
      }, { 'Content-Disposition': 'attachment; filename="my-data.json"' });
    }
    if (m === 'DELETE' && p === '/api/me') {
      need(user);
      const body = await readJson(req);
      const row = db.prepare('SELECT pw_hash FROM users WHERE id = ?').get(user.id);
      if (!A.verifyPassword(String(body.password || ''), row.pw_hash)) throw err(403, 'wrong password');
      // Pending content is deleted; approved content stays but is detached from the account (ON DELETE SET NULL).
      for (const ph of db.prepare('SELECT id FROM photos WHERE user_id = ? AND point_id IS NULL').all(user.id)) {
        try { unlinkSync(join(photoDir, `${ph.id}.jpg`)); } catch { /* already gone */ }
        db.prepare('DELETE FROM photos WHERE id = ?').run(ph.id);
      }
      db.prepare("DELETE FROM submissions WHERE user_id = ? AND status != 'approved'").run(user.id);
      audit(db, null, 'user.delete', 'user', user.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      return json(res, 200, { ok: true }, { 'Set-Cookie': A.cookieHeader('', secure, 0) });
    }

    if (m === 'POST' && p === '/api/photos') {
      need(user);
      const day = `photo:${user.id}`;
      if (A.tooMany(db, day, 30, 86400)) throw err(429, 'photo limit');
      const buf = await readBody(req, 6_000_000);
      if (!isJpeg(buf)) throw err(415, 'jpeg only');
      let clean; try { clean = stripMetadata(buf); } catch { throw err(415, 'invalid jpeg'); }
      A.hit(db, day);
      const id = randomBytes(16).toString('hex');
      writeFileSync(join(photoDir, `${id}.jpg`), clean);
      db.prepare('INSERT INTO photos(id,user_id,created_at) VALUES(?,?,?)').run(id, user.id, now());
      return json(res, 201, { id });
    }

    if (m === 'POST' && p === '/api/submissions') {
      need(user);
      const body = await readJson(req);
      const approved = db.prepare("SELECT COUNT(*) c FROM submissions WHERE user_id = ? AND status='approved'").get(user.id).c;
      const key = `sub:${user.id}`;
      if (user.role === 'user' && A.tooMany(db, key, approved >= 3 ? 20 : 5, 86400)) throw err(429, 'daily submission limit');
      if (db.prepare("SELECT COUNT(*) c FROM submissions WHERE user_id = ? AND status='pending'").get(user.id).c >= 30) throw err(429, 'too many pending');
      let payload;
      if (body.kind === 'hazard') {
        payload = validateHazard(body.payload);
        for (const id of payload.photos) {
          const ph = db.prepare('SELECT * FROM photos WHERE id = ? AND user_id = ? AND submission_id IS NULL AND point_id IS NULL').get(id, user.id);
          if (!ph) throw err(400, 'unknown photo');
        }
      } else if (body.kind === 'route') payload = validateRoute(body.payload);
      else throw err(400, 'kind');
      A.hit(db, key);
      const r = db.prepare('INSERT INTO submissions(user_id,kind,payload,created_at) VALUES(?,?,?,?)').run(user.id, body.kind, JSON.stringify(payload), now());
      const sid = Number(r.lastInsertRowid);
      for (const id of payload.photos || []) db.prepare('UPDATE photos SET submission_id = ? WHERE id = ?').run(sid, id);
      return json(res, 201, { id: sid, status: 'pending' });
    }
    if (m === 'GET' && p === '/api/submissions/mine') {
      need(user);
      return json(res, 200, db.prepare('SELECT id,kind,payload,status,note,created_at FROM submissions WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(user.id).map(r => ({ ...r, payload: JSON.parse(r.payload) })));
    }
    let mm;
    if (m === 'DELETE' && (mm = p.match(/^\/api\/submissions\/(\d+)$/))) {
      need(user);
      const s = db.prepare('SELECT * FROM submissions WHERE id = ? AND user_id = ?').get(+mm[1], user.id);
      if (!s) throw err(404, 'not found');
      if (s.status !== 'pending') throw err(409, 'only pending submissions can be withdrawn');
      for (const ph of db.prepare('SELECT id FROM photos WHERE submission_id = ?').all(s.id)) { try { unlinkSync(join(photoDir, `${ph.id}.jpg`)); } catch { /* gone */ } db.prepare('DELETE FROM photos WHERE id = ?').run(ph.id); }
      db.prepare('DELETE FROM submissions WHERE id = ?').run(s.id);
      return json(res, 200, { ok: true });
    }

    // Moderation
    if (m === 'GET' && p === '/api/mod/submissions') {
      needMod(user);
      const status = ['pending', 'approved', 'rejected'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending';
      return json(res, 200, db.prepare(`SELECT s.id,s.kind,s.payload,s.status,s.note,s.created_at,u.username author FROM submissions s LEFT JOIN users u ON u.id = s.user_id
        WHERE s.status = ? ORDER BY s.id LIMIT 200`).all(status).map(r => ({ ...r, payload: JSON.parse(r.payload) })));
    }
    if (m === 'POST' && (mm = p.match(/^\/api\/mod\/submissions\/(\d+)$/))) {
      needMod(user);
      const body = await readJson(req);
      const s = db.prepare('SELECT * FROM submissions WHERE id = ?').get(+mm[1]);
      if (!s) throw err(404, 'not found');
      if (s.status !== 'pending') throw err(409, 'already reviewed');
      const note = String(body.note || '').slice(0, 500);
      if (body.action === 'reject') {
        for (const ph of db.prepare('SELECT id FROM photos WHERE submission_id = ?').all(s.id)) { try { unlinkSync(join(photoDir, `${ph.id}.jpg`)); } catch { /* gone */ } db.prepare('DELETE FROM photos WHERE id = ?').run(ph.id); }
        db.prepare("UPDATE submissions SET status='rejected', note=?, reviewed_by=?, reviewed_at=? WHERE id=?").run(note, user.id, now(), s.id);
        audit(db, user.id, 'submission.reject', 'submission', s.id, { note });
        return json(res, 200, { ok: true });
      }
      if (body.action !== 'approve') throw err(400, 'action');
      const raw = body.payload ? { ...JSON.parse(s.payload), ...body.payload } : JSON.parse(s.payload);
      let pubId;
      db.exec('BEGIN');
      try {
        if (s.kind === 'hazard') {
          const v = validateHazard({ ...raw, photos: JSON.parse(s.payload).photos });
          const r = db.prepare('INSERT INTO points(lat,lon,text_nl,text_en,text_fr,source,author_id,submission_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
            .run(v.lat, v.lon, v.text.nl, v.text.en, v.text.fr, 'user', s.user_id, s.id, now());
          pubId = Number(r.lastInsertRowid);
          db.prepare('UPDATE photos SET point_id = ? WHERE submission_id = ?').run(pubId, s.id);
        } else {
          const v = validateRoute(raw);
          const r = db.prepare('INSERT INTO routes(name,coords,author_id,submission_id,created_at) VALUES(?,?,?,?,?)').run(v.name, JSON.stringify(v.coords), s.user_id, s.id, now());
          pubId = Number(r.lastInsertRowid);
        }
        db.prepare("UPDATE submissions SET status='approved', note=?, reviewed_by=?, reviewed_at=?, published_id=? WHERE id=?").run(note, user.id, now(), pubId, s.id);
        audit(db, user.id, 'submission.approve', 'submission', s.id, { published: pubId, edited: !!body.payload });
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return json(res, 200, { ok: true, id: pubId });
    }
    if (m === 'POST' && (mm = p.match(/^\/api\/mod\/(points|routes)\/(\d+)\/hide$/))) {
      needMod(user);
      db.prepare(`UPDATE ${mm[1]} SET hidden = 1 WHERE id = ?`).run(+mm[2]);
      audit(db, user.id, `${mm[1]}.hide`, mm[1], +mm[2]);
      return json(res, 200, { ok: true });
    }
    if (m === 'GET' && p === '/api/admin/users') {
      if (need(user).role !== 'admin') throw err(403, 'forbidden');
      return json(res, 200, db.prepare('SELECT id,username,role,created_at FROM users ORDER BY id').all());
    }
    if (m === 'POST' && (mm = p.match(/^\/api\/admin\/users\/(\d+)\/role$/))) {
      if (need(user).role !== 'admin') throw err(403, 'forbidden');
      const body = await readJson(req);
      if (!['user', 'moderator', 'admin'].includes(body.role)) throw err(400, 'role');
      if (+mm[1] === user.id) throw err(400, 'cannot change own role');
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, +mm[1]);
      audit(db, user.id, 'user.role', 'user', +mm[1], { role: body.role });
      return json(res, 200, { ok: true });
    }
    throw err(404, 'not found');
  }

  function servePhoto(req, res, id, user) {
    const ph = db.prepare('SELECT * FROM photos WHERE id = ?').get(id);
    let allowed = false;
    if (ph) {
      if (ph.point_id && db.prepare('SELECT 1 FROM points WHERE id = ? AND hidden = 0').get(ph.point_id)) allowed = true;
      else if (user && (user.id === ph.user_id || user.role !== 'user')) allowed = true;
    }
    const file = join(photoDir, `${id}.jpg`);
    if (!allowed || !existsSync(file)) { res.writeHead(404, headers()); return res.end('not found'); }
    res.writeHead(200, headers({ 'Content-Type': 'image/jpeg', 'Content-Length': statSync(file).size, 'Cache-Control': ph.point_id ? 'public, max-age=86400' : 'private, no-store' }));
    createReadStream(file).pipe(res);
  }

  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(root, rel));
    if (!file.startsWith(root + '/') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404, headers({ 'Content-Type': 'text/plain' })); return res.end('not found'); }
    const ext = extname(file);
    const longCache = rel.startsWith('/vendor/');
    res.writeHead(200, headers({ 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': statSync(file).size, 'Cache-Control': longCache ? 'public, max-age=2592000' : 'no-cache' }));
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/healthz') { res.writeHead(200, headers({ 'Content-Type': 'text/plain' })); return res.end('ok\n'); }
      const user = A.sessionUser(db, A.parseCookies(req.headers.cookie).sid);
      if (url.pathname.startsWith('/api/')) return await api(req, res, url, user);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw err(405, 'method');
      const pm = url.pathname.match(/^\/photos\/([a-f0-9]{32})\.jpg$/);
      if (pm) return servePhoto(req, res, pm[1], user);
      return serveStatic(req, res, url);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, status, { error: status === 500 ? 'server error' : e.message });
    }
  });
  server.requestTimeout = 30000;
  return { server, db, close: () => { clearInterval(cleaner); server.close(); db.close(); } };
}
