'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'burjo.sqlite');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/* ---------- SKEMA: 6 TABEL ERD ---------- */
db.exec(`
  CREATE TABLE IF NOT EXISTS pengguna (
    id_pengguna INTEGER PRIMARY KEY,
    nama TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    peran TEXT NOT NULL,
    aktif INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS meja (
    id_meja INTEGER PRIMARY KEY,
    kode_meja TEXT UNIQUE NOT NULL,
    token_qr TEXT UNIQUE NOT NULL,
    aktif INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS menu (
    id_menu INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_menu TEXT NOT NULL,
    kategori TEXT NOT NULL,
    harga INTEGER NOT NULL,
    tersedia INTEGER NOT NULL DEFAULT 1,
    cara_ubah TEXT NOT NULL,
    waktu_ubah_status TEXT NOT NULL,
    diubah_oleh TEXT NOT NULL,
    visual TEXT NOT NULL DEFAULT 'orakarik',
    populer INTEGER NOT NULL DEFAULT 0,
    gambar_url TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS pesanan (
    id_pesanan INTEGER PRIMARY KEY AUTOINCREMENT,
    kode TEXT UNIQUE NOT NULL,
    kanal TEXT NOT NULL,
    id_meja INTEGER REFERENCES meja(id_meja),
    nama_pelanggan TEXT NOT NULL DEFAULT '',
    jenis_layanan TEXT,
    catatan TEXT NOT NULL DEFAULT '',
    metode_bayar_pilihan TEXT,
    status TEXT NOT NULL,
    alasan_penolakan TEXT,
    id_penolak INTEGER,
    menu_penyebab_id INTEGER,
    waktu_pesan TEXT NOT NULL,
    riwayat_status TEXT NOT NULL,
    midtrans TEXT,
    jumlah_orang INTEGER NOT NULL DEFAULT 0,
    batas_bayar TEXT
  );
  CREATE TABLE IF NOT EXISTS detail_pesanan (
    id_detail INTEGER PRIMARY KEY AUTOINCREMENT,
    id_pesanan INTEGER NOT NULL REFERENCES pesanan(id_pesanan),
    id_menu INTEGER NOT NULL REFERENCES menu(id_menu),
    nama_menu_snapshot TEXT NOT NULL,
    kategori_snapshot TEXT NOT NULL,
    jumlah INTEGER NOT NULL,
    harga_satuan INTEGER NOT NULL,
    subtotal INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pembayaran (
    id_pembayaran INTEGER PRIMARY KEY AUTOINCREMENT,
    id_pesanan INTEGER UNIQUE NOT NULL REFERENCES pesanan(id_pesanan),
    id_pengguna INTEGER NOT NULL DEFAULT 0,
    metode TEXT NOT NULL,
    nominal INTEGER NOT NULL,
    waktu_bayar TEXT NOT NULL,
    catatan_bukti TEXT NOT NULL DEFAULT ''
  );
`);

// Migrasi aman untuk database lama yang belum memiliki kolom jumlah_orang / batas_bayar
const pesananCols = db.prepare('PRAGMA table_info(pesanan)').all();
if (!pesananCols.some(c => c.name === 'jumlah_orang')) {
  db.exec('ALTER TABLE pesanan ADD COLUMN jumlah_orang INTEGER NOT NULL DEFAULT 0');
}
if (!pesananCols.some(c => c.name === 'batas_bayar')) {
  db.exec('ALTER TABLE pesanan ADD COLUMN batas_bayar TEXT');
}
const menuCols = db.prepare('PRAGMA table_info(menu)').all();
if (!menuCols.some(c => c.name === 'gambar_url')) {
  db.exec("ALTER TABLE menu ADD COLUMN gambar_url TEXT NOT NULL DEFAULT ''");
}

const QRIS_PAY_TIMEOUT_MS = 10 * 60 * 1000; // 10 menit batas waktu bayar QRIS

// Backfill batas_bayar untuk pesanan MENUNGGU_BAYAR lama agar tetap punya timer 10 menit
(() => {
  const waiting = db.prepare("SELECT id_pesanan, waktu_pesan, riwayat_status FROM pesanan WHERE status = 'MENUNGGU_BAYAR' AND (batas_bayar IS NULL OR batas_bayar = '')").all();
  const upd = db.prepare('UPDATE pesanan SET batas_bayar = ? WHERE id_pesanan = ?');
  for (const row of waiting) {
    let baseMs = Date.now();
    try {
      const hist = JSON.parse(row.riwayat_status || '[]');
      const entry = [...hist].reverse().find(h => h.status === 'MENUNGGU_BAYAR' && h.waktu);
      if (entry) {
        const parsed = new Date(entry.waktu).getTime();
        if (Number.isFinite(parsed)) baseMs = parsed;
      }
    } catch (e) { /* abaikan */ }
    upd.run(new Date(baseMs + QRIS_PAY_TIMEOUT_MS).toISOString(), row.id_pesanan);
  }
})();

function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (e) { /* sudah di-rollback */ }
    throw err;
  }
}

const nowIso = () => new Date().toISOString();
const flag = v => (v ? 1 : 0);

/* ---------- DATA SEED (disalin dari prototipe SIM.html) ---------- */
function todayISOAt(h, m) { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); }

/* ---------- 44 MENU BURJO MANG KUSNADI ---------- */
function buildInitialMenuList() {
  const now = todayISOAt(7, 0);
  const raw = [
    { id: 1, nama: 'Indomie Tante', kat: 'Mie & Kwetiaw', harga: 7000, vis: 'indomie' },
    { id: 2, nama: 'Indomie Telor', kat: 'Mie & Kwetiaw', harga: 9000, vis: 'indomie', pop: true },
    { id: 3, nama: 'Indomie Jumbo', kat: 'Mie & Kwetiaw', harga: 13000, vis: 'indomie' },
    { id: 4, nama: 'Indomie Jumbo Telor', kat: 'Mie & Kwetiaw', harga: 16000, vis: 'indomie' },
    { id: 5, nama: 'Kwetiaw Goreng', kat: 'Mie & Kwetiaw', harga: 12000, vis: 'kwetiaw', pop: true },
    { id: 6, nama: 'Kwetiaw Rebus', kat: 'Mie & Kwetiaw', harga: 12000, vis: 'kwetiaw' },
    { id: 7, nama: 'Mie Dok-Dok', kat: 'Mie & Kwetiaw', harga: 11000, vis: 'kwetiaw', pop: true },
    { id: 8, nama: 'Mie Dok-Dok Special', kat: 'Mie & Kwetiaw', harga: 16000, vis: 'kwetiaw' },
    { id: 9, nama: 'Mie Tek-Tek', kat: 'Mie & Kwetiaw', harga: 11000, vis: 'kwetiaw' },
    { id: 10, nama: 'Mie Tek-Tek Special', kat: 'Mie & Kwetiaw', harga: 16000, vis: 'kwetiaw' },

    { id: 11, nama: 'Nasi Telor', kat: 'Aneka Nasi', harga: 8000, vis: 'orakarik' },
    { id: 12, nama: 'Nasi Telor Bali', kat: 'Aneka Nasi', harga: 9000, vis: 'ayambali' },
    { id: 13, nama: 'Nasi Telor Kecap', kat: 'Aneka Nasi', harga: 9000, vis: 'ayambali' },
    { id: 14, nama: 'Nasi Orak Arik Telur', kat: 'Aneka Nasi', harga: 10000, vis: 'orakarik', pop: true },
    { id: 15, nama: 'Nasi Orak Arik Telur Sosis', kat: 'Aneka Nasi', harga: 11000, vis: 'orakarik' },
    { id: 16, nama: 'Nasi Orak Arik Telur Bakso', kat: 'Aneka Nasi', harga: 11000, vis: 'orakarik' },
    { id: 17, nama: 'Nasi Orak Arik Ayam', kat: 'Aneka Nasi', harga: 12000, vis: 'orakarik' },
    { id: 18, nama: 'Nasi Orak Arik Ayam + Telor', kat: 'Aneka Nasi', harga: 16000, vis: 'orakarik' },
    { id: 19, nama: 'Nasi Ayam Bali', kat: 'Aneka Nasi', harga: 12000, vis: 'ayambali', pop: true },
    { id: 20, nama: 'Nasi Ayam Bali + Telor', kat: 'Aneka Nasi', harga: 16000, vis: 'ayambali' },
    { id: 21, nama: 'Nasi Orak Arik Gorengan', kat: 'Aneka Nasi', harga: 8000, vis: 'orakarik' },
    { id: 22, nama: 'Nasi Orak Arik Special', kat: 'Aneka Nasi', harga: 16000, vis: 'orakarik' },
    { id: 23, nama: 'Nasi Omelet', kat: 'Aneka Nasi', harga: 13000, vis: 'omelet', pop: true },
    { id: 24, nama: 'Nasi Sarden', kat: 'Aneka Nasi', harga: 9000, vis: 'ayambali', tersedia: false, cara: 'Otomatis setelah penolakan PG-010' },
    { id: 25, nama: 'Nasi Sarden Telur', kat: 'Aneka Nasi', harga: 13000, vis: 'ayambali' },

    { id: 26, nama: 'Nasi Goreng Telur', kat: 'Nasi Goreng', harga: 11000, vis: 'nasgor', pop: true },
    { id: 27, nama: 'Nasi Goreng Kampung', kat: 'Nasi Goreng', harga: 11000, vis: 'nasgor' },
    { id: 28, nama: 'Nasi Goreng Ayam', kat: 'Nasi Goreng', harga: 12000, vis: 'nasgor' },
    { id: 29, nama: 'Nasi Goreng Special', kat: 'Nasi Goreng', harga: 16000, vis: 'nasgor' },
    { id: 30, nama: 'Nasi Magelangan', kat: 'Nasi Goreng', harga: 12000, vis: 'nasgor', pop: true },
    { id: 31, nama: 'Nasi Magelangan Special', kat: 'Nasi Goreng', harga: 16000, vis: 'nasgor' },

    { id: 32, nama: 'Sprite Jawa', kat: 'Minuman', harga: 1000, vis: 'teh' },
    { id: 33, nama: 'Teh Tawar', kat: 'Minuman', harga: 2000, vis: 'teh' },
    { id: 34, nama: 'Teh Manis', kat: 'Minuman', harga: 3000, vis: 'teh', pop: true },
    { id: 35, nama: 'Jostea', kat: 'Minuman', harga: 4000, vis: 'teh' },
    { id: 36, nama: 'Hetea', kat: 'Minuman', harga: 4000, vis: 'teh' },
    { id: 37, nama: 'Nutrisari', kat: 'Minuman', harga: 4000, vis: 'jeruk' },
    { id: 38, nama: 'Jeruk', kat: 'Minuman', harga: 5000, vis: 'jeruk', pop: true },
    { id: 39, nama: 'Syrup', kat: 'Minuman', harga: 5000, vis: 'jeruk' },
    { id: 40, nama: 'Joshua', kat: 'Minuman', harga: 7000, vis: 'susu' },
    { id: 41, nama: 'Kubimsu', kat: 'Minuman', harga: 7000, vis: 'susu' },
    { id: 42, nama: 'Susi', kat: 'Minuman', harga: 7000, vis: 'susu' },
    { id: 43, nama: 'Nutsu', kat: 'Minuman', harga: 7000, vis: 'susu' },
    { id: 44, nama: 'Dancow', kat: 'Minuman', harga: 7000, vis: 'susu' }
  ];

  return raw.map(m => ({
    id_menu: m.id,
    nama_menu: m.nama,
    kategori: m.kat,
    harga: m.harga,
    tersedia: m.tersedia !== undefined ? m.tersedia : true,
    cara_ubah: m.cara || 'Diatur karyawan',
    waktu_ubah_status: now,
    diubah_oleh: m.tersedia === false ? 'Sistem' : 'Budi Santoso',
    visual: m.vis,
    populer: !!m.pop
  }));
}

/* ---------- SEED DATABASE (6 TABEL ERD SESUAI PERANCANGAN) ---------- */
function createSeedDatabase() {
  const pengguna = [
    { id_pengguna: 1, nama: 'Wahyu Nur Huda', username: 'wahyu', password_hash: 'pemilik123', peran: 'PEMILIK', aktif: true },
    { id_pengguna: 2, nama: 'Budi Santoso', username: 'kasir1', password_hash: 'karyawan123', peran: 'KARYAWAN', aktif: true },
    { id_pengguna: 3, nama: 'Dimas Pratama', username: 'kasir2', password_hash: 'karyawan123', peran: 'KARYAWAN', aktif: true }
  ];

  const meja = Array.from({ length: 11 }, (_, idx) => {
    const num = idx + 1;
    return {
      id_meja: num,
      kode_meja: `M${String(num).padStart(2, '0')}`,
      token_qr: `QR-${num}`,
      aktif: true
    };
  });

  const menu = buildInitialMenuList();
  const menuMap = Object.fromEntries(menu.map(m => [m.id_menu, m]));
  const pesanan = [];
  const detail_pesanan = [];
  const pembayaran = [];
  let nextOrderId = 1, nextDetailId = 1, nextPayId = 1;

  function seedOrder({ kode, kanal, id_meja = null, nama_pelanggan = '', jenis_layanan = null, catatan = '', status = 'SELESAI', hour, min, items, payMethod = 'CASH', metode_bayar_pilihan = null, alasan_penolakan = null, id_penolak = null, menu_penyebab_id = null }) {
    const id_pesanan = nextOrderId++;
    const waktu_pesan = todayISOAt(hour, min);
    const staffName = hour >= 17 ? 'Dimas Pratama' : 'Budi Santoso';
    const staffId = hour >= 17 ? 3 : 2;
    let total = 0;

    items.forEach(([id_menu, qty]) => {
      const m = menuMap[id_menu];
      const subtotal = m.harga * qty;
      total += subtotal;
      detail_pesanan.push({
        id_detail: nextDetailId++,
        id_pesanan,
        id_menu,
        nama_menu_snapshot: m.nama_menu,
        kategori_snapshot: m.kategori,
        jumlah: qty,
        harga_satuan: m.harga,
        subtotal
      });
    });

    const riwayat = [{ status: 'DITERIMA', waktu: waktu_pesan, oleh: kanal === 'KASIR' ? staffName : 'Pelanggan' }];

    if (['DIPROSES', 'SIAP', 'SELESAI'].includes(status)) {
      riwayat.push({ status: 'DIPROSES', waktu: todayISOAt(hour, Math.min(59, min + 2)), oleh: staffName });
    }
    if (['SIAP', 'SELESAI'].includes(status)) {
      riwayat.push({ status: 'SIAP', waktu: todayISOAt(hour, Math.min(59, min + 9)), oleh: staffName });
    }
    if (status === 'SELESAI') {
      const payTime = todayISOAt(hour, Math.min(59, min + 14));
      riwayat.push({ status: 'SELESAI', waktu: payTime, oleh: staffName });
      pembayaran.push({
        id_pembayaran: nextPayId++,
        id_pesanan,
        id_pengguna: staffId,
        metode: kanal === 'PRE_ORDER' ? 'QRIS' : payMethod,
        nominal: total,
        waktu_bayar: payTime,
        catatan_bukti: (kanal === 'PRE_ORDER' || payMethod === 'QRIS') ? 'QRIS terverifikasi' : 'Cash'
      });
    }
    if (status === 'DITOLAK') {
      riwayat.push({ status: 'DITOLAK', waktu: todayISOAt(hour, Math.min(59, min + 2)), oleh: staffName });
    }

    pesanan.push({
      id_pesanan, kode, kanal, id_meja, nama_pelanggan,
      jenis_layanan: kanal === 'PRE_ORDER' ? (jenis_layanan || 'DI_TEMPAT') : null,
      catatan,
      metode_bayar_pilihan: kanal === 'PRE_ORDER' ? 'QRIS' : (metode_bayar_pilihan || (kanal === 'QR_MEJA' ? (payMethod === 'QRIS' ? 'QRIS' : 'CASH') : null)),
      status, alasan_penolakan, id_penolak, menu_penyebab_id, waktu_pesan, riwayat_status: riwayat
    });
  }

  // 14 Pesanan Selesai (Cash & QRIS) — urutan kode rapat tanpa loncat
  seedOrder({ kode: 'PG-001', kanal: 'QR_MEJA', id_meja: 1, hour: 8, min: 15, items: [[2, 2], [34, 2]], payMethod: 'CASH' });
  seedOrder({ kode: 'PG-002', kanal: 'QR_MEJA', id_meja: 2, hour: 9, min: 30, items: [[14, 1], [34, 1]], payMethod: 'CASH' });
  seedOrder({ kode: 'KS-001', kanal: 'KASIR', nama_pelanggan: 'Bungkus', hour: 11, min: 45, items: [[26, 2], [34, 2]], payMethod: 'CASH' });
  seedOrder({ kode: 'PG-003', kanal: 'QR_MEJA', id_meja: 4, hour: 12, min: 20, items: [[19, 1], [38, 1], [2, 1]], payMethod: 'QRIS' });
  seedOrder({ kode: 'PO-001', kanal: 'PRE_ORDER', nama_pelanggan: 'Arif', jenis_layanan: 'DI_TEMPAT', hour: 12, min: 35, items: [[23, 2], [34, 2]], payMethod: 'QRIS' });
  seedOrder({ kode: 'PG-004', kanal: 'QR_MEJA', id_meja: 3, hour: 15, min: 10, items: [[7, 2], [44, 1], [34, 1]], payMethod: 'CASH' });
  seedOrder({ kode: 'PG-005', kanal: 'QR_MEJA', id_meja: 5, hour: 18, min: 5, items: [[26, 2], [2, 2], [34, 3]], payMethod: 'CASH' });
  seedOrder({ kode: 'PG-006', kanal: 'QR_MEJA', id_meja: 1, hour: 18, min: 25, items: [[14, 2], [5, 1], [34, 2]], payMethod: 'QRIS' });
  seedOrder({ kode: 'PO-002', kanal: 'PRE_ORDER', nama_pelanggan: 'Dina', jenis_layanan: 'DIBUNGKUS', hour: 18, min: 40, items: [[26, 1], [30, 1], [38, 2]], payMethod: 'QRIS' });
  seedOrder({ kode: 'PG-007', kanal: 'QR_MEJA', id_meja: 6, hour: 19, min: 10, items: [[2, 3], [34, 3]], payMethod: 'CASH' });
  seedOrder({ kode: 'KS-002', kanal: 'KASIR', nama_pelanggan: 'Bungkus', hour: 19, min: 35, items: [[14, 2], [26, 1], [34, 1]], payMethod: 'CASH' });
  seedOrder({ kode: 'PG-008', kanal: 'QR_MEJA', id_meja: 2, hour: 20, min: 0, items: [[2, 2], [14, 1], [40, 1], [34, 2]], payMethod: 'QRIS' });
  seedOrder({ kode: 'PG-009', kanal: 'QR_MEJA', id_meja: 4, hour: 20, min: 25, items: [[26, 2], [2, 1], [34, 2]], payMethod: 'CASH' });
  seedOrder({ kode: 'PO-003', kanal: 'PRE_ORDER', nama_pelanggan: 'Fajar', jenis_layanan: 'DI_TEMPAT', hour: 20, min: 35, items: [[7, 1], [29, 1], [44, 1]], payMethod: 'QRIS' });

  // 1 Pesanan Ditolak (otomatis nonaktifkan Nasi Sarden)
  seedOrder({
    kode: 'PG-010', kanal: 'QR_MEJA', id_meja: 5, hour: 19, min: 50,
    items: [[24, 1], [34, 1]], status: 'DITOLAK', metode_bayar_pilihan: 'CASH',
    alasan_penolakan: 'Nasi Sarden habis', id_penolak: 3, menu_penyebab_id: 24
  });

  // 4 Pesanan Aktif untuk Demo (mencakup DITERIMA, DIPROSES, SIAP)
  seedOrder({
    kode: 'PG-011', kanal: 'QR_MEJA', id_meja: 8, catatan: 'Pedas sedang',
    hour: 20, min: 48, items: [[2, 1], [34, 1]], status: 'DITERIMA', metode_bayar_pilihan: 'QRIS'
  });
  seedOrder({
    kode: 'PO-004', kanal: 'PRE_ORDER', nama_pelanggan: 'Rani', jenis_layanan: 'DIBUNGKUS',
    catatan: 'Sambal dipisah', hour: 20, min: 50, items: [[26, 1], [34, 1]], status: 'DITERIMA'
  });
  seedOrder({
    kode: 'PG-012', kanal: 'QR_MEJA', id_meja: 2,
    hour: 20, min: 40, items: [[14, 1], [34, 1]], status: 'DIPROSES', metode_bayar_pilihan: 'CASH'
  });
  seedOrder({
    kode: 'PO-005', kanal: 'PRE_ORDER', nama_pelanggan: 'Bima', jenis_layanan: 'DI_TEMPAT',
    hour: 20, min: 30, items: [[7, 1], [38, 1]], status: 'SIAP'
  });

  return {
    pengguna, meja, menu, pesanan, detail_pesanan, pembayaran,
    counters: { PG: 12, PO: 5, KS: 2, orderId: nextOrderId, detailId: nextDetailId, payId: nextPayId, menuId: 45 },
    customerOrderIds: []
  };
}

function insertSeed(s) {
  const insUser = db.prepare('INSERT INTO pengguna (id_pengguna, nama, username, password_hash, peran, aktif) VALUES (?, ?, ?, ?, ?, ?)');
  for (const u of s.pengguna) insUser.run(u.id_pengguna, u.nama, u.username, u.password_hash, u.peran, flag(u.aktif));

  const insMeja = db.prepare('INSERT INTO meja (id_meja, kode_meja, token_qr, aktif) VALUES (?, ?, ?, ?)');
  for (const m of s.meja) insMeja.run(m.id_meja, m.kode_meja, m.token_qr, flag(m.aktif));

  const insMenu = db.prepare('INSERT INTO menu (id_menu, nama_menu, kategori, harga, tersedia, cara_ubah, waktu_ubah_status, diubah_oleh, visual, populer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const m of s.menu) insMenu.run(m.id_menu, m.nama_menu, m.kategori, m.harga, flag(m.tersedia), m.cara_ubah, m.waktu_ubah_status, m.diubah_oleh, m.visual, flag(m.populer));

  const insOrder = db.prepare('INSERT INTO pesanan (id_pesanan, kode, kanal, id_meja, nama_pelanggan, jenis_layanan, catatan, metode_bayar_pilihan, status, alasan_penolakan, id_penolak, menu_penyebab_id, waktu_pesan, riwayat_status, midtrans) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)');
  for (const o of s.pesanan) {
    insOrder.run(
      o.id_pesanan, o.kode, o.kanal, o.id_meja ?? null, o.nama_pelanggan || '', o.jenis_layanan ?? null,
      o.catatan || '', o.metode_bayar_pilihan ?? null, o.status, o.alasan_penolakan ?? null,
      o.id_penolak ?? null, o.menu_penyebab_id ?? null, o.waktu_pesan, JSON.stringify(o.riwayat_status || [])
    );
  }

  const insDetail = db.prepare('INSERT INTO detail_pesanan (id_detail, id_pesanan, id_menu, nama_menu_snapshot, kategori_snapshot, jumlah, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const d of s.detail_pesanan) insDetail.run(d.id_detail, d.id_pesanan, d.id_menu, d.nama_menu_snapshot, d.kategori_snapshot, d.jumlah, d.harga_satuan, d.subtotal);

  const insPay = db.prepare('INSERT INTO pembayaran (id_pembayaran, id_pesanan, id_pengguna, metode, nominal, waktu_bayar, catatan_bukti) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const p of s.pembayaran) insPay.run(p.id_pembayaran, p.id_pesanan, p.id_pengguna, p.metode, p.nominal, p.waktu_bayar, p.catatan_bukti || '');
}

function resetDatabase() {
  tx(() => {
    db.exec('DELETE FROM pembayaran');
    db.exec('DELETE FROM detail_pesanan');
    db.exec('DELETE FROM pesanan');
    db.exec('DELETE FROM menu');
    db.exec('DELETE FROM meja');
    db.exec('DELETE FROM pengguna');
    db.exec("DELETE FROM sqlite_sequence");
    insertSeed(createSeedDatabase());
  });
}

if (db.prepare('SELECT COUNT(*) AS c FROM pengguna').get().c === 0) {
  tx(() => insertSeed(createSeedDatabase()));
}

/* ---------- FORMATTER ---------- */
const fmtMenu = r => ({ ...r, tersedia: !!r.tersedia, populer: !!r.populer, gambar_url: r.gambar_url || '' });
const fmtUser = r => ({ id_pengguna: r.id_pengguna, nama: r.nama, username: r.username, peran: r.peran, aktif: !!r.aktif });
const fmtMeja = r => ({ ...r, aktif: !!r.aktif });
const fmtOrder = r => ({
  ...r,
  riwayat_status: JSON.parse(r.riwayat_status || '[]'),
  midtrans: r.midtrans ? JSON.parse(r.midtrans) : null
});

function cleanIds(ids) {
  return [...new Set((ids || []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500);
}

// Format "id:kode" — id dianggap milik pembeli hanya jika kode pesanan cocok (aman setelah reset data demo)
function resolveOwnOrders(own) {
  const q = db.prepare('SELECT id_pesanan FROM pesanan WHERE id_pesanan = ? AND kode = ?');
  const ids = [];
  for (const pair of (own || []).slice(0, 200)) {
    const [idRaw, ...rest] = String(pair).split(':');
    const id = Number(idRaw);
    const kode = rest.join(':');
    if (Number.isInteger(id) && id > 0 && kode && q.get(id, kode)) ids.push(id);
  }
  return ids;
}

function selectByOrderIds(table, ids) {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  return db.prepare(`SELECT * FROM ${table} WHERE id_pesanan IN (${ph}) ORDER BY 1`).all(...ids);
}

function expireUnpaidQrisOrders() {
  const now = nowIso();
  const expiredRows = db.prepare(`
    SELECT p.* FROM pesanan p
    LEFT JOIN pembayaran pay ON pay.id_pesanan = p.id_pesanan
    WHERE p.status = 'MENUNGGU_BAYAR'
      AND pay.id_pembayaran IS NULL
      AND p.batas_bayar IS NOT NULL
      AND p.batas_bayar <= ?
  `).all(now);

  if (expiredRows.length === 0) return [];

  return tx(() => {
    const upd = db.prepare('UPDATE pesanan SET status = ?, alasan_penolakan = ?, batas_bayar = NULL, riwayat_status = ? WHERE id_pesanan = ? AND status = ?');
    const cancelledCodes = [];
    for (const o of expiredRows) {
      const nextHist = appendHistory(o, {
        status: 'DITOLAK',
        waktu: now,
        oleh: 'Sistem (Batas Waktu Bayar 10 Menit Habis)'
      });
      const res = upd.run('DITOLAK', 'Otomatis dibatalkan karena melewati batas waktu bayar QRIS 10 menit', nextHist, o.id_pesanan, 'MENUNGGU_BAYAR');
      if (res.changes > 0) cancelledCodes.push(o.kode);
    }
    return cancelledCodes;
  });
}

/* ---------- QUERY ---------- */
function getSnapshot({ all = false, own = [] } = {}) {
  expireUnpaidQrisOrders();
  const menu = db.prepare('SELECT * FROM menu ORDER BY id_menu').all().map(fmtMenu);
  const meja = db.prepare('SELECT * FROM meja ORDER BY id_meja').all().map(fmtMeja);
  const pengguna = all ? db.prepare('SELECT * FROM pengguna ORDER BY id_pengguna').all().map(fmtUser) : [];

  let pesanan, detail_pesanan, pembayaran;
  if (all) {
    pesanan = db.prepare('SELECT * FROM pesanan ORDER BY id_pesanan').all();
    detail_pesanan = db.prepare('SELECT * FROM detail_pesanan ORDER BY id_detail').all();
    pembayaran = db.prepare('SELECT * FROM pembayaran ORDER BY id_pembayaran').all();
  } else {
    const ids = resolveOwnOrders(own);
    pesanan = selectByOrderIds('pesanan', ids);
    detail_pesanan = selectByOrderIds('detail_pesanan', ids);
    pembayaran = selectByOrderIds('pembayaran', ids);
  }

  const occRows = db.prepare(
    "SELECT id_meja, SUM(jumlah_orang) AS people FROM pesanan WHERE id_meja IS NOT NULL AND jumlah_orang > 0 AND status IN ('DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP') GROUP BY id_meja"
  ).all();
  const table_occupancy = Object.fromEntries(occRows.map(r => [String(r.id_meja), Number(r.people) || 0]));
  const occupied_table_ids = occRows
    .filter(r => (Number(r.people) || 0) >= (Number(r.id_meja) === 5 ? 5 : 4))
    .map(r => Number(r.id_meja));

  return {
    pengguna, meja, menu,
    table_occupancy,
    occupied_table_ids,
    pesanan: pesanan.map(fmtOrder),
    detail_pesanan, pembayaran
  };
}

function getOrderBundle(id) {
  const row = db.prepare('SELECT * FROM pesanan WHERE id_pesanan = ?').get(id);
  if (!row) throw new ApiError(404, 'Pesanan tidak ditemukan.');
  return {
    order: fmtOrder(row),
    details: db.prepare('SELECT * FROM detail_pesanan WHERE id_pesanan = ? ORDER BY id_detail').all(id),
    payment: db.prepare('SELECT * FROM pembayaran WHERE id_pesanan = ?').get(id) || null
  };
}

function authenticateUser(username, password) {
  const u = db.prepare('SELECT * FROM pengguna WHERE username = ? AND aktif = 1').get(String(username || '').trim());
  if (!u || u.password_hash !== String(password || '').trim()) return null;
  return fmtUser(u);
}

/* ---------- PESANAN ---------- */
function quoteItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new ApiError(400, 'Pesanan masih kosong.');
  const merged = new Map();
  for (const it of items) {
    const id = Number(it && it.id_menu);
    const qty = Number(it && it.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty <= 0 || qty > 99) {
      throw new ApiError(400, 'Data item pesanan tidak valid.');
    }
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const getMenu = db.prepare('SELECT * FROM menu WHERE id_menu = ?');
  const lines = [];
  let total = 0;
  for (const [id, qty] of merged) {
    const m = getMenu.get(id);
    if (!m || !m.tersedia) throw new ApiError(409, `${m ? m.nama_menu : 'Menu'} sedang tidak tersedia.`);
    lines.push({ menu: m, qty, subtotal: m.harga * qty });
    total += m.harga * qty;
  }
  return { lines, total };
}

function nextOrderCode(prefix) {
  const row = db.prepare('SELECT MAX(CAST(SUBSTR(kode, 4) AS INTEGER)) AS n FROM pesanan WHERE kode LIKE ?').get(`${prefix}-%`);
  return `${prefix}-${String((row.n || 0) + 1).padStart(3, '0')}`;
}

function isMidtransOrderUsed(midtransOrderId) {
  const row = db.prepare('SELECT 1 AS used FROM pesanan WHERE midtrans LIKE ?').get(`%"order_id":${JSON.stringify(String(midtransOrderId))}%`);
  return !!row;
}

function createOrder(input) {
  const {
    kanal, id_meja = null, nama_pelanggan = '', jenis_layanan = null, catatan = '',
    metode_bayar_pilihan = null, items, actor_label = 'Pelanggan', midtrans_payment = null,
    jumlah_orang = null
  } = input;

  if (!['QR_MEJA', 'PRE_ORDER', 'KASIR'].includes(kanal)) throw new ApiError(400, 'Kanal pesanan tidak valid.');

  return tx(() => {
    const { lines, total } = quoteItems(items);

    let mejaId = null;
    if (kanal === 'QR_MEJA') {
      const t = db.prepare('SELECT * FROM meja WHERE id_meja = ? AND aktif = 1').get(Number(id_meja));
      if (!t) throw new ApiError(400, 'Meja QR tidak valid.');
      mejaId = t.id_meja;
    } else if (kanal === 'PRE_ORDER' && jenis_layanan !== 'DIBUNGKUS' && id_meja !== null && id_meja !== undefined && id_meja !== '') {
      const t = db.prepare('SELECT * FROM meja WHERE id_meja = ? AND aktif = 1').get(Number(id_meja));
      if (!t) throw new ApiError(400, 'Meja pilihan tidak valid.');
      mejaId = t.id_meja;
    }

    let peopleCount = 0;
    if (mejaId) {
      const maxCap = mejaId === 5 ? 5 : 4;
      const foodQty = lines
        .filter(l => l.menu.kategori !== 'Minuman')
        .reduce((s, l) => s + l.qty, 0);
      const maxByFood = Math.max(1, foodQty);
      const parsed = Math.round(Number(jumlah_orang));
      const requested = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;

      if (kanal === 'PRE_ORDER' && requested > maxByFood) {
        throw new ApiError(400, `Pesanan dengan ${foodQty} item makanan maksimal memesan ${maxByFood} kursi.`);
      }

      const currentOcc = Number(db.prepare(
        "SELECT COALESCE(SUM(jumlah_orang), 0) AS people FROM pesanan WHERE id_meja = ? AND jumlah_orang > 0 AND status IN ('DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP')"
      ).get(mejaId).people) || 0;
      const remaining = Math.max(0, maxCap - currentOcc);
      if (kanal === 'PRE_ORDER' && requested > remaining) {
        throw new ApiError(409, `Sisa kursi di Meja ${mejaId} tinggal ${remaining} kursi.`);
      }

      peopleCount = Math.min(maxCap, maxByFood, requested);
    }

    const prefix = kanal === 'QR_MEJA' ? 'PG' : (kanal === 'PRE_ORDER' ? 'PO' : 'KS');
    const kode = nextOrderCode(prefix);
    const waktu = nowIso();
    const riwayat = [{ status: 'DITERIMA', waktu, oleh: actor_label }];

    const pilihan = kanal === 'PRE_ORDER' ? 'QRIS'
      : (kanal === 'QR_MEJA' ? (metode_bayar_pilihan === 'QRIS' ? 'QRIS' : 'CASH') : null);
    const layanan = kanal === 'PRE_ORDER' ? (jenis_layanan === 'DIBUNGKUS' ? 'DIBUNGKUS' : 'DI_TEMPAT') : null;

    let payTime = null;
    let midtransJson = null;
    if (midtrans_payment) {
      const raw = midtrans_payment.settlement_time ? new Date(String(midtrans_payment.settlement_time).replace(' ', 'T')) : new Date();
      payTime = Number.isNaN(raw.getTime()) ? waktu : raw.toISOString();
      riwayat.push({ status: 'QRIS LUNAS', waktu: payTime, oleh: 'Sistem QRIS' });
      midtransJson = JSON.stringify({
        order_id: midtrans_payment.order_id,
        transaction_id: midtrans_payment.transaction_id || null,
        qr_simulator_url: midtrans_payment.qr_simulator_url || null,
        simulator_page: midtrans_payment.simulator_page || null,
        status: 'settlement'
      });
    }

    const res = db.prepare(`INSERT INTO pesanan
      (kode, kanal, id_meja, nama_pelanggan, jenis_layanan, catatan, metode_bayar_pilihan, status, waktu_pesan, riwayat_status, midtrans, jumlah_orang)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'DITERIMA', ?, ?, ?, ?)`).run(
      kode, kanal, mejaId, String(nama_pelanggan || '').trim().slice(0, 60), layanan,
      String(catatan || '').trim().slice(0, 240), pilihan, waktu, JSON.stringify(riwayat), midtransJson, peopleCount
    );
    const id = Number(res.lastInsertRowid);

    const insDetail = db.prepare('INSERT INTO detail_pesanan (id_pesanan, id_menu, nama_menu_snapshot, kategori_snapshot, jumlah, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const l of lines) insDetail.run(id, l.menu.id_menu, l.menu.nama_menu, l.menu.kategori, l.qty, l.menu.harga, l.subtotal);

    if (midtrans_payment) {
      db.prepare('INSERT INTO pembayaran (id_pesanan, id_pengguna, metode, nominal, waktu_bayar, catatan_bukti) VALUES (?, 0, ?, ?, ?, ?)').run(
        id, 'QRIS', total, payTime, `QRIS Terverifikasi (${midtrans_payment.transaction_id || midtrans_payment.order_id})`
      );
    }

    return getOrderBundle(id);
  });
}

function getOrderRow(id) {
  const o = db.prepare('SELECT * FROM pesanan WHERE id_pesanan = ?').get(Number(id));
  if (!o) throw new ApiError(404, 'Pesanan tidak ditemukan.');
  return o;
}

function appendHistory(o, entry) {
  const list = JSON.parse(o.riwayat_status || '[]');
  list.push(entry);
  return JSON.stringify(list);
}

function advanceOrderStatus(id, nextStatus, actor) {
  return tx(() => {
    const o = getOrderRow(id);
    const paid = db.prepare('SELECT 1 AS p FROM pembayaran WHERE id_pesanan = ?').get(o.id_pesanan);
    let oleh = actor.nama;

    let batasBayar = o.batas_bayar || null;
    if (nextStatus === 'MENUNGGU_BAYAR') {
      if (o.status !== 'DITERIMA' || o.metode_bayar_pilihan !== 'QRIS' || paid) {
        throw new ApiError(409, 'Pesanan tidak valid untuk konfirmasi bayar QRIS.');
      }
      oleh = `${actor.nama} (Bahan Tersedia)`;
      batasBayar = new Date(Date.now() + QRIS_PAY_TIMEOUT_MS).toISOString();
    } else if (nextStatus === 'DIPROSES') {
      if (o.status !== 'DITERIMA') throw new ApiError(409, 'Status pesanan tidak bisa diubah ke DIPROSES.');
      if (o.metode_bayar_pilihan === 'QRIS' && !paid) {
        throw new ApiError(409, 'Konfirmasi ketersediaan dulu agar pelanggan membayar QRIS sebelum diproses.');
      }
      batasBayar = null;
    } else if (nextStatus === 'SIAP') {
      if (o.status !== 'DIPROSES') throw new ApiError(409, 'Status pesanan tidak bisa diubah ke SIAP.');
    } else if (nextStatus === 'SELESAI') {
      if (o.status !== 'SIAP' || !paid) throw new ApiError(409, 'Pesanan hanya bisa selesai jika berstatus SIAP dan sudah dibayar.');
      oleh = `${actor.nama} (Diserahkan)`;
    } else {
      throw new ApiError(400, 'Status tujuan tidak valid.');
    }

    db.prepare('UPDATE pesanan SET status = ?, batas_bayar = ?, riwayat_status = ? WHERE id_pesanan = ?').run(
      nextStatus, batasBayar, appendHistory(o, { status: nextStatus, waktu: nowIso(), oleh }), o.id_pesanan
    );
    return getOrderBundle(o.id_pesanan);
  });
}

function payOrderWithMidtrans(id, midtransPayment) {
  expireUnpaidQrisOrders();
  return tx(() => {
    const o = getOrderRow(id);
    if (o.status !== 'MENUNGGU_BAYAR') {
      throw new ApiError(409, 'Batas waktu pembayaran QRIS telah habis atau pesanan sudah tidak menunggu pembayaran.');
    }
    if (o.batas_bayar && new Date(o.batas_bayar).getTime() <= Date.now()) {
      throw new ApiError(409, 'Batas waktu pembayaran QRIS (10 menit) telah habis.');
    }
    if (db.prepare('SELECT 1 AS p FROM pembayaran WHERE id_pesanan = ?').get(o.id_pesanan)) {
      throw new ApiError(409, 'Pembayaran sudah tercatat.');
    }

    const total = db.prepare('SELECT COALESCE(SUM(subtotal), 0) AS t FROM detail_pesanan WHERE id_pesanan = ?').get(o.id_pesanan).t;
    const raw = midtransPayment.settlement_time ? new Date(String(midtransPayment.settlement_time).replace(' ', 'T')) : new Date();
    const payTime = Number.isNaN(raw.getTime()) ? nowIso() : raw.toISOString();

    const midtransJson = JSON.stringify({
      order_id: midtransPayment.order_id,
      transaction_id: midtransPayment.transaction_id || null,
      qr_simulator_url: midtransPayment.qr_simulator_url || null,
      simulator_page: midtransPayment.simulator_page || null,
      status: 'settlement'
    });

    db.prepare('INSERT INTO pembayaran (id_pesanan, id_pengguna, metode, nominal, waktu_bayar, catatan_bukti) VALUES (?, 0, ?, ?, ?, ?)').run(
      o.id_pesanan, 'QRIS', total, payTime, `QRIS Terverifikasi (${midtransPayment.transaction_id || midtransPayment.order_id})`
    );

    const list = JSON.parse(o.riwayat_status || '[]');
    list.push({ status: 'QRIS LUNAS', waktu: payTime, oleh: 'Sistem QRIS' });
    list.push({ status: 'DIPROSES', waktu: payTime, oleh: 'Sistem (Otomatis setelah QRIS Lunas)' });

    db.prepare('UPDATE pesanan SET status = ?, batas_bayar = NULL, midtrans = ?, riwayat_status = ? WHERE id_pesanan = ?').run(
      'DIPROSES', midtransJson, JSON.stringify(list), o.id_pesanan
    );
    return getOrderBundle(o.id_pesanan);
  });
}

function cancelUnpaidOrder(id, kode) {
  return tx(() => {
    const o = getOrderRow(id);
    if (String(o.kode) !== String(kode || '')) {
      throw new ApiError(403, 'Kode pesanan tidak cocok.');
    }
    if (!['DITERIMA', 'MENUNGGU_BAYAR'].includes(o.status)) {
      throw new ApiError(409, 'Pesanan yang sudah diproses tidak dapat dibatalkan.');
    }
    if (db.prepare('SELECT 1 AS p FROM pembayaran WHERE id_pesanan = ?').get(o.id_pesanan)) {
      throw new ApiError(409, 'Pesanan yang sudah dibayar tidak dapat dibatalkan.');
    }
    const waktu = nowIso();
    db.prepare('UPDATE pesanan SET status = ?, alasan_penolakan = ?, riwayat_status = ? WHERE id_pesanan = ?').run(
      'DITOLAK', 'Dibatalkan pelanggan sebelum pembayaran', appendHistory(o, { status: 'DITOLAK', waktu, oleh: 'Pelanggan (Batal)' }), o.id_pesanan
    );
    return getOrderBundle(o.id_pesanan);
  });
}

function rejectOrder(id, { alasan_penolakan, menu_penyebab_id = null }, actor) {
  return tx(() => {
    const o = getOrderRow(id);
    if (!['DITERIMA', 'MENUNGGU_BAYAR'].includes(o.status)) throw new ApiError(409, 'Hanya pesanan yang belum diproses yang bisa ditolak.');
    if (db.prepare('SELECT 1 AS p FROM pembayaran WHERE id_pesanan = ?').get(o.id_pesanan)) {
      throw new ApiError(409, 'Pesanan yang sudah lunas tidak dapat ditolak dari antrean.');
    }

    const reason = String(alasan_penolakan || '').trim();
    if (!reason) throw new ApiError(400, 'Isi alasan penolakan.');

    const waktu = nowIso();
    let disabledMenu = null;
    let causeId = null;

    if (menu_penyebab_id !== null && menu_penyebab_id !== undefined && menu_penyebab_id !== '') {
      const inOrder = db.prepare('SELECT 1 AS x FROM detail_pesanan WHERE id_pesanan = ? AND id_menu = ?').get(o.id_pesanan, Number(menu_penyebab_id));
      const m = db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(Number(menu_penyebab_id));
      if (inOrder && m) {
        db.prepare('UPDATE menu SET tersedia = 0, cara_ubah = ?, waktu_ubah_status = ?, diubah_oleh = ? WHERE id_menu = ?').run(
          `Otomatis setelah penolakan ${o.kode}`, waktu, actor.nama, m.id_menu
        );
        disabledMenu = m.nama_menu;
        causeId = m.id_menu;
      }
    }

    db.prepare('UPDATE pesanan SET status = ?, alasan_penolakan = ?, id_penolak = ?, menu_penyebab_id = ?, riwayat_status = ? WHERE id_pesanan = ?').run(
      'DITOLAK', reason, actor.id_pengguna, causeId, appendHistory(o, { status: 'DITOLAK', waktu, oleh: actor.nama }), o.id_pesanan
    );
    return { ...getOrderBundle(o.id_pesanan), disabled_menu: disabledMenu };
  });
}

function recordPayment(id, { metode, catatan_bukti = '', cash_received = null }, actor) {
  return tx(() => {
    const o = getOrderRow(id);
    if (o.status !== 'SIAP') throw new ApiError(409, 'Pembayaran hanya bisa dicatat untuk pesanan berstatus SIAP.');
    if (db.prepare('SELECT 1 AS p FROM pembayaran WHERE id_pesanan = ?').get(o.id_pesanan)) {
      throw new ApiError(409, 'Pembayaran sudah tercatat.');
    }

    const method = o.kanal === 'PRE_ORDER' ? 'QRIS' : (metode === 'QRIS' ? 'QRIS' : 'CASH');
    const total = db.prepare('SELECT COALESCE(SUM(subtotal), 0) AS t FROM detail_pesanan WHERE id_pesanan = ?').get(o.id_pesanan).t;

    if (method === 'CASH' && cash_received !== null && cash_received !== '' && Number(cash_received) < total) {
      throw new ApiError(400, 'Uang cash diterima kurang dari total pembayaran.');
    }

    const waktu = nowIso();
    const note = method === 'QRIS' ? (String(catatan_bukti || '').trim() || 'QRIS terverifikasi') : 'Cash';

    db.prepare('INSERT INTO pembayaran (id_pesanan, id_pengguna, metode, nominal, waktu_bayar, catatan_bukti) VALUES (?, ?, ?, ?, ?, ?)').run(
      o.id_pesanan, actor.id_pengguna, method, total, waktu, note
    );
    db.prepare('UPDATE pesanan SET status = ?, riwayat_status = ? WHERE id_pesanan = ?').run(
      'SELESAI', appendHistory(o, { status: 'SELESAI', waktu, oleh: `${actor.nama} (${method})` }), o.id_pesanan
    );
    return getOrderBundle(o.id_pesanan);
  });
}

/* ---------- MENU ---------- */
function toggleMenuAvailability(id, actor) {
  return tx(() => {
    const m = db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(Number(id));
    if (!m) throw new ApiError(404, 'Menu tidak ditemukan.');
    db.prepare('UPDATE menu SET tersedia = ?, cara_ubah = ?, waktu_ubah_status = ?, diubah_oleh = ? WHERE id_menu = ?').run(
      m.tersedia ? 0 : 1,
      actor.peran === 'PEMILIK' ? 'Diatur pemilik' : 'Diatur karyawan',
      nowIso(), actor.nama, m.id_menu
    );
    return fmtMenu(db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(m.id_menu));
  });
}

const VISUAL_BY_CATEGORY = { 'Mie & Kwetiaw': 'indomie', 'Aneka Nasi': 'orakarik', 'Nasi Goreng': 'nasgor', 'Minuman': 'teh' };
const VALID_CATEGORIES = Object.keys(VISUAL_BY_CATEGORY);

function saveMenu({ id_menu = null, nama_menu, kategori, harga, tersedia, gambar_url }, actor) {
  const nama = String(nama_menu || '').trim().slice(0, 80);
  const price = Number(harga);
  if (!nama || !Number.isFinite(price) || price <= 0) throw new ApiError(400, 'Nama dan harga menu wajib valid.');
  if (!VALID_CATEGORIES.includes(kategori)) throw new ApiError(400, 'Kategori menu tidak valid.');
  const avail = tersedia === true || tersedia === 'true' || tersedia === 1;

  return tx(() => {
    const waktu = nowIso();
    if (id_menu) {
      const m = db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(Number(id_menu));
      if (!m) throw new ApiError(404, 'Menu tidak ditemukan.');
      const changed = !!m.tersedia !== avail;
      const nextImg = gambar_url !== undefined ? String(gambar_url || '').trim().slice(0, 300) : (m.gambar_url || '');
      db.prepare('UPDATE menu SET nama_menu = ?, kategori = ?, harga = ?, tersedia = ?, gambar_url = ? WHERE id_menu = ?').run(nama, kategori, Math.round(price), flag(avail), nextImg, m.id_menu);
      if (changed) {
        db.prepare('UPDATE menu SET cara_ubah = ?, waktu_ubah_status = ?, diubah_oleh = ? WHERE id_menu = ?').run('Diatur pemilik', waktu, actor.nama, m.id_menu);
      }
      return fmtMenu(db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(m.id_menu));
    }
    const nextImg = String(gambar_url || '').trim().slice(0, 300);
    const r = db.prepare('INSERT INTO menu (nama_menu, kategori, harga, tersedia, cara_ubah, waktu_ubah_status, diubah_oleh, visual, populer, gambar_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)').run(
      nama, kategori, Math.round(price), flag(avail), 'Diatur pemilik', waktu, actor.nama, VISUAL_BY_CATEGORY[kategori] || 'orakarik', nextImg
    );
    return fmtMenu(db.prepare('SELECT * FROM menu WHERE id_menu = ?').get(Number(r.lastInsertRowid)));
  });
}

module.exports = {
  DB_PATH,
  ApiError,
  getSnapshot,
  getOrderBundle,
  authenticateUser,
  quoteItems,
  isMidtransOrderUsed,
  createOrder,
  advanceOrderStatus,
  payOrderWithMidtrans,
  cancelUnpaidOrder,
  expireUnpaidQrisOrders,
  QRIS_PAY_TIMEOUT_MS,
  rejectOrder,
  recordPayment,
  toggleMenuAvailability,
  saveMenu,
  resetDatabase
};
