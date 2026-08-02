# TURU.TW — Sistem Absensi (Clock In / Clock Out)

Sistem absensi berbasis web untuk pekerja **TURU.TW**. Saat clock in, pekerja
memilih **satu** dari dua jenis pekerjaan: **LIVE** (siaran langsung) atau
**ADMIN** (kerja kantor). Dashboard admin menampilkan dua papan terpisah untuk
LIVE dan ADMIN, plus manajemen member, riwayat, edit, dan ringkasan jam.

Semua jam dihitung dengan **waktu Taiwan (UTC+8)**.

---

## ✨ Fitur

**Untuk pekerja (halaman `/`)**
- Login pakai username & password
- Jam besar realtime (waktu Taiwan)
- Clock in dengan memilih LIVE atau ADMIN, lalu clock out
- Timer sesi berjalan + riwayat hari ini
- Ganti password sendiri

**Untuk admin (halaman `/admin`)**
- **Dashboard hari ini** dibagi 2 papan: LIVE & ADMIN, menampilkan siapa yang
  sedang aktif (dengan durasi berjalan) dan yang sudah selesai
- **Riwayat** dengan filter tanggal / member / pekerjaan, bisa **edit** &
  **hapus** catatan, plus **export CSV** (rapi dibuka di Excel)
- **Ringkasan jam** per pekerja (pecahan LIVE vs ADMIN) untuk rentang tanggal
- **Manajemen member**: tambah, edit nama/peran/status, reset password, hapus
- Proteksi: admin terakhir tidak bisa dihapus/dinonaktifkan

---

## 🚀 Jalankan di komputer sendiri

Butuh **Node.js 18+**.

```bash
# 1. install dependency
npm install

# 2. buat akun admin pertama
npm run seed
#   default → username: admin  password: turu1234

# 3. jalankan
npm start
```

Buka **http://localhost:3000** (pekerja) dan **http://localhost:3000/admin** (admin).

> Login pertama pakai `admin` /  , lalu **segera ganti password** dan
> tambahkan member pekerja lewat tab **Member**.

Untuk mode auto-reload saat ngoding: `npm run dev`.

---

## 📤 Naikkan ke GitHub

```bash
git init
git add .
git commit -m "TURU.TW sistem absensi"
git branch -M main
git remote add origin https://github.com/USERNAME/turu-clock.git
git push -u origin main
```

`node_modules/`, `.env`, dan folder `data/` (berisi database) sudah otomatis
diabaikan lewat `.gitignore` — jadi tidak ikut ter-upload.

---

## ☁️ Deploy biar "running terus" (online 24 jam)

Aplikasi ini butuh server Node yang hidup terus + tempat simpan database.
Pilihan termudah:

### Opsi A — Render.com (ada file blueprint siap pakai)
> ⚠️ Plan **free** Render **tidak bisa** pasang persistent disk sama sekali
> (fitur disk cuma ada di plan berbayar) dan servicenya auto-sleep kalau
> nganggur 15 menit. Kalau dipaksa pakai plan free, data absensi (file
> SQLite) bisa ke-reset tiap restart/redeploy. Karena itu `render.yaml` di
> sini sudah diset ke plan **starter** (~$7/bulan) — paling simpel buat
> data yang aman & service yang selalu nyala, tanpa perlu ngurus server
> sendiri.

1. Push repo ke GitHub (langkah di atas).
2. Tambahkan metode pembayaran di akun Render kamu (Settings → Billing) —
   dibutuhkan karena plan starter berbayar.
3. Di [Render](https://render.com): **New +** → **Blueprint** → pilih repo ini.
4. Render membaca `render.yaml`: otomatis membuat web service plan
   **starter**, secret, dan **persistent disk** di `/data` supaya data
   absensi tidak hilang saat restart maupun redeploy.
5. Setelah live, jalankan seed admin sekali lewat menu **Shell** service:
   `npm run seed`.
6. Cek tab **Disks** di dashboard service — pastikan ada 1 disk (`turu-data`,
   1GB) ter-mount ke `/data`. Itu tandanya data sudah aman.

> Sudah pernah deploy duluan pakai plan free? Ganti instance type-nya ke
> **Starter** lewat **Settings → Instance Type** di dashboard service, lalu
> redeploy (Manual Deploy → Deploy latest commit) supaya `render.yaml`
> yang baru (dengan blok disk) ikut diproses dan disknya benar-benar dibuat.

### Opsi B — Railway.app
1. New Project → Deploy from GitHub repo.
2. Tambah **Volume**, mount ke `/data`.
3. Set environment variables:
   - `NODE_ENV = production`
   - `JWT_SECRET = <string acak panjang>`
   - `DB_PATH = /data/turu.db`
4. Buka Shell/terminal service → `npm run seed`.

### Opsi C — VPS sendiri (kontrol penuh)
```bash
npm install
npm run seed
npm install -g pm2       # penjaga proses biar auto-restart
pm2 start src/server.js --name turu-clock
pm2 save && pm2 startup  # jalan otomatis saat server reboot
```
Disarankan pasang Nginx + HTTPS (mis. Caddy/Let's Encrypt) di depannya.

> **Penting soal database:** SQLite disimpan sebagai file di `DB_PATH`. Di host
> gratis tanpa persistent disk, filesystem bisa ter-reset dan data hilang.
> Karena itu Opsi A & B memakai disk/volume. Set `DB_PATH` ke folder disk itu.

---

## 🔧 Environment variables

Salin `.env.example` jadi `.env` lalu sesuaikan.

| Variabel      | Fungsi                                             | Default            |
|---------------|----------------------------------------------------|--------------------|
| `PORT`        | Port server                                        | `3000`             |
| `JWT_SECRET`  | Kunci token login — **wajib ganti di produksi**    | (tidak aman)       |
| `DB_PATH`     | Lokasi file database SQLite                         | `./data/turu.db`   |
| `NODE_ENV`    | `production` saat online (cookie HTTPS secure)      | `development`      |
| `ADMIN_USER`  | Username admin awal (dipakai `npm run seed`)        | `admin`            |
| `ADMIN_NAME`  | Nama admin awal                                    | `Administrator`    |
| `ADMIN_PASS`  | Password admin awal                                | `turu1234`         |

Generate `JWT_SECRET` acak:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 🗂️ Struktur proyek

```
turu-clock/
├── src/
│   ├── server.js     # server Express + semua route API
│   ├── db.js         # koneksi SQLite + skema tabel
│   ├── auth.js       # hash password, token JWT, middleware
│   ├── time.js       # helper waktu Taiwan (UTC+8)
│   └── seed.js       # buat admin pertama
├── public/
│   ├── index.html    # halaman pekerja (clock in/out)
│   ├── admin.html    # halaman admin
│   ├── css/style.css
│   └── js/app.js, admin.js
├── render.yaml       # blueprint deploy Render
├── Procfile
├── .env.example
└── package.json
```

---

## 📡 Ringkasan API

| Method | Endpoint                       | Akses   | Fungsi                          |
|--------|--------------------------------|---------|---------------------------------|
| POST   | `/api/auth/login`              | publik  | Login                           |
| POST   | `/api/auth/logout`             | publik  | Logout                          |
| GET    | `/api/auth/me`                 | login   | Data user sekarang              |
| POST   | `/api/auth/change-password`    | login   | Ganti password sendiri          |
| GET    | `/api/clock/status`            | login   | Sesi berjalan                   |
| POST   | `/api/clock/in`                | login   | Clock in (`{job:"LIVE"|"ADMIN"}`)|
| POST   | `/api/clock/out`               | login   | Clock out                       |
| GET    | `/api/dashboard/today`         | login   | Papan LIVE & ADMIN hari ini     |
| GET    | `/api/records`                 | login   | Riwayat (worker: miliknya saja) |
| GET    | `/api/records/export.csv`      | admin   | Export CSV                      |
| PUT    | `/api/records/:id`             | admin   | Edit catatan                    |
| DELETE | `/api/records/:id`             | admin   | Hapus catatan                   |
| GET    | `/api/summary`                 | admin   | Ringkasan jam per pekerja       |
| GET    | `/api/members`                 | admin   | Daftar member                   |
| POST   | `/api/members`                 | admin   | Tambah member                   |
| PUT    | `/api/members/:id`             | admin   | Edit member                     |
| POST   | `/api/members/:id/password`    | admin   | Reset password member           |
| DELETE | `/api/members/:id`             | admin   | Hapus member                    |

---

## 🔐 Catatan keamanan

- Ganti `JWT_SECRET` dengan string acak panjang di produksi.
- Ganti password admin default setelah login pertama.
- Selalu jalankan di belakang HTTPS saat online (`NODE_ENV=production`).
