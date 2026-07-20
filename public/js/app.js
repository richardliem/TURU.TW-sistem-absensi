'use strict';

// ---------- Helper API ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan');
  return data;
}

function toast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show ' + type;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, 2600);
}

// ---------- Format waktu ----------
const TW = { timeZone: 'Asia/Taipei' };
function twClock(d = new Date()) {
  return new Intl.DateTimeFormat('id-ID', { ...TW, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
}
function twDate(d = new Date()) {
  return new Intl.DateTimeFormat('id-ID', { ...TW, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
function twHM(iso) {
  return new Intl.DateTimeFormat('id-ID', { ...TW, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}
function dur(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}
function elapsedHMS(fromISO) {
  let s = Math.max(0, Math.floor((Date.now() - new Date(fromISO)) / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${sec}`;
}

// ---------- State ----------
let me = null;
let openRecord = null;
let selectedJob = null;

// ---------- Jam besar (tick tiap detik) ----------
function tickClock() {
  document.getElementById('clkTime').textContent = twClock();
  document.getElementById('clkDate').textContent = twDate();
  if (openRecord) {
    document.getElementById('stRunning').textContent = elapsedHMS(openRecord.clock_in);
  }
}
setInterval(tickClock, 1000);

// ---------- Render status ----------
function renderStatus() {
  const box = document.getElementById('statusBox');
  const stState = document.getElementById('stState');
  const stJob = document.getElementById('stJob');
  const stRunning = document.getElementById('stRunning');
  const stSince = document.getElementById('stSince');
  const pickArea = document.getElementById('pickArea');
  const workingArea = document.getElementById('workingArea');

  if (openRecord) {
    box.className = 'status ' + (openRecord.job === 'LIVE' ? 'on-live' : 'on-admin');
    stState.textContent = 'SEDANG BEKERJA';
    stJob.textContent = openRecord.job;
    stRunning.classList.remove('hidden');
    stRunning.textContent = elapsedHMS(openRecord.clock_in);
    stSince.classList.remove('hidden');
    stSince.textContent = 'Mulai ' + twHM(openRecord.clock_in);
    pickArea.classList.add('hidden');
    workingArea.classList.remove('hidden');
  } else {
    box.className = 'status';
    stState.textContent = 'TIDAK BEKERJA';
    stJob.textContent = '—';
    stRunning.classList.add('hidden');
    stSince.classList.add('hidden');
    pickArea.classList.remove('hidden');
    workingArea.classList.add('hidden');
    // reset pilihan
    selectedJob = null;
    document.querySelectorAll('.job-btn').forEach((b) => b.classList.remove('sel'));
    const btn = document.getElementById('clockInBtn');
    btn.disabled = true; btn.textContent = 'Clock In'; btn.className = 'btn block';
  }
}

// ---------- Muat status & riwayat ----------
async function loadStatus() {
  const { open } = await api('/api/clock/status');
  openRecord = open;
  renderStatus();
}

async function loadMyToday() {
  const { records } = await api('/api/records'); // default: hari ini, milik sendiri
  const box = document.getElementById('myToday');
  if (!records.length) {
    box.innerHTML = '<div class="empty">Belum ada catatan hari ini.</div>';
    return;
  }
  box.innerHTML = records.map((r) => `
    <div class="rec">
      <span class="tag ${r.job}">${r.job}</span>
      <div class="times">
        <div class="range">${twHM(r.clock_in)} — ${r.clock_out ? twHM(r.clock_out) : '<span class="live-now">berjalan</span>'}</div>
      </div>
      <div class="dur">${r.clock_out ? dur(r.duration_minutes) : '•'}</div>
    </div>
  `).join('');
}

// ---------- Ringkasan bulan ini ----------
let summaryMonth = null; // 'YYYY-MM'

function twMonthString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { ...TW, year: 'numeric', month: '2-digit' }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  return `${y}-${m}`;
}
function monthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}
function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function loadMySummary() {
  if (!summaryMonth) summaryMonth = twMonthString();
  document.getElementById('sumMonthLabel').textContent = monthLabel(summaryMonth);
  const { summary } = await api('/api/summary?month=' + summaryMonth);
  const mine = summary[0] || { sesiLive: 0, LIVE: 0, sesiAdmin: 0, ADMIN: 0, total: 0 };
  document.getElementById('mySummaryKpi').innerHTML = `
    <div class="kpi"><div class="label">Sesi LIVE</div><div class="value mono" style="color:var(--live)">${mine.sesiLive || 0}</div></div>
    <div class="kpi"><div class="label">Jam LIVE</div><div class="value mono" style="color:var(--live)">${dur(mine.LIVE)}</div></div>
    <div class="kpi"><div class="label">Sesi ADMIN</div><div class="value mono" style="color:var(--admin)">${mine.sesiAdmin || 0}</div></div>
    <div class="kpi"><div class="label">Jam ADMIN</div><div class="value mono" style="color:var(--admin)">${dur(mine.ADMIN)}</div></div>
    <div class="kpi"><div class="label">Total jam</div><div class="value mono">${dur(mine.total)}</div></div>
  `;
}
document.getElementById('sumPrevMonth').addEventListener('click', () => {
  summaryMonth = shiftMonth(summaryMonth, -1);
  loadMySummary();
});
document.getElementById('sumNextMonth').addEventListener('click', () => {
  summaryMonth = shiftMonth(summaryMonth, 1);
  loadMySummary();
});

// ---------- Aksi clock ----------
document.querySelectorAll('.job-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedJob = btn.dataset.job;
    document.querySelectorAll('.job-btn').forEach((b) => b.classList.remove('sel'));
    btn.classList.add('sel');
    const cin = document.getElementById('clockInBtn');
    cin.disabled = false;
    cin.textContent = `Clock In sebagai ${selectedJob}`;
    cin.className = 'btn block ' + (selectedJob === 'LIVE' ? 'btn-live' : 'btn-admin');
  });
});

document.getElementById('clockInBtn').addEventListener('click', async () => {
  if (!selectedJob) return toast('Pilih pekerjaan dulu (LIVE / ADMIN)', 'err');
  try {
    await api('/api/clock/in', { method: 'POST', body: { job: selectedJob } });
    toast(`Clock in ${selectedJob} berhasil`, 'ok');
    await loadStatus();
    await loadMyToday();
  } catch (e) { toast(e.message, 'err'); }
});

document.getElementById('clockOutBtn').addEventListener('click', async () => {
  if (!confirm('Yakin mau clock out?')) return;
  try {
    const { record } = await api('/api/clock/out', { method: 'POST' });
    toast(`Clock out. Total ${dur(record.duration_minutes)}`, 'ok');
    await loadStatus();
    await loadMyToday();
    if (summaryMonth === twMonthString()) loadMySummary();
  } catch (e) { toast(e.message, 'err'); }
});

// ---------- Login / Logout ----------
async function doLogin() {
  const username = document.getElementById('lgUser').value;
  const password = document.getElementById('lgPass').value;
  if (!username || !password) return toast('Isi username & password', 'err');
  try {
    const { user } = await api('/api/auth/login', { method: 'POST', body: { username, password } });
    me = user;
    enterApp();
  } catch (e) { toast(e.message, 'err'); }
}
document.getElementById('lgBtn').addEventListener('click', doLogin);
document.getElementById('lgPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.reload();
});

// ---------- Ganti password ----------
document.getElementById('changePassLink').addEventListener('click', (e) => {
  e.preventDefault();
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div class="modal-bg" id="mbg">
      <div class="modal">
        <div class="modal-head">Ganti Password <button class="close-x" id="mx">×</button></div>
        <div class="modal-body">
          <div class="field"><label>Password lama</label><input type="password" id="pOld"></div>
          <div class="field"><label>Password baru</label><input type="password" id="pNew"></div>
        </div>
        <div class="modal-foot">
          <button class="btn outline" id="pCancel">Batal</button>
          <button class="btn" id="pSave">Simpan</button>
        </div>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('mx').onclick = close;
  document.getElementById('pCancel').onclick = close;
  document.getElementById('mbg').onclick = (ev) => { if (ev.target.id === 'mbg') close(); };
  document.getElementById('pSave').onclick = async () => {
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { old_password: document.getElementById('pOld').value, new_password: document.getElementById('pNew').value },
      });
      toast('Password diganti', 'ok'); close();
    } catch (e) { toast(e.message, 'err'); }
  };
});

// ---------- Masuk aplikasi ----------
function enterApp() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('clockView').classList.remove('hidden');
  document.getElementById('meName').textContent = me.name;
  if (me.role === 'admin') document.getElementById('adminLinkWrap').classList.remove('hidden');
  tickClock();
  loadStatus();
  loadMyToday();
  loadMySummary();
}

// ---------- Boot ----------
(async function boot() {
  tickClock();
  try {
    const { user } = await api('/api/auth/me');
    me = user;
    enterApp();
  } catch {
    // belum login → tampil login
  }
})();
