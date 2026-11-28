// <auto-imports>
import { state } from './state.js';
import { api } from './api.js';
import { CLOCK_ICON_SVG, MINUS_SM_ICON_SVG, PLUS_ICON_SVG, PLUS_SM_ICON_SVG, canOperateStaff, closeModal, escapeHtml, formatChannelLabel, formatDateTime, formatPayCountdown, formatRp, formatTime, getOrderDetails, getOrderPayment, getOrderTotal, openModal, showToast } from './utils.js';
import { openOrderDetailModal, refreshData } from './main.js';
// </auto-imports>

export function switchStaffTab(tab) {
  state.activeStaffTab = tab;
  ['queue', 'pos', 'avail', 'history'].forEach(t => {
    document.getElementById(`staff-tab-${t}`).style.display = t === tab ? 'block' : 'none';
    document.getElementById(`staff-nav-${t}`).classList.toggle('active', t === tab);
  });
  renderStaffPanel();
}

export function renderStaffPanel() {
  if (!canOperateStaff()) return;
  const activeCount = state.DB.pesanan.filter(p => ['DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP'].includes(p.status)).length;
  document.getElementById('staff-badge-queue').textContent = activeCount;
  document.getElementById('staff-badge-off').textContent = state.DB.menu.filter(m => !m.tersedia).length;

  if (state.activeStaffTab === 'queue') renderStaffKanban();
  if (state.activeStaffTab === 'pos') renderStaffPOS();
  if (state.activeStaffTab === 'avail') renderAvailabilityTable();
  if (state.activeStaffTab === 'history') renderStaffHistory();
}

export function renderStaffKanban() {
  const known = state.knownOrderIds;   // null pada render pertama -> tanpa sorotan
  setTimeout(() => { state.knownOrderIds = new Set(state.DB.pesanan.map(p => p.id_pesanan)); }, 0);
  ['DITERIMA', 'DIPROSES', 'SIAP'].forEach(st => {
    const list = state.DB.pesanan
      .filter(p => st === 'DITERIMA' ? ['DITERIMA', 'MENUNGGU_BAYAR'].includes(p.status) : p.status === st)
      .sort((a, b) => b.id_pesanan - a.id_pesanan);
    document.getElementById(`col-count-${st}`).textContent = list.length;
    const container = document.getElementById(`kanban-${st}`);

    if (list.length === 0) {
      container.innerHTML = `<div class="empty-box" style="padding:22px 10px;">Kosong</div>`;
      return;
    }

    container.innerHTML = list.map(o => {
      const items = getOrderDetails(o.id_pesanan);
      const total = getOrderTotal(o.id_pesanan);
      const pay = getOrderPayment(o.id_pesanan);

      let buttons = '';
      if (st === 'DITERIMA') {
        if (o.status === 'MENUNGGU_BAYAR') {
          const cd = o.batas_bayar ? formatPayCountdown(o.batas_bayar) : null;
          buttons = `
            <span class="staff-wait-qris${cd && cd.urgent ? ' is-urgent' : ''}" ${o.batas_bayar ? `data-pay-deadline="${escapeHtml(o.batas_bayar)}"` : ''}>
              ${CLOCK_ICON_SVG}<span>Menunggu QRIS${cd ? ` · <strong class="pay-cd-val">${cd.text}</strong>` : ''}</span>
            </span>
            <button class="btn btn-danger-outline btn-xs" onclick="openRejectModal(${o.id_pesanan})">Tolak</button>`;
        } else if (o.metode_bayar_pilihan === 'QRIS' && !pay) {
          buttons = `
            <button class="btn btn-forest btn-xs" style="flex:1;" onclick="advanceOrderStatus(${o.id_pesanan}, 'MENUNGGU_BAYAR')">Tersedia, Buka Bayar</button>
            <button class="btn btn-danger-outline btn-xs" onclick="openRejectModal(${o.id_pesanan})">Tolak</button>`;
        } else {
          buttons = `
            <button class="btn btn-forest btn-xs" style="flex:1;" onclick="advanceOrderStatus(${o.id_pesanan}, 'DIPROSES')">Proses</button>
            <button class="btn btn-danger-outline btn-xs" onclick="openRejectModal(${o.id_pesanan})">Tolak</button>`;
        }
      } else if (st === 'DIPROSES') {
        buttons = `<button class="btn btn-gold btn-xs" style="flex:1;" onclick="advanceOrderStatus(${o.id_pesanan}, 'SIAP')">Tandai Siap</button>`;
      } else if (st === 'SIAP') {
        buttons = pay
          ? `<button class="btn btn-forest btn-xs" style="flex:1;" onclick="completePaidOrder(${o.id_pesanan})">Selesai (Lunas ${pay.metode})</button>`
          : `<button class="btn btn-forest btn-xs" style="flex:1;" onclick="openPaymentModal(${o.id_pesanan})">Konfirmasi Bayar (${formatRp(total)})</button>`;
      }

      return `
        <div class="order-card${known && !known.has(o.id_pesanan) ? ' is-new' : ''}">
          <div class="order-card-head">
            <div>
              <span class="order-code">${escapeHtml(o.kode)}</span>
              ${pay ? `<span class="paid-pill" style="margin-left:4px;">LUNAS ${pay.metode}</span>` : (o.metode_bayar_pilihan ? `<span class="pay-method-pill ${o.metode_bayar_pilihan === 'QRIS' ? 'qris' : 'cash'}">${o.metode_bayar_pilihan === 'QRIS' ? 'QRIS' : 'Cash'}</span>` : '')}
              <div style="margin-top:3px;"><span class="channel-chip">${escapeHtml(formatChannelLabel(o))}</span></div>
            </div>
            <button class="btn btn-outline btn-xs" onclick="openOrderDetailModal(${o.id_pesanan})">Log</button>
          </div>
          <ul class="order-items-mini">
            ${items.map(it => `<li><span>${escapeHtml(it.nama_menu_snapshot)} &times; ${it.jumlah}</span><span>${formatRp(it.subtotal)}</span></li>`).join('')}
          </ul>
          ${o.catatan ? `<div style="font-size:12px; background:var(--cream); padding:6px 9px; border-radius:6px; border:1px solid var(--border); margin-bottom:6px; color:var(--ink);">Catatan: ${escapeHtml(o.catatan)}</div>` : ''}
          <div style="font-size:11px; color:var(--muted);">Masuk ${formatTime(o.waktu_pesan)}</div>
          <div class="order-actions">${buttons}</div>
        </div>`;
    }).join('');
  });
}

export function openRejectModal(id) {
  const o = state.DB.pesanan.find(p => p.id_pesanan === id);
  if (!o || !['DITERIMA', 'MENUNGGU_BAYAR'].includes(o.status) || getOrderPayment(id)) return;

  document.getElementById('reject-order-id').value = id;
  document.getElementById('reject-order-code').textContent = o.kode;
  document.querySelector('input[name="reject-type"][value="HABIS"]').checked = true;

  const items = getOrderDetails(id);
  document.getElementById('reject-items-radios').innerHTML = items.map((it, idx) => `
    <label style="display:flex; align-items:center; gap:7px; background:#fff; padding:7px 9px; border-radius:8px; border:1px solid #e6d4a8; cursor:pointer; font-size:12.5px;">
      <input type="radio" name="reject-menu-cause" value="${it.id_menu}" data-name="${escapeHtml(it.nama_menu_snapshot)}" ${idx===0?'checked':''} onchange="syncRejectReasonText(this.dataset.name)" />
      <span><strong>${escapeHtml(it.nama_menu_snapshot)}</strong> (${it.jumlah})</span>
    </label>`).join('');

  toggleRejectTypeUI();
  if (items[0]) syncRejectReasonText(items[0].nama_menu_snapshot);
  openModal('modal-reject');
}

export function toggleRejectTypeUI() {
  const type = document.querySelector('input[name="reject-type"]:checked').value;
  document.getElementById('reject-menu-picker-box').style.display = type === 'HABIS' ? 'block' : 'none';
  if (type === 'LAINNYA') {
    document.getElementById('reject-reason-text').value = 'Menu tidak dapat dipenuhi';
  } else {
    const checked = document.querySelector('input[name="reject-menu-cause"]:checked');
    if (checked) {
      if (checked.dataset.name) {
        syncRejectReasonText(checked.dataset.name);
      } else {
        const m = state.DB.menu.find(x => x.id_menu === Number(checked.value));
        if (m) syncRejectReasonText(m.nama_menu);
      }
    }
  }
}

export function syncRejectReasonText(name) { document.getElementById('reject-reason-text').value = `${name} habis`; }

export function openPaymentModal(id) {
  const o = state.DB.pesanan.find(p => p.id_pesanan === id);
  if (!o || o.status !== 'SIAP') return;
  if (getOrderPayment(id)) { showToast('Pembayaran sudah tercatat.', 'error'); return; }

  const items = getOrderDetails(id);
  const total = getOrderTotal(id);

  document.getElementById('pay-order-id').value = id;
  document.getElementById('pay-modal-title').textContent = `Catat Pembayaran • ${o.kode}`;
  document.getElementById('pay-cash-received').value = '';
  document.getElementById('pay-change-display').textContent = '';
  document.getElementById('pay-noncash-note').value = '';

  document.getElementById('pay-order-summary').innerHTML = `
    <div style="font-size:12px; color:var(--muted); margin-bottom:4px;">${escapeHtml(formatChannelLabel(o))}${o.metode_bayar_pilihan ? ` • Pilihan pembeli: <strong>${o.metode_bayar_pilihan === 'QRIS' ? 'QRIS' : 'Cash'}</strong>` : ''}</div>
    <ul class="order-items-mini">
      ${items.map(it => `<li><span>${escapeHtml(it.nama_menu_snapshot)} &times; ${it.jumlah}</span><strong>${formatRp(it.subtotal)}</strong></li>`).join('')}
    </ul>
    <div style="display:flex; justify-content:space-between; font-size:15.5px; font-weight:800; color:var(--forest);">
      <span>Total</span>
      <span id="pay-exact-total" data-val="${total}">${formatRp(total)}</span>
    </div>`;

  // Pre-Order: khusus QRIS. QR di Tempat & Kasir: Cash & QRIS
  if (o.kanal === 'PRE_ORDER') {
    document.getElementById('pay-method-group').style.display = 'none';
    selectPayMethod('QRIS');
  } else {
    document.getElementById('pay-method-group').style.display = 'block';
    selectPayMethod(o.metode_bayar_pilihan === 'QRIS' ? 'QRIS' : 'CASH');
  }
  openModal('modal-pay');
}

export function selectPayMethod(method) {
  state.selectedPayMethod = method;
  document.getElementById('pay-method-cash').classList.toggle('active', method === 'CASH');
  document.getElementById('pay-method-qris').classList.toggle('active', method === 'QRIS');
  document.getElementById('pay-cash-helper').style.display = method === 'CASH' ? 'block' : 'none';
  document.getElementById('pay-noncash-helper').style.display = method === 'QRIS' ? 'block' : 'none';
  document.getElementById('pay-noncash-label').textContent = 'Catatan Bukti QRIS (opsional)';
}

export function updateCashChange() {
  const total = Number(document.getElementById('pay-exact-total').dataset.val) || 0;
  const raw = document.getElementById('pay-cash-received').value.trim();
  const d = document.getElementById('pay-change-display');
  if (raw === '') { d.textContent = ''; return; }
  const rec = Number(raw);
  if (Number.isNaN(rec) || rec < 0) {
    d.style.color = 'var(--danger)';
    d.textContent = 'Nominal tidak valid';
    return;
  }
  const diff = rec - total;
  d.style.color = diff < 0 ? 'var(--danger)' : 'var(--success)';
  d.textContent = diff < 0 ? `Kurang ${formatRp(Math.abs(diff))}` : `Kembalian ${formatRp(diff)}`;
}

export function renderStaffPOS() {
  Object.keys(state.posCart).forEach(id => {
    const m = state.DB.menu.find(x => x.id_menu === Number(id));
    if (!m || !m.tersedia) delete state.posCart[id];
  });

  const q = (document.getElementById('pos-search').value || '').trim().toLowerCase();
  const list = state.DB.menu.filter(m => !q || m.nama_menu.toLowerCase().includes(q));
  document.getElementById('pos-menu-grid').innerHTML = list.map(m => {
    const qty = state.posCart[m.id_menu] || 0;
    const action = !m.tersedia
      ? `<span class="pos-item-off">Habis</span>`
      : qty > 0
        ? `<div class="qty-stepper" onclick="event.stopPropagation()"><button type="button" onclick="updatePOSCart(${m.id_menu},-1)" aria-label="Kurangi ${escapeHtml(m.nama_menu)}">${MINUS_SM_ICON_SVG}</button><span>${qty}</span><button type="button" onclick="updatePOSCart(${m.id_menu},1)" aria-label="Tambah ${escapeHtml(m.nama_menu)}">${PLUS_SM_ICON_SVG}</button></div>`
        : `<button type="button" class="add-btn" onclick="event.stopPropagation(); updatePOSCart(${m.id_menu},1)" aria-label="Tambah ${escapeHtml(m.nama_menu)}">${PLUS_ICON_SVG}</button>`;
    return `
      <div class="pos-item${m.tersedia ? '' : ' unavailable'}${qty > 0 ? ' is-selected' : ''}" ${m.tersedia ? `onclick="updatePOSCart(${m.id_menu}, 1)"` : ''}>
        <div class="pos-item-title">${escapeHtml(m.nama_menu)}</div>
        <div class="pos-item-foot">
          <strong class="pos-item-price">${formatRp(m.harga)}</strong>
          ${action}
        </div>
      </div>`;
  }).join('');

  const entries = Object.entries(state.posCart).map(([id, qty]) => {
    const m = state.DB.menu.find(x => x.id_menu === Number(id));
    return (m && m.tersedia) ? { m, qty } : null;
  }).filter(Boolean);
  document.getElementById('pos-total').textContent = formatRp(entries.reduce((s, e) => s + e.m.harga * e.qty, 0));
  document.getElementById('pos-cart-list').innerHTML = entries.length === 0
    ? `<div class="empty-box">Pilih menu.</div>`
    : entries.map(({ m, qty }) => `
        <div class="cart-row no-thumb">
          <div><strong>${escapeHtml(m.nama_menu)}</strong><small>${formatRp(m.harga * qty)}</small></div>
          <div class="qty-stepper"><button type="button" onclick="updatePOSCart(${m.id_menu},-1)" aria-label="Kurangi">${MINUS_SM_ICON_SVG}</button><span>${qty}</span><button type="button" onclick="updatePOSCart(${m.id_menu},1)" aria-label="Tambah">${PLUS_SM_ICON_SVG}</button></div>
        </div>`).join('');
}

export function updatePOSCart(id, d) {
  const m = state.DB.menu.find(x => x.id_menu === id);
  if (!m || !m.tersedia) return;
  const n = (state.posCart[id] || 0) + d;
  if (n <= 0) delete state.posCart[id]; else state.posCart[id] = n;
  renderStaffPOS();
}

export function renderAvailabilityTable() {
  const q = (document.getElementById('avail-search').value || '').trim().toLowerCase();
  const st = document.getElementById('avail-filter').value;
  const list = state.DB.menu.filter(m => {
    if (st === 'OFF' && m.tersedia) return false;
    if (st === 'ON' && !m.tersedia) return false;
    if (q && !m.nama_menu.toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById('staff-avail-tbody').innerHTML = list.map(m => `
    <tr>
      <td><strong>${escapeHtml(m.nama_menu)}</strong></td>
      <td>${escapeHtml(m.kategori)}</td>
      <td>${formatRp(m.harga)}</td>
      <td><span class="status-badge ${m.tersedia ? 'status-SELESAI' : 'status-DITOLAK'}">${m.tersedia ? 'Tersedia' : 'Tidak Tersedia'}</span></td>
      <td style="font-size:12px; color:var(--muted);">${escapeHtml(m.cara_ubah)} • ${formatTime(m.waktu_ubah_status)}</td>
      <td><button class="toggle-btn ${m.tersedia ? 'off' : 'on'}" onclick="toggleMenuAvailability(${m.id_menu})">${m.tersedia ? 'Nonaktifkan' : 'Aktifkan'}</button></td>
    </tr>`).join('');
}

export function renderStaffHistory() {
  const f = document.getElementById('history-status-filter').value;
  const list = state.DB.pesanan
    .filter(p => f === 'ALL' ? ['SELESAI', 'DITOLAK'].includes(p.status) : p.status === f)
    .sort((a, b) => b.id_pesanan - a.id_pesanan);

  document.getElementById('staff-history-tbody').innerHTML = list.map(o => {
    const items = getOrderDetails(o.id_pesanan);
    const pay = getOrderPayment(o.id_pesanan);
    return `
      <tr>
        <td><strong>${escapeHtml(o.kode)}</strong><div style="font-size:11px; color:var(--muted);">${escapeHtml(formatChannelLabel(o))}</div></td>
        <td style="font-size:12px;">${formatDateTime(o.waktu_pesan)}</td>
        <td style="font-size:12px;">${items.map(i => `${escapeHtml(i.nama_menu_snapshot)} (${i.jumlah})`).join(', ')}</td>
        <td><strong>${o.status === 'DITOLAK' ? '-' : formatRp(getOrderTotal(o.id_pesanan))}</strong></td>
        <td>
          <span class="status-badge status-${o.status}">${o.status}</span>
          <div style="font-size:11px; color:var(--muted); margin-top:2px;">${o.status === 'DITOLAK' ? escapeHtml(o.alasan_penolakan) : (pay ? pay.metode : '')}</div>
        </td>
        <td><button class="btn btn-outline btn-xs" onclick="openOrderDetailModal(${o.id_pesanan})">Log</button></td>
      </tr>`;
  }).join('');
}

async function runStaffAction(task) {
  try {
    await task();
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    await refreshData();
  }
}

export function completePaidOrder(id) {
  if (!canOperateStaff()) return;
  return runStaffAction(async () => {
    const res = await api.post(`/api/orders/${id}/status`, { status: 'SELESAI' });
    showToast(`${res.order.kode} selesai.`);
  });
}

export function advanceOrderStatus(id, nextStatus) {
  if (!canOperateStaff()) return;
  return runStaffAction(async () => {
    const res = await api.post(`/api/orders/${id}/status`, { status: nextStatus });
    const label = nextStatus === 'MENUNGGU_BAYAR' ? 'Tersedia (Menunggu Bayar QRIS)' : nextStatus;
    showToast(`${res.order.kode}: ${label}`);
  });
}

export function confirmRejectOrder() {
  if (!canOperateStaff()) return;
  const id = Number(document.getElementById('reject-order-id').value);
  const reason = document.getElementById('reject-reason-text').value.trim();
  if (!reason) { showToast('Isi alasan penolakan.', 'error'); return; }

  let menuCause = null;
  if (document.querySelector('input[name="reject-type"]:checked').value === 'HABIS') {
    const checked = document.querySelector('input[name="reject-menu-cause"]:checked');
    if (checked) menuCause = Number(checked.value);
  }

  return runStaffAction(async () => {
    const res = await api.post(`/api/orders/${id}/reject`, { alasan_penolakan: reason, menu_penyebab_id: menuCause });
    closeModal('modal-reject');
    showToast(res.disabled_menu
      ? `${res.order.kode} ditolak. "${res.disabled_menu}" otomatis dinonaktifkan.`
      : `${res.order.kode} ditolak.`);
  });
}

export function confirmPayment() {
  if (!canOperateStaff()) return;
  const id = Number(document.getElementById('pay-order-id').value);
  const o = state.DB.pesanan.find(p => p.id_pesanan === id);
  if (!o || o.status !== 'SIAP' || getOrderPayment(id)) { closeModal('modal-pay'); return; }

  const method = o.kanal === 'PRE_ORDER' ? 'QRIS' : state.selectedPayMethod;
  const total = getOrderTotal(id);
  const cashRaw = document.getElementById('pay-cash-received').value.trim();

  if (method === 'CASH' && cashRaw !== '') {
    const cashVal = Number(cashRaw);
    if (Number.isNaN(cashVal) || cashVal < total) {
      showToast('Uang cash diterima kurang dari total pembayaran.', 'error');
      return;
    }
  }

  return runStaffAction(async () => {
    const res = await api.post(`/api/orders/${id}/pay`, {
      metode: method,
      catatan_bukti: method === 'QRIS' ? document.getElementById('pay-noncash-note').value.trim() : '',
      cash_received: method === 'CASH' && cashRaw !== '' ? Number(cashRaw) : null
    });
    closeModal('modal-pay');
    showToast(`Pembayaran ${res.order.kode} (${res.payment.metode}) dicatat. Status SELESAI.`);
  });
}

export function submitCashierOrder() {
  if (!canOperateStaff()) return;
  const items = Object.entries(state.posCart).map(([id, qty]) => ({ id_menu: Number(id), qty }));
  if (items.length === 0) { showToast('Pesanan masih kosong.', 'error'); return; }

  return runStaffAction(async () => {
    const res = await api.post('/api/orders', {
      kanal: 'KASIR',
      nama_pelanggan: document.getElementById('pos-cust-name').value,
      catatan: document.getElementById('pos-note').value,
      items
    });
    state.posCart = {};
    document.getElementById('pos-cust-name').value = '';
    document.getElementById('pos-note').value = '';
    showToast(`${res.order.kode} masuk antrean.`);
    switchStaffTab('queue');
  });
}

export function toggleMenuAvailability(id) {
  if (!canOperateStaff()) return;
  return runStaffAction(async () => {
    const res = await api.patch(`/api/menu/${id}/availability`);
    showToast(`${res.menu.nama_menu} → ${res.menu.tersedia ? 'Tersedia' : 'Tidak Tersedia'}`);
  });
}
