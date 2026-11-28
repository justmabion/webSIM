'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { sendJson, readJsonBody } = require('./http-utils');
const { handleSSE, broadcast } = require('./sse');
const midtrans = require('./midtrans');
const store = require('./db');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MENU_UPLOAD_DIR = path.join(PUBLIC_DIR, 'assets', 'dishes', 'uploads');
const PORT = midtrans.getPort();

function saveUploadedMenuImage(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new store.ApiError(400, 'Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.');
  }
  const ext = match[1] === 'png' ? '.png' : (match[1] === 'webp' ? '.webp' : '.jpg');
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buf.length) {
    throw new store.ApiError(400, 'File gambar kosong.');
  }
  if (buf.length > 2 * 1024 * 1024) {
    throw new store.ApiError(413, 'Ukuran gambar terlalu besar (maksimal 2 MB).');
  }
  fs.mkdirSync(MENU_UPLOAD_DIR, { recursive: true });
  const filename = `menu-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(MENU_UPLOAD_DIR, filename), buf);
  return `/assets/dishes/uploads/${filename}`;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

/* ---------- SESI LOGIN KARYAWAN / PEMILIK (di memori) ---------- */
const sessions = new Map();

function getAuthUser(req) {
  const h = String(req.headers.authorization || '');
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  return token ? (sessions.get(token) || null) : null;
}

function requireStaff(req) {
  const u = getAuthUser(req);
  if (!u) throw new store.ApiError(401, 'Silakan login sebagai karyawan atau pemilik.');
  return u;
}

function requireOwner(req) {
  const u = requireStaff(req);
  if (u.peran !== 'PEMILIK') throw new store.ApiError(403, 'Khusus Pemilik.');
  return u;
}

/* ---------- FILE STATIS ---------- */
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '/SIM.html') rel = '/index.html';
  if (rel === '/qris-logo.png') rel = '/assets/qris-logo.png';

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.png' || ext === '.woff2' ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(content);
  });
}

/* ---------- API ---------- */
async function handleApi(req, res, reqUrl) {
  const { pathname } = reqUrl;
  const method = req.method;
  let m;

  if (method === 'GET' && pathname === '/api/bootstrap') {
    const user = getAuthUser(req);
    const own = (reqUrl.searchParams.get('own') || '').split(',').filter(Boolean);
    sendJson(res, 200, store.getSnapshot({ all: !!user, own }));
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const user = store.authenticateUser(body.username, body.password);
    if (!user) {
      sendJson(res, 401, { error: 'Username atau kata sandi salah.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user);
    sendJson(res, 200, { token, user });
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const h = String(req.headers.authorization || '');
    if (h.startsWith('Bearer ')) sessions.delete(h.slice(7).trim());
    sendJson(res, 200, { ok: true });
    return;
  }

  if (method === 'POST' && pathname === '/api/orders') {
    const body = await readJsonBody(req);
    const kanal = body.kanal;
    let actorLabel = 'Pelanggan';
    let midtransPayment = null;

    if (kanal === 'KASIR') {
      actorLabel = requireStaff(req).nama;
    } else if (body.midtrans_order_id) {
      const mtOrderId = String(body.midtrans_order_id);
      if (store.isMidtransOrderUsed(mtOrderId)) throw new store.ApiError(409, 'Pembayaran ini sudah dipakai untuk pesanan lain.');
      const quote = store.quoteItems(body.items);
      const { ok, data } = await midtrans.fetchTransactionStatus(mtOrderId);
      const st = String((data && data.transaction_status) || '').toLowerCase();
      if (!ok || !['settlement', 'capture'].includes(st)) {
        throw new store.ApiError(402, 'Pembayaran QRIS belum terverifikasi.');
      }
      if (Math.round(Number(data.gross_amount)) !== quote.total) {
        throw new store.ApiError(400, 'Nominal pembayaran tidak sesuai dengan total pesanan.');
      }
      midtransPayment = {
        order_id: mtOrderId,
        transaction_id: data.transaction_id || null,
        settlement_time: data.settlement_time || null,
        qr_simulator_url: body.qr_simulator_url || null,
        simulator_page: midtrans.SIMULATOR_URL
      };
    }

    const bundle = store.createOrder({
      kanal,
      id_meja: body.id_meja,
      jumlah_orang: body.jumlah_orang,
      nama_pelanggan: body.nama_pelanggan,
      jenis_layanan: body.jenis_layanan,
      catatan: body.catatan,
      metode_bayar_pilihan: body.metode_bayar_pilihan,
      items: body.items,
      actor_label: actorLabel,
      midtrans_payment: midtransPayment
    });
    broadcast('db_updated', { reason: 'order_created', kode: bundle.order.kode });
    sendJson(res, 201, bundle);
    return;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/orders\/(\d+)\/status$/))) {
    const actor = requireStaff(req);
    const body = await readJsonBody(req);
    const bundle = store.advanceOrderStatus(Number(m[1]), body.status, actor);
    broadcast('db_updated', { reason: 'order_status', kode: bundle.order.kode });
    sendJson(res, 200, bundle);
    return;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/orders\/(\d+)\/reject$/))) {
    const actor = requireStaff(req);
    const body = await readJsonBody(req);
    const result = store.rejectOrder(Number(m[1]), body, actor);
    broadcast('db_updated', { reason: 'order_rejected', kode: result.order.kode });
    sendJson(res, 200, result);
    return;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/orders\/(\d+)\/pay-qris$/))) {
    const orderId = Number(m[1]);
    const body = await readJsonBody(req);
    const mtOrderId = String(body.midtrans_order_id || '').trim();
    if (!mtOrderId) throw new store.ApiError(400, 'midtrans_order_id wajib diisi.');
    if (store.isMidtransOrderUsed(mtOrderId)) throw new store.ApiError(409, 'Pembayaran ini sudah dipakai untuk pesanan lain.');

    const existing = store.getOrderBundle(orderId);
    const total = existing.details.reduce((s, d) => s + d.subtotal, 0);
    const { ok, data } = await midtrans.fetchTransactionStatus(mtOrderId);
    const st = String((data && data.transaction_status) || '').toLowerCase();
    if (!ok || !['settlement', 'capture'].includes(st)) {
      throw new store.ApiError(402, 'Pembayaran QRIS belum terverifikasi.');
    }
    if (Math.round(Number(data.gross_amount)) !== total) {
      throw new store.ApiError(400, 'Nominal pembayaran tidak sesuai dengan total pesanan.');
    }

    const bundle = store.payOrderWithMidtrans(orderId, {
      order_id: mtOrderId,
      transaction_id: data.transaction_id || null,
      settlement_time: data.settlement_time || null,
      qr_simulator_url: body.qr_simulator_url || null,
      simulator_page: midtrans.SIMULATOR_URL
    });
    broadcast('db_updated', { reason: 'order_paid_qris', kode: bundle.order.kode });
    sendJson(res, 200, bundle);
    return;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/orders\/(\d+)\/cancel$/))) {
    const body = await readJsonBody(req);
    const bundle = store.cancelUnpaidOrder(Number(m[1]), body.kode);
    broadcast('db_updated', { reason: 'order_cancelled', kode: bundle.order.kode });
    sendJson(res, 200, bundle);
    return;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/orders\/(\d+)\/pay$/))) {
    const actor = requireStaff(req);
    const body = await readJsonBody(req);
    const bundle = store.recordPayment(Number(m[1]), body, actor);
    broadcast('db_updated', { reason: 'order_paid', kode: bundle.order.kode });
    sendJson(res, 200, bundle);
    return;
  }

  if (method === 'PATCH' && (m = pathname.match(/^\/api\/menu\/(\d+)\/availability$/))) {
    const actor = requireStaff(req);
    const menu = store.toggleMenuAvailability(Number(m[1]), actor);
    broadcast('db_updated', { reason: 'menu_availability' });
    sendJson(res, 200, { menu });
    return;
  }

  if (method === 'POST' && pathname === '/api/menu') {
    const actor = requireOwner(req);
    const body = await readJsonBody(req);
    let gambar_url;
    if (body.gambar_data_url) gambar_url = saveUploadedMenuImage(body.gambar_data_url);
    else if (body.reset_gambar === true) gambar_url = '';
    const menu = store.saveMenu({ ...body, id_menu: null, ...(gambar_url !== undefined ? { gambar_url } : {}) }, actor);
    broadcast('db_updated', { reason: 'menu_saved' });
    sendJson(res, 201, { menu });
    return;
  }

  if (method === 'PUT' && (m = pathname.match(/^\/api\/menu\/(\d+)$/))) {
    const actor = requireOwner(req);
    const body = await readJsonBody(req);
    let gambar_url;
    if (body.gambar_data_url) gambar_url = saveUploadedMenuImage(body.gambar_data_url);
    else if (body.reset_gambar === true) gambar_url = '';
    const menu = store.saveMenu({ ...body, id_menu: Number(m[1]), ...(gambar_url !== undefined ? { gambar_url } : {}) }, actor);
    broadcast('db_updated', { reason: 'menu_saved' });
    sendJson(res, 200, { menu });
    return;
  }

  if (method === 'POST' && pathname === '/api/demo/reset') {
    requireStaff(req);
    store.resetDatabase();
    broadcast('db_updated', { reason: 'demo_reset' });
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  const { pathname } = reqUrl;

  try {
    if (pathname === '/api/events' && req.method === 'GET') {
      handleSSE(req, res);
      return;
    }
    if (pathname.startsWith('/api/midtrans/')) {
      if (await midtrans.handleMidtransRoute(req, res, reqUrl)) return;
    }
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, reqUrl);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, pathname);
      return;
    }
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  } catch (err) {
    if (res.headersSent) { try { res.end(); } catch (e) { /* abaikan */ } return; }
    const status = err.status || 500;
    if (status >= 500) console.error('[server]', err);
    sendJson(res, status, { error: err.message || 'Terjadi kesalahan pada server.' });
  }
});

// Sweep otomatis tiap 5 detik: batalkan pesanan MENUNGGU_BAYAR yang melewati batas 10 menit
setInterval(() => {
  try {
    const expiredCodes = store.expireUnpaidQrisOrders();
    if (expiredCodes.length > 0) {
      broadcast('db_updated', { reason: 'order_expired', codes: expiredCodes });
    }
  } catch (err) {
    console.error('[expire-sweep]', err);
  }
}, 5000).unref();

server.listen(PORT, () => {
  const configured = Boolean(midtrans.getServerKey());
  console.log('\n==================================================');
  console.log('  Burjo Mang Kusnadi — Sistem Pemesanan');
  console.log(`  URL Aplikasi : http://localhost:${PORT}`);
  console.log(`  Database     : ${store.DB_PATH}`);
  console.log(`  Server Key   : ${configured ? 'TERPASANG (Sandbox)' : 'BELUM DIISI — edit file .env'}`);
  console.log(`  QRIS Sim     : ${midtrans.SIMULATOR_URL}`);
  console.log('==================================================\n');
});
