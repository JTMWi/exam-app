import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';

const SCHEMA = [`
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','moderator','admin')),
  email TEXT,
  consent_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE throttle (key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX throttle_key ON throttle(key, at);
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hazard','route')),
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT,
  created_at INTEGER NOT NULL,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at INTEGER,
  published_id INTEGER
);
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  point_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE points (
  id INTEGER PRIMARY KEY,
  centre TEXT NOT NULL DEFAULT 'evere',
  lat REAL NOT NULL, lon REAL NOT NULL,
  text_nl TEXT NOT NULL DEFAULT '', text_en TEXT NOT NULL DEFAULT '', text_fr TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'user',
  hidden INTEGER NOT NULL DEFAULT 0,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  submission_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE routes (
  id INTEGER PRIMARY KEY,
  centre TEXT NOT NULL DEFAULT 'evere',
  name TEXT NOT NULL,
  coords TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  submission_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL,
  actor_id INTEGER, action TEXT NOT NULL, entity TEXT, entity_id INTEGER, detail TEXT
);
`];

export const now = () => Math.floor(Date.now() / 1000);

export function openDb(file, seedFile) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  const hasMeta = db.prepare("SELECT 1 FROM sqlite_master WHERE name='meta'").get();
  let v = hasMeta ? Number(db.prepare("SELECT value FROM meta WHERE key='schema'").get()?.value || 0) : 0;
  for (; v < SCHEMA.length; v++) {
    db.exec('BEGIN');
    db.exec(SCHEMA[v]);
    db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES('schema',?)").run(String(v + 1));
    db.exec('COMMIT');
  }
  db.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES('ip_salt',?)").run(randomBytes(16).toString('hex'));
  if (seedFile && !db.prepare('SELECT 1 FROM points LIMIT 1').get()) seed(db, seedFile);
  return db;
}

function seed(db, seedFile) {
  const d = JSON.parse(readFileSync(seedFile, 'utf8'));
  const ins = db.prepare('INSERT INTO points(id,lat,lon,text_nl,text_en,text_fr,source,hidden,created_at) VALUES(?,?,?,?,?,?,?,?,?)');
  db.exec('BEGIN');
  for (const p of d.points) ins.run(p.id, p.lat, p.lon, p.text.nl || '', p.text.en || '', p.text.fr || '', 'official', p.hidden ? 1 : 0, now());
  db.exec('COMMIT');
}

export function audit(db, actorId, action, entity, entityId, detail) {
  db.prepare('INSERT INTO audit(at,actor_id,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?)')
    .run(now(), actorId ?? null, action, entity ?? null, entityId ?? null, detail ? JSON.stringify(detail) : null);
}
