'use strict';

// TURU.TW ada di Taiwan. Taiwan pakai UTC+8 sepanjang tahun (tanpa DST),
// jadi offset tetap +8 jam. Semua timestamp disimpan dalam UTC (ISO),
// tapi "hari kerja" dihitung menurut jam Taiwan.

const TW_OFFSET_MIN = 8 * 60; // menit

// Ambil komponen tanggal (Y-M-D) menurut jam Taiwan dari sebuah Date UTC.
function taiwanDateString(date = new Date()) {
  const tw = new Date(date.getTime() + TW_OFFSET_MIN * 60 * 1000);
  const y = tw.getUTCFullYear();
  const m = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const d = String(tw.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Batas awal & akhir sebuah tanggal Taiwan, dikembalikan dalam ISO UTC.
// dateStr format 'YYYY-MM-DD'. Dipakai untuk query rentang harian.
function taiwanDayRangeUTC(dateStr) {
  const start = new Date(`${dateStr}T00:00:00.000+08:00`);
  const end = new Date(`${dateStr}T23:59:59.999+08:00`);
  return { startUTC: start.toISOString(), endUTC: end.toISOString() };
}

// Rentang UTC untuk rentang tanggal Taiwan [fromStr .. toStr] inklusif.
function taiwanRangeUTC(fromStr, toStr) {
  const start = new Date(`${fromStr}T00:00:00.000+08:00`);
  const end = new Date(`${toStr}T23:59:59.999+08:00`);
  return { startUTC: start.toISOString(), endUTC: end.toISOString() };
}

// Bulan berjalan (YYYY-MM) menurut jam Taiwan.
function taiwanMonthString(date = new Date()) {
  const tw = new Date(date.getTime() + TW_OFFSET_MIN * 60 * 1000);
  const y = tw.getUTCFullYear();
  const m = String(tw.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Batas awal & akhir sebulan penuh (YYYY-MM) menurut jam Taiwan, dalam ISO UTC.
function taiwanMonthRangeUTC(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const firstDay = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDate = new Date(Date.UTC(y, m, 0)).getUTCDate(); // jumlah hari di bulan ini
  const lastDay = `${y}-${String(m).padStart(2, '0')}-${String(lastDate).padStart(2, '0')}`;
  return taiwanRangeUTC(firstDay, lastDay);
}

module.exports = {
  TW_OFFSET_MIN,
  taiwanDateString,
  taiwanDayRangeUTC,
  taiwanRangeUTC,
  taiwanMonthString,
  taiwanMonthRangeUTC,
};
