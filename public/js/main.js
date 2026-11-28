// <auto-imports>
import { clearOwnOrders, state } from './state.js';
import { api, fetchBootstrap, subscribeRealtimeEvents } from './api.js';
import { PRINTER_ICON_SVG, canOperateStaff, canViewOwner, closeModal, escapeHtml, formatChannelLabel, formatDateTime, formatPayCountdown, formatRp, getOrderDetails, getOrderPayment, getOrderTotal, getOwnVisibleOrders, getUserName, openModal, showToast } from './utils.js';
import { openQRPickerModal, renderCategoryStrip, renderCustomerMenu, renderTrackerView } from './buyer.js';
import { openInvoiceModal } from './qris.js';
import { renderStaffPanel } from './staff.js';
import { renderOwnerDashboard } from './owner.js';
import * as utilsModule from './utils.js';
import * as buyerModule from './buyer.js';
import * as qrisModule from './qris.js';
import * as staffModule from './staff.js';
import * as ownerModule from './owner.js';
import * as seat3dModule from './seat3d.js';
import * as mainModule from './main.js';
// </auto-imports>

export function detectSessionFromURL() {
  const params = new URLSearchParams(window.location.search);
  let qrParam = params.get('qr') || params.get('meja');

  if (!qrParam && window.location.hash) {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    qrParam = hashParams.get('qr') || hashParams.get('meja');
  }

  if (qrParam) {
    const key = qrParam.trim().toUpperCase();
    const foundTable = state.DB.meja.find(m => m.aktif && (
      m.token_qr.toUpperCase() === key ||
      m.kode_meja.toUpperCase() === key ||
      `QR-BMK-${m.kode_meja}`.toUpperCase() === key
    ));
    if (foundTable) {
      state.appMode = 'qr';
      state.selectedTableId = foundTable.id_meja;
      return true;
    }
  }
  return false;
}

export function setAppMode(mode, opts = {}) {
  state.appMode = mode;
  closeModal('modal-qr-picker');
  closeModal('modal-qris-pay');
  closeModal('modal-seat-3d');

  if (mode === 'qr') {
    if (!state.selectedTableId) state.selectedTableId = 3;
    state.buyerSubView = 'customer';
    const t = state.DB.meja.find(m => m.id_meja === Number(state.selectedTableId));
    if (t) {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search + `#qr=${t.token_qr}`);
      } catch (e) {
        window.location.hash = `qr=${t.token_qr}`;
      }
    }
    renderAll();
    if (!opts.skipQRPicker) {
      openQRPickerModal();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  } else if (mode === 'preorder') {
    state.buyerSubView = 'customer';
    if (window.location.hash) {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (e) {
        window.location.hash = '';
      }
    }
  } else if (mode === 'admin') {
    if (state.currentUser) {
      if (state.currentUser.peran !== 'PEMILIK' && state.adminSubView === 'owner') {
        state.adminSubView = 'staff';
      }
    }
  }

  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function handleBrandClick() {
  if (state.appMode === 'admin') {
    setAppMode('qr', { skipQRPicker: true });
  } else {
    setAppMode('admin');
  }
}

export function setBuyerSubView(sub) {
  state.buyerSubView = sub;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function setAdminSubView(sub) {
  if (!canOperateStaff()) return;
  if (sub === 'owner' && !canViewOwner()) {
    showToast('Khusus Pemilik.', 'error');
    return;
  }
  state.adminSubView = sub;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function syncVisibleView() {
  let target = 'customer';
  if (state.appMode === 'admin') {
    if (!state.currentUser) target = 'admin-login';
    else target = (state.adminSubView === 'owner' && canViewOwner()) ? 'owner' : 'staff';
  } else {
    target = state.buyerSubView === 'tracker' ? 'tracker' : 'customer';
  }

  ['customer', 'tracker', 'admin-login', 'staff', 'owner'].forEach(v => {
    document.getElementById(`view-${v}`).classList.toggle('active', v === target);
  });
}

export function toggleUserMenu(e) {
  if (e) e.stopPropagation();
  const wrap = document.getElementById('user-menu-wrap');
  const btn = document.getElementById('user-avatar-btn');
  if (!wrap || !btn) return;
  const open = wrap.classList.toggle('open');
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

export function closeUserMenu() {
  const wrap = document.getElementById('user-menu-wrap');
  const btn = document.getElementById('user-avatar-btn');
  if (wrap) wrap.classList.remove('open');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

export function renderHeader() {
  const slider = document.getElementById('mode-slider');
  const adminSlider = document.getElementById('admin-mode-slider');
  const rightSlot = document.getElementById('header-right-slot');
  const activeQueue = state.DB.pesanan.filter(p => ['DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP'].includes(p.status)).length;

  if (state.appMode === 'qr' || state.appMode === 'preorder') {
    slider.style.display = 'grid';
    slider.setAttribute('data-mode', state.appMode);
    ['qr', 'preorder'].forEach(m => {
      const btn = document.getElementById(`mode-btn-${m}`);
      if (!btn) return;
      btn.classList.toggle('active', state.appMode === m);
      btn.setAttribute('aria-selected', state.appMode === m ? 'true' : 'false');
    });
    if (adminSlider) {
      adminSlider.style.display = 'none';
      adminSlider.innerHTML = '';
    }

    const ownCount = getOwnVisibleOrders().filter(o => ['DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP'].includes(o.status)).length;
    const modeIndicator = state.appMode === 'qr'
      ? `<button type="button" class="table-picker-btn" onclick="openQRPickerModal()" title="Ganti Meja">
           <span>Meja ${Number(state.selectedTableId)}</span>
           <span style="font-size:10px; opacity:0.8;">▾</span>
         </button>`
      : '';

    rightSlot.innerHTML = `
      ${modeIndicator}
      <nav class="nav-tabs" aria-label="Navigasi Pembeli">
        <button class="nav-tab ${state.buyerSubView === 'customer' ? 'active' : ''}" onclick="setBuyerSubView('customer')">Menu</button>
        <button class="nav-tab ${state.buyerSubView === 'tracker' ? 'active' : ''}" onclick="setBuyerSubView('tracker')">
          Pesanan ${ownCount > 0 ? `<span class="dot-count">${ownCount}</span>` : ''}
        </button>
      </nav>`;
  } else {
    // Mode Admin: sembunyikan tombol QR di Tempat & Pre-Order (klik logo untuk kembali)
    slider.style.display = 'none';

    if (!state.currentUser) {
      if (adminSlider) {
        adminSlider.style.display = 'none';
        adminSlider.innerHTML = '';
      }
      rightSlot.innerHTML = '';
    } else {
      const isOwner = state.currentUser.peran === 'PEMILIK';
      if (adminSlider) {
        adminSlider.style.display = 'grid';
        adminSlider.classList.toggle('is-single', !isOwner);
        adminSlider.setAttribute('data-admin-view', (isOwner && state.adminSubView === 'owner') ? 'owner' : 'staff');
        adminSlider.innerHTML = `
          <div class="mode-slider-thumb" aria-hidden="true"></div>
          <button type="button" class="mode-slider-btn ${state.adminSubView === 'staff' ? 'active' : ''}" role="tab" aria-selected="${state.adminSubView === 'staff' ? 'true' : 'false'}" onclick="setAdminSubView('staff')">
            <span>Karyawan</span>
            <span class="dot-count">${activeQueue}</span>
          </button>
          ${isOwner ? `<button type="button" class="mode-slider-btn ${state.adminSubView === 'owner' ? 'active' : ''}" role="tab" aria-selected="${state.adminSubView === 'owner' ? 'true' : 'false'}" onclick="setAdminSubView('owner')"><span>Pemilik</span></button>` : ''}`;
      }

      rightSlot.innerHTML = `
        <div class="user-menu-wrap" id="user-menu-wrap">
          <button type="button" class="user-avatar-btn" id="user-avatar-btn" onclick="toggleUserMenu(event)" aria-label="Akun ${escapeHtml(state.currentUser.nama)}" aria-haspopup="menu" aria-expanded="false" title="${escapeHtml(state.currentUser.nama)}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="4"/>
              <path d="M5 20a7 7 0 0 1 14 0"/>
            </svg>
          </button>
          <div class="user-dropdown" id="user-dropdown" role="menu">
            <div class="user-dropdown-head">
              <strong>${escapeHtml(state.currentUser.nama)}</strong>
              <span>${isOwner ? 'Pemilik' : 'Karyawan'}</span>
            </div>
            <button type="button" class="user-dropdown-logout" role="menuitem" onclick="closeUserMenu(); logoutUser();">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              <span>Keluar Akun</span>
            </button>
          </div>
        </div>`;
    }
  }
}

export function quickLogin(u, p) {
  document.getElementById('login-username').value = u;
  document.getElementById('login-password').value = p;
  handleLogin({ preventDefault: () => {} });
}

export function openOrderDetailModal(id) {
  const o = state.DB.pesanan.find(p => p.id_pesanan === id);
  if (!o) return;
  const items = getOrderDetails(id);
  const total = getOrderTotal(id);
  const pay = getOrderPayment(id);

  document.getElementById('order-detail-body').innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <div><strong style="font-size:18px; color:var(--forest);">${escapeHtml(o.kode)}</strong><div style="font-size:12px; color:var(--muted);">${escapeHtml(formatChannelLabel(o))}</div></div>
      <span class="status-badge status-${o.status}">${o.status}</span>
    </div>
    ${o.status === 'DITOLAK' ? `<div style="background:var(--canvas); color:var(--danger); border:1px solid var(--border); padding:9px 12px; border-radius:10px; margin-bottom:10px; font-size:12.5px;"><strong>Alasan:</strong> ${escapeHtml(o.alasan_penolakan)}</div>` : ''}
    <ul class="order-items-mini">
      ${items.map(it => `<li><span>${escapeHtml(it.nama_menu_snapshot)} (${formatRp(it.harga_satuan)} &times; ${it.jumlah})</span><strong>${formatRp(it.subtotal)}</strong></li>`).join('')}
    </ul>
    <div style="display:flex; justify-content:space-between; font-weight:800; color:var(--forest); margin-bottom:10px;">
      <span>Total</span><span>${o.status === 'DITOLAK' ? 'Rp0' : formatRp(total)}</span>
    </div>
    ${pay ? `<div style="background:var(--canvas); color:var(--ink); border:1px solid var(--border); padding:9px 12px; border-radius:10px; font-size:12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;"><span><strong style="color:var(--success);">${pay.metode === 'TUNAI' ? 'CASH' : pay.metode}</strong> • ${formatDateTime(pay.waktu_bayar)} • ${escapeHtml(getUserName(pay.id_pengguna))} (${escapeHtml(pay.catatan_bukti)})</span><button type="button" class="btn btn-forest btn-xs" style="display:inline-flex; align-items:center; gap:4px;" onclick="closeModal('modal-order-detail'); openInvoiceModal(${o.id_pesanan});">${PRINTER_ICON_SVG}<span>Cetak Invoice</span></button></div>` : ''}
    <ul class="timeline-list">
      ${(o.riwayat_status || []).map(r => `<li><strong>${r.status}</strong> · ${formatDateTime(r.waktu)} (${escapeHtml(r.oleh)})</li>`).join('')}
    </ul>`;
  openModal('modal-order-detail');
}

export function renderAll() {
  syncVisibleView();
  renderHeader();
  renderCategoryStrip();
  renderCustomerMenu();
  renderTrackerView();
  if (canOperateStaff()) renderStaffPanel();
  if (canViewOwner()) renderOwnerDashboard();
  seat3dModule.refreshSeatPickerIfOpen();
}

/* ---------- Sinkronisasi data dengan server ---------- */
let pendingRender = false;

export function requestRender() {
  const a = document.activeElement;
  const typingInCart = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest('#desktop-cart-container, #mobile-cart-container');
  if (typingInCart) { pendingRender = true; return; }   // jangan hapus input yang sedang diketik
  pendingRender = false;
  renderAll();
}

export async function refreshData() {
  try {
    state.DB = await fetchBootstrap();
  } catch (e) {
    console.error(e);
    return false;
  }
  requestRender();
  return true;
}

/* ---------- Login / logout / reset ---------- */
export async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value.trim();
  try {
    const res = await api.post('/api/auth/login', { username, password });
    state.authToken = res.token;
    state.currentUser = res.user;
    state.adminSubView = res.user.peran === 'PEMILIK' ? 'owner' : 'staff';
    state.appMode = 'admin';
    showToast(`Masuk sebagai ${res.user.nama} (${res.user.peran === 'PEMILIK' ? 'Pemilik' : 'Karyawan'})`);
    await refreshData();
  } catch (err) {
    showToast(err.status === 401 ? 'Username atau kata sandi salah.' : err.message, 'error');
  }
}

export async function logoutUser() {
  try { await api.post('/api/auth/logout'); } catch (e) { /* sesi mungkin sudah berakhir */ }
  state.authToken = null;
  state.currentUser = null;
  state.knownOrderIds = null;
  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
  showToast('Berhasil keluar dari akun Admin.');
  await refreshData();
}

export async function resetDemoDatabase() {
  try {
    await api.post('/api/demo/reset');
    clearOwnOrders();
    state.customerCart = {};
    state.cartFormState = { name: '', serveType: 'DI_TEMPAT', note: '', payMethod: 'CASH' };
    state.posCart = {};
    state.knownOrderIds = null;
    showToast('Data simulasi direset.');
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    await refreshData();
  }
}

function handleAuthExpired() {
  state.authToken = null;
  state.currentUser = null;
  state.knownOrderIds = null;
  showToast('Sesi berakhir. Silakan masuk lagi.', 'error');
  refreshData();
}

/* ---------- Inisialisasi ---------- */
async function init() {
  window.state = state;
  Object.assign(window, utilsModule, buyerModule, qrisModule, staffModule, ownerModule, seat3dModule, mainModule);

  try {
    state.DB = await fetchBootstrap();
  } catch (e) {
    showToast(e.message, 'error');
  }

  const detectedFromURL = detectSessionFromURL();
  window.addEventListener('hashchange', () => { detectSessionFromURL(); renderAll(); });
  window.addEventListener('auth-expired', handleAuthExpired);
  window.addEventListener('afterprint', () => document.body.classList.remove('printing-invoice'));
  document.addEventListener('focusout', () => {
    if (pendingRender) setTimeout(requestRender, 80);
  });

  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', e => {
      if (e.target === bd) closeModal(bd.id);
    });
  });
  document.addEventListener('click', e => {
    const wrap = document.getElementById('user-menu-wrap');
    if (wrap && wrap.classList.contains('open') && !wrap.contains(e.target)) {
      closeUserMenu();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeUserMenu();
      document.querySelectorAll('.modal-backdrop.open').forEach(m => closeModal(m.id));
    }
  });

  renderAll();
  if (state.appMode === 'qr' && !detectedFromURL) openQRPickerModal();

  let refreshTimer = null;
  subscribeRealtimeEvents(() => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshData, 200);
  });

  // Update timer hitung mundur batas bayar QRIS (10 menit) setiap detik
  let expireRefreshPending = false;
  setInterval(() => {
    const els = document.querySelectorAll('[data-pay-deadline]');
    if (els.length === 0) return;
    let anyExpired = false;
    els.forEach(el => {
      const deadline = el.getAttribute('data-pay-deadline');
      if (!deadline) return;
      const cd = formatPayCountdown(deadline);
      const valEl = el.querySelector('.pay-cd-val') || el;
      valEl.textContent = cd.text;
      el.classList.toggle('is-urgent', cd.urgent || cd.expired);
      if (cd.expired) anyExpired = true;
    });
    if (anyExpired && !expireRefreshPending) {
      expireRefreshPending = true;
      const qrisModal = document.getElementById('modal-qris-pay');
      if (qrisModal && qrisModal.classList.contains('open') && state.pendingQrisCheckout && state.pendingQrisCheckout.batas_bayar) {
        const ckCd = formatPayCountdown(state.pendingQrisCheckout.batas_bayar);
        if (ckCd.expired) {
          closeModal('modal-qris-pay');
          showToast('Batas waktu bayar QRIS (10 menit) habis. Pesanan otomatis dibatalkan.', 'error');
        }
      }
      setTimeout(async () => {
        await refreshData();
        expireRefreshPending = false;
      }, 900);
    }
  }, 1000);
}

init();
