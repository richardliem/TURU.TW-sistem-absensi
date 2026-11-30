'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// Lokasi file database. Bisa dipindah lewat env DB_PATH agar cocok
// dengan persistent disk di Render/Railway (mis. /data/turu.db).
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'turu.db');

// Pastikan folder database ada.
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL'); // lebih tahan banting untuk baca/tulis bersamaan
db.pragma('foreign_keys = ON');

// ---- Skema ----
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  name          TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'worker', -- 'worker' | 'admin'
  active        INTEGER NOT NULL DEFAULT 1,
  rate_live     REAL    NOT NULL DEFAULT 0, -- gaji per jam untuk kerja LIVE ($)
  rate_admin    REAL    NOT NULL DEFAULT 0, -- gaji per jam untuk kerja ADMIN ($)
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clock_records (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL,
  job              TEXT    NOT NULL, -- 'LIVE' | 'ADMIN'
  clock_in         TEXT    NOT NULL, -- ISO UTC
  clock_out        TEXT,             -- ISO UTC, kosong = masih bekerja
  duration_minutes INTEGER,          -- diisi saat clock out
  note             TEXT,
  bonus            REAL    NOT NULL DEFAULT 0, -- bonus manual per sesi ($)
  resi             INTEGER NOT NULL DEFAULT 0, -- jumlah resi per sesi
  created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT, -- kapan terakhir diedit admin (ISO UTC) — dipakai buat tanda "diubah setelah dikunci"
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_records_user   ON clock_records(user_id);
CREATE INDEX IF NOT EXISTS idx_records_in     ON clock_records(clock_in);
CREATE INDEX IF NOT EXISTS idx_records_open   ON clock_records(user_id, clock_out);

-- Histori rate per member: tiap kali rate diubah, baris baru dicatat dengan
-- tanggal mulai berlakunya (effective_from, format YYYY-MM-DD jam Taiwan).
-- Gaji dihitung pakai rate yang berlaku PADA TANGGAL sesi itu terjadi, jadi
-- ubah rate hari ini tidak menghitung ulang gaji hari-hari yang sudah lewat.
CREATE TABLE IF NOT EXISTS rate_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL,
  rate_live      REAL    NOT NULL DEFAULT 0,
  rate_admin     REAL    NOT NULL DEFAULT 0,
  effective_from TEXT    NOT NULL, -- 'YYYY-MM-DD', jam Taiwan
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_rate_history_user ON rate_history(user_id, effective_from);

-- Kunci periode gajian (per bulan YYYY-MM) — "kunci lunak": tidak memblokir
-- edit, cuma jadi penanda waktu buat deteksi "diubah setelah dikunci".
CREATE TABLE IF NOT EXISTS payroll_locks (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  month          TEXT    NOT NULL UNIQUE, -- 'YYYY-MM'
  locked_at      TEXT    NOT NULL,
  locked_by      INTEGER,
  locked_by_name TEXT,
  FOREIGN KEY (locked_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Jejak audit: siapa mengubah/menghapus apa dan kapan.
CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT    NOT NULL, -- 'clock_record' | 'member'
  entity_id   INTEGER NOT NULL,
  action      TEXT    NOT NULL, -- 'update' | 'delete' | 'create'
  actor_id    INTEGER,
  actor_name  TEXT,
  before_json TEXT,
  after_json  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
`);

// ---- Migrasi: tambah kolom gaji ke database lama yang sudah ada duluan ----
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('rate_live')) {
  db.exec('ALTER TABLE users ADD COLUMN rate_live REAL NOT NULL DEFAULT 0');
}
if (!userColumns.includes('rate_admin')) {
  db.exec('ALTER TABLE users ADD COLUMN rate_admin REAL NOT NULL DEFAULT 0');
}

const recordColumns = db.prepare('PRAGMA table_info(clock_records)').all().map((c) => c.name);
if (!recordColumns.includes('bonus')) {
  db.exec('ALTER TABLE clock_records ADD COLUMN bonus REAL NOT NULL DEFAULT 0');
}
if (!recordColumns.includes('resi')) {
  db.exec('ALTER TABLE clock_records ADD COLUMN resi INTEGER NOT NULL DEFAULT 0');
}
if (!recordColumns.includes('updated_at')) {
  db.exec('ALTER TABLE clock_records ADD COLUMN updated_at TEXT');
  // Pakai clock_in (format ISO) buat backfill, bukan created_at (format beda),
  // biar perbandingan string updated_at > locked_at selalu konsisten nantinya.
  db.exec('UPDATE clock_records SET updated_at = clock_in WHERE updated_at IS NULL');
}

// Seed histori rate buat member yang sudah ada duluan (sebelum fitur ini ada),
// pakai rate mereka yang sekarang berlaku sejak tanggal sangat awal — jadi
// semua sesi lama tetap kehitung pakai rate itu sampai ada perubahan baru.
const rateHistoryCount = db.prepare('SELECT COUNT(*) AS n FROM rate_history').get().n;
if (rateHistoryCount === 0) {
  const existingUsers = db.prepare('SELECT id, rate_live, rate_admin FROM users').all();
  const seedRate = db.prepare(
    'INSERT INTO rate_history (user_id, rate_live, rate_admin, effective_from) VALUES (?, ?, ?, ?)'
  );
  for (const u of existingUsers) {
    seedRate.run(u.id, u.rate_live, u.rate_admin, '2000-01-01');
  }
}

module.exports = db;
