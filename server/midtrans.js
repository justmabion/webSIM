'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { sendJson, readJsonBody } = require('./http-utils');

const ROOT_DIR = path.join(__dirname, '..');
const MIDTRANS_BASE = 'https://api.sandbox.midtrans.com';
const SIMULATOR_URL = 'https://simulator.sandbox.midtrans.com/qris/index';

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  const vars = {};
  if (!fs.existsSync(envPath)) return vars;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    vars[key] = val;
  }
  return vars;
}

function getServerKey() {
  const env = loadEnvFile();
  const key = (process.env.MIDTRANS_SERVER_KEY || env.MIDTRANS_SERVER_KEY || '').trim();
  if (!key || key.includes('ISI_SERVER_KEY')) return '';
  return key;
}

function getPort() {
  const env = loadEnvFile();
  return Number(process.env.PORT || env.PORT) || 3000;
}

function authHeader(serverKey) {
  return 'Basic ' + Buffer.from(`${serverKey}:`).toString('base64');
}

async function fetchTransactionStatus(orderId) {
  const serverKey = getServerKey();
  if (!serverKey) throw Object.assign(new Error('MIDTRANS_SERVER_KEY belum diisi di file .env'), { status: 400 });
  const mtRes = await fetch(`${MIDTRANS_BASE}/v2/${encodeURIComponent(orderId)}/status`, {
    method: 'GET',
    headers: { 'Authorization': authHeader(serverKey), 'Accept': 'application/json' }
  });
  const data = await mtRes.json();
  return { ok: mtRes.ok, httpStatus: mtRes.status, data };
}

async function handleMidtransRoute(req, res, reqUrl) {
  const pathname = reqUrl.pathname;

  if (req.method === 'GET' && pathname === '/api/midtrans/config') {
    const serverKey = getServerKey();
    sendJson(res, 200, {
      configured: Boolean(serverKey),
      is_sandbox_key: serverKey.startsWith('SB-Mid-server-'),
      environment: 'sandbox',
      simulator_url: SIMULATOR_URL
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/midtrans/qris/charge') {
    const serverKey = getServerKey();
    if (!serverKey) {
      sendJson(res, 400, { error: 'MIDTRANS_SERVER_KEY belum diisi di file .env' });
      return true;
    }

    try {
      const body = await readJsonBody(req);
      const orderId = String(body.order_id || '').trim();
      const grossAmount = Math.round(Number(body.gross_amount) || 0);

      if (!orderId || grossAmount <= 0) {
        sendJson(res, 400, { error: 'order_id dan gross_amount wajib valid.' });
        return true;
      }

      const payload = {
        payment_type: 'qris',
        transaction_details: { order_id: orderId, gross_amount: grossAmount },
        qris: { acquirer: 'airpay shopee' }
      };

      if (Array.isArray(body.item_details) && body.item_details.length > 0) {
        payload.item_details = body.item_details.map((it, i) => ({
          id: String(it.id || `ITEM-${i + 1}`).slice(0, 50),
          price: Math.round(Number(it.price) || 0),
          quantity: Math.round(Number(it.quantity) || 1),
          name: String(it.name || 'Menu').slice(0, 50)
        }));
      }

      if (body.customer_name && String(body.customer_name).trim()) {
        payload.customer_details = { first_name: String(body.customer_name).trim().slice(0, 50) };
      }

      const mtRes = await fetch(`${MIDTRANS_BASE}/v2/charge`, {
        method: 'POST',
        headers: {
          'Authorization': authHeader(serverKey),
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await mtRes.json();

      if (!mtRes.ok || (data.status_code && !['200', '201'].includes(String(data.status_code)))) {
        sendJson(res, 400, {
          error: data.status_message || 'Midtrans Sandbox menolak permintaan QRIS.',
          midtrans: data
        });
        return true;
      }

      const actions = Array.isArray(data.actions) ? data.actions : [];
      const qrV1 = actions.find(a => a.name === 'generate-qr-code');
      const qrV2 = actions.find(a => a.name === 'generate-qr-code-v2');

      sendJson(res, 200, {
        order_id: data.order_id,
        transaction_id: data.transaction_id,
        transaction_status: data.transaction_status,
        gross_amount: Number(data.gross_amount) || grossAmount,
        expiry_time: data.expiry_time || null,
        qr_string: data.qr_string || '',
        qr_image_url: (qrV2 && qrV2.url) || (qrV1 && qrV1.url) || '',
        qr_simulator_url: (qrV1 && qrV1.url) || (qrV2 && qrV2.url) || '',
        simulator_page: SIMULATOR_URL
      });
    } catch (err) {
      sendJson(res, err.status || 500, { error: err.message || 'Gagal menghubungi Midtrans Sandbox.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/midtrans/qris/status') {
    const orderId = (reqUrl.searchParams.get('order_id') || '').trim();
    if (!orderId) {
      sendJson(res, 400, { error: 'Parameter order_id wajib diisi.' });
      return true;
    }
    try {
      const { ok, httpStatus, data } = await fetchTransactionStatus(orderId);
      sendJson(res, ok ? 200 : 400, {
        order_id: data.order_id || orderId,
        transaction_id: data.transaction_id || null,
        transaction_status: data.transaction_status || 'unknown',
        status_code: data.status_code || String(httpStatus),
        status_message: data.status_message || '',
        settlement_time: data.settlement_time || null,
        gross_amount: Number(data.gross_amount) || 0,
        payment_type: data.payment_type || 'qris'
      });
    } catch (err) {
      sendJson(res, err.status || 500, { error: err.message || 'Gagal cek status ke Midtrans Sandbox.' });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/midtrans/qris/raw') {
    const targetUrl = (reqUrl.searchParams.get('url') || '').trim();
    if (!targetUrl.startsWith('https://api.sandbox.midtrans.com/v2/qris/')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('URL QR tidak valid');
      return true;
    }
    try {
      const imgRes = await fetch(targetUrl);
      if (!imgRes.ok) {
        res.writeHead(imgRes.status, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Gagal mengambil gambar QR dari Midtrans');
        return true;
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': imgRes.headers.get('content-type') || 'image/png',
        'Cache-Control': 'public, max-age=300'
      });
      res.end(buf);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Gagal memuat gambar QR');
    }
    return true;
  }

  return false;
}

module.exports = {
  handleMidtransRoute,
  fetchTransactionStatus,
  getServerKey,
  getPort,
  SIMULATOR_URL
};
