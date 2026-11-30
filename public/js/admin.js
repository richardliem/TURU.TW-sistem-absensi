'use strict';

// ---------- Helper ----------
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
  t.textContent = msg; t.className = 'show ' + type;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ''; }, 2600);
}
const TW = { timeZone: 'Asia/Taipei' };
const twHM = (iso) => new Intl.DateTimeFormat('id-ID', { ...TW, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const twDay = (iso) => new Intl.DateTimeFormat('id-ID', { ...TW, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
function dur(min) { if (min == null) return '—'; const h = Math.floor(min / 60), m = min % 60; return h > 0 ? `${h}j ${m}m` : `${m}m`; }
function elapsed(fromISO) {
  let s = Math.max(0, Math.floor((Date.now() - new Date(fromISO)) / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return `${h}:${m}`;
}
function initials(name) { return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase(); }
function fmtMoney(n) { return '$' + Number(n || 0).toFixed(2); }
function todayTW() {
  const p = new Intl.DateTimeFormat('en-CA', { ...TW, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // YYYY-MM-DD
}
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

let me = null;
let membersCache = [];

// ---------- Login ----------
async function doLogin() {
  try {
    const { user } = await api('/api/auth/login', { method: 'POST', body: {
      username: document.getElementById('lgUser').value, password: document.getElementById('lgPass').value } });
    if (user.role !== 'admin') { toast('Akun ini bukan admin', 'err'); return; }
    me = user; enterApp();
  } catch (e) { toast(e.message, 'err'); }
}
document.getElementById('lgBtn').addEventListener('click', doLogin);
document.getElementById('lgPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); location.reload();
});

// ---------- Tabs ----------
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    ['dash', 'hist', 'sum', 'mem', 'log'].forEach((id) => document.getElementById('tab-' + id).classList.add('hidden'));
    const name = tab.dataset.tab;
    document.getElementById('tab-' + name).classList.remove('hidden');
    if (name === 'dash') loadDash();
    if (name === 'hist') loadHist();
    if (name === 'sum') loadSum();
    if (name === 'mem') loadMembers();
    if (name === 'log') loadAuditLog();
  });
});

// ============ DASHBOARD ============
async function loadDash() {
  const date = document.getElementById('dashDate').value || todayTW();
  const d = await api('/api/dashboard/today?date=' + date);
  renderBoard('live', d.LIVE);
  renderBoard('adm', d.ADMIN);
  document.getElementById('liveActive').textContent = d.LIVE.aktif;
  document.getElementById('liveTotal').textContent = d.LIVE.total;
  document.getElementById('admActive').textContent = d.ADMIN.aktif;
  document.getElementById('admTotal').textContent = d.ADMIN.total;
}
// Sesi terbuka yang jalan kelamaan kemungkinan besar lupa di-clock-out.
// Ini cuma peringatan visual buat admin — TIDAK auto clock-out siapa pun.
const LONG_SESSION_WARN_H = 8;
const LONG_SESSION_EXTREME_H = 14;
function longSessionClass(clockInISO) {
  const hours = (Date.now() - new Date(clockInISO)) / 3600000;
  if (hours >= LONG_SESSION_EXTREME_H) return 'warn-extreme';
  if (hours >= LONG_SESSION_WARN_H) return 'warn-long';
  return '';
}
function longSessionFlag(clockInISO) {
  const hours = (Date.now() - new Date(clockInISO)) / 3600000;
  if (hours >= LONG_SESSION_EXTREME_H) return '<div class="long-flag extreme">⚠️ SANGAT LAMA, CEK!</div>';
  if (hours >= LONG_SESSION_WARN_H) return '<div class="long-flag warn">⏱️ sudah lama jalan</div>';
  return '';
}
function renderBoard(prefix, data) {
  const body = document.getElementById(prefix + 'Body');
  if (!data.records.length) { body.innerHTML = '<div class="empty">Belum ada yang clock in.</div>'; return; }
  body.innerHTML = data.records.map((r) => `
    <div class="person ${r.clock_out ? '' : longSessionClass(r.clock_in)}">
      <div class="avatar">${initials(r.user_name)}</div>
      <div class="info">
        <div class="n">${esc(r.user_name)}</div>
        <div class="s">${twHM(r.clock_in)} ${r.clock_out ? '— ' + twHM(r.clock_out) : ''}</div>
        ${r.clock_out ? '' : longSessionFlag(r.clock_in)}
      </div>
      ${r.clock_out
        ? `<div class="dur">${dur(r.duration_minutes)}</div>`
        : `<div class="badge-live"><span class="blink"></span>LIVE</div><div class="dur" data-since="${r.clock_in}">${elapsed(r.clock_in)}</div>`}
    </div>`).join('');
}
document.getElementById('dashRefresh').addEventListener('click', loadDash);
document.getElementById('dashDate').addEventListener('change', loadDash);
// timer jam + durasi berjalan di dashboard
setInterval(() => {
  const c = document.getElementById('dashClock');
  if (c) c.textContent = new Intl.DateTimeFormat('id-ID', { ...TW, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date()) + ' Taiwan';
  document.querySelectorAll('[data-since]').forEach((el) => {
    el.textContent = elapsed(el.dataset.since);
    const person = el.closest('.person');
    if (person) {
      person.classList.remove('warn-long', 'warn-extreme');
      const cls = longSessionClass(el.dataset.since);
      if (cls) person.classList.add(cls);
    }
  });
}, 1000);

// ============ RIWAYAT ============
function fillUserSelect(sel, withAll = true) {
  sel.innerHTML = (withAll ? '<option value="">Semua</option>' : '') +
    membersCache.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
}
async function loadHist() {
  if (!membersCache.length) { const { members } = await api('/api/members'); membersCache = members; fillUserSelect(document.getElementById('hUser')); }
  if (!document.getElementById('hFrom').value) { document.getElementById('hFrom').value = todayTW(); document.getElementById('hTo').value = todayTW(); }
  const q = new URLSearchParams({
    from: document.getElementById('hFrom').value,
    to: document.getElementById('hTo').value,
  });
  if (document.getElementById('hUser').value) q.set('user_id', document.getElementById('hUser').value);
  if (document.getElementById('hJob').value) q.set('job', document.getElementById('hJob').value);

  const { records } = await api('/api/records?' + q.toString());
  const body = document.getElementById('histBody');
  if (!records.length) { body.innerHTML = '<tr><td colspan="10" class="empty">Tidak ada data.</td></tr>'; return; }
  body.innerHTML = records.map((r) => `
    <tr>
      <td>${esc(r.user_name)}</td>
      <td><span class="pill ${r.job}">${r.job}</span></td>
      <td class="mono">${twDay(r.clock_in)}</td>
      <td class="mono">${twHM(r.clock_in)}</td>
      <td class="mono">${r.clock_out ? twHM(r.clock_out) : '<span class="muted">berjalan</span>'}</td>
      <td class="right mono">${dur(r.duration_minutes)}</td>
      <td class="muted">${esc(r.note || '')}</td>
      <td class="right mono">${r.bonus ? fmtMoney(r.bonus) : '<span class="muted">—</span>'}</td>
      <td class="right mono">${r.resi ? r.resi : '<span class="muted">—</span>'}</td>
      <td><div class="row-actions">
        <button class="icon-btn" data-edit="${r.id}">✏️</button>
        <button class="icon-btn del" data-del="${r.id}">🗑️</button>
      </div></td>
    </tr>`).join('');

  body.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => editRecord(records.find((x) => x.id == b.dataset.edit)));
  body.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Hapus catatan ini?')) return;
    try { await api('/api/records/' + b.dataset.del, { method: 'DELETE' }); toast('Dihapus', 'ok'); loadHist(); }
    catch (e) { toast(e.message, 'err'); }
  });
}
document.getElementById('hApply').addEventListener('click', loadHist);
document.getElementById('hCsv').addEventListener('click', () => {
  const q = new URLSearchParams({ from: document.getElementById('hFrom').value || todayTW(), to: document.getElementById('hTo').value || todayTW() });
  window.open('/api/records/export.csv?' + q.toString(), '_blank');
});

// datetime-local butuh format lokal Taiwan; kita konversi ISO <-> input
function isoToLocalInput(iso) {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { ...TW, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  const g = (t) => parts.find((p) => p.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}
function localInputToISO(v) {
  if (!v) return null;
  return new Date(v + ':00+08:00').toISOString(); // input dianggap jam Taiwan
}
function editRecord(r) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div class="modal-bg" id="mbg"><div class="modal">
      <div class="modal-head">Edit catatan <button class="close-x" id="mx">×</button></div>
      <div class="modal-body">
        <div class="field"><label>Pekerjaan</label>
          <select id="eJob"><option value="LIVE" ${r.job === 'LIVE' ? 'selected' : ''}>LIVE</option><option value="ADMIN" ${r.job === 'ADMIN' ? 'selected' : ''}>ADMIN</option></select></div>
        <div class="field"><label>Clock in (jam Taiwan)</label><input type="datetime-local" id="eIn" value="${isoToLocalInput(r.clock_in)}"></div>
        <div class="field"><label>Clock out (kosongkan = masih berjalan)</label><input type="datetime-local" id="eOut" value="${isoToLocalInput(r.clock_out)}"></div>
        <div class="field"><label>Catatan</label><input type="text" id="eNote" value="${esc(r.note || '')}"></div>
        <div class="field"><label>Bonus ($)</label><input type="number" min="0" step="0.01" id="eBonus" value="${r.bonus || 0}"></div>
        <div class="field"><label>Jumlah resi</label><input type="number" min="0" step="1" id="eResi" value="${r.resi || 0}"></div>
      </div>
      <div class="modal-foot"><button class="btn outline" id="eCancel">Batal</button><button class="btn" id="eSave">Simpan</button></div>
    </div></div>`;
  const close = () => root.innerHTML = '';
  document.getElementById('mx').onclick = close; document.getElementById('eCancel').onclick = close;
  document.getElementById('mbg').onclick = (ev) => { if (ev.target.id === 'mbg') close(); };
  document.getElementById('eSave').onclick = async () => {
    try {
      await api('/api/records/' + r.id, { method: 'PUT', body: {
        job: document.getElementById('eJob').value,
        clock_in: localInputToISO(document.getElementById('eIn').value),
        clock_out: localInputToISO(document.getElementById('eOut').value),
        note: document.getElementById('eNote').value,
        bonus: document.getElementById('eBonus').value,
        resi: document.getElementById('eResi').value,
      } });
      toast('Tersimpan', 'ok'); close(); loadHist();
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ============ RINGKASAN + REKAP GAJI ============
let currentSumMonth = null; // 'YYYY-MM' kalau rentang yang dipilih pas 1 bulan penuh, else null

// Kunci gajian cuma masuk akal per bulan kalender penuh — cek apakah
// from/to yang dipilih persis tanggal 1 s/d akhir bulan yang sama.
function monthFromRange(from, to) {
  if (!from || !to) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  if (fd !== 1) return null;
  const lastDate = new Date(Date.UTC(fy, fm, 0)).getUTCDate();
  const expected = `${fy}-${String(fm).padStart(2, '0')}-${String(lastDate).padStart(2, '0')}`;
  return to === expected ? `${fy}-${String(fm).padStart(2, '0')}` : null;
}

function renderLockBar(month, lock) {
  const bar = document.getElementById('lockBar');
  const text = document.getElementById('lockStatusText');
  const lockBtn = document.getElementById('lockBtn');
  const unlockBtn = document.getElementById('unlockBtn');
  if (!month) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  if (lock) {
    text.textContent = `🔒 ${month} dikunci ${twDay(lock.locked_at)} ${twHM(lock.locked_at)} oleh ${lock.locked_by_name || '—'}`;
    text.className = 'lock-status locked';
    lockBtn.classList.add('hidden');
    unlockBtn.classList.remove('hidden');
  } else {
    text.textContent = `Bulan ${month} belum dikunci.`;
    text.className = 'lock-status';
    lockBtn.classList.remove('hidden');
    unlockBtn.classList.add('hidden');
  }
}

async function loadSum() {
  if (!document.getElementById('sFrom').value) {
    // default: 7 hari terakhir
    const to = todayTW();
    const from = new Intl.DateTimeFormat('en-CA', { ...TW }).format(new Date(Date.now() - 6 * 864e5));
    document.getElementById('sFrom').value = from; document.getElementById('sTo').value = to;
  }
  const from = document.getElementById('sFrom').value;
  const to = document.getElementById('sTo').value;
  currentSumMonth = monthFromRange(from, to);
  const q = currentSumMonth ? new URLSearchParams({ month: currentSumMonth }) : new URLSearchParams({ from, to });
  const { summary, lock } = await api('/api/summary?' + q.toString());
  renderLockBar(currentSumMonth, lock);

  const totLive = summary.reduce((s, r) => s + r.LIVE, 0);
  const totAdm = summary.reduce((s, r) => s + r.ADMIN, 0);
  const totGaji = summary.reduce((s, r) => s + r.totalGaji, 0);
  const totResi = summary.reduce((s, r) => s + (r.resi || 0), 0);
  document.getElementById('sumKpi').innerHTML = `
    <div class="kpi"><div class="label">Total jam LIVE</div><div class="value mono" style="color:var(--live)">${dur(totLive)}</div></div>
    <div class="kpi"><div class="label">Total jam ADMIN</div><div class="value mono" style="color:var(--admin)">${dur(totAdm)}</div></div>
    <div class="kpi"><div class="label">Total keseluruhan</div><div class="value mono">${dur(totLive + totAdm)}</div></div>
    <div class="kpi"><div class="label">Member aktif</div><div class="value">${summary.length}</div></div>
    <div class="kpi"><div class="label">Total resi</div><div class="value mono">${totResi}</div></div>
    <div class="kpi"><div class="label">Total gaji (+ bonus)</div><div class="value mono">${fmtMoney(totGaji)}</div></div>`;

  const body = document.getElementById('sumBody');
  body.innerHTML = summary.length ? summary.map((r) => `
    <tr><td>${esc(r.name)}${r.editedAfterLock ? '<span class="warn-badge" title="Ada catatan yang diubah setelah bulan ini dikunci">⚠️ diubah</span>' : ''}</td>
      <td class="right mono">${dur(r.LIVE)}</td>
      <td class="right mono">${r.sesiLive || 0}</td>
      <td class="right mono">${dur(r.ADMIN)}</td>
      <td class="right mono">${r.sesiAdmin || 0}</td>
      <td class="right mono">${dur(r.total)}</td>
      <td class="right mono">${fmtMoney(r.gajiLive)}</td>
      <td class="right mono">${fmtMoney(r.gajiAdmin)}</td>
      <td class="right mono">${fmtMoney(r.bonus)}</td>
      <td class="right mono">${r.resi || 0}</td>
      <td class="right mono">${fmtMoney(r.bonusResi)}</td>
      <td class="right mono"><b>${fmtMoney(r.totalGaji)}</b></td></tr>`).join('')
    : '<tr><td colspan="12" class="empty">Belum ada data pada rentang ini.</td></tr>';
}
document.getElementById('sApply').addEventListener('click', loadSum);
document.getElementById('sCsv').addEventListener('click', () => {
  const from = document.getElementById('sFrom').value || todayTW();
  const to = document.getElementById('sTo').value || todayTW();
  const month = monthFromRange(from, to);
  const q = month ? new URLSearchParams({ month }) : new URLSearchParams({ from, to });
  window.open('/api/summary/export.csv?' + q.toString(), '_blank');
});
document.getElementById('lockBtn').addEventListener('click', async () => {
  if (!currentSumMonth) return;
  if (!confirm(`Kunci periode gajian ${currentSumMonth}?\n\nIni kunci "lunak" — data tetap bisa diedit, tapi kalau ada yang diubah setelah ini, akan ditandai ⚠️ di rekap.`)) return;
  try { await api('/api/payroll/lock', { method: 'POST', body: { month: currentSumMonth } }); toast('Bulan dikunci', 'ok'); loadSum(); }
  catch (e) { toast(e.message, 'err'); }
});
document.getElementById('unlockBtn').addEventListener('click', async () => {
  if (!currentSumMonth) return;
  if (!confirm(`Buka kunci ${currentSumMonth}?`)) return;
  try { await api('/api/payroll/lock/' + currentSumMonth, { method: 'DELETE' }); toast('Kunci dibuka', 'ok'); loadSum(); }
  catch (e) { toast(e.message, 'err'); }
});
function monthBoundsTW(base = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { ...TW, year: 'numeric', month: '2-digit' }).formatToParts(base);
  const y = Number(parts.find((p) => p.type === 'year').value);
  const m = Number(parts.find((p) => p.type === 'month').value);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDate = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = `${y}-${String(m).padStart(2, '0')}-${String(lastDate).padStart(2, '0')}`;
  return { first, last };
}
document.getElementById('sBulanIni').addEventListener('click', () => {
  const { first, last } = monthBoundsTW();
  document.getElementById('sFrom').value = first;
  document.getElementById('sTo').value = last;
  loadSum();
});

// ============ MEMBER ============
async function loadMembers() {
  const { members } = await api('/api/members');
  membersCache = members;
  const body = document.getElementById('memBody');
  body.innerHTML = members.map((m) => `
    <tr>
      <td><b>${esc(m.name)}</b></td>
      <td class="mono">${esc(m.username)}</td>
      <td><span class="badge ${m.role}">${m.role}</span></td>
      <td><span class="badge ${m.active ? 'on' : 'off'}">${m.active ? 'aktif' : 'nonaktif'}</span></td>
      <td class="right"><span class="pill LIVE">${fmtMoney(m.rate_live)}</span></td>
      <td class="right"><span class="pill ADMIN">${fmtMoney(m.rate_admin)}</span></td>
      <td><div class="row-actions">
        <button class="icon-btn" data-edit="${m.id}">Edit</button>
        <button class="icon-btn" data-pass="${m.id}">Reset PW</button>
        <button class="icon-btn del" data-del="${m.id}">Hapus</button>
      </div></td>
    </tr>`).join('');

  body.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => memberModal(members.find((x) => x.id == b.dataset.edit)));
  body.querySelectorAll('[data-pass]').forEach((b) => b.onclick = () => resetPass(b.dataset.pass));
  body.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Hapus member ini beserta seluruh catatannya? Tidak bisa dibatalkan.')) return;
    try { await api('/api/members/' + b.dataset.del, { method: 'DELETE' }); toast('Member dihapus', 'ok'); loadMembers(); }
    catch (e) { toast(e.message, 'err'); }
  });
}
document.getElementById('memAdd').addEventListener('click', () => memberModal(null));

function memberModal(m) {
  const isNew = !m;
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div class="modal-bg" id="mbg"><div class="modal">
      <div class="modal-head">${isNew ? 'Tambah member' : 'Edit member'} <button class="close-x" id="mx">×</button></div>
      <div class="modal-body">
        <div class="field"><label>Nama lengkap</label><input id="mName" value="${esc(m?.name || '')}"></div>
        <div class="field"><label>Username</label><input id="mUser" autocapitalize="none" value="${esc(m?.username || '')}" ${isNew ? '' : 'disabled'}></div>
        ${isNew ? '<div class="field"><label>Password</label><input id="mPass" type="text" placeholder="min 6 karakter"></div>' : ''}
        <div class="field"><label>Peran</label>
          <select id="mRole"><option value="worker" ${m?.role === 'worker' ? 'selected' : ''}>Pekerja</option><option value="admin" ${m?.role === 'admin' ? 'selected' : ''}>Admin</option></select></div>
        ${isNew ? '' : `<div class="field"><label>Status</label><select id="mActive"><option value="1" ${m.active ? 'selected' : ''}>Aktif</option><option value="0" ${!m.active ? 'selected' : ''}>Nonaktif</option></select></div>`}
        <div class="field-row">
          <div class="field"><label>Gaji LIVE ($/jam)</label><input id="mRateLive" type="number" min="0" step="0.01" value="${m?.rate_live ?? 0}"></div>
          <div class="field"><label>Gaji ADMIN ($/jam)</label><input id="mRateAdmin" type="number" min="0" step="0.01" value="${m?.rate_admin ?? 0}"></div>
        </div>
      </div>
      <div class="modal-foot"><button class="btn outline" id="mCancel">Batal</button><button class="btn" id="mSave">Simpan</button></div>
    </div></div>`;
  const close = () => root.innerHTML = '';
  document.getElementById('mx').onclick = close; document.getElementById('mCancel').onclick = close;
  document.getElementById('mbg').onclick = (ev) => { if (ev.target.id === 'mbg') close(); };
  document.getElementById('mSave').onclick = async () => {
    try {
      if (isNew) {
        await api('/api/members', { method: 'POST', body: {
          name: document.getElementById('mName').value,
          username: document.getElementById('mUser').value,
          password: document.getElementById('mPass').value,
          role: document.getElementById('mRole').value,
          rate_live: document.getElementById('mRateLive').value,
          rate_admin: document.getElementById('mRateAdmin').value } });
        toast('Member ditambahkan', 'ok');
      } else {
        await api('/api/members/' + m.id, { method: 'PUT', body: {
          name: document.getElementById('mName').value,
          role: document.getElementById('mRole').value,
          active: document.getElementById('mActive').value === '1',
          rate_live: document.getElementById('mRateLive').value,
          rate_admin: document.getElementById('mRateAdmin').value } });
        toast('Tersimpan', 'ok');
      }
      close(); loadMembers();
    } catch (e) { toast(e.message, 'err'); }
  };
}
function resetPass(id) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div class="modal-bg" id="mbg"><div class="modal">
      <div class="modal-head">Reset password <button class="close-x" id="mx">×</button></div>
      <div class="modal-body"><div class="field"><label>Password baru</label><input id="rPass" type="text" placeholder="min 6 karakter"></div></div>
      <div class="modal-foot"><button class="btn outline" id="rCancel">Batal</button><button class="btn" id="rSave">Simpan</button></div>
    </div></div>`;
  const close = () => root.innerHTML = '';
  document.getElementById('mx').onclick = close; document.getElementById('rCancel').onclick = close;
  document.getElementById('mbg').onclick = (ev) => { if (ev.target.id === 'mbg') close(); };
  document.getElementById('rSave').onclick = async () => {
    try { await api('/api/members/' + id + '/password', { method: 'POST', body: { password: document.getElementById('rPass').value } });
      toast('Password direset', 'ok'); close(); } catch (e) { toast(e.message, 'err'); }
  };
}

// ============ LOG AKTIVITAS ============
const ENTITY_LABEL = { clock_record: 'Catatan absen', member: 'Member', payroll_lock: 'Kunci gajian' };
const ACTION_LABEL = { create: 'Tambah', update: 'Ubah', delete: 'Hapus', password_reset: 'Reset password' };
const FIELD_LABEL = {
  job: 'Pekerjaan', clock_in: 'Masuk', clock_out: 'Keluar', note: 'Catatan', bonus: 'Bonus', resi: 'Resi',
  name: 'Nama', role: 'Peran', active: 'Status', rate_live: 'Gaji LIVE', rate_admin: 'Gaji ADMIN',
};
const AUDIT_SKIP_FIELDS = ['id', 'user_id', 'created_at', 'updated_at', 'username', 'locked_by', 'locked_by_name', 'password_hash'];
function fmtAuditVal(key, v) {
  if (v == null || v === '') return '—';
  if (key === 'clock_in' || key === 'clock_out') return twDay(v) + ' ' + twHM(v);
  if (key === 'bonus' || key === 'rate_live' || key === 'rate_admin') return fmtMoney(v);
  if (key === 'active') return v ? 'aktif' : 'nonaktif';
  return String(v);
}
function diffFields(before, after) {
  if (!before || !after) return '';
  const changes = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (AUDIT_SKIP_FIELDS.includes(key)) continue;
    if (before[key] === after[key]) continue;
    const label = FIELD_LABEL[key] || key;
    changes.push(`${label}: ${fmtAuditVal(key, before[key])} → ${fmtAuditVal(key, after[key])}`);
  }
  return changes.join(', ');
}
async function loadAuditLog() {
  const { logs } = await api('/api/audit-log?limit=200');
  const body = document.getElementById('logBody');
  if (!logs.length) { body.innerHTML = '<tr><td colspan="5" class="empty">Belum ada aktivitas tercatat.</td></tr>'; return; }
  body.innerHTML = logs.map((l) => {
    const before = l.before_json ? JSON.parse(l.before_json) : null;
    const after = l.after_json ? JSON.parse(l.after_json) : null;
    let detail;
    if (l.entity_type === 'payroll_lock') {
      detail = after ? `Bulan ${after.month} dikunci` : (before ? `Bulan ${before.month} dibuka kuncinya` : '—');
    } else if (l.action === 'delete') {
      detail = 'Data dihapus';
    } else if (l.action === 'password_reset') {
      detail = '—';
    } else {
      detail = diffFields(before, after) || '—';
    }
    const createdISO = l.created_at.replace(' ', 'T') + 'Z';
    return `<tr>
      <td class="mono">${twDay(createdISO)} ${twHM(createdISO)}</td>
      <td>${esc(l.actor_name || '—')}</td>
      <td>${ENTITY_LABEL[l.entity_type] || l.entity_type}</td>
      <td>${ACTION_LABEL[l.action] || l.action}</td>
      <td class="muted">${esc(detail)}</td>
    </tr>`;
  }).join('');
}
document.getElementById('logRefresh').addEventListener('click', loadAuditLog);

// ---------- Boot ----------
function enterApp() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('adminView').classList.remove('hidden');
  document.getElementById('meName').textContent = me.name;
  document.getElementById('dashDate').value = todayTW();
  loadDash();
}
(async function boot() {
  try {
    const { user } = await api('/api/auth/me');
    if (user.role !== 'admin') { toast('Bukan admin — diarahkan ke halaman clock in', 'err'); setTimeout(() => location.href = '/', 1200); return; }
    me = user; enterApp();
  } catch { /* tampil login */ }
})();
