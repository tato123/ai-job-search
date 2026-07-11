import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

/*
 * Database bootstrap.
 *
 * Migration strategy (simplest reliable approach for a single-file, single-user
 * SQLite app): the schema is FROZEN in Phase 1, so instead of maintaining a
 * migration folder we apply idempotent `CREATE TABLE IF NOT EXISTS` DDL every
 * time the DB is opened. This keeps `bun run seed` and the dev server able to
 * spin up a fresh, correct DB with zero extra steps and no drift risk (the DDL
 * below mirrors schema.ts one-to-one). If the schema ever needs to evolve past
 * Phase 1, switch to drizzle-kit migrations + `migrate()`.
 *
 * DB file lives at webapp/data/app.db (data/ is gitignored).
 */

export const DB_PATH = resolve(process.cwd(), 'data', 'app.db')

const DDL = /* sql */ `
CREATE TABLE IF NOT EXISTS profile (
  id            INTEGER PRIMARY KEY,
  full_name     TEXT,
  email         TEXT,
  phone         TEXT,
  location      TEXT,
  headline      TEXT,
  summary       TEXT,
  links         TEXT,
  constraints   TEXT,
  experiences   TEXT,
  education     TEXT,
  skills        TEXT,
  certifications TEXT,
  updated_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS documents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kind           TEXT NOT NULL DEFAULT 'resume',
  filename       TEXT NOT NULL,
  path           TEXT NOT NULL,
  extracted_text TEXT,
  uploaded_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source      TEXT NOT NULL,
  external_id TEXT,
  url         TEXT,
  title       TEXT NOT NULL,
  company     TEXT NOT NULL,
  location    TEXT,
  remote      INTEGER,
  salary      TEXT,
  description TEXT,
  posted_at   TEXT,
  deadline    TEXT,
  hash        TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS job_matches (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id    INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  scores    TEXT,
  overall   INTEGER NOT NULL,
  verdict   TEXT NOT NULL,
  strengths TEXT,
  gaps      TEXT,
  status    TEXT NOT NULL DEFAULT 'new',
  ranked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS applications (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id           INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  cv_html_path     TEXT,
  cv_pdf_path      TEXT,
  letter_html_path TEXT,
  letter_pdf_path  TEXT,
  ats_report       TEXT,
  tailoring_notes  TEXT,
  status           TEXT NOT NULL DEFAULT 'draft',
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS scan_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT,
  found       INTEGER NOT NULL DEFAULT 0,
  new         INTEGER NOT NULL DEFAULT 0,
  error       TEXT
);
`

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null
let _sqlite: Database.Database | null = null

/** Open (once) the SQLite connection, ensuring the data dir + schema exist. */
export function getDb() {
  if (_db) return _db

  const dir = dirname(DB_PATH)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const sqlite = new Database(DB_PATH)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.exec(DDL)

  _sqlite = sqlite
  _db = drizzle(sqlite, { schema })
  return _db
}

/** Raw better-sqlite3 handle (for pragmas / maintenance). Opens the DB if needed. */
export function getSqlite(): Database.Database {
  if (!_sqlite) getDb()
  return _sqlite as Database.Database
}

/** Apply the schema DDL explicitly (used by scripts/seed.ts). Idempotent. */
export function ensureSchema() {
  getDb()
}

export { schema }
