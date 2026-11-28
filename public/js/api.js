import { state } from './state.js';

export async function request(method, url, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.authToken) headers.Authorization = `Bearer ${state.authToken}`;

  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw Object.assign(new Error('Server tidak dapat dihubungi. Pastikan server berjalan di http://localhost:3000.'), { status: 0 });
  }

  let data = null;
  try { data = await res.json(); } catch (e) { /* respons tanpa body */ }

  if (!res.ok) {
    const err = Object.assign(new Error((data && data.error) || `Permintaan gagal (${res.status}).`), { status: res.status, data });
    if (res.status === 401 && state.authToken) window.dispatchEvent(new CustomEvent('auth-expired'));
    throw err;
  }
  return data;
}

export const api = {
  get: url => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  patch: (url, body = {}) => request('PATCH', url, body)
};

export function fetchBootstrap() {
  const own = state.ownOrders.map(o => `${o.id}:${o.kode}`).join(',');
  return api.get(`/api/bootstrap${own ? `?own=${encodeURIComponent(own)}` : ''}`);
}

// Server mengirim event setiap data berubah; EventSource menyambung ulang otomatis.
export function subscribeRealtimeEvents(onEvent) {
  if (!('EventSource' in window)) return () => {};
  const es = new EventSource('/api/events');
  es.onmessage = e => {
    try { onEvent(JSON.parse(e.data)); } catch (err) { /* abaikan pesan rusak */ }
  };
  es.onopen = () => onEvent({ type: 'connected' });
  return () => es.close();
}
