// <auto-imports>
import { state } from './state.js';
// </auto-imports>

export function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

export function formatRp(n) { return 'Rp' + (Number(n) || 0).toLocaleString('id-ID'); }

export function pad2(n) { return String(n).padStart(2, '0'); }

export function formatTime(iso) { if (!iso) return '-'; const d = new Date(iso); return `${pad2(d.getHours())}.${pad2(d.getMinutes())}`; }

export function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const mo = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return `${d.getDate()} ${mo[d.getMonth()]}, ${pad2(d.getHours())}.${pad2(d.getMinutes())}`;
}

export function showToast(msg, type = 'success') {
  const stack = document.getElementById('toast-stack');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.25s'; setTimeout(() => el.remove(), 250); }, 3200);
}

export function getDefaultVisualByCategory(kategori) {
  const map = { 'Mie & Kwetiaw': 'indomie', 'Aneka Nasi': 'orakarik', 'Nasi Goreng': 'nasgor', 'Minuman': 'teh' };
  return map[kategori] || 'orakarik';
}

export function getDefaultDishImageURL(visual) {
  if (visual === 'indomie') return '/assets/dishes/mie_kuah.jpg';
  if (visual === 'kwetiaw') return '/assets/dishes/mie_goreng.jpg';
  if (visual === 'nasgor') return '/assets/dishes/nasi_goreng.jpg';
  if (visual === 'orakarik' || visual === 'omelet' || visual === 'ayambali') return '/assets/dishes/nasi_lauk.jpg';
  if (visual === 'jeruk') return '/assets/dishes/minuman_jeruk.jpg';
  return '/assets/dishes/minuman_teh.jpg';
}

export function getDishImageURL(typeOrMenu) {
  if (typeOrMenu && typeof typeOrMenu === 'object') {
    if (typeOrMenu.gambar_url) return typeOrMenu.gambar_url;
    return getDefaultDishImageURL(typeOrMenu.visual || getDefaultVisualByCategory(typeOrMenu.kategori));
  }
  if (typeof typeOrMenu === 'string') {
    if (typeOrMenu.startsWith('/') || typeOrMenu.startsWith('http') || typeOrMenu.startsWith('data:')) {
      return typeOrMenu;
    }
    return getDefaultDishImageURL(typeOrMenu);
  }
  return '/assets/dishes/minuman_teh.jpg';
}

export function getDishArtSVG(typeOrMenu, alt = 'Menu Burjo Mang Kusnadi') {
  return `<img src="${getDishImageURL(typeOrMenu)}" alt="${escapeHtml(alt)}" width="400" height="300" loading="lazy" />`;
}

export function getOrderDetails(id) { return state.DB.detail_pesanan.filter(d => d.id_pesanan === id); }

export function getOrderTotal(id) { return getOrderDetails(id).reduce((s, d) => s + d.subtotal, 0); }

export function getOrderPayment(id) { return state.DB.pembayaran.find(p => p.id_pesanan === id) || null; }

export function getTableCode(id) { const t = state.DB.meja.find(m => m.id_meja === Number(id)); return t ? t.kode_meja : '-'; }

export function getTableQR(id) { const t = state.DB.meja.find(m => m.id_meja === Number(id)); return t ? t.token_qr : '-'; }

export function getUserName(id) {
  if (id === 0 || id === null || id === undefined) return 'Sistem QRIS';
  const u = state.DB.pengguna.find(x => x.id_pengguna === Number(id));
  return u ? u.nama : '-';
}

// Hanya pesanan milik pembeli sendiri sesuai mode & meja aktif
export function getOwnVisibleOrders() {
  return state.ownOrders.map(o => o.id)
    .map(id => state.DB.pesanan.find(p => p.id_pesanan === id))
    .filter(o => {
      if (!o) return false;
      if (state.appMode === 'qr') return o.kanal === 'QR_MEJA' && Number(o.id_meja) === Number(state.selectedTableId);
      if (state.appMode === 'preorder') return o.kanal === 'PRE_ORDER';
      return false;
    });
}

export function formatChannelLabel(o) {
  if (o.kanal === 'QR_MEJA') return `${getTableQR(o.id_meja)} • Meja ${getTableCode(o.id_meja)}`;
  if (o.kanal === 'PRE_ORDER') {
    const serve = o.jenis_layanan === 'DIBUNGKUS' ? 'Dibungkus' : 'Di Tempat';
    const who = o.nama_pelanggan ? `${o.nama_pelanggan} • ` : '';
    const seat = (o.jenis_layanan !== 'DIBUNGKUS' && o.id_meja) ? ` • Meja ${getTableCode(o.id_meja)}` : '';
    return `Pre-Order • ${who}${serve}${seat}`;
  }
  return `Kasir${o.nama_pelanggan ? ` • ${o.nama_pelanggan}` : ''}`;
}

export function canOperateStaff() { return state.currentUser && (state.currentUser.peran === 'KARYAWAN' || state.currentUser.peran === 'PEMILIK'); }

export function canViewOwner() { return state.currentUser && state.currentUser.peran === 'PEMILIK'; }

export const CLOSE_ICON_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

export const REFRESH_ICON_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.5v2.7h-2.7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const PRINTER_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 5.5V2.5h7v3M4.5 11.5H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-1.5M4.5 9.5h7v4h-7v-4Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const PLUS_ICON_SVG = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.25V12.75M3.25 8H12.75" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>`;

export const PLUS_SM_ICON_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3V13M3 8H13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

export const MINUS_SM_ICON_SVG = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.25 8H12.75" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

/* ---------- Modal ---------- */
const modalCloseHooks = {};

export function onModalClose(id, fn) {
  modalCloseHooks[id] = fn;
}

export function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
  if (modalCloseHooks[id]) modalCloseHooks[id]();
}

export const CLOCK_ICON_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;

export const CASH_ICON_SVG = `<svg class="pay-cash-svg" viewBox="0 0 28 22" fill="none" aria-hidden="true"><path d="M6.5 4.2V3.8C6.5 2.53 7.53 1.5 8.8 1.5H24.2C25.47 1.5 26.5 2.53 26.5 3.8V14.2C26.5 15.47 25.47 16.5 24.2 16.5H23.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path fill-rule="evenodd" clip-rule="evenodd" d="M4.2 5.2H20.8C22.29 5.2 23.5 6.41 23.5 7.9V17.8C23.5 19.29 22.29 20.5 20.8 20.5H4.2C2.71 20.5 1.5 19.29 1.5 17.8V7.9C1.5 6.41 2.71 5.2 4.2 5.2ZM6.6 7.7C6.42 9.15 5.25 10.32 3.8 10.5V15.2C5.25 15.38 6.42 16.55 6.6 18H18.4C18.58 16.55 19.75 15.38 21.2 15.2V10.5C19.75 10.32 18.58 9.15 18.4 7.7H6.6Z" fill="currentColor"/><circle cx="12.5" cy="12.85" r="2.75" stroke="currentColor" stroke-width="2"/></svg>`;

export const QRIS_LOGO_SVG = `<svg class="pay-qris-svg" viewBox="0 0 3000 1140" fill="currentColor" aria-hidden="true"><path d="M 709,948.5 V 757 h 96.875 96.875 V 948.5 1140 H 805.875 709 Z m 1908.25,162.0016 V 1087.25 h 146.3125 c 98.5063,0 147.0477,-0.086 148.5625,-0.2589 9.0134,-1.0289 17.6399,-4.5567 24.75,-10.1215 2.3146,-1.8115 6.7534,-6.2936 8.4568,-8.5394 3.9304,-5.1815 6.7729,-11.386 8.2253,-17.9531 l 0.5529,-2.5 0.072,-145.4375 L 2954.2534,757 H 2977.1267 3000 v 166.84851 c 0,115.39699 -0.081,167.64689 -0.2642,169.43749 -1.1018,10.7985 -6.1508,20.9274 -14.2122,28.5117 -6.15,5.7859 -13.6425,9.6121 -22.2736,11.3745 -2.0028,0.4089 -12.0089,0.4381 -174.0625,0.5074 l -171.9375,0.074 z M 168.625,949.08959 c -7.73868,-0.88214 -12.96542,-2.4852 -18.6166,-5.7098 -13.48131,-7.69251 -22.25661,-21.30817 -23.76904,-36.87979 -0.2018,-2.07777 -0.23648,-19.40889 -0.12505,-62.5 0.37505,-145.03571 0.90937,-339.90719 1.13651,-414.5 0.13587,-44.61875 0.25724,-104.3 0.26971,-132.625 0.0125,-28.325 0.11396,-56.1125 0.22553,-61.75 0.17972,-9.08144 0.26439,-10.53501 0.74276,-12.75 2.99622,-13.87352 12.01888,-25.25622 24.88618,-31.39562 4.54684,-2.16944 8.77132,-3.46194 14.375,-4.39808 2.45481,-0.4101 7.57254,-0.44363 78.9375,-0.51725 L 323,185.98532 V 475.36766 764.75 H 467.125 611.25 V 857 949.25 L 390.3125,949.2125 C 268.79687,949.1919 169.0375,949.1366 168.625,949.08955 Z M 983.25,712.75 V 476.25 H 1266.875 1550.5 V 419.625 363 H 1266.875 983.25 V 274.5 186 H 1370 1756.75 v 232.74981 232.74981 l -162.1329,0.0627 -162.1329,0.0627 161.1567,147.875 c 88.6361,81.33125 161.6241,148.29208 162.1954,148.80184 l 1.0387,0.92684 -137.875,0.003 -137.875,0.003 L 1322,800.34934 1162.875,651.46382 1162.812,800.35691 1162.749,949.25 H 1072.9998 983.25 Z m 854,-145.875 V 184.5 h 94.5 94.5 V 566.875 949.25 h -94.5 -94.5 z m 271,283.75 V 755.25 h 254.5 254.5 V 708 660.75 h -254.5 -254.5 V 423.375 186 h 382 382 v 94.625 94.625 H 2617.875 2363.5 v 48.125 48.125 h 254.375 254.375 V 708.75 946 h -382 -382 z M 417.5,566.875 V 470 h 96.125 96.125 v 96.875 96.875 H 513.625 417.5 Z M 553,566.125 V 527.25 H 513.625 474.25 v 38.70833 c 0,21.28959 0.075,38.78334 0.16667,38.875 0.0917,0.0917 17.81041,0.16667 39.375,0.16667 H 553 Z M 709,519.5 V 376.75 H 563.24968 417.49935 l 0.0628,-95.3125 0.0628,-95.3125 h 220.75 220.75 l 3.25,0.5864 c 20.14918,3.63553 35.13726,17.64148 39.57315,36.98003 l 0.6729,2.93357 0.0657,217.8125 0.0658,217.8125 H 805.87628 709 Z M 0.41374689,376.29281 C 0.0296267,375.86837 0,363.96579 0,210.0693 0,95.957496 0.0819119,43.496221 0.26286634,41.713989 1.6991579,27.567854 9.1332273,15.239703 20.806816,7.6453115 26.871522,3.6998449 34.778277,1.000698 42.463989,0.25215292 44.175853,0.08542701 102.11707,0 213.48774,0 376.34711,0 381.9362,0.0151334 382.33625,0.45718517 382.71476,0.87543362 382.75,2.8203103 382.75,23.293438 c 0,21.36298 -0.0208,22.397854 -0.45719,22.792815 C 381.86849,46.470258 371.30094,46.5 235.28296,46.5 133.80536,46.5 87.983624,46.581453 86.302647,46.764828 78.001528,47.670382 70.110715,50.728995 63.875,55.458164 61.649978,57.145621 58.155532,60.605357 56.383752,62.875 51.349072,69.324405 48.458824,76.632915 47.514441,85.302647 47.331633,86.980876 47.25,132.21934 47.25,231.84729 c 0,130.68212 -0.03662,144.15362 -0.392857,144.50985 -0.351404,0.35141 -2.80059,0.39286 -23.211253,0.39286 -21.7885933,0 -22.83706877,-0.0206 -23.23214311,-0.45719 z"/></svg>`;

export function formatPayCountdown(deadlineIso) {
  if (!deadlineIso) return { ms: 0, text: '00:00', urgent: false, expired: true };
  const ms = Math.max(0, new Date(deadlineIso).getTime() - Date.now());
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    ms,
    text: `${pad2(mins)}:${pad2(secs)}`,
    urgent: ms > 0 && ms <= 120000,
    expired: ms <= 0
  };
}

/* ---------- Animasi kecil ---------- */
export function bumpElements(selectors) {
  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(el => {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    });
  });
}
