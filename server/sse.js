'use strict';

const clients = new Set();

function handleSSE(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.write('retry: 3000\n');
  res.write(': connected\n\n');
  clients.add(res);

  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch (e) { /* koneksi sudah putus */ }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
  });
}

function broadcast(eventType, payload = {}) {
  const msg = `data: ${JSON.stringify({ type: eventType, ...payload, ts: Date.now() })}\n\n`;
  for (const res of clients) {
    try { res.write(msg); } catch (e) { clients.delete(res); }
  }
}

function clientCount() {
  return clients.size;
}

module.exports = { handleSSE, broadcast, clientCount };
