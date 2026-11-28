// <auto-imports>
import { addOwnOrder, state } from './state.js';
import { api } from './api.js';
import { CLOCK_ICON_SVG, CLOSE_ICON_SVG, PRINTER_ICON_SVG, REFRESH_ICON_SVG, closeModal, escapeHtml, formatDateTime, formatPayCountdown, formatRp, getOrderDetails, getOrderPayment, onModalClose, openModal, showToast } from './utils.js';
import { refreshData, setBuyerSubView } from './main.js';
// </auto-imports>

function formatCustomerServiceLabel(o) {
  if (o.kanal === 'QR_MEJA') return `Di Tempat · Meja ${Number(o.id_meja)}`;
  if (o.kanal === 'PRE_ORDER') {
    const serve = o.jenis_layanan === 'DIBUNGKUS' ? 'Dibungkus' : 'Di Tempat';
    const seat = (o.jenis_layanan !== 'DIBUNGKUS' && o.id_meja) ? ` · Meja ${Number(o.id_meja)}` : '';
    return `Pre-Order · ${serve}${seat}`;
  }
  return 'Kasir';
}

export function stopQrisPolling() {
  if (state.qrisPollTimer) { clearInterval(state.qrisPollTimer); state.qrisPollTimer = null; }
  if (state.qrisCountdownTimer) { clearInterval(state.qrisCountdownTimer); state.qrisCountdownTimer = null; }
  state.pendingQrisCheckout = null;
}

export async function startMidtransQRISCheckout() {
  const ck = state.pendingQrisCheckout;
  if (!ck) return;
  const mySession = ck.sessionId;
  openModal('modal-qris-pay');

  const bodyEl = document.getElementById('qris-modal-body');
  bodyEl.innerHTML = `
    <div class="qris-pending-view">
      <div class="qris-top-bar">
        <h3>Scan kode QR</h3>
        <button type="button" class="qris-close-btn" onclick="closeModal('modal-qris-pay')" aria-label="Tutup">${CLOSE_ICON_SVG}</button>
      </div>
      <div class="qris-pending-body">
        <div class="qris-amount">${formatRp(ck.total)}</div>
        <div class="qris-sub">Menyiapkan kode QR…</div>
        <div class="qris-skeleton"></div>
        <div class="qris-skeleton-line"></div>
      </div>
    </div>`;

  try {
    const prefix = ck.kanal === 'QR_MEJA' ? 'PG' : 'PO';
    const mtOrderId = `${prefix}-${Date.now()}`;
    const resp = await fetch(`/api/midtrans/qris/charge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: mtOrderId,
        gross_amount: ck.total,
        customer_name: ck.nama_pelanggan || (ck.kanal === 'QR_MEJA' ? `Meja ${Number(ck.id_meja)}` : 'Pelanggan Pre-Order'),
        item_details: ck.items.map(it => ({
          id: `MENU-${it.m.id_menu}`,
          price: it.m.harga,
          quantity: it.qty,
          name: it.m.nama_menu
        }))
      })
    });

    const data = await resp.json();
    if (!resp.ok || !data.qr_simulator_url) {
      throw new Error(data.error || 'Gagal menyiapkan kode QRIS.');
    }

    if (!state.pendingQrisCheckout || state.pendingQrisCheckout.sessionId !== mySession) return;

    state.pendingQrisCheckout.midtrans = {
      order_id: data.order_id,
      transaction_id: data.transaction_id,
      qr_simulator_url: data.qr_simulator_url || data.qr_image_url,
      simulator_page: data.simulator_page || 'https://simulator.sandbox.midtrans.com/qris/index',
      status: data.transaction_status || 'pending'
    };

    renderQrisModalPending();
    startQrisPolling(mySession);
  } catch (err) {
    if (!state.pendingQrisCheckout || state.pendingQrisCheckout.sessionId !== mySession) return;
    const isOffline = String(err.message || '').toLowerCase().includes('fetch');
    bodyEl.innerHTML = `
      <div class="qris-pending-view">
        <div class="qris-top-bar">
          <h3>Scan kode QR</h3>
          <button type="button" class="qris-close-btn" onclick="closeModal('modal-qris-pay')" aria-label="Tutup">${CLOSE_ICON_SVG}</button>
        </div>
        <div class="qris-pending-body">
          <div style="background:var(--canvas); color:var(--danger); border:1px solid var(--border); border-radius:12px; padding:12px 14px; margin-bottom:16px; text-align:left; font-size:12.5px; line-height:1.45;">
            <strong>Gagal menyiapkan QRIS</strong><br/>
            ${escapeHtml(isOffline ? 'Server lokal belum berjalan. Jalankan start.bat lalu buka http://localhost:3000.' : err.message)}
          </div>
          <div style="display:flex; gap:8px; justify-content:center;">
            <button type="button" class="btn btn-outline btn-sm" onclick="closeModal('modal-qris-pay')">Kembali</button>
            <button type="button" class="btn btn-forest btn-sm" onclick="startMidtransQRISCheckout()">Coba Lagi</button>
          </div>
        </div>
      </div>`;
  }
}

export function renderQrisModalPending() {
  const ck = state.pendingQrisCheckout;
  if (!ck || !ck.midtrans) return;
  const mt = ck.midtrans;
  const rawProxyUrl = `/api/midtrans/qris/raw?url=${encodeURIComponent(mt.qr_simulator_url)}`;
  const bodyEl = document.getElementById('qris-modal-body');

  const seatChip = (ck.kanal === 'PRE_ORDER' && ck.jenis_layanan === 'DI_TEMPAT' && ck.id_meja)
    ? `<span class="qris-meta-seat">Meja ${escapeHtml(String(ck.id_meja))}${ck.jumlah_orang ? ` · ${ck.jumlah_orang} orang` : ''}</span>`
    : '';

  const timerChip = ck.batas_bayar
    ? (() => {
        const cd = formatPayCountdown(ck.batas_bayar);
        return `<span class="qris-deadline-pill${cd.urgent ? ' is-urgent' : ''}" data-pay-deadline="${escapeHtml(ck.batas_bayar)}">${CLOCK_ICON_SVG}<strong class="pay-cd-val">${cd.text}</strong></span>`;
      })()
    : '';

  bodyEl.innerHTML = `
    <div class="qris-pending-view">
      <div class="qris-top-bar">
        <h3>Bayar QRIS</h3>
        <button type="button" class="qris-close-btn" onclick="closeModal('modal-qris-pay')" title="Tutup" aria-label="Tutup">${CLOSE_ICON_SVG}</button>
      </div>

      <div class="qris-pending-body">
        <div class="qris-amount">${formatRp(ck.total)}</div>
        ${(seatChip || timerChip) ? `<div class="qris-meta-row">${seatChip}${timerChip}</div>` : ''}

        <div class="qris-brand-logo">
          <img src="/assets/qris-logo.svg" alt="QRIS" width="76" height="29" />
        </div>

        <div class="qris-square-wrap">
          <img src="${escapeHtml(rawProxyUrl)}" alt="Kode QRIS Burjo Mang Kusnadi" width="198" height="198" onerror="this.onerror=null; this.src='${escapeHtml(mt.qr_simulator_url)}';" />
        </div>

        <div class="qris-nmid">NMID: ID1026041300180</div>

        <div class="qris-poll-line">
          <span class="qris-poll-spin">${REFRESH_ICON_SVG}</span>
          <span>Mengecek status dalam <strong id="qris-countdown-sec">5</strong> detik</span>
        </div>

        <button type="button" class="qris-check-btn" onclick="checkPendingQRISStatus(false)">Cek Status Pembayaran</button>

        <div class="sim-helper-row">
          <button type="button" class="sim-link-btn" onclick="copyMidtransQRUrl()">Salin URL QR</button>
        </div>
      </div>
    </div>`;
}

export function startQrisPolling(sessionId) {
  if (state.qrisPollTimer) clearInterval(state.qrisPollTimer);
  if (state.qrisCountdownTimer) clearInterval(state.qrisCountdownTimer);

  let sec = 5;
  state.qrisCountdownTimer = setInterval(() => {
    if (!state.pendingQrisCheckout || state.pendingQrisCheckout.sessionId !== sessionId) {
      clearInterval(state.qrisCountdownTimer);
      state.qrisCountdownTimer = null;
      return;
    }
    sec = sec <= 1 ? 5 : sec - 1;
    const el = document.getElementById('qris-countdown-sec');
    if (el) el.textContent = String(sec);
  }, 1000);

  state.qrisPollTimer = setInterval(() => {
    if (!state.pendingQrisCheckout || state.pendingQrisCheckout.sessionId !== sessionId) {
      stopQrisPolling();
      return;
    }
    checkPendingQRISStatus(true);
  }, 5000);
}

export async function checkPendingQRISStatus(silent = false) {
  const ck = state.pendingQrisCheckout;
  if (!ck || !ck.midtrans || !ck.midtrans.order_id) return;
  const mySession = ck.sessionId;

  try {
    const resp = await fetch(`/api/midtrans/qris/status?order_id=${encodeURIComponent(ck.midtrans.order_id)}`);
    const data = await resp.json();
    if (!resp.ok) {
      if (!silent) showToast(data.error || 'Gagal cek status pembayaran.', 'error');
      return;
    }

    if (!state.pendingQrisCheckout || state.pendingQrisCheckout.sessionId !== mySession) return;

    const st = String(data.transaction_status || '').toLowerCase();
    if (st === 'settlement' || st === 'capture') {
      finalizePaidQrisOrder(ck, data);
    } else if (['expire', 'cancel', 'deny'].includes(st)) {
      stopQrisPolling();
      showToast('Kode QR kadaluarsa. Silakan kirim ulang.', 'error');
      closeModal('modal-qris-pay');
    } else if (!silent) {
      showToast('Pembayaran belum masuk.');
    }
  } catch (e) {
    if (!silent) showToast('Gagal menghubungi server lokal.', 'error');
  }
}

export function renderQrisModalSuccess(o, pay) {
  const bodyEl = document.getElementById('qris-modal-body');
  bodyEl.innerHTML = `
    <div class="qris-success-view">
      <div class="qris-success-top">
        <button type="button" class="qris-success-close" onclick="closeModal('modal-qris-pay')" aria-label="Tutup">${CLOSE_ICON_SVG}</button>
      </div>

      <div class="qris-success-center">
        <div class="qris-check-halo">
          <div class="qris-check-circle">
            <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
              <path class="qris-check-path" d="M12 25 L21 34 L37 15" />
            </svg>
          </div>
        </div>
        <div class="qris-success-title">Pembayaran berhasil</div>
        <div class="qris-success-amount">${formatRp(pay.nominal)} telah dibayar via QRIS</div>

        <div class="qris-receipt-box">
          <div class="qris-receipt-row">
            <span>Kode Pesanan</span>
            <strong>${escapeHtml(o.kode)}</strong>
          </div>
          <div class="qris-receipt-row">
            <span>Layanan</span>
            <strong>${escapeHtml(formatCustomerServiceLabel(o))}</strong>
          </div>
        </div>
      </div>

      <div class="qris-success-actions">
        <button type="button" class="qris-success-cta" onclick="closeModal('modal-qris-pay'); openInvoiceModal(${o.id_pesanan});">${PRINTER_ICON_SVG}<span>Cetak Invoice</span></button>
        <button type="button" class="qris-success-cta-ghost" onclick="closeModal('modal-qris-pay'); setBuyerSubView('tracker');">Lihat Pesanan</button>
      </div>
    </div>`;
}

export function openInvoiceModal(orderId) {
  const o = state.DB.pesanan.find(p => p.id_pesanan === orderId);
  const pay = getOrderPayment(orderId);
  if (!o || !pay) {
    showToast('Invoice hanya tersedia untuk pesanan yang sudah dibayar.', 'error');
    return;
  }
  const items = getOrderDetails(orderId);
  const totalQty = items.reduce((s, it) => s + it.jumlah, 0);
  const d = new Date(pay.waktu_bayar || o.waktu_pesan);
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const invNo = `INV-${ymd}-${String(o.kode || o.id_pesanan).replace(/[^A-Z0-9]/gi, '')}`;
  const methodLabel = pay.metode === 'TUNAI' ? 'CASH' : pay.metode;
  const refText = (o.midtrans && (o.midtrans.transaction_id || o.midtrans.order_id)) || pay.catatan_bukti || '-';

  document.getElementById('invoice-modal-body').innerHTML = `
    <div class="invoice-sheet" id="invoice-print-area">
      <div class="invoice-head">
        <img src="/assets/burjo-logo.svg" alt="Logo Burjo Mang Kusnadi" width="56" height="56" style="border-radius:12px; margin:0 auto 8px; display:block;" />
        <h4>Burjo Mang Kusnadi</h4>
        <p>Gg. Hasanuddin, Sekaran, Gunungpati, Semarang</p>
        <div class="invoice-paid-tag">&#10003; LUNAS &bull; ${escapeHtml(methodLabel)}</div>
      </div>

      <div class="invoice-meta">
        <div class="invoice-meta-row"><span>No. Invoice</span><strong>${escapeHtml(invNo)}</strong></div>
        <div class="invoice-meta-row"><span>Kode Pesanan</span><strong>${escapeHtml(o.kode)}</strong></div>
        <div class="invoice-meta-row"><span>Waktu Bayar</span><strong>${escapeHtml(formatDateTime(pay.waktu_bayar))}</strong></div>
        <div class="invoice-meta-row"><span>Layanan</span><strong>${escapeHtml(formatCustomerServiceLabel(o))}</strong></div>
        ${o.nama_pelanggan ? `<div class="invoice-meta-row"><span>Pelanggan</span><strong>${escapeHtml(o.nama_pelanggan)}</strong></div>` : ''}
        <div class="invoice-meta-row"><span>Metode</span><strong>${escapeHtml(methodLabel)}</strong></div>
        ${pay.metode === 'QRIS' ? `<div class="invoice-meta-row"><span>Ref. Transaksi</span><strong style="font-size:11px;">${escapeHtml(refText)}</strong></div>` : ''}
      </div>

      <div class="invoice-items">
        ${items.map(it => `
          <div class="invoice-item-row">
            <div>
              <div class="invoice-item-name">${escapeHtml(it.nama_menu_snapshot)}</div>
              <div class="invoice-item-unit">${it.jumlah} &times; ${formatRp(it.harga_satuan)}</div>
            </div>
            <div class="invoice-item-sub">${formatRp(it.subtotal)}</div>
          </div>`).join('')}
        ${o.catatan ? `<div class="invoice-note"><strong>Catatan:</strong> ${escapeHtml(o.catatan)}</div>` : ''}
      </div>

      <div class="invoice-totals">
        <div class="invoice-total-sub"><span>Jumlah Item</span><span>${totalQty} item</span></div>
        <div class="invoice-total-main"><span>Total Dibayar</span><span>${formatRp(pay.nominal)}</span></div>
      </div>

      <div class="invoice-foot">
        Terima kasih telah memesan di Burjo Mang Kusnadi.<br/>
        Simpan invoice ini sebagai bukti pembayaran yang sah.
      </div>
    </div>

    <div class="invoice-actions no-print">
      <button type="button" class="btn btn-outline btn-sm" onclick="closeModal('modal-invoice')">Tutup</button>
      <button type="button" class="btn btn-forest btn-sm" onclick="triggerPrintInvoice()">${PRINTER_ICON_SVG}<span>Cetak / Simpan PDF</span></button>
    </div>`;

  openModal('modal-invoice');
}

export function triggerPrintInvoice() {
  document.body.classList.add('printing-invoice');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-invoice'), 500);
}

export async function copyMidtransQRUrl() {
  const ck = state.pendingQrisCheckout;
  if (!ck || !ck.midtrans || !ck.midtrans.qr_simulator_url) return;
  try {
    await navigator.clipboard.writeText(ck.midtrans.qr_simulator_url);
    showToast('URL QR disalin! Tempel di Simulator Bayar.');
  } catch (e) {
    window.prompt('Salin URL QR ini ke Simulator:', ck.midtrans.qr_simulator_url);
  }
}

onModalClose('modal-qris-pay', stopQrisPolling);

export function startQRISForExistingOrder(orderId) {
  const o = state.DB.pesanan.find(p => p.id_pesanan === Number(orderId));
  if (!o) { showToast('Pesanan tidak ditemukan.', 'error'); return; }
  if (getOrderPayment(o.id_pesanan)) { showToast('Pesanan ini sudah dibayar.', 'error'); return; }
  if (o.status !== 'MENUNGGU_BAYAR') {
    showToast('Menunggu konfirmasi ketersediaan bahan dari dapur terlebih dahulu.', 'error');
    return;
  }
  if (o.batas_bayar && formatPayCountdown(o.batas_bayar).expired) {
    showToast('Batas waktu bayar QRIS (10 menit) telah habis.', 'error');
    refreshData();
    return;
  }
  const details = getOrderDetails(o.id_pesanan);
  const total = details.reduce((s, d) => s + d.subtotal, 0);
  state.pendingQrisCheckout = {
    sessionId: Date.now(),
    existingOrderId: o.id_pesanan,
    existingOrderCode: o.kode,
    batas_bayar: o.batas_bayar || null,
    kanal: o.kanal,
    id_meja: o.id_meja,
    jumlah_orang: o.jumlah_orang || 1,
    nama_pelanggan: o.nama_pelanggan || '',
    jenis_layanan: o.jenis_layanan,
    catatan: o.catatan || '',
    items: details.map(d => ({
      m: { id_menu: d.id_menu, nama_menu: d.nama_menu_snapshot, harga: d.harga_satuan },
      qty: d.jumlah
    })),
    total,
    midtrans: null
  };
  startMidtransQRISCheckout();
}

export async function finalizePaidQrisOrder(ck) {
  if (ck.finalizing) return;
  ck.finalizing = true;

  try {
    let res;
    if (ck.existingOrderId) {
      res = await api.post(`/api/orders/${ck.existingOrderId}/pay-qris`, {
        midtrans_order_id: ck.midtrans.order_id,
        qr_simulator_url: ck.midtrans.qr_simulator_url
      });
    } else {
      res = await api.post('/api/orders', {
        kanal: ck.kanal,
        id_meja: ck.id_meja,
        jumlah_orang: ck.jumlah_orang || 1,
        nama_pelanggan: ck.nama_pelanggan,
        jenis_layanan: ck.jenis_layanan,
        catatan: ck.catatan,
        metode_bayar_pilihan: 'QRIS',
        midtrans_order_id: ck.midtrans.order_id,
        qr_simulator_url: ck.midtrans.qr_simulator_url,
        items: Object.entries(ck.cartSnapshot).map(([id, qty]) => ({ id_menu: Number(id), qty }))
      });
      addOwnOrder(res.order);
      state.customerCart = {};
      state.cartFormState.note = '';
    }

    if (state.qrisPollTimer) { clearInterval(state.qrisPollTimer); state.qrisPollTimer = null; }
    if (state.qrisCountdownTimer) { clearInterval(state.qrisCountdownTimer); state.qrisCountdownTimer = null; }
    state.pendingQrisCheckout = null;

    await refreshData();
    renderQrisModalSuccess(res.order, res.payment);
  } catch (e) {
    ck.finalizing = false;
    const retryable = e.status === 0 || e.status === 402 || e.status >= 500;
    if (retryable) {
      showToast('Pembayaran diterima, menyimpan pesanan... mencoba lagi.');
      return;
    }
    stopQrisPolling();
    showToast(e.message, 'error');
    closeModal('modal-qris-pay');
  }
}
