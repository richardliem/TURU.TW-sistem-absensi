'use strict';

require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./db');
const {
  taiwanDateString, taiwanDayRangeUTC, taiwanRangeUTC, taiwanMonthString, taiwanMonthRangeUTC,
} = require('./time');
const {
  hashPassword, verifyPassword, signToken, requireAuth, requireAdmin,
} = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json());
app.use(cookieParser());
app.set('trust proxy', 1); // agar cookie secure benar di belakang proxy (Render/Railway)

const JOBS = ['LIVE', 'ADMIN'];
// Harga per resi ($). Default 20/3 = 6.666666666666667. Bisa diubah lewat env RESI_PRICE.
const RESI_PRICE = Number(process.env.RESI_PRICE) || 20 / 3;

// ---------- Util ----------
function publicUser(u) {
  return {
    id: u.id, username: u.username, name: u.name, role: u.role, active: !!u.active,
    rate_live: u.rate_live ?? 0, rate_admin: u.rate_admin ?? 0,
  };
}
// Versi user buat disimpan di audit_log — sama kayak publicUser tapi TANPA password_hash.
function auditableUser(u) {
  const { password_hash, ...rest } = u;
  return rest;
}
function minutesBetween(inISO, outISO) {
  return Math.max(0, Math.round((new Date(outISO) - new Date(inISO)) / 60000));
}
function fmtHours(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}j ${m}m`;
}
function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

// Jejak audit: siapa mengubah/menghapus apa dan kapan.
function logAudit(entityType, entityId, action, actor, before, after) {
  db.prepare(`
    INSERT INTO audit_log (entity_type, entity_id, action, actor_id, actor_name, before_json, after_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    entityType, entityId, action, actor?.id ?? null, actor?.name ?? null,
    before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null,
  );
}

// ======================================================
//  AUTH
// ======================================================
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Isi username dan password' });

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim().toLowerCase());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Username atau password salah' });
  }
  if (!user.active) return res.status(403).json({ error: 'Akun dinonaktifkan. Hubungi admin.' });

  const token = signToken(user);
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  res.json({ token, user: publicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ error: 'Akun tidak ditemukan' });
  res.json({ user: publicUser(user) });
});

// ======================================================
//  CLOCK IN / OUT
// ======================================================

// Status sesi berjalan untuk user login.
app.get('/api/clock/status', requireAuth, (req, res) => {
  const open = db.prepare(
    'SELECT * FROM clock_records WHERE user_id = ? AND clock_out IS NULL ORDER BY clock_in DESC LIMIT 1'
  ).get(req.user.id);
  res.json({ open: open || null, serverTime: new Date().toISOString() });
});

// Clock in — wajib pilih 1 pekerjaan: LIVE atau ADMIN.
app.post('/api/clock/in', requireAuth, (req, res) => {
  const job = String((req.body || {}).job || '').toUpperCase();
  if (!JOBS.includes(job)) return res.status(400).json({ error: 'Pilih pekerjaan: LIVE atau ADMIN' });

  const open = db.prepare(
    'SELECT * FROM clock_records WHERE user_id = ? AND clock_out IS NULL'
  ).get(req.user.id);
  if (open) return res.status(409).json({ error: `Masih clock in di ${open.job}. Clock out dulu.` });

  const nowISO = new Date().toISOString();
  const info = db.prepare(
    'INSERT INTO clock_records (user_id, job, clock_in) VALUES (?, ?, ?)'
  ).run(req.user.id, job, nowISO);

  const record = db.prepare('SELECT * FROM clock_records WHERE id = ?').get(info.lastInsertRowid);
  res.json({ ok: true, record });
});

// Clock out — menutup sesi berjalan.
app.post('/api/clock/out', requireAuth, (req, res) => {
  const open = db.prepare(
    'SELECT * FROM clock_records WHERE user_id = ? AND clock_out IS NULL ORDER BY clock_in DESC LIMIT 1'
  ).get(req.user.id);
  if (!open) return res.status(409).json({ error: 'Belum clock in.' });

  const nowISO = new Date().toISOString();
  const dur = minutesBetween(open.clock_in, nowISO);
  db.prepare(
    'UPDATE clock_records SET clock_out = ?, duration_minutes = ? WHERE id = ?'
  ).run(nowISO, dur, open.id);

  const record = db.prepare('SELECT * FROM clock_records WHERE id = ?').get(open.id);
  res.json({ ok: true, record });
});

// ======================================================
//  DASHBOARD HARI INI (dibagi 2: LIVE & ADMIN)
// ======================================================
app.get('/api/dashboard/today', requireAuth, (req, res) => {
  const dateStr = req.query.date || taiwanDateString();
  const { startUTC, endUTC } = taiwanDayRangeUTC(dateStr);

  const rows = db.prepare(`
    SELECT r.*, u.name AS user_name, u.username
    FROM clock_records r JOIN users u ON u.id = r.user_id
    WHERE r.clock_in BETWEEN ? AND ?
    ORDER BY r.clock_in DESC
  `).all(startUTC, endUTC);

  const board = { date: dateStr, LIVE: [], ADMIN: [] };
  for (const r of rows) {
    if (board[r.job]) board[r.job].push(r);
  }
  // Ringkasan per papan.
  const summarize = (list) => ({
    aktif: list.filter((r) => !r.clock_out).length,
    total: list.length,
    totalMenit: list.reduce((s, r) => s + (r.duration_minutes || 0), 0),
  });
  res.json({
    date: dateStr,
    LIVE: { records: board.LIVE, ...summarize(board.LIVE) },
    ADMIN: { records: board.ADMIN, ...summarize(board.ADMIN) },
  });
});

// ======================================================
//  RIWAYAT / RECORDS
// ======================================================

// Riwayat dengan filter. Worker hanya lihat miliknya; admin lihat semua.
app.get('/api/records', requireAuth, (req, res) => {
  const from = req.query.from || taiwanDateString();
  const to = req.query.to || from;
  const { startUTC, endUTC } = taiwanRangeUTC(from, to);

  const clauses = ['r.clock_in BETWEEN ? AND ?'];
  const params = [startUTC, endUTC];

  // ?mine=1 → selalu data milik sendiri, juga untuk admin (dipakai halaman pekerja).
  if (req.user.role !== 'admin' || req.query.mine) {
    clauses.push('r.user_id = ?');
    params.push(req.user.id);
  } else if (req.query.user_id) {
    clauses.push('r.user_id = ?');
    params.push(Number(req.query.user_id));
  }
  if (req.query.job && JOBS.includes(String(req.query.job).toUpperCase())) {
    clauses.push('r.job = ?');
    params.push(String(req.query.job).toUpperCase());
  }

  const rows = db.prepare(`
    SELECT r.*, u.name AS user_name, u.username
    FROM clock_records r JOIN users u ON u.id = r.user_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY r.clock_in DESC
  `).all(...params);

  res.json({ from, to, records: rows });
});

// Export CSV (admin).
app.get('/api/records/export.csv', requireAuth, requireAdmin, (req, res) => {
  const from = req.query.from || taiwanDateString();
  const to = req.query.to || from;
  const { startUTC, endUTC } = taiwanRangeUTC(from, to);

  const rows = db.prepare(`
    SELECT r.*, u.name AS user_name, u.username
    FROM clock_records r JOIN users u ON u.id = r.user_id
    WHERE r.clock_in BETWEEN ? AND ?
    ORDER BY r.clock_in ASC
  `).all(startUTC, endUTC);

  const header = ['Nama', 'Username', 'Pekerjaan', 'Clock In (UTC)', 'Clock Out (UTC)', 'Durasi (menit)', 'Durasi', 'Catatan', 'Bonus', 'Resi'];
  const lines = [header.join(',')];
  for (const r of rows) {
    const cells = [
      r.user_name, r.username, r.job, r.clock_in, r.clock_out || '',
      r.duration_minutes ?? '', fmtHours(r.duration_minutes), (r.note || '').replace(/"/g, '""'), r.bonus || 0, r.resi || 0,
    ].map((c) => `"${String(c)}"`);
    lines.push(cells.join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="turu-absensi-${from}_${to}.csv"`);
  res.send('\uFEFF' + lines.join('\n')); // BOM agar Excel baca UTF-8
});

// Edit record (admin) — koreksi jam / job / catatan.
app.put('/api/records/:id', requireAuth, requireAdmin, (req, res) => {
  const rec = db.prepare('SELECT * FROM clock_records WHERE id = ?').get(req.params.id);
  if (!rec) return res.status(404).json({ error: 'Data tidak ditemukan' });

  const job = req.body.job ? String(req.body.job).toUpperCase() : rec.job;
  if (!JOBS.includes(job)) return res.status(400).json({ error: 'Pekerjaan tidak valid' });

  const clockIn = req.body.clock_in ? new Date(req.body.clock_in).toISOString() : rec.clock_in;
  let clockOut = rec.clock_out;
  if (req.body.clock_out !== undefined) {
    clockOut = req.body.clock_out ? new Date(req.body.clock_out).toISOString() : null;
  }
  const note = req.body.note !== undefined ? req.body.note : rec.note;
  const bonus = req.body.bonus !== undefined ? Math.max(0, Number(req.body.bonus) || 0) : rec.bonus;
  const resi = req.body.resi !== undefined ? Math.max(0, Math.floor(Number(req.body.resi) || 0)) : (rec.resi || 0);
  const dur = clockOut ? minutesBetween(clockIn, clockOut) : null;
  const nowISO = new Date().toISOString();

  db.prepare(`
    UPDATE clock_records
    SET job = ?, clock_in = ?, clock_out = ?, duration_minutes = ?, note = ?, bonus = ?, resi = ?, updated_at = ?
    WHERE id = ?
  `).run(job, clockIn, clockOut, dur, note, bonus, resi, nowISO, rec.id);

  const updated = db.prepare('SELECT * FROM clock_records WHERE id = ?').get(rec.id);
  logAudit('clock_record', rec.id, 'update', req.user, rec, updated);
  res.json({ ok: true, record: updated });
});

// Hapus record (admin).
app.delete('/api/records/:id', requireAuth, requireAdmin, (req, res) => {
  const rec = db.prepare('SELECT * FROM clock_records WHERE id = ?').get(req.params.id);
  if (!rec) return res.status(404).json({ error: 'Data tidak ditemukan' });
  db.prepare('DELETE FROM clock_records WHERE id = ?').run(rec.id);
  logAudit('clock_record', rec.id, 'delete', req.user, rec, null);
  res.json({ ok: true });
});

// ======================================================
//  RINGKASAN JAM + REKAP GAJI PER PEKERJA
//  Admin: bisa lihat semua member (atau filter ?user_id=).
//  Worker: otomatis dibatasi ke datanya sendiri saja.
//  Rentang: pakai ?month=YYYY-MM (sebulan penuh, jam Taiwan)
//  atau ?from=&to= (tanggal, default hari ini).
//
//  Gaji dihitung PER SESI: durasi sesi dibulatkan ke bawah ke kelipatan 30
//  menit (sesi <30 menit = 0), lalu dikali rate yang BERLAKU PADA TANGGAL
//  sesi itu (dari rate_history) — jadi mengubah rate hari ini tidak
//  menghitung ulang gaji hari-hari yang sudah lewat.
// ======================================================
function getSummaryData(reqUser, query) {
  let startUTC, endUTC, from, to, month;
  if (query.month) {
    month = String(query.month);
    ({ startUTC, endUTC } = taiwanMonthRangeUTC(month));
  } else {
    from = query.from || taiwanDateString();
    to = query.to || from;
    ({ startUTC, endUTC } = taiwanRangeUTC(from, to));
  }

  const clauses = ['r.clock_in BETWEEN ? AND ?', 'r.clock_out IS NOT NULL'];
  const params = [startUTC, endUTC];

  // ?mine=1 → selalu data milik sendiri, juga untuk admin (dipakai halaman pekerja).
  if (reqUser.role !== 'admin' || query.mine) {
    clauses.push('r.user_id = ?');
    params.push(reqUser.id);
  } else if (query.user_id) {
    clauses.push('r.user_id = ?');
    params.push(Number(query.user_id));
  }

  const rawRows = db.prepare(`
    SELECT r.user_id, r.job, r.clock_in, r.duration_minutes, r.bonus, r.resi, r.updated_at, u.name, u.username
    FROM clock_records r JOIN users u ON u.id = r.user_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY u.name ASC, r.clock_in ASC
  `).all(...params);

  const userIds = [...new Set(rawRows.map((r) => r.user_id))];
  const historyByUser = new Map();
  if (userIds.length) {
    const placeholders = userIds.map(() => '?').join(',');
    const historyRows = db.prepare(`
      SELECT user_id, rate_live, rate_admin, effective_from FROM rate_history
      WHERE user_id IN (${placeholders}) ORDER BY user_id, effective_from ASC, id ASC
    `).all(...userIds);
    for (const h of historyRows) {
      if (!historyByUser.has(h.user_id)) historyByUser.set(h.user_id, []);
      historyByUser.get(h.user_id).push(h);
    }
  }
  function rateAt(userId, taiwanDate) {
    const hist = historyByUser.get(userId) || [];
    let picked = null;
    for (const h of hist) {
      if (h.effective_from <= taiwanDate) picked = h; else break;
    }
    return picked || { rate_live: 0, rate_admin: 0 };
  }

  let lockInfo = null;
  if (month) {
    lockInfo = db.prepare('SELECT * FROM payroll_locks WHERE month = ?').get(month) || null;
  }

  const map = new Map();
  for (const r of rawRows) {
    if (!map.has(r.user_id)) {
      map.set(r.user_id, {
        user_id: r.user_id, name: r.name, username: r.username,
        LIVE: 0, ADMIN: 0, sesiLive: 0, sesiAdmin: 0, sesi: 0, total: 0,
        gajiLive: 0, gajiAdmin: 0, bonus: 0, resi: 0, editedAfterLock: false,
      });
    }
    const e = map.get(r.user_id);
    const dur = r.duration_minutes || 0;
    const paidMinutes = r.job === 'LIVE' ? Math.floor(dur / 15) * 15 : dur;;
    const rate = rateAt(r.user_id, taiwanDateString(new Date(r.clock_in)));
    const rateForJob = r.job === 'LIVE' ? rate.rate_live : rate.rate_admin;
    const gaji = round2((paidMinutes / 60) * rateForJob);

    e[r.job] += dur;
    e[r.job === 'LIVE' ? 'sesiLive' : 'sesiAdmin']++;
    e.sesi++;
    e.total += dur;
    const gajiKey = r.job === 'LIVE' ? 'gajiLive' : 'gajiAdmin';
    e[gajiKey] = round2(e[gajiKey] + gaji);
    e.bonus = round2(e.bonus + (r.bonus || 0));
    e.resi += r.resi || 0;
    if (lockInfo && r.updated_at && r.updated_at > lockInfo.locked_at) e.editedAfterLock = true;
  }

  const summary = [...map.values()]
    .map((e) => {
      const bonusResi = round2(e.resi * RESI_PRICE);
      return { ...e, bonusResi, totalGaji: round2(e.gajiLive + e.gajiAdmin + e.bonus + bonusResi) };
    })
    .sort((a, b) => b.total - a.total);

  return { from, to, month, lock: lockInfo, resiPrice: RESI_PRICE, summary };
}

app.get('/api/summary', requireAuth, (req, res) => {
  res.json(getSummaryData(req.user, req.query));
});

// Export rekap gaji ke CSV (admin).
app.get('/api/summary/export.csv', requireAuth, requireAdmin, (req, res) => {
  const data = getSummaryData(req.user, req.query);
  const header = [
    'Nama', 'Username', 'Menit LIVE', 'Sesi LIVE', 'Menit ADMIN', 'Sesi ADMIN', 'Total Menit',
    'Gaji LIVE', 'Gaji ADMIN', 'Bonus', 'Jumlah Resi', 'Bonus Resi', 'Total Gaji',
  ];
  const lines = [header.join(',')];
  for (const r of data.summary) {
    const cells = [
      r.name, r.username, r.LIVE, r.sesiLive, r.ADMIN, r.sesiAdmin, r.total,
      r.gajiLive, r.gajiAdmin, r.bonus, r.resi, r.bonusResi, r.totalGaji,
    ].map((c) => `"${String(c)}"`);
    lines.push(cells.join(','));
  }
  const label = data.month || `${data.from}_${data.to}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="turu-gaji-${label}.csv"`);
  res.send('﻿' + lines.join('\n'));
});

// ======================================================
//  KUNCI PERIODE GAJIAN (admin) — kunci lunak: tidak memblokir edit,
//  cuma jadi penanda waktu buat deteksi "diubah setelah dikunci".
// ======================================================
app.get('/api/payroll/lock', requireAuth, requireAdmin, (req, res) => {
  const month = String(req.query.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month wajib format YYYY-MM' });
  const lock = db.prepare('SELECT * FROM payroll_locks WHERE month = ?').get(month) || null;
  res.json({ month, lock });
});

app.post('/api/payroll/lock', requireAuth, requireAdmin, (req, res) => {
  const month = String((req.body || {}).month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month wajib format YYYY-MM' });
  const nowISO = new Date().toISOString();
  db.prepare(`
    INSERT INTO payroll_locks (month, locked_at, locked_by, locked_by_name) VALUES (?, ?, ?, ?)
    ON CONFLICT(month) DO UPDATE SET locked_at = excluded.locked_at, locked_by = excluded.locked_by, locked_by_name = excluded.locked_by_name
  `).run(month, nowISO, req.user.id, req.user.name);
  const lock = db.prepare('SELECT * FROM payroll_locks WHERE month = ?').get(month);
  logAudit('payroll_lock', lock.id, 'update', req.user, null, lock);
  res.json({ ok: true, lock });
});

app.delete('/api/payroll/lock/:month', requireAuth, requireAdmin, (req, res) => {
  const { month } = req.params;
  const lock = db.prepare('SELECT * FROM payroll_locks WHERE month = ?').get(month);
  if (lock) {
    db.prepare('DELETE FROM payroll_locks WHERE month = ?').run(month);
    logAudit('payroll_lock', lock.id, 'delete', req.user, lock, null);
  }
  res.json({ ok: true });
});

// ======================================================
//  LOG AKTIVITAS (admin)
// ======================================================
app.get('/api/audit-log', requireAuth, requireAdmin, (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT ?').all(limit);
  res.json({ logs: rows });
});

// ======================================================
//  MANAJEMEN MEMBER (admin)
// ======================================================
app.get('/api/members', requireAuth, requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY active DESC, name ASC').all();
  res.json({ members: rows.map(publicUser) });
});

app.post('/api/members', requireAuth, requireAdmin, (req, res) => {
  let { username, name, password, role } = req.body || {};
  username = String(username || '').trim().toLowerCase();
  name = String(name || '').trim();
  role = role === 'admin' ? 'admin' : 'worker';
  const rateLive = Math.max(0, Number(req.body.rate_live) || 0);
  const rateAdmin = Math.max(0, Number(req.body.rate_admin) || 0);

  if (!username || !name || !password) return res.status(400).json({ error: 'Username, nama, dan password wajib diisi' });
  if (password.length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter' });

  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) return res.status(409).json({ error: 'Username sudah dipakai' });

  const info = db.prepare(
    'INSERT INTO users (username, name, password_hash, role, rate_live, rate_admin) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(username, name, hashPassword(password), role, rateLive, rateAdmin);

  // effective_from ditaruh jauh di masa lalu (bukan "hari ini"), soalnya
  // member baru bisa langsung diisi sesi yang di-backdate (mis. mulihin
  // data lama) — tarifnya harus tetap berlaku buat sesi-sesi itu juga.
  db.prepare('INSERT INTO rate_history (user_id, rate_live, rate_admin, effective_from) VALUES (?, ?, ?, ?)')
    .run(info.lastInsertRowid, rateLive, rateAdmin, '2000-01-01');

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  logAudit('member', info.lastInsertRowid, 'create', req.user, null, auditableUser(created));
  res.json({ ok: true, member: publicUser(created) });
});

app.put('/api/members/:id', requireAuth, requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Member tidak ditemukan' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : u.name;
  const role = req.body.role !== undefined ? (req.body.role === 'admin' ? 'admin' : 'worker') : u.role;
  const active = req.body.active !== undefined ? (req.body.active ? 1 : 0) : u.active;
  const rateLive = req.body.rate_live !== undefined ? Math.max(0, Number(req.body.rate_live) || 0) : u.rate_live;
  const rateAdmin = req.body.rate_admin !== undefined ? Math.max(0, Number(req.body.rate_admin) || 0) : u.rate_admin;

  // Jaga-jaga: jangan sampai admin terakhir dinonaktifkan / diturunkan.
  if ((role !== 'admin' || !active) && u.role === 'admin') {
    const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;
    if (admins <= 1) return res.status(400).json({ error: 'Tidak bisa menonaktifkan admin terakhir' });
  }

  db.prepare('UPDATE users SET name = ?, role = ?, active = ?, rate_live = ?, rate_admin = ? WHERE id = ?')
    .run(name, role, active, rateLive, rateAdmin, u.id);

  // Kalau rate berubah, catat histori baru. Selama belum ada periode
  // gajian yang dikunci sama sekali, tarif berlaku surut penuh (ganti
  // seluruh histori user ini jadi satu baris sejak awal) — supaya admin
  // bebas menyesuaikan tarif LIVE/ADMIN satu-satu waktu setup tanpa
  // sesi yang sudah tercatat "ketinggalan" tarif lama. Begitu sudah ada
  // periode yang dikunci, perubahan tarif berikutnya cuma berlaku maju
  // ke depan, biar gaji yang sudah dikunci tidak berubah-ubah.
  if (rateLive !== u.rate_live || rateAdmin !== u.rate_admin) {
    const anyLock = db.prepare('SELECT 1 FROM payroll_locks LIMIT 1').get();
    if (anyLock) {
      db.prepare('INSERT INTO rate_history (user_id, rate_live, rate_admin, effective_from) VALUES (?, ?, ?, ?)')
        .run(u.id, rateLive, rateAdmin, taiwanDateString());
    } else {
      db.prepare('DELETE FROM rate_history WHERE user_id = ?').run(u.id);
      db.prepare('INSERT INTO rate_history (user_id, rate_live, rate_admin, effective_from) VALUES (?, ?, ?, ?)')
        .run(u.id, rateLive, rateAdmin, '2000-01-01');
    }
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  logAudit('member', u.id, 'update', req.user, auditableUser(u), auditableUser(updated));
  res.json({ ok: true, member: publicUser(updated) });
});

app.post('/api/members/:id/password', requireAuth, requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Member tidak ditemukan' });
  const password = String((req.body || {}).password || '');
  if (password.length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), u.id);
  logAudit('member', u.id, 'password_reset', req.user, null, null);
  res.json({ ok: true });
});

app.delete('/api/members/:id', requireAuth, requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Member tidak ditemukan' });
  if (u.role === 'admin') {
    const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;
    if (admins <= 1) return res.status(400).json({ error: 'Tidak bisa menghapus admin terakhir' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id); // record ikut terhapus (ON DELETE CASCADE)
  logAudit('member', u.id, 'delete', req.user, auditableUser(u), null);
  res.json({ ok: true });
});

// Ganti password sendiri (semua user login).
app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { old_password, new_password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u || !verifyPassword(old_password || '', u.password_hash)) {
    return res.status(400).json({ error: 'Password lama salah' });
  }
  if (!new_password || new_password.length < 6) return res.status(400).json({ error: 'Password baru minimal 6 karakter' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), u.id);
  res.json({ ok: true });
});

// ======================================================
//  FRONTEND (static)
// ======================================================
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`TURU Clock jalan di http://localhost:${PORT}`);
});
