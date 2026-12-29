import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { now } from './db.js';

export const hashPassword = (pw) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`;
};
export const verifyPassword = (pw, stored) => {
  const [, salt, hash] = String(stored).split('$');
  const got = scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  const want = Buffer.from(hash, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
};
// Dummy hash so unknown usernames cost the same time as known ones.
const DUMMY = hashPassword('dummy-password-for-timing');
export const burnTime = (pw) => { try { verifyPassword(pw, DUMMY); } catch { /* ignore */ } };

const sha = (s) => createHash('sha256').update(s).digest('hex');
const SESSION_DAYS = 30;

export function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)')
    .run(sha(token), userId, now(), now() + SESSION_DAYS * 86400);
  return token;
}
export function sessionUser(db, token) {
  if (!token) return null;
  return db.prepare(`SELECT u.id, u.username, u.role, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(token), now()) || null;
}
export const destroySession = (db, token) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));

export function cookieHeader(token, secure, maxAge = SESSION_DAYS * 86400) {
  return `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function parseCookies(h) {
  const out = {};
  for (const part of String(h || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}

// Throttling lives in the database so restarts don't reset it.
export function tooMany(db, key, max, windowSec) {
  return db.prepare('SELECT COUNT(*) c FROM throttle WHERE key = ? AND at > ?').get(key, now() - windowSec).c >= max;
}
export const hit = (db, key) => db.prepare('INSERT INTO throttle(key,at) VALUES(?,?)').run(key, now());
export const cleanThrottle = (db) => db.prepare('DELETE FROM throttle WHERE at < ?').run(now() - 2 * 86400);

export function clientIp(req, hops) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (hops > 0 && xff.length >= hops) return xff[xff.length - hops];
  return req.socket.remoteAddress || 'unknown';
}
export const ipKey = (db, ip) => sha(db.prepare("SELECT value FROM meta WHERE key='ip_salt'").get().value + ip).slice(0, 24);
