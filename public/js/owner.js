// <auto-imports>
import { state } from './state.js';
import { api } from './api.js';
import { canViewOwner, closeModal, escapeHtml, formatChannelLabel, formatDateTime, formatRp, getDefaultDishImageURL, getDefaultVisualByCategory, getDishImageURL, getOrderDetails, getOrderPayment, getUserName, onModalClose, openModal, showToast } from './utils.js';
import { toggleMenuAvailability } from './staff.js';
import { refreshData } from './main.js';
// </auto-imports>

export function switchOwnerTab(tab) {
  if (!canViewOwner()) return;
  state.activeOwnerTab = tab;
  ['overview', 'reports', 'menus', 'rejected'].forEach(t => {
    document.getElementById(`owner-tab-${t}`).style.display = t === tab ? 'block' : 'none';
    document.getElementById(`owner-nav-${t}`).classList.toggle('active', t === tab);
  });
  const titles = {
    overview: 'Ringkasan Penjualan',
    reports: 'Laporan Manajemen',
    menus: 'Kelola Menu & Harga',
    rejected: 'Rekap Pesanan Ditolak'
  };
  document.getElementById('owner-page-title').textContent = titles[tab];
  renderOwnerDashboard();
}

export function computeMISData(period) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDays = startToday - 6 * 86400000;

  const orders = state.DB.pesanan.filter(p => {
    const t = new Date(p.waktu_pesan).getTime();
    if (period === 'TODAY') return t >= startToday;
    if (period === '7DAYS') return t >= sevenDays;
    return true;
  });

  const paidCompleted = orders.filter(o => o.status === 'SELESAI' && getOrderPayment(o.id_pesanan));
  const rejected = orders.filter(o => o.status === 'DITOLAK');

  let cashCount = 0, cashRp = 0, qrisCount = 0, qrisRp = 0;
  const channelCounts = { QR_MEJA: 0, PRE_ORDER: 0, KASIR: 0 };
  const hourBuckets = [
    { label: '00–02', range: '00.00–02.59', count: 0 },
    { label: '03–05', range: '03.00–05.59', count: 0 },
    { label: '06–08', range: '06.00–08.59', count: 0 },
    { label: '09–11', range: '09.00–11.59', count: 0 },
    { label: '12–14', range: '12.00–14.59', count: 0 },
    { label: '15–17', range: '15.00–17.59', count: 0 },
    { label: '18–20', range: '18.00–20.59', count: 0 },
    { label: '21–23', range: '21.00–23.59', count: 0 }
  ];

  const menuSalesMap = {};
  let totalItemsSold = 0;

  paidCompleted.forEach(o => {
    const pay = getOrderPayment(o.id_pesanan);
    if (pay.metode === 'CASH' || pay.metode === 'TUNAI') { cashCount++; cashRp += pay.nominal; }
    else { qrisCount++; qrisRp += pay.nominal; }

    channelCounts[o.kanal] = (channelCounts[o.kanal] || 0) + 1;
    hourBuckets[Math.floor(new Date(o.waktu_pesan).getHours() / 3)].count++;

    getOrderDetails(o.id_pesanan).forEach(d => {
      totalItemsSold += d.jumlah;
      const key = `${d.id_menu}::${d.harga_satuan}`;
      if (!menuSalesMap[key]) {
        menuSalesMap[key] = { nama: d.nama_menu_snapshot, kategori: d.kategori_snapshot || '-', harga_satuan: d.harga_satuan, qty: 0, subtotal: 0 };
      }
      menuSalesMap[key].qty += d.jumlah;
      menuSalesMap[key].subtotal += d.subtotal;
    });
  });

  const menuSales = Object.values(menuSalesMap).sort((a, b) => b.qty - a.qty || b.subtotal - a.subtotal);
  const peakBucket = hourBuckets.reduce((best, cur) => (cur.count > best.count ? cur : best), hourBuckets[0]);

  return { orders, paidCompleted, rejected, cashCount, cashRp, qrisCount, qrisRp, totalRevenue: cashRp + qrisRp, totalItemsSold, menuSales, hourBuckets, peakBucket, channelCounts };
}

export function renderOwnerDashboard() {
  if (!canViewOwner()) return;
  const period = document.getElementById('owner-period-select').value;
  const periodLabel = period === 'TODAY' ? 'Hari Ini' : period === '7DAYS' ? '7 Hari Terakhir' : 'Semua Data';
  const mis = computeMISData(period);

  document.getElementById('owner-badge-rejected').textContent = mis.rejected.length;

  const top = mis.menuSales[0];
  document.getElementById('owner-kpi-grid').innerHTML = `
    <div class="kpi-card highlight">
      <small>Pendapatan Lunas</small>
      <div class="kpi-value">${formatRp(mis.totalRevenue)}</div>
      <div class="kpi-sub">Cash ${formatRp(mis.cashRp)} • QRIS ${formatRp(mis.qrisRp)}</div>
    </div>
    <div class="kpi-card">
      <small>Transaksi Lunas</small>
      <div class="kpi-value">${mis.paidCompleted.length}</div>
      <div class="kpi-sub">${mis.totalItemsSold} item terjual</div>
    </div>
    <div class="kpi-card">
      <small>Menu Terlaris</small>
      <div class="kpi-value" style="font-size:23px;">${top ? escapeHtml(top.nama) : '-'}</div>
      <div class="kpi-sub">${top ? `${top.qty} porsi` : '-'}</div>
    </div>
    <div class="kpi-card">
      <small>Pesanan Ditolak</small>
      <div class="kpi-value" style="color:var(--danger);">${mis.rejected.length}</div>
      <div class="kpi-sub">dari ${mis.orders.length} pesanan masuk</div>
    </div>`;

  document.getElementById('peak-hour-pill').textContent = mis.peakBucket.count > 0 ? `${mis.peakBucket.range} (${mis.peakBucket.count})` : '-';
  const maxB = Math.max(1, ...mis.hourBuckets.map(b => b.count));
  document.getElementById('peak-hours-chart').innerHTML = mis.hourBuckets.map(b => `
    <div class="bar-col">
      <span class="bar-val">${b.count || ''}</span>
      <div class="bar-fill ${b.count > 0 && b.count === mis.peakBucket.count ? 'peak' : ''}" style="height:${Math.max(5, Math.round((b.count/maxB)*100))}%;"></div>
      <span class="bar-label">${b.label}</span>
    </div>`).join('');

  const tot = Math.max(1, mis.paidCompleted.length);
  const cPct = Math.round((mis.cashCount / tot) * 100);
  const qPct = mis.paidCompleted.length ? 100 - cPct : 0;
  document.getElementById('payment-channel-breakdown').innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700; margin-bottom:5px;">
        <span>Cash (${mis.cashCount})</span><span>${formatRp(mis.cashRp)} (${cPct}%)</span>
      </div>
      <div style="height:9px; background:var(--cream); border-radius:999px; overflow:hidden; border:1px solid var(--border);"><div style="height:100%; width:${cPct}%; background:var(--forest);"></div></div>
    </div>
    <div style="margin-bottom:16px;">
      <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700; margin-bottom:5px;">
        <span>QRIS (${mis.qrisCount})</span><span style="color:var(--gold-dark);">${formatRp(mis.qrisRp)} (${qPct}%)</span>
      </div>
      <div style="height:9px; background:var(--cream); border-radius:6px; overflow:hidden; border:1px solid var(--border);"><div style="height:100%; width:${qPct}%; background:var(--gold);"></div></div>
    </div>
    <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
      <div style="background:var(--cream); padding:8px; border-radius:9px; border:1px solid var(--border);"><strong style="font-size:17px; color:var(--forest); display:block;">${mis.channelCounts.QR_MEJA||0}</strong><small style="font-size:11px; color:var(--muted);">QR Meja</small></div>
      <div style="background:var(--cream); padding:8px; border-radius:9px; border:1px solid var(--border);"><strong style="font-size:17px; color:var(--gold-dark); display:block;">${mis.channelCounts.PRE_ORDER||0}</strong><small style="font-size:11px; color:var(--muted);">Pre-Order</small></div>
      <div style="background:var(--cream); padding:8px; border-radius:9px; border:1px solid var(--border);"><strong style="font-size:17px; color:var(--forest); display:block;">${mis.channelCounts.KASIR||0}</strong><small style="font-size:11px; color:var(--muted);">Kasir</small></div>
    </div>`;

  const offMenus = state.DB.menu.filter(m => !m.tersedia);
  document.getElementById('owner-unavailable-tbody').innerHTML = offMenus.length === 0
    ? `<tr><td colspan="4" style="text-align:center; color:var(--muted);">Semua menu tersedia.</td></tr>`
    : offMenus.map(m => `
        <tr>
          <td><strong>${escapeHtml(m.nama_menu)}</strong></td>
          <td><span class="status-badge status-DITOLAK">Habis</span></td>
          <td style="font-size:12px;">${escapeHtml(m.cara_ubah)}</td>
          <td><button class="toggle-btn on" onclick="toggleMenuAvailability(${m.id_menu})">Aktifkan</button></td>
        </tr>`).join('');

  // Reports Tab
  document.getElementById('report-table-summary').innerHTML = `
    <tr><td>Periode</td><td><strong>${periodLabel}</strong></td></tr>
    <tr><td>Pesanan selesai dan lunas</td><td><strong>${mis.paidCompleted.length} pesanan</strong></td></tr>
    <tr><td>Pembayaran Cash</td><td>${mis.cashCount} pesanan | <strong>${formatRp(mis.cashRp)}</strong></td></tr>
    <tr><td>Pembayaran QRIS</td><td>${mis.qrisCount} pesanan | <strong>${formatRp(mis.qrisRp)}</strong></td></tr>
    <tr class="total-row"><td>Total Pendapatan</td><td>${formatRp(mis.totalRevenue)}</td></tr>
    <tr><td>Jam dengan pesanan lunas terbanyak</td><td><strong>${mis.peakBucket.count > 0 ? `${mis.peakBucket.range} | ${mis.peakBucket.count} pesanan` : '-'}</strong></td></tr>`;

  document.getElementById('report-table-menu').innerHTML = mis.menuSales.length === 0
    ? `<tr><td colspan="5" style="text-align:center; color:var(--muted);">Belum ada data.</td></tr>`
    : mis.menuSales.map(r => `
        <tr><td><strong>${escapeHtml(r.nama)}</strong></td><td>${escapeHtml(r.kategori)}</td><td>${r.qty}</td><td>${formatRp(r.harga_satuan)}</td><td><strong>${formatRp(r.subtotal)}</strong></td></tr>`).join('')
      + `<tr class="total-row"><td colspan="2">TOTAL</td><td>${mis.totalItemsSold} item</td><td></td><td>${formatRp(mis.totalRevenue)}</td></tr>`;

  const reasons = {};
  const autoOff = new Set();
  mis.rejected.forEach(r => {
    reasons[r.alasan_penolakan || '-'] = (reasons[r.alasan_penolakan || '-'] || 0) + 1;
    if (r.menu_penyebab_id) {
      const m = state.DB.menu.find(x => x.id_menu === r.menu_penyebab_id);
      if (m) autoOff.add(m.nama_menu);
    }
  });

  document.getElementById('report-table-rejected').innerHTML = `
    <tr><td>Total pesanan masuk</td><td><strong>${mis.orders.length} pesanan</strong></td></tr>
    <tr><td>Pesanan selesai dan lunas</td><td>${mis.paidCompleted.length} pesanan</td></tr>
    <tr><td>Pesanan ditolak</td><td><strong style="color:var(--danger);">${mis.rejected.length} pesanan</strong></td></tr>
    <tr><td>Alasan penolakan</td><td>${escapeHtml(Object.entries(reasons).map(([k,v])=>`${k} (${v})`).join('; ') || '-')}</td></tr>
    <tr><td>Menu yang otomatis dinonaktifkan</td><td>${escapeHtml(Array.from(autoOff).join(', ') || '-')}</td></tr>`;

  renderOwnerMenuManager();
  renderOwnerRejectedTable(mis.rejected);
}

export function renderOwnerMenuManager() {
  if (!canViewOwner()) return;
  const q = (document.getElementById('owner-menu-search').value || '').trim().toLowerCase();
  const list = state.DB.menu.filter(m => !q || m.nama_menu.toLowerCase().includes(q));
  document.getElementById('owner-menu-tbody').innerHTML = list.map(m => `
    <tr>
      <td>
        <div class="owner-menu-cell">
          <img class="owner-menu-thumb" src="${getDishImageURL(m)}" alt="${escapeHtml(m.nama_menu)}" width="48" height="36" loading="lazy" />
          <strong>${escapeHtml(m.nama_menu)}</strong>
        </div>
      </td>
      <td>${escapeHtml(m.kategori)}</td>
      <td><strong style="color:var(--forest);">${formatRp(m.harga)}</strong></td>
      <td><button type="button" role="switch" aria-checked="${m.tersedia ? 'true' : 'false'}" class="avail-switch ${m.tersedia ? 'is-on' : 'is-off'}" onclick="toggleMenuAvailability(${m.id_menu})"><span class="avail-switch-track" aria-hidden="true"></span><span>${m.tersedia ? 'Tersedia' : 'Habis'}</span></button></td>
      <td><button class="btn btn-outline btn-xs" onclick="openMenuFormModal(${m.id_menu})">Ubah</button></td>
    </tr>`).join('');
}

/* ---------- EDITOR FOTO & CROP 4:3 MENU ---------- */
const CROP_OUT_W = 800;
const CROP_OUT_H = 600;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const imgEd = {
  defaultUrl: '/assets/dishes/nasi_lauk.jpg',
  existingUrl: '',
  previewUrl: '/assets/dishes/nasi_lauk.jpg',
  rawSourceUrl: '/assets/dishes/nasi_lauk.jpg',
  objectUrl: null,
  croppedDataUrl: null,
  resetRequested: false,
  cropOpen: false,
  cropLoading: false,
  cropSourceUrl: '',
  pendingObjectUrl: null,
  natW: 0,
  natH: 0,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  dragging: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startOffX: 0,
  startOffY: 0,
  bound: false
};

function revokeUrl(url) {
  if (url && url.startsWith('blob:')) {
    try { URL.revokeObjectURL(url); } catch (e) { /* abaikan */ }
  }
}

function bindCropStageEvents() {
  if (imgEd.bound) return;
  const stage = document.getElementById('mf-crop-stage');
  if (!stage) return;
  imgEd.bound = true;

  stage.addEventListener('mousedown', e => {
    if (imgEd.cropOpen) e.preventDefault();
  });

  stage.addEventListener('pointerdown', e => {
    if (!imgEd.cropOpen || !imgEd.natW) return;
    e.preventDefault();
    imgEd.dragging = true;
    imgEd.pointerId = e.pointerId;
    imgEd.startX = e.clientX;
    imgEd.startY = e.clientY;
    imgEd.startOffX = imgEd.offsetX;
    imgEd.startOffY = imgEd.offsetY;
    stage.classList.add('is-dragging');
    document.body.classList.add('is-cropping-drag');
    try { window.getSelection()?.removeAllRanges(); } catch (err) { /* abaikan */ }
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
  });

  stage.addEventListener('pointermove', e => {
    if (!imgEd.dragging || e.pointerId !== imgEd.pointerId) return;
    e.preventDefault();
    imgEd.offsetX = imgEd.startOffX + (e.clientX - imgEd.startX);
    imgEd.offsetY = imgEd.startOffY + (e.clientY - imgEd.startY);
    applyCropTransform();
  });

  const endDrag = e => {
    if (!imgEd.dragging || (e.pointerId !== undefined && e.pointerId !== imgEd.pointerId)) return;
    imgEd.dragging = false;
    stage.classList.remove('is-dragging');
    document.body.classList.remove('is-cropping-drag');
    try { stage.releasePointerCapture(imgEd.pointerId); } catch (err) { /* abaikan */ }
    imgEd.pointerId = null;
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener('wheel', e => {
    if (!imgEd.cropOpen || !imgEd.natW) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setMenuCropZoom(imgEd.zoom + delta);
  }, { passive: false });

  window.addEventListener('resize', () => {
    if (imgEd.cropOpen && imgEd.natW) applyCropTransform();
  });
}

function syncMenuImageUI() {
  const previewWrap = document.getElementById('mf-img-preview-wrap');
  const cropPanel = document.getElementById('mf-crop-panel');
  const previewImg = document.getElementById('mf-img-preview');
  const resetBtn = document.getElementById('mf-img-reset-btn');
  if (!previewWrap || !cropPanel || !previewImg) return;

  previewWrap.style.display = imgEd.cropOpen ? 'none' : 'block';
  cropPanel.style.display = imgEd.cropOpen ? 'block' : 'none';
  previewImg.src = imgEd.previewUrl || imgEd.defaultUrl;

  const hasCustom = Boolean(imgEd.croppedDataUrl || (imgEd.existingUrl && !imgEd.resetRequested));
  if (resetBtn) resetBtn.style.display = hasCustom ? 'inline-flex' : 'none';
}

function getCropMetrics() {
  const stage = document.getElementById('mf-crop-stage');
  if (!stage || !imgEd.natW || !imgEd.natH) return null;
  const stageW = stage.clientWidth;
  const stageH = stage.clientHeight;
  if (!stageW || !stageH) return null;
  const baseScale = Math.max(stageW / imgEd.natW, stageH / imgEd.natH);
  const scale = baseScale * imgEd.zoom;
  const dispW = imgEd.natW * scale;
  const dispH = imgEd.natH * scale;
  const maxX = Math.max(0, (dispW - stageW) / 2);
  const maxY = Math.max(0, (dispH - stageH) / 2);
  return { stageW, stageH, baseScale, scale, dispW, dispH, maxX, maxY };
}

function applyCropTransform() {
  const img = document.getElementById('mf-crop-img');
  const m = getCropMetrics();
  if (!img || !m) return;
  imgEd.offsetX = Math.max(-m.maxX, Math.min(m.maxX, imgEd.offsetX));
  imgEd.offsetY = Math.max(-m.maxY, Math.min(m.maxY, imgEd.offsetY));
  img.style.width = `${m.dispW}px`;
  img.style.height = `${m.dispH}px`;
  img.style.transform = `translate3d(calc(-50% + ${imgEd.offsetX}px), calc(-50% + ${imgEd.offsetY}px), 0)`;
}

function updateZoomControlUI() {
  const slider = document.getElementById('mf-crop-zoom');
  const valEl = document.getElementById('mf-crop-zoom-val');
  if (slider) slider.value = String(imgEd.zoom.toFixed(2));
  if (valEl) valEl.textContent = `${imgEd.zoom.toFixed(1)}x`;
}

function loadCropperSource(src, pendingObjUrl = null) {
  bindCropStageEvents();
  const img = document.getElementById('mf-crop-img');
  if (!img) return;

  if (imgEd.pendingObjectUrl && imgEd.pendingObjectUrl !== pendingObjUrl) {
    revokeUrl(imgEd.pendingObjectUrl);
  }
  imgEd.pendingObjectUrl = pendingObjUrl;
  imgEd.cropSourceUrl = src;
  imgEd.cropOpen = true;
  imgEd.cropLoading = true;
  imgEd.zoom = 1;
  imgEd.offsetX = 0;
  imgEd.offsetY = 0;
  updateZoomControlUI();
  syncMenuImageUI();

  img.onload = () => {
    imgEd.natW = img.naturalWidth || 0;
    imgEd.natH = img.naturalHeight || 0;
    imgEd.cropLoading = false;
    requestAnimationFrame(() => applyCropTransform());
  };
  img.onerror = () => {
    imgEd.cropLoading = false;
    imgEd.cropOpen = false;
    revokeUrl(imgEd.pendingObjectUrl);
    imgEd.pendingObjectUrl = null;
    syncMenuImageUI();
    showToast('Gagal memuat gambar untuk di-crop.', 'error');
  };
  img.src = src;
  if (img.complete && img.naturalWidth > 0) {
    imgEd.natW = img.naturalWidth;
    imgEd.natH = img.naturalHeight;
    imgEd.cropLoading = false;
    requestAnimationFrame(() => applyCropTransform());
  }
}

export function openMenuImagePicker() {
  const input = document.getElementById('mf-file-input');
  if (!input) return;
  input.value = '';
  input.click();
}

export function handleMenuFileSelected(e) {
  const file = e && e.target && e.target.files && e.target.files[0];
  if (!file) return;
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
    showToast('Pilih file gambar JPG, PNG, atau WebP.', 'error');
    return;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    showToast('Ukuran file terlalu besar (maksimal 10 MB).', 'error');
    return;
  }
  const objUrl = URL.createObjectURL(file);
  loadCropperSource(objUrl, objUrl);
}

export function openMenuCropPanel() {
  const src = imgEd.rawSourceUrl || imgEd.previewUrl || imgEd.defaultUrl;
  loadCropperSource(src, null);
}

export function setMenuCropZoom(value) {
  const next = Math.max(1, Math.min(3, Number(value) || 1));
  if (imgEd.zoom > 0) {
    const ratio = next / imgEd.zoom;
    imgEd.offsetX *= ratio;
    imgEd.offsetY *= ratio;
  }
  imgEd.zoom = next;
  updateZoomControlUI();
  applyCropTransform();
}

export function stepMenuCropZoom(delta) {
  setMenuCropZoom(Math.round((imgEd.zoom + Number(delta || 0)) * 20) / 20);
}

export function cancelMenuCrop() {
  if (imgEd.pendingObjectUrl && imgEd.pendingObjectUrl !== imgEd.objectUrl) {
    revokeUrl(imgEd.pendingObjectUrl);
  }
  imgEd.pendingObjectUrl = null;
  imgEd.cropOpen = false;
  imgEd.dragging = false;
  syncMenuImageUI();
}

function renderCroppedDataUrl() {
  const img = document.getElementById('mf-crop-img');
  const m = getCropMetrics();
  if (!img || !m || !img.naturalWidth) return null;

  const imgLeft = (m.stageW - m.dispW) / 2 + imgEd.offsetX;
  const imgTop = (m.stageH - m.dispH) / 2 + imgEd.offsetY;
  const sx = Math.max(0, (-imgLeft) / m.scale);
  const sy = Math.max(0, (-imgTop) / m.scale);
  const sw = Math.min(imgEd.natW - sx, m.stageW / m.scale);
  const sh = Math.min(imgEd.natH - sy, m.stageH / m.scale);

  const canvas = document.createElement('canvas');
  canvas.width = CROP_OUT_W;
  canvas.height = CROP_OUT_H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F4F1EC';
  ctx.fillRect(0, 0, CROP_OUT_W, CROP_OUT_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, CROP_OUT_W, CROP_OUT_H);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function applyMenuCrop() {
  if (imgEd.cropLoading || !imgEd.natW) {
    showToast('Gambar masih dimuat, tunggu sebentar.', 'error');
    return false;
  }
  const dataUrl = renderCroppedDataUrl();
  if (!dataUrl) {
    showToast('Gagal memproses crop gambar.', 'error');
    return false;
  }

  if (imgEd.pendingObjectUrl) {
    if (imgEd.objectUrl && imgEd.objectUrl !== imgEd.pendingObjectUrl) {
      revokeUrl(imgEd.objectUrl);
    }
    imgEd.objectUrl = imgEd.pendingObjectUrl;
    imgEd.rawSourceUrl = imgEd.pendingObjectUrl;
    imgEd.pendingObjectUrl = null;
  }

  imgEd.croppedDataUrl = dataUrl;
  imgEd.previewUrl = dataUrl;
  imgEd.resetRequested = false;
  imgEd.cropOpen = false;
  syncMenuImageUI();
  return true;
}

export function resetMenuImageToDefault() {
  revokeUrl(imgEd.objectUrl);
  revokeUrl(imgEd.pendingObjectUrl);
  imgEd.objectUrl = null;
  imgEd.pendingObjectUrl = null;
  imgEd.croppedDataUrl = null;
  imgEd.resetRequested = true;
  imgEd.previewUrl = imgEd.defaultUrl;
  imgEd.rawSourceUrl = imgEd.defaultUrl;
  imgEd.cropOpen = false;
  syncMenuImageUI();
}

export function handleMenuCategoryChange() {
  const id = document.getElementById('mf-id').value;
  if (id) return;
  const kat = document.getElementById('mf-cat').value;
  const nextDefault = getDefaultDishImageURL(getDefaultVisualByCategory(kat));
  imgEd.defaultUrl = nextDefault;
  if (!imgEd.croppedDataUrl && !imgEd.cropOpen) {
    imgEd.previewUrl = nextDefault;
    imgEd.rawSourceUrl = nextDefault;
    syncMenuImageUI();
  }
}

function cleanupMenuImageEditor() {
  revokeUrl(imgEd.objectUrl);
  revokeUrl(imgEd.pendingObjectUrl);
  imgEd.objectUrl = null;
  imgEd.pendingObjectUrl = null;
  imgEd.croppedDataUrl = null;
  imgEd.resetRequested = false;
  imgEd.cropOpen = false;
  imgEd.cropLoading = false;
  imgEd.dragging = false;
  const input = document.getElementById('mf-file-input');
  if (input) input.value = '';
}

onModalClose('modal-menu-form', cleanupMenuImageEditor);

export function openMenuFormModal(id = null) {
  if (!canViewOwner()) return;
  cleanupMenuImageEditor();

  if (id) {
    const m = state.DB.menu.find(x => x.id_menu === id);
    if (!m) return;
    document.getElementById('menu-form-title').textContent = 'Ubah Menu & Harga';
    document.getElementById('mf-id').value = m.id_menu;
    document.getElementById('mf-name').value = m.nama_menu;
    document.getElementById('mf-cat').value = m.kategori;
    document.getElementById('mf-price').value = m.harga;
    document.getElementById('mf-avail').value = String(m.tersedia);

    imgEd.defaultUrl = getDefaultDishImageURL(m.visual || getDefaultVisualByCategory(m.kategori));
    imgEd.existingUrl = m.gambar_url || '';
    imgEd.previewUrl = getDishImageURL(m);
    imgEd.rawSourceUrl = imgEd.previewUrl;
  } else {
    document.getElementById('menu-form-title').textContent = 'Tambah Menu';
    document.getElementById('mf-id').value = '';
    document.getElementById('mf-name').value = '';
    document.getElementById('mf-cat').value = 'Aneka Nasi';
    document.getElementById('mf-price').value = '';
    document.getElementById('mf-avail').value = 'true';

    imgEd.defaultUrl = getDefaultDishImageURL(getDefaultVisualByCategory('Aneka Nasi'));
    imgEd.existingUrl = '';
    imgEd.previewUrl = imgEd.defaultUrl;
    imgEd.rawSourceUrl = imgEd.defaultUrl;
  }

  syncMenuImageUI();
  openModal('modal-menu-form');
}

export function renderOwnerRejectedTable(rejected) {
  const tbody = document.getElementById('owner-rejected-tbody');
  if (!rejected.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--muted);">Tidak ada pesanan ditolak.</td></tr>`;
    return;
  }
  tbody.innerHTML = [...rejected].sort((a,b) => b.id_pesanan - a.id_pesanan).map(o => {
    const items = getOrderDetails(o.id_pesanan);
    const cause = o.menu_penyebab_id ? state.DB.menu.find(m => m.id_menu === o.menu_penyebab_id) : null;
    return `
      <tr>
        <td><strong style="color:var(--danger);">${escapeHtml(o.kode)}</strong></td>
        <td style="font-size:12px;">${formatDateTime(o.waktu_pesan)}<br/>${escapeHtml(formatChannelLabel(o))}</td>
        <td style="font-size:12px;">${items.map(i => `${escapeHtml(i.nama_menu_snapshot)} &times; ${i.jumlah}`).join('<br/>')}</td>
        <td><strong style="color:var(--danger);">${escapeHtml(o.alasan_penolakan)}</strong></td>
        <td>${cause ? `<span class="status-badge status-DITOLAK">${escapeHtml(cause.nama_menu)}</span>` : '-'}</td>
        <td style="font-size:12px;">${escapeHtml(getUserName(o.id_penolak))}</td>
      </tr>`;
  }).join('');
}

export async function saveMenuForm(e) {
  e.preventDefault();
  if (!canViewOwner()) return;
  const id = document.getElementById('mf-id').value;
  const nama = document.getElementById('mf-name').value.trim();
  const harga = Number(document.getElementById('mf-price').value);
  if (!nama || harga <= 0) return;

  if (imgEd.cropOpen) {
    const ok = applyMenuCrop();
    if (!ok) return;
  }

  const payload = {
    nama_menu: nama,
    kategori: document.getElementById('mf-cat').value,
    harga,
    tersedia: document.getElementById('mf-avail').value === 'true'
  };
  if (imgEd.croppedDataUrl) {
    payload.gambar_data_url = imgEd.croppedDataUrl;
  } else if (imgEd.resetRequested) {
    payload.reset_gambar = true;
  }

  const submitBtn = document.getElementById('mf-submit-btn');
  if (submitBtn) submitBtn.disabled = true;
  try {
    if (id) await api.put(`/api/menu/${id}`, payload);
    else await api.post('/api/menu', payload);
    closeModal('modal-menu-form');
    showToast(`Menu "${nama}" disimpan.`);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    await refreshData();
  }
}
