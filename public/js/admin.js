<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <title>TURU.TW — Admin</title>
  <meta name="theme-color" content="#FF6FA5" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&family=Quicksand:wght@500;600;700&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/style.css" />
</head>
<body>

  <!-- LOGIN admin -->
  <section id="loginView">
    <div class="wrap">
      <div class="login-hero">
        <div class="mark"><span class="dot"></span> TURU<span style="color:var(--muted)">.TW</span></div>
        <p>Login admin</p>
      </div>
      <div class="card">
        <div class="field"><label>Username</label><input id="lgUser" type="text" autocapitalize="none" /></div>
        <div class="field"><label>Password</label><input id="lgPass" type="password" /></div>
        <button class="btn block" id="lgBtn">Masuk</button>
      </div>
      <div class="linkrow"><a href="/">← Halaman clock in pekerja</a></div>
    </div>
  </section>

  <!-- APP admin -->
  <section id="adminView" class="hidden">
    <div class="topbar">
      <div class="topbar-inner">
        <div class="brand"><span class="dot"></span> TURU <small>ADMIN</small></div>
        <div class="spacer"></div>
        <div class="who"><b id="meName">—</b></div>
        <a class="btn ghost small" href="/">Clock in</a>
        <button class="btn ghost small" id="logoutBtn">Keluar</button>
      </div>
    </div>

    <div class="wrap wrap-wide">
      <div class="tabs">
        <button class="tab active" data-tab="dash">Dashboard hari ini</button>
        <button class="tab" data-tab="hist">Riwayat</button>
        <button class="tab" data-tab="sum">Ringkasan jam</button>
        <button class="tab" data-tab="mem">Member</button>
        <button class="tab" data-tab="log">Log aktivitas</button>
      </div>

      <!-- DASHBOARD -->
      <div id="tab-dash">
        <div class="toolbar">
          <div class="field">
            <label>Tanggal</label>
            <input type="date" id="dashDate" />
          </div>
          <button class="btn outline small" id="dashRefresh">Muat ulang</button>
          <div class="spacer" style="flex:1"></div>
          <div class="muted" id="dashClock" style="font-family:var(--font-mono)"></div>
        </div>
        <div class="board-grid">
          <div class="board">
            <div class="board-head LIVE">
              <div class="t">🔴 LIVE</div>
              <div class="stat"><b id="liveActive">0</b> aktif · <span id="liveTotal">0</span> sesi</div>
            </div>
            <div class="board-body" id="liveBody"></div>
          </div>
          <div class="board">
            <div class="board-head ADMIN">
              <div class="t">🗂️ ADMIN</div>
              <div class="stat"><b id="admActive">0</b> aktif · <span id="admTotal">0</span> sesi</div>
            </div>
            <div class="board-body" id="admBody"></div>
          </div>
        </div>
      </div>

      <!-- RIWAYAT -->
      <div id="tab-hist" class="hidden">
        <div class="toolbar">
          <div class="field"><label>Dari</label><input type="date" id="hFrom" /></div>
          <div class="field"><label>Sampai</label><input type="date" id="hTo" /></div>
          <div class="field"><label>Member</label><select id="hUser"><option value="">Semua</option></select></div>
          <div class="field"><label>Pekerjaan</label><select id="hJob"><option value="">Semua</option><option value="LIVE">LIVE</option><option value="ADMIN">ADMIN</option></select></div>
          <button class="btn small" id="hApply">Terapkan</button>
          <button class="btn outline small" id="hCsv">Export CSV</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th>Pekerjaan</th><th>Tanggal</th><th>Masuk</th><th>Keluar</th><th class="right">Durasi</th><th>Catatan</th><th class="right">Bonus</th><th class="right">Resi</th><th></th></tr></thead>
            <tbody id="histBody"></tbody>
          </table>
        </div>
      </div>

      <!-- RINGKASAN -->
      <div id="tab-sum" class="hidden">
        <div class="toolbar">
          <div class="field"><label>Dari</label><input type="date" id="sFrom" /></div>
          <div class="field"><label>Sampai</label><input type="date" id="sTo" /></div>
          <button class="btn small" id="sApply">Terapkan</button>
          <button class="btn outline small" id="sBulanIni">Bulan ini</button>
          <button class="btn outline small" id="sCsv">Export CSV</button>
        </div>
        <div class="lock-bar hidden" id="lockBar">
          <div class="lock-status" id="lockStatusText"></div>
          <button class="btn small" id="lockBtn">🔒 Kunci bulan ini</button>
          <button class="btn outline small hidden" id="unlockBtn">Buka kunci</button>
        </div>
        <div class="kpi-row" id="sumKpi"></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th class="right">Jam LIVE</th><th class="right">Sesi LIVE</th><th class="right">Jam ADMIN</th><th class="right">Sesi ADMIN</th><th class="right">Total Jam</th><th class="right">Gaji LIVE</th><th class="right">Gaji ADMIN</th><th class="right">Bonus</th><th class="right">Resi</th><th class="right">Bonus Resi</th><th class="right">Total Gaji</th></tr></thead>
            <tbody id="sumBody"></tbody>
          </table>
        </div>
      </div>

      <!-- LOG AKTIVITAS -->
      <div id="tab-log" class="hidden">
        <div class="toolbar">
          <button class="btn outline small" id="logRefresh">Muat ulang</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Waktu</th><th>Admin</th><th>Tipe</th><th>Aksi</th><th>Perubahan</th></tr></thead>
            <tbody id="logBody"></tbody>
          </table>
        </div>
      </div>

      <!-- MEMBER -->
      <div id="tab-mem" class="hidden">
        <div class="toolbar">
          <button class="btn small" id="memAdd">+ Tambah member</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Status</th><th class="right">Gaji LIVE</th><th class="right">Gaji ADMIN</th><th></th></tr></thead>
            <tbody id="memBody"></tbody>
          </table>
        </div>
      </div>

    </div>
  </section>

  <div id="toast"></div>
  <div id="modalRoot"></div>

  <script src="/js/admin.js"></script>
</body>
</html>
