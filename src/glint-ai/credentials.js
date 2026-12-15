import { createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const dataDir = process.env.GLINT_AI_DATA_DIR || path.join(homedir(), '.local', 'share', 'glint-ai');
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const digest = (value) => createHash('sha256').update(value).digest('hex');

export class CredentialStore {
  constructor(directory = dataDir, now = () => Date.now()) {
    this.now = now;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
    const secretPath = path.join(directory, 'secret');
    if (!existsSync(secretPath)) {
      try { writeFileSync(secretPath, randomBytes(32), { flag: 'wx', mode: 0o600 }); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    this.secret = readFileSync(secretPath);
    if (this.secret.length !== 32) throw new Error('Invalid Glint AI secret.');
    this.db = new DatabaseSync(path.join(directory, 'credentials.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    this.db.exec(`CREATE TABLE IF NOT EXISTS keys (
      id TEXT PRIMARY KEY, verifier TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL,
      revoked_at INTEGER, daily_limit INTEGER NOT NULL, day TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0, last_request INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      verifier TEXT PRIMARY KEY, key_id TEXT NOT NULL REFERENCES keys(id),
      expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
    );`);
  }

  verifyKey(raw) {
    if (typeof raw !== 'string' || !/^glint_ai_[A-Za-z0-9_-]{43}$/.test(raw)) return null;
    const verifier = createHmac('sha256', this.secret).update(raw).digest('hex');
    const row = this.db.prepare('SELECT * FROM keys WHERE verifier=?').get(verifier);
    return row || null;
  }

  generateKey(limit = Number(process.env.GLINT_AI_DAILY_LIMIT || 100)) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100000) throw new Error('Daily limit must be an integer from 1 to 100000.');
    const raw = `glint_ai_${randomBytes(32).toString('base64url')}`;
    const id = `key_${randomBytes(8).toString('hex')}`;
    const verifier = createHmac('sha256', this.secret).update(raw).digest('hex');
    this.db.prepare('INSERT INTO keys(id,verifier,created_at,daily_limit,day) VALUES(?,?,?,?,?)')
      .run(id, verifier, this.now(), limit, dayOf(this.now()));
    return { id, raw, limit };
  }

  revokeKey(id) {
    const result = this.db.prepare('UPDATE keys SET revoked_at=? WHERE id=? AND revoked_at IS NULL').run(this.now(), id);
    this.db.prepare('DELETE FROM sessions WHERE key_id=?').run(id);
    return result.changes > 0;
  }

  listKeys() {
    const day = dayOf(this.now());
    return this.db.prepare('SELECT id,created_at,revoked_at,daily_limit,day,used,last_request FROM keys ORDER BY created_at')
      .all().map(row => ({ ...row, used: row.day === day ? row.used : 0,
        remaining: row.revoked_at ? 0 : row.daily_limit - (row.day === day ? row.used : 0) }));
  }

  createSession(keyId, lifetimeMs = 7 * 86400000) {
    const raw = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(this.now());
    this.db.prepare('INSERT INTO sessions(verifier,key_id,expires_at,created_at) VALUES(?,?,?,?)')
      .run(digest(raw), keyId, this.now() + lifetimeMs, this.now());
    return raw;
  }

  session(raw) {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
    return this.db.prepare(`SELECT keys.* FROM sessions JOIN keys ON keys.id=sessions.key_id
      WHERE sessions.verifier=? AND sessions.expires_at>? AND keys.revoked_at IS NULL`)
      .get(digest(raw), this.now()) || null;
  }

  deleteSession(raw) { if (raw) this.db.prepare('DELETE FROM sessions WHERE verifier=?').run(digest(raw)); }

  usage(id) {
    const row = this.db.prepare('SELECT daily_limit,day,used,last_request,revoked_at FROM keys WHERE id=?').get(id);
    if (!row) return null;
    const used = row.day === dayOf(this.now()) ? row.used : 0;
    const reset = new Date(`${dayOf(this.now())}T00:00:00.000Z`).getTime() + 86400000;
    return { dailyLimit: row.daily_limit, used, remaining: row.revoked_at ? 0 : row.daily_limit - used,
      resetAt: new Date(reset).toISOString(), lastRequestAt: row.last_request ? new Date(row.last_request).toISOString() : null };
  }

  reserve(id) {
    const now = this.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE keys SET day=?,used=0 WHERE id=? AND day<>?').run(dayOf(now), id, dayOf(now));
      const result = this.db.prepare(`UPDATE keys SET used=used+1,last_request=?
        WHERE id=? AND revoked_at IS NULL AND used<daily_limit`).run(now, id);
      this.db.exec('COMMIT');
      return result.changes > 0;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  refund(id) { this.db.prepare('UPDATE keys SET used=used-1 WHERE id=? AND day=? AND used>0').run(id, dayOf(this.now())); }
  close() { this.db.close(); }
}
