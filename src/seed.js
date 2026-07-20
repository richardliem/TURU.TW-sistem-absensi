'use strict';

// Membuat akun admin awal jika belum ada admin sama sekali.
// Jalankan: npm run seed
// Bisa atur lewat env: ADMIN_USER, ADMIN_NAME, ADMIN_PASS

require('dotenv').config();
const db = require('./db');
const { hashPassword } = require('./auth');

const username = (process.env.ADMIN_USER || 'admin').trim().toLowerCase();
const name = process.env.ADMIN_NAME || 'Administrator';
const password = process.env.ADMIN_PASS || 'turu1234';

const anyAdmin = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
if (anyAdmin > 0) {
  console.log('Sudah ada admin. Seed dilewati.');
  process.exit(0);
}

const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
if (exists) {
  db.prepare("UPDATE users SET role = 'admin', active = 1 WHERE id = ?").run(exists.id);
  console.log(`User "${username}" dinaikkan jadi admin.`);
} else {
  db.prepare('INSERT INTO users (username, name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(username, name, hashPassword(password), 'admin');
  console.log('Admin dibuat:');
  console.log(`  username: ${username}`);
  console.log(`  password: ${password}`);
  console.log('>> GANTI password ini setelah login pertama!');
}
process.exit(0);
