// <auto-imports>
import { addOwnOrder, state } from './state.js';
import { api } from './api.js';
import { CASH_ICON_SVG, CLOCK_ICON_SVG, MINUS_SM_ICON_SVG, PLUS_ICON_SVG, PLUS_SM_ICON_SVG, PRINTER_ICON_SVG, QRIS_LOGO_SVG, bumpElements, closeModal, escapeHtml, formatPayCountdown, formatRp, formatTime, getDishArtSVG, getDishImageURL, getOrderDetails, getOrderPayment, getOrderTotal, getOwnVisibleOrders, openModal, showToast } from './utils.js';
import { openInvoiceModal, startMidtransQRISCheckout, startQRISForExistingOrder } from './qris.js';
import { openSeatPickerModal } from './seat3d.js';
import { refreshData, renderAll, setBuyerSubView } from './main.js';
// </auto-imports>

export function openQRPickerModal() {
  const grid = document.getElementById('qr-sim-grid');
  grid.innerHTML = state.DB.meja.filter(m => m.aktif).map(m => `
    <button type="button" class="qr-sim-card ${Number(state.selectedTableId) === m.id_meja ? 'active' : ''}" onclick="selectSimulatedQR(${m.id_meja})">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zm4 4h3v3h-3z"/>
      </svg>
      <strong>Meja ${m.id_meja}</strong>
    </button>`).join('');
  openModal('modal-qr-picker');
}

export function selectSimulatedQR(tableId) {
  state.selectedTableId = Number(tableId);
  state.appMode = 'qr';
  state.buyerSubView = 'customer';
  const t = state.DB.meja.find(m => m.id_meja === state.selectedTableId);
  if (t) {
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search + `#qr=${t.token_qr}`);
    } catch (e) {
      window.location.hash = `qr=${t.token_qr}`;
    }
    showToast(`Meja ${t.id_meja} aktif`);
  }
  closeModal('modal-qr-picker');
  renderAll();
}

export function setBuyerPayMethod(method) {
  state.cartFormState.payMethod = method;
  renderCartUI();
}

export function setPreOrderServeType(type) {
  state.cartFormState.serveType = type;
  renderCartUI();
}

export const CATEGORIES = ['SEMUA', 'FAVORIT', 'Mie & Kwetiaw', 'Aneka Nasi', 'Nasi Goreng', 'Minuman'];

export function renderCategoryStrip() {
  const labels = { SEMUA: 'Semua', FAVORIT: 'Favorit' };
  document.getElementById('category-strip').innerHTML = CATEGORIES.map(c => `
    <button class="cat-pill ${state.activeCategory === c ? 'active' : ''}" onclick="setCategory('${c}')">
      ${labels[c] || c}
    </button>`).join('');
}

export function setCategory(c) { state.activeCategory = c; renderCategoryStrip(); renderCustomerMenu(); }

export function renderCustomerMenu() {
  const q = (document.getElementById('menu-search').value || '').trim().toLowerCase();

  Object.keys(state.customerCart).forEach(id => {
    const m = state.DB.menu.find(x => x.id_menu === Number(id));
    if (!m || !m.tersedia) delete state.customerCart[id];
  });

  const filtered = state.DB.menu.filter(m => {
    if (state.activeCategory === 'FAVORIT' && !m.populer) return false;
    if (state.activeCategory !== 'SEMUA' && state.activeCategory !== 'FAVORIT' && m.kategori !== state.activeCategory) return false;
    if (q && !m.nama_menu.toLowerCase().includes(q)) return false;
    return true;
  });

  const headingEl = document.getElementById('menu-view-heading');
  const countEl = document.getElementById('menu-count-chip');
  if (headingEl) headingEl.textContent = 'Daftar Menu';
  if (countEl) {
    const availCount = filtered.filter(m => m.tersedia).length;
    countEl.textContent = `${availCount} dari ${filtered.length} tersedia`;
  }

  // Featured Strip ("Menu Andalan") saat kategori SEMUA tanpa pencarian
  const featSection = document.getElementById('featured-menu-section');
  const featGrid = document.getElementById('featured-menu-grid');
  if (featSection && featGrid) {
    const showFeatured = state.activeCategory === 'SEMUA' && !q;
    featSection.style.display = showFeatured ? 'block' : 'none';
    if (showFeatured) {
      const picks = [];
      const seenImg = new Set();
      for (const m of state.DB.menu) {
        const imgUrl = getDishImageURL(m);
        if (m.tersedia && m.populer && !seenImg.has(imgUrl)) {
          picks.push(m);
          seenImg.add(imgUrl);
          if (picks.length === 4) break;
        }
      }
      featGrid.innerHTML = picks.map(m => {
        const qty = state.customerCart[m.id_menu] || 0;
        const action = qty > 0
          ? `<div class="qty-stepper"><button type="button" onclick="updateCustomerCart(${m.id_menu},-1)" aria-label="Kurangi">${MINUS_SM_ICON_SVG}</button><span>${qty}</span><button type="button" onclick="updateCustomerCart(${m.id_menu},1)" aria-label="Tambah">${PLUS_SM_ICON_SVG}</button></div>`
          : `<button type="button" class="add-btn" onclick="updateCustomerCart(${m.id_menu},1)" title="Tambah ke keranjang" aria-label="Tambah ${escapeHtml(m.nama_menu)}">${PLUS_ICON_SVG}</button>`;
        return `
          <article class="feat-card">
            <div class="feat-media">
              <span class="feat-badge">Andalan</span>
              ${getDishArtSVG(m, m.nama_menu)}
            </div>
            <div class="feat-title">${escapeHtml(m.nama_menu)}</div>
            <div class="feat-foot">
              <span class="feat-price">${formatRp(m.harga)}</span>
              ${action}
            </div>
          </article>`;
      }).join('');
    }
  }

  const listTitleEl = document.getElementById('catalog-list-title');
  const listCountEl = document.getElementById('catalog-list-count');
  if (listTitleEl && listCountEl) {
    const catNames = { SEMUA: 'Semua Menu', FAVORIT: 'Menu Favorit' };
    listTitleEl.textContent = q ? `Hasil untuk "${q}"` : (catNames[state.activeCategory] || state.activeCategory);
    listCountEl.textContent = `${filtered.length} menu`;
  }

  const grid = document.getElementById('full-menu-grid');
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-box" style="grid-column:1/-1;">Menu tidak ditemukan.</div>`;
  } else {
    grid.innerHTML = filtered.map(m => {
      const qty = state.customerCart[m.id_menu] || 0;
      const tag = !m.tersedia
        ? `<span class="dish-tag off">Habis</span>`
        : (m.populer ? `<span class="dish-tag fav">Favorit</span>` : '');

      const action = !m.tersedia
        ? `<span class="soldout-pill">Tidak tersedia</span>`
        : qty > 0
          ? `<div class="qty-stepper"><button type="button" onclick="updateCustomerCart(${m.id_menu},-1)" aria-label="Kurangi">${MINUS_SM_ICON_SVG}</button><span>${qty}</span><button type="button" onclick="updateCustomerCart(${m.id_menu},1)" aria-label="Tambah">${PLUS_SM_ICON_SVG}</button></div>`
          : `<button type="button" class="add-btn" onclick="updateCustomerCart(${m.id_menu},1)" title="Tambah ke keranjang" aria-label="Tambah ${escapeHtml(m.nama_menu)}">${PLUS_ICON_SVG}</button>`;

      return `
        <article class="dish-card ${m.tersedia ? '' : 'unavailable'}">
          <div class="dish-media">${tag}${getDishArtSVG(m, m.nama_menu)}</div>
          <div class="dish-body">
            <div>
              <div class="dish-cat">${escapeHtml(m.kategori)}</div>
              <div class="dish-title">${escapeHtml(m.nama_menu)}</div>
            </div>
            <div class="dish-footer">
              <div class="dish-price">${formatRp(m.harga)}</div>
              ${action}
            </div>
          </div>
        </article>`;
    }).join('');
  }

  renderCartUI();
}

export function updateCustomerCart(id_menu, delta) {
  const m = state.DB.menu.find(x => x.id_menu === id_menu);
  if (!m || !m.tersedia) { showToast('Menu sedang tidak tersedia.', 'error'); return; }
  const next = (state.customerCart[id_menu] || 0) + delta;
  if (next <= 0) delete state.customerCart[id_menu];
  else state.customerCart[id_menu] = next;
  renderCustomerMenu();
  bumpElements(['#mob-cart-qty', '#mob-cart-total', '#desktop-cart-container .total-line span:last-child']);
}

export function buildCartInnerHTML(prefix) {
  const entries = Object.entries(state.customerCart).map(([id, qty]) => {
    const m = state.DB.menu.find(x => x.id_menu === Number(id));
    return m ? { m, qty } : null;
  }).filter(Boolean);

  const totalQty = entries.reduce((s, e) => s + e.qty, 0);
  const totalRp = entries.reduce((s, e) => s + e.m.harga * e.qty, 0);

  const isQR = state.appMode === 'qr';
  const headBadge = isQR
    ? `<span class="context-badge qr">Meja ${Number(state.selectedTableId)}</span>`
    : `<span class="context-badge po">Pre-Order</span>`;

  const poFields = isQR ? '' : `
    <div class="form-group">
      <label>Nama</label>
      <input type="text" class="form-control" value="${escapeHtml(state.cartFormState.name)}" placeholder="Opsional" oninput="state.cartFormState.name=this.value" />
    </div>
    <div class="form-group">
      <label>Penyajian</label>
      <div class="mode-switch">
        <button type="button" class="${state.cartFormState.serveType === 'DI_TEMPAT' ? 'active' : ''}" onclick="setPreOrderServeType('DI_TEMPAT')">Di Tempat</button>
        <button type="button" class="${state.cartFormState.serveType === 'DIBUNGKUS' ? 'active' : ''}" onclick="setPreOrderServeType('DIBUNGKUS')">Dibungkus</button>
      </div>
    </div>`;

  const itemsHtml = entries.length === 0
    ? `<div class="empty-box">Keranjang masih kosong.</div>`
    : entries.map(({ m, qty }) => `
        <div class="cart-row">
          <div class="cart-thumb">
            <img src="${getDishImageURL(m)}" alt="${escapeHtml(m.nama_menu)}" width="46" height="46" loading="lazy" />
          </div>
          <div>
            <strong>${escapeHtml(m.nama_menu)}</strong>
            <small>${formatRp(m.harga * qty)}</small>
          </div>
          <div class="qty-stepper">
            <button type="button" onclick="updateCustomerCart(${m.id_menu},-1)" aria-label="Kurangi">${MINUS_SM_ICON_SVG}</button>
            <span>${qty}</span>
            <button type="button" onclick="updateCustomerCart(${m.id_menu},1)" aria-label="Tambah">${PLUS_SM_ICON_SVG}</button>
          </div>
        </div>`).join('');

  const paySection = isQR
    ? `<div class="form-group">
         <label>Metode Pembayaran</label>
         <div class="mode-switch">
           <button type="button" class="${state.cartFormState.payMethod === 'CASH' ? 'active' : ''}" onclick="setBuyerPayMethod('CASH')">${CASH_ICON_SVG}<span>Cash</span></button>
           <button type="button" class="${state.cartFormState.payMethod === 'QRIS' ? 'active' : ''}" onclick="setBuyerPayMethod('QRIS')" aria-label="QRIS">${QRIS_LOGO_SVG}</button>
         </div>
       </div>
       <p class="pay-helper-note">${state.cartFormState.payMethod === 'QRIS' ? 'QRIS aktif setelah dapur cek bahan.' : 'Bayar di kasir saat pesanan siap.'}</p>`
    : `<div class="pay-ledger-row"><span>Pembayaran</span><strong style="display:inline-flex; align-items:center; gap:6px;"><span>Khusus</span>${QRIS_LOGO_SVG}</strong></div>`;

  return `
    ${prefix === 'desk' ? `<div class="panel-head"><h3>Keranjang</h3>${headBadge}</div>` : `<div style="margin-bottom:10px;">${headBadge}</div>`}
    ${poFields}
    <div class="cart-list">${itemsHtml}</div>
    <div class="form-group">
      <input type="text" class="form-control" value="${escapeHtml(state.cartFormState.note)}" placeholder="Catatan (opsional)" oninput="state.cartFormState.note=this.value" />
    </div>
    ${paySection}
    <div class="total-line">
      <span>Total (${totalQty} item)</span>
      <span>${formatRp(totalRp)}</span>
    </div>
    <button class="btn btn-forest" style="width:100%; padding:11px;" ${entries.length === 0 ? 'disabled' : ''} onclick="submitCustomerOrder()">
      Kirim Pesanan
    </button>`;
}

export function renderCartUI() {
  document.getElementById('desktop-cart-container').innerHTML = buildCartInnerHTML('desk');
  if (document.getElementById('modal-mobile-cart').classList.contains('open')) {
    document.getElementById('mobile-cart-container').innerHTML = buildCartInnerHTML('mob');
  }

  const entries = Object.entries(state.customerCart).map(([id, qty]) => {
    const m = state.DB.menu.find(x => x.id_menu === Number(id));
    return m ? { m, qty } : null;
  }).filter(Boolean);
  const totalQty = entries.reduce((s, e) => s + e.qty, 0);
  const totalRp = entries.reduce((s, e) => s + e.m.harga * e.qty, 0);
  const bar = document.getElementById('mobile-cart-bar');
  const isBuyerMenu = (state.appMode === 'qr' || state.appMode === 'preorder') && state.buyerSubView === 'customer';
  bar.classList.toggle('has-items', totalQty > 0 && isBuyerMenu);
  document.getElementById('mob-cart-qty').textContent = `${totalQty} item`;
  document.getElementById('mob-cart-ctx').textContent = entries
    .map(({ m, qty }) => `${qty}x ${m.nama_menu}`)
    .join(', ');
  document.getElementById('mob-cart-total').textContent = formatRp(totalRp);

  renderMiniTracker();
}

export function openMobileCartModal() {
  document.getElementById('mobile-cart-container').innerHTML = buildCartInnerHTML('mob');
  openModal('modal-mobile-cart');
}

function summarizeOrderItems(items) {
  if (!items || items.length === 0) return 'Pesanan Warung';
  if (items.length === 1) {
    const first = items[0];
    return first.jumlah > 1 ? `${first.nama_menu_snapshot} (${first.jumlah}x)` : first.nama_menu_snapshot;
  }
  if (items.length === 2) {
    return `${items[0].nama_menu_snapshot}, ${items[1].nama_menu_snapshot}`;
  }
  return `${items[0].nama_menu_snapshot} +${items.length - 1} menu lain`;
}

function getOrderLeadImage(items) {
  const first = items && items[0];
  if (first) {
    const m = state.DB.menu.find(x => x.id_menu === first.id_menu || x.nama_menu === first.nama_menu_snapshot);
    if (m) return getDishImageURL(m);
  }
  return '/assets/dishes/mie_kuah.jpg';
}

function formatBuyerStatusLabel(o) {
  if (o.status === 'DITERIMA') return o.metode_bayar_pilihan === 'QRIS' ? 'Cek Bahan' : 'Diterima';
  if (o.status === 'MENUNGGU_BAYAR') return 'Siap Bayar';
  if (o.status === 'DIPROSES') return 'Dimasak';
  if (o.status === 'SIAP') return o.jenis_layanan === 'DIBUNGKUS' ? 'Siap Diambil' : 'Siap Disajikan';
  if (o.status === 'SELESAI') return 'Selesai';
  if (o.status === 'DITOLAK') {
    return String(o.alasan_penolakan || '').toLowerCase().includes('dibatalkan') ? 'Dibatalkan' : 'Ditolak';
  }
  return o.status;
}

function formatBuyerContext(o) {
  const parts = [];
  if (o.waktu_pesan) parts.push(formatTime(o.waktu_pesan));
  if (o.kanal === 'QR_MEJA') {
    parts.push(`Meja ${Number(o.id_meja)}`);
  } else if (o.kanal === 'PRE_ORDER') {
    parts.push(o.jenis_layanan === 'DIBUNGKUS' ? 'Pre-Order · Dibungkus' : 'Pre-Order · Di Tempat');
    if (o.jenis_layanan !== 'DIBUNGKUS' && o.id_meja) {
      const orang = Number(o.jumlah_orang) > 0 ? ` (${o.jumlah_orang} kursi)` : '';
      parts.push(`Meja ${Number(o.id_meja)}${orang}`);
    }
  } else {
    parts.push('Kasir');
  }
  return parts.join(' · ');
}

const ACTIVE_ORDER_STATUSES = ['DITERIMA', 'MENUNGGU_BAYAR', 'DIPROSES', 'SIAP'];

export function switchTrackerTab(tab) {
  state.activeTrackerTab = tab === 'history' ? 'history' : 'active';
  renderTrackerView();
}

export function renderMiniTracker() {
  const card = document.getElementById('mini-tracker-card');
  const list = getOwnVisibleOrders()
    .filter(o => ACTIVE_ORDER_STATUSES.includes(o.status))
    .sort((a, b) => b.id_pesanan - a.id_pesanan)
    .slice(0, 3);

  if (list.length === 0) { card.style.display = 'none'; return; }
  card.style.display = 'block';
  document.getElementById('mini-tracker-list').innerHTML = list.map(o => {
    const items = getOrderDetails(o.id_pesanan);
    const qty = items.reduce((s, i) => s + i.jumlah, 0);
    const total = getOrderTotal(o.id_pesanan);
    const title = summarizeOrderItems(items);
    const statusLabel = formatBuyerStatusLabel(o);
    const leadImg = getOrderLeadImage(items);
    const stateCls = o.status === 'MENUNGGU_BAYAR' ? ' is-pay' : '';
    const placeText = o.id_meja ? `Meja ${Number(o.id_meja)} · ` : (o.jenis_layanan === 'DIBUNGKUS' ? 'Dibungkus · ' : '');
    return `
    <button type="button" class="mini-order-item${stateCls}" onclick="state.activeTrackerTab='active'; setBuyerSubView('tracker');">
      <div class="mini-order-thumb">
        <img src="${leadImg}" alt="${escapeHtml(title)}" width="40" height="40" loading="lazy" />
      </div>
      <div class="mini-order-body">
        <div class="mini-order-top">
          <strong class="mini-order-title">${escapeHtml(title)}</strong>
          <span class="status-badge status-${o.status}">${escapeHtml(statusLabel)}</span>
        </div>
        <div class="mini-order-meta">${escapeHtml(placeText)}${qty} porsi · ${formatRp(total)}</div>
        ${o.status === 'MENUNGGU_BAYAR' ? `<div class="mini-order-note pay">Bahan tersedia. ${o.batas_bayar ? `Bayar dalam <span class="pay-cd-inline${formatPayCountdown(o.batas_bayar).urgent ? ' is-urgent' : ''}" data-pay-deadline="${escapeHtml(o.batas_bayar)}"><span class="pay-cd-val">${formatPayCountdown(o.batas_bayar).text}</span></span>` : 'Klik untuk Bayar QRIS.'}</div>` : ''}
      </div>
    </button>`;
  }).join('');
}

const TRACK_ICONS = {
  DITERIMA: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 9h6M9 13h4"/><path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/></svg>`,
  MENUNGGU_BAYAR: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zm4 4h3v3h-3z"/></svg>`,
  DIPROSES: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-3Z"/><path d="M2 12h20"/><path d="M9 8c0-1.5 1-2.2 1-3.5M14.5 8c0-1.5 1-2.2 1-3.5"/></svg>`,
  SIAP: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17h16"/><path d="M6 17a6 6 0 0 1 12 0"/><path d="M12 11V8M10 8h4"/></svg>`,
  SELESAI: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7.5"/></svg>`
};

function getTrackerStatusArt(status, isQrisFlow) {
  if (status === 'DITOLAK') {
    return {
      cls: 'is-err',
      svg: `<svg width="30" height="30" viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="12" stroke="#B4232C" stroke-width="2.2"/><path d="M13.5 13.5 22.5 22.5M22.5 13.5 13.5 22.5" stroke="#B4232C" stroke-width="2.4" stroke-linecap="round"/></svg>`
    };
  }
  if (status === 'SELESAI') {
    return {
      cls: 'is-done',
      svg: `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="13" fill="#176B45" opacity="0.14"/><path d="M11.5 18.5 16 23 25 13.5" stroke="#176B45" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    };
  }
  if (status === 'MENUNGGU_BAYAR') {
    return {
      cls: '',
      svg: `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M9 13V9h4M23 9h4v4M27 23v4h-4M13 27H9v-4" stroke="#2B1B0E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="13" y="13" width="4" height="4" rx="0.8" fill="#2B1B0E"/>
        <rect x="19" y="13" width="4" height="4" rx="0.8" fill="#2B1B0E"/>
        <rect x="13" y="19" width="4" height="4" rx="0.8" fill="#2B1B0E"/>
        <rect x="19" y="19" width="4" height="4" rx="0.8" fill="#C8431F"/>
        <line class="scan-beam" x1="8" y1="18" x2="28" y2="18" stroke="#C8431F" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`
    };
  }
  if (status === 'DIPROSES') {
    return {
      cls: '',
      svg: `<svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path class="steam-line" d="M13 13c0-2.2 1.6-3.2 1.6-5.2" stroke="#C8431F" stroke-width="2.2" stroke-linecap="round"/>
        <path class="steam-line d2" d="M18.5 12c0-2.2 1.6-3.2 1.6-5.2" stroke="#C8431F" stroke-width="2.2" stroke-linecap="round"/>
        <path class="steam-line" d="M24 13c0-2.2 1.6-3.2 1.6-5.2" stroke="#C8431F" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M7 17h22v3a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8v-3Z" fill="#2B1B0E"/>
        <path d="M5 17h26" stroke="#2B1B0E" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M13 21.5h10" stroke="#F8C23A" stroke-width="2" stroke-linecap="round"/>
      </svg>`
    };
  }
  if (status === 'SIAP') {
    return {
      cls: 'is-done',
      svg: `<svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path class="steam-line" d="M15 11.5c0-1.6 1.2-2.4 1.2-4" stroke="#176B45" stroke-width="2" stroke-linecap="round"/>
        <path class="steam-line d2" d="M20.5 11.5c0-1.6 1.2-2.4 1.2-4" stroke="#176B45" stroke-width="2" stroke-linecap="round"/>
        <path d="M8 24a10 10 0 0 1 20 0H8Z" fill="#2B1B0E"/>
        <path d="M6 25.5h24" stroke="#C8431F" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="18" cy="13.5" r="2" fill="#C8431F"/>
      </svg>`
    };
  }
  return {
    cls: 'is-slate',
    svg: `<svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="9" y="8" width="18" height="22" rx="3.5" fill="#2B1B0E"/>
      <rect x="14" y="6" width="8" height="4" rx="1.5" fill="#F4BA2F"/>
      <path d="M13.5 16h9M13.5 20.5h6.5" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
      <circle class="steam-line" cx="23.5" cy="24" r="3" fill="#C8431F"/>
    </svg>`
  };
}

function formatEstimatedReadyRange(iso) {
  if (!iso) return '';
  const start = new Date(new Date(iso).getTime() + 8 * 60000);
  const end = new Date(new Date(iso).getTime() + 14 * 60000);
  return `${formatTime(start.toISOString())} - ${formatTime(end.toISOString())}`;
}

function getTrackerCopy(o, total, pay) {
  const isTakeaway = o.kanal === 'PRE_ORDER' && o.jenis_layanan === 'DIBUNGKUS';
  const eta = formatEstimatedReadyRange(o.waktu_pesan);
  const isCanceled = String(o.alasan_penolakan || '').toLowerCase().includes('dibatalkan');

  if (o.status === 'DITERIMA' && o.metode_bayar_pilihan === 'QRIS' && !pay) {
    return {
      kicker: eta ? `Perkiraan siap: <strong>${eta}</strong>` : 'Pengecekan dapur',
      headline: 'Dapur sedang mengecek bahan',
      stripTone: '',
      stripTitle: 'Menunggu konfirmasi dapur',
      stripDesc: 'QRIS aktif setelah bahan dipastikan tersedia.'
    };
  }
  if (o.status === 'DITERIMA') {
    return {
      kicker: eta ? `Perkiraan siap: <strong>${eta}</strong>` : 'Pesanan masuk',
      headline: 'Pesanan masuk ke dapur',
      stripTone: '',
      stripTitle: 'Menunggu giliran dimasak',
      stripDesc: ''
    };
  }
  if (o.status === 'MENUNGGU_BAYAR' && !pay) {
    return {
      kicker: eta ? `Perkiraan siap: <strong>${eta}</strong>` : 'Siap dibayar',
      headline: 'Bahan tersedia, silakan bayar QRIS',
      stripTone: 'is-pay',
      stripTitle: `Tagihan ${formatRp(total)}`,
      stripDesc: 'Dapur mulai memasak setelah pembayaran masuk.'
    };
  }
  if (o.status === 'DIPROSES') {
    return {
      kicker: eta ? `Perkiraan siap: <strong>${eta}</strong>` : 'Sedang dimasak',
      headline: 'Pesanan sedang dimasak',
      stripTone: '',
      stripTitle: 'Dapur sedang menyiapkan pesananmu',
      stripDesc: ''
    };
  }
  if (o.status === 'SIAP') {
    return {
      kicker: `Siap sejak ${formatTime(o.waktu_pesan)}`,
      headline: isTakeaway ? 'Pesanan siap diambil di kasir' : 'Pesanan siap disajikan',
      stripTone: 'is-ready',
      stripTitle: isTakeaway ? 'Ambil di kasir' : 'Siap diantar ke meja',
      stripDesc: o.kanal === 'PRE_ORDER'
        ? `Tunjukkan kode ${o.kode} ke kasir.`
        : 'Tunggu pengantaran atau ambil di kasir.'
    };
  }
  if (o.status === 'SELESAI') {
    return {
      kicker: `Selesai · ${formatTime(o.waktu_pesan)}`,
      headline: 'Pesanan selesai',
      stripTone: 'is-ready',
      stripTitle: 'Transaksi lunas',
      stripDesc: ''
    };
  }
  return {
    kicker: `Dipesan pukul ${formatTime(o.waktu_pesan)}`,
    headline: isCanceled ? 'Pesanan dibatalkan' : 'Pesanan ditolak',
    stripTone: 'is-err',
    stripTitle: o.alasan_penolakan || 'Pesanan dibatalkan',
    stripDesc: 'Tidak ada tagihan.'
  };
}

export function buildStepperHTML(o) {
  if (o.status === 'DITOLAK') return '';
  const isQrisFlow = o.metode_bayar_pilihan === 'QRIS';
  const readyLabel = o.kanal === 'PRE_ORDER'
    ? (o.jenis_layanan === 'DIBUNGKUS' ? 'Siap Diambil' : 'Siap')
    : 'Siap';
  const steps = isQrisFlow
    ? [
        { k: 'DITERIMA', l: 'Cek Bahan' },
        { k: 'MENUNGGU_BAYAR', l: 'Bayar QRIS' },
        { k: 'DIPROSES', l: 'Dimasak' },
        { k: 'SIAP', l: readyLabel },
        { k: 'SELESAI', l: 'Selesai' }
      ]
    : [
        { k: 'DITERIMA', l: 'Diterima' },
        { k: 'DIPROSES', l: 'Dimasak' },
        { k: 'SIAP', l: readyLabel },
        { k: 'SELESAI', l: 'Selesai' }
      ];
  const idx = steps.findIndex(s => s.k === o.status);

  const parts = [];
  steps.forEach((s, i) => {
    const isDone = i < idx || o.status === 'SELESAI';
    const isCurrent = i === idx && o.status !== 'SELESAI';
    const stepCls = isCurrent ? 'current' : (isDone ? 'done' : '');
    parts.push(`
      <div class="track-step ${stepCls}">
        <div class="track-icon">${TRACK_ICONS[s.k] || TRACK_ICONS.SELESAI}</div>
        <span class="track-label">${s.l}</span>
      </div>`);
    if (i < steps.length - 1) {
      const lineCls = (i < idx || o.status === 'SELESAI') ? 'done' : (i === idx ? 'active' : '');
      parts.push(`<div class="track-line ${lineCls}" aria-hidden="true"></div>`);
    }
  });
  return `<div class="track-flow" role="list" aria-label="Tahap pesanan">${parts.join('')}</div>`;
}

export function renderTrackerView() {
  const q = (document.getElementById('tracker-search-input').value || '').trim().toUpperCase();
  const allOwn = getOwnVisibleOrders().sort((a, b) => b.id_pesanan - a.id_pesanan);
  const filterByQuery = arr => !q ? arr : arr.filter(p => {
    const items = getOrderDetails(p.id_pesanan);
    const matchItem = items.some(it => String(it.nama_menu_snapshot || '').toUpperCase().includes(q));
    return matchItem || p.kode.toUpperCase().includes(q) || (p.nama_pelanggan || '').toUpperCase().includes(q);
  });

  const activeAll = allOwn.filter(o => ACTIVE_ORDER_STATUSES.includes(o.status));
  const historyAll = allOwn.filter(o => !ACTIVE_ORDER_STATUSES.includes(o.status));

  const tab = state.activeTrackerTab === 'history' ? 'history' : 'active';
  const activeTabBtn = document.getElementById('tracker-tab-active');
  const historyTabBtn = document.getElementById('tracker-tab-history');
  const activeBadge = document.getElementById('tracker-count-active');
  const historyBadge = document.getElementById('tracker-count-history');
  if (activeTabBtn && historyTabBtn) {
    activeTabBtn.classList.toggle('active', tab === 'active');
    activeTabBtn.setAttribute('aria-selected', tab === 'active' ? 'true' : 'false');
    historyTabBtn.classList.toggle('active', tab === 'history');
    historyTabBtn.setAttribute('aria-selected', tab === 'history' ? 'true' : 'false');
  }
  if (activeBadge) activeBadge.textContent = activeAll.length;
  if (historyBadge) historyBadge.textContent = historyAll.length;

  const list = filterByQuery(tab === 'active' ? activeAll : historyAll);
  const el = document.getElementById('tracker-full-list');

  if (list.length === 0) {
    if (tab === 'active') {
      el.innerHTML = `
        <div class="empty-box" style="padding:36px 18px;">
          <strong style="display:block; font-size:14.5px; color:var(--ink); margin-bottom:12px;">${q ? 'Pesanan berjalan tidak ditemukan.' : 'Belum ada pesanan berjalan.'}</strong>
          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-forest btn-sm" onclick="setBuyerSubView('customer')">Lihat Menu</button>
            ${historyAll.length > 0 && !q ? `<button type="button" class="btn btn-outline btn-sm" onclick="switchTrackerTab('history')">Riwayat (${historyAll.length})</button>` : ''}
          </div>
        </div>`;
    } else {
      el.innerHTML = `<div class="empty-box" style="padding:32px 18px;">${q ? 'Riwayat pesanan tidak ditemukan.' : 'Belum ada riwayat pesanan selesai atau dibatalkan.'}</div>`;
    }
    return;
  }

  if (tab === 'history') {
    el.innerHTML = list.map(o => {
      const items = getOrderDetails(o.id_pesanan);
      const total = getOrderTotal(o.id_pesanan);
      const pay = getOrderPayment(o.id_pesanan);
      const title = summarizeOrderItems(items);
      const statusLabel = formatBuyerStatusLabel(o);
      const ctxText = formatBuyerContext(o);
      const leadImg = getOrderLeadImage(items);
      const isRejected = o.status === 'DITOLAK';

      return `
        <article class="history-card${isRejected ? ' is-rejected' : ''}">
          <div class="history-card-top">
            <div class="history-thumb">
              <img src="${leadImg}" alt="${escapeHtml(title)}" width="48" height="48" loading="lazy" />
            </div>
            <div class="history-main">
              <div class="history-title-row">
                <strong class="history-title">${escapeHtml(title)}</strong>
                <span class="status-badge status-${o.status}">${escapeHtml(statusLabel)}</span>
              </div>
              <div class="history-meta">${escapeHtml(ctxText)}${pay ? ` · Lunas ${pay.metode === 'TUNAI' ? 'Cash' : pay.metode}` : ''}</div>
              ${isRejected ? `<div class="history-reason">${escapeHtml(o.alasan_penolakan || 'Pesanan dibatalkan')}</div>` : ''}
            </div>
          </div>

          <ul class="history-items-list">
            ${items.map(it => `<li><span><strong>${it.jumlah}&times;</strong> ${escapeHtml(it.nama_menu_snapshot)}</span><span>${formatRp(it.subtotal)}</span></li>`).join('')}
          </ul>

          <div class="history-card-foot">
            <span class="history-total">${isRejected ? 'Rp0 (Tidak ditagih)' : formatRp(total)}</span>
            ${pay && !isRejected ? `<button type="button" class="btn btn-outline btn-xs" style="display:inline-flex; align-items:center; gap:5px;" onclick="openInvoiceModal(${o.id_pesanan})">${PRINTER_ICON_SVG}<span>Lihat Struk</span></button>` : ''}
          </div>
        </article>`;
    }).join('');
    return;
  }

  el.innerHTML = list.map(o => {
    const items = getOrderDetails(o.id_pesanan);
    const total = getOrderTotal(o.id_pesanan);
    const pay = getOrderPayment(o.id_pesanan);
    const title = summarizeOrderItems(items);
    const statusLabel = formatBuyerStatusLabel(o);
    const ctxText = formatBuyerContext(o);
    const copy = getTrackerCopy(o, total, pay);
    const art = getTrackerStatusArt(o.status, o.metode_bayar_pilihan === 'QRIS');

    let stripAction = '';
    if (o.status === 'DITERIMA' && o.metode_bayar_pilihan === 'QRIS' && !pay) {
      stripAction = `<button type="button" class="btn btn-outline btn-xs" onclick="cancelOwnOrder(${o.id_pesanan}, '${escapeHtml(o.kode)}')">Batalkan</button>`;
    } else if (o.status === 'MENUNGGU_BAYAR' && !pay) {
      stripAction = `
        <div class="tracker-pay-actions">
          <button type="button" class="btn btn-outline btn-xs" onclick="cancelOwnOrder(${o.id_pesanan}, '${escapeHtml(o.kode)}')">Batalkan</button>
          <button type="button" class="btn btn-gold btn-sm" onclick="startQRISForExistingOrder(${o.id_pesanan})">Bayar Sekarang</button>
        </div>`;
    }

    const deadlineBadge = (o.status === 'MENUNGGU_BAYAR' && !pay && o.batas_bayar)
      ? (() => {
          const cd = formatPayCountdown(o.batas_bayar);
          return `<div class="pay-countdown-pill${cd.urgent ? ' is-urgent' : ''}" data-pay-deadline="${escapeHtml(o.batas_bayar)}">${CLOCK_ICON_SVG}<span>Batas bayar <strong class="pay-cd-val">${cd.text}</strong></span></div>`;
        })()
      : '';

    const payText = pay
      ? `Lunas ${pay.metode === 'TUNAI' ? 'Cash' : pay.metode}`
      : (o.metode_bayar_pilihan === 'QRIS' ? 'QRIS' : (o.metode_bayar_pilihan === 'CASH' ? 'Cash' : ''));

    return `
      <article class="tracker-card">
        <div class="tracker-head">
          <div>
            <div class="tracker-head-title-row">
              <strong class="tracker-head-title">${escapeHtml(title)}</strong>
            </div>
            <div class="tracker-head-meta">${escapeHtml(ctxText)}${payText ? ` · ${escapeHtml(payText)}` : ''}</div>
          </div>
          <span class="status-badge status-${o.status}">${escapeHtml(statusLabel)}</span>
        </div>

        <div class="tracker-body">
          <div class="tracker-hero">
            <div>
              <div class="tracker-eta">${copy.kicker}</div>
              <h3 class="tracker-headline">${escapeHtml(copy.headline)}</h3>
            </div>
            <div class="tracker-art ${art.cls}" aria-hidden="true">${art.svg}</div>
          </div>

          ${buildStepperHTML(o)}

          <div class="tracker-status-strip ${copy.stripTone}">
            <div class="tracker-strip-text">
              <strong>${escapeHtml(copy.stripTitle)}</strong>
              ${copy.stripDesc ? `<span>${escapeHtml(copy.stripDesc)}</span>` : ''}
              ${deadlineBadge}
            </div>
            ${stripAction}
          </div>

          <div class="tracker-details-head">Rincian Pesanan</div>
          <ul class="tracker-items-list">
            ${items.map(it => `
              <li>
                <span class="tracker-item-left">
                  <span class="tracker-item-qty">${it.jumlah}&times;</span>
                  <span class="tracker-item-name">${escapeHtml(it.nama_menu_snapshot)}</span>
                </span>
                <strong>${formatRp(it.subtotal)}</strong>
              </li>`).join('')}
          </ul>
          <div class="tracker-total-bar">
            <span>Total</span>
            <div style="display:flex; align-items:center; gap:10px;">
              <span>${formatRp(total)}</span>
              ${pay ? `<button type="button" class="btn btn-forest btn-xs" style="display:inline-flex; align-items:center; gap:5px;" onclick="openInvoiceModal(${o.id_pesanan})">${PRINTER_ICON_SVG}<span>Lihat Struk</span></button>` : ''}
            </div>
          </div>
        </div>
      </article>`;
  }).join('');
}

let submittingOrder = false;

export async function submitCustomerOrder() {
  if (submittingOrder) return;
  const kanal = state.appMode === 'qr' ? 'QR_MEJA' : 'PRE_ORDER';
  const chosenMethod = kanal === 'PRE_ORDER' ? 'QRIS' : state.cartFormState.payMethod;

  // Validasi keranjang dulu sebelum buka QRIS atau simpan pesanan
  const items = Object.entries(state.customerCart).map(([id, qty]) => ({ m: state.DB.menu.find(x => x.id_menu === Number(id)), qty }));
  if (items.length === 0) { showToast('Pesanan masih kosong.', 'error'); return; }
  const unavailable = items.find(i => !i.m || !i.m.tersedia);
  if (unavailable) { showToast(`${unavailable.m ? unavailable.m.nama_menu : 'Menu'} sedang tidak tersedia.`, 'error'); return; }
  if (kanal === 'QR_MEJA' && !state.selectedTableId) { showToast('Meja QR tidak valid.', 'error'); return; }

  // QRIS (Pre-Order & QR Meja pilih QRIS): kirim ke dapur dulu untuk pengecekan bahan sebelum bayar
  if (chosenMethod === 'QRIS') {
    const total = items.reduce((s, i) => s + i.m.harga * i.qty, 0);
    const draft = {
      sessionId: Date.now(),
      kanal,
      id_meja: kanal === 'QR_MEJA' ? state.selectedTableId : null,
      nama_pelanggan: kanal === 'PRE_ORDER' ? state.cartFormState.name : '',
      jenis_layanan: kanal === 'PRE_ORDER' ? state.cartFormState.serveType : null,
      catatan: state.cartFormState.note,
      cartSnapshot: { ...state.customerCart },
      items,
      total,
      midtrans: null
    };
    closeModal('modal-mobile-cart');

    // Pre-Order Di Tempat: pilih kursi di denah 3D dulu, lalu kirim untuk dicek dapur
    if (kanal === 'PRE_ORDER' && state.cartFormState.serveType === 'DI_TEMPAT') {
      openSeatPickerModal(draft);
      return;
    }

    await submitUnpaidQrisOrder(draft);
    return;
  }

  // Cash (QR di Tempat): langsung masuk antrean & dibayar di kasir
  submittingOrder = true;
  try {
    const res = await api.post('/api/orders', {
      kanal,
      id_meja: state.selectedTableId,
      metode_bayar_pilihan: 'CASH',
      catatan: state.cartFormState.note,
      items: items.map(i => ({ id_menu: i.m.id_menu, qty: i.qty }))
    });
    addOwnOrder(res.order);
    state.customerCart = {};
    state.cartFormState.note = '';
    closeModal('modal-mobile-cart');
    await refreshData();

    const totalOrder = res.details.reduce((s, d) => s + d.subtotal, 0);
    document.getElementById('succ-title').textContent = 'Pesanan Masuk';
    document.getElementById('succ-code').textContent = res.order.kode;
    document.getElementById('succ-desc').innerHTML = `<strong>Meja ${Number(res.order.id_meja)}</strong> · Bayar <strong>Cash</strong> di kasir (${formatRp(totalOrder)}).`;
    openModal('modal-order-success');
  } catch (e) {
    showToast(e.message, 'error');
    await refreshData();
  } finally {
    submittingOrder = false;
  }
}

export async function submitUnpaidQrisOrder(draft) {
  if (submittingOrder) return;
  submittingOrder = true;
  try {
    const res = await api.post('/api/orders', {
      kanal: draft.kanal,
      id_meja: draft.id_meja,
      jumlah_orang: draft.jumlah_orang || 1,
      nama_pelanggan: draft.nama_pelanggan,
      jenis_layanan: draft.jenis_layanan,
      catatan: draft.catatan,
      metode_bayar_pilihan: 'QRIS',
      items: draft.items.map(i => ({ id_menu: i.m.id_menu, qty: i.qty }))
    });
    addOwnOrder(res.order);
    state.customerCart = {};
    state.cartFormState.note = '';
    await refreshData();
    state.activeTrackerTab = 'active';
    setBuyerSubView('tracker');
    showToast('Pesanan dikirim. Menunggu pengecekan bahan dari dapur.');
  } catch (e) {
    showToast(e.message, 'error');
    await refreshData();
  } finally {
    submittingOrder = false;
  }
}

export async function cancelOwnOrder(orderId, kode) {
  try {
    await api.post(`/api/orders/${orderId}/cancel`, { kode });
    showToast('Pesanan dibatalkan.');
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    await refreshData();
  }
}
