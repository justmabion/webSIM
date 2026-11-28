const OWN_KEY = 'burjo_own_orders_v2';

function loadOwnOrders() {
  try {
    const raw = JSON.parse(localStorage.getItem(OWN_KEY) || '[]');
    return Array.isArray(raw)
      ? raw.filter(o => o && Number.isInteger(o.id) && typeof o.kode === 'string')
      : [];
  } catch (e) {
    return [];
  }
}

function persistOwnOrders() {
  try { localStorage.setItem(OWN_KEY, JSON.stringify(state.ownOrders)); } catch (e) { /* penyimpanan penuh / diblokir */ }
}

export const state = {
  DB: { pengguna: [], meja: [], menu: [], table_occupancy: {}, occupied_table_ids: [], pesanan: [], detail_pesanan: [], pembayaran: [] },

  // Pesanan milik browser ini; server hanya mengirim pesanan yang id & kodenya cocok
  ownOrders: loadOwnOrders(),

  authToken: null,
  currentUser: null,

  appMode: 'qr',            // 'qr' | 'preorder' | 'admin'
  buyerSubView: 'customer', // 'customer' | 'tracker'
  adminSubView: 'staff',    // 'staff' | 'owner'

  activeStaffTab: 'queue',
  activeOwnerTab: 'overview',
  activeTrackerTab: 'active',
  activeCategory: 'SEMUA',
  selectedTableId: 3,

  customerCart: {},
  cartFormState: { name: '', serveType: 'DI_TEMPAT', note: '', payMethod: 'CASH' },
  posCart: {},
  selectedPayMethod: 'CASH',

  qrisPollTimer: null,
  qrisCountdownTimer: null,
  pendingQrisCheckout: null,

  knownOrderIds: null
};

export function addOwnOrder(order) {
  state.ownOrders = [{ id: order.id_pesanan, kode: order.kode }, ...state.ownOrders.filter(o => o.id !== order.id_pesanan)];
  persistOwnOrders();
}

export function clearOwnOrders() {
  state.ownOrders = [];
  persistOwnOrders();
}
