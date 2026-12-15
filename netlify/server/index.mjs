// Netlify Server handles exactly one path. Keep the static site and all
// existing Functions routes available without starting this process.
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import handler from '../functions/api.mjs';
import { directory } from '../lib/scope.mjs';
import { verifyTicket } from '../lib/warmup-tickets.mjs';
import { createRoom } from '../lib/warmup-room.mjs';

export const config = { path: '/warmup-live', scale: {max: 1} };
const rooms = new Map(), used = new Map();
const sockets = new WebSocketServer({noServer:true, maxPayload:4096, perMessageDeflate:false});

function configured() {
  try { return !!(process.env.SESSION_SECRET && directory()); }
  catch { return false; }
}

const server = createServer((req, res) => {
  if (req.url !== config.path || req.method !== 'GET') { res.writeHead(404).end(); return; }
  const ok = configured();
  res.writeHead(ok ? 200 : 503, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
  res.end(JSON.stringify({ok, protocol:1}));
});

server.on('upgrade', (req, socket, head) => {
  // Browser clients are same-origin. Tickets are scoped separately to a
  // group, activity, game instance, mode, role and (on phones) player.
  let origin;
  try { origin = new URL(req.headers.origin); } catch {}
  const host = req.headers.host;
  if (!origin || !['https:', 'http:'].includes(origin.protocol) ||
      (origin.host !== host && origin.host !== req.headers['x-forwarded-host']) ||
      req.url !== config.path || !configured() || sockets.clients.size >= 250) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  sockets.handleUpgrade(req, socket, head, accept);
});

function accept(ws) {
  // Drop connections that never authenticate, even if the TCP socket is healthy.
  const timeout = setTimeout(() => ws.close(4001), 6000);
  let peer, budget = 55, last = performance.now();
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => ws.terminate());
  ws.on('close', () => { clearTimeout(timeout); peer?.leave(); });
  ws.on('message', (data, binary) => {
    if (ws.readyState !== 1) return;
    const now = performance.now();
    budget = Math.min(55, budget + (now - last) * .035) - 1;
    last = now;
    if (binary || budget < 0) { ws.close(1008); return; }
    try {
      const message = JSON.parse(data.toString());
      if (peer) { peer.input(message); return; }
      const claims = verifyTicket(message?.ticket);
      if (!claims || used.has(claims.nonce)) { ws.close(4001); return; }
      used.set(claims.nonce, claims.exp);
      clearTimeout(timeout);
      const key = [claims.group, claims.generation, claims.api, claims.gameId, claims.epoch, claims.serial].join('/');
      let room = rooms.get(key);
      if (!room) {
        room = createRoom(claims, handler, () => rooms.delete(key));
        rooms.set(key, room);
      }
      peer = room.join(ws, claims);
    } catch { ws.close(1008); }
  });
}

// Detect vanished phones (Wi-Fi changes, browser suspended) without
// depending on input activity. A returned client obtains a new join ticket.
const heartbeat = setInterval(() => {
  for (const [nonce, exp] of used) if (exp <= Date.now()) used.delete(nonce);
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate();
    else { ws.alive = false; ws.ping(); }
  }
}, 12000);
heartbeat.unref();
server.on('close', () => {
  clearInterval(heartbeat);
  for (const room of rooms.values()) room.stop();
  for (const ws of sockets.clients) ws.close(1012);
  sockets.close();
});
export default server;
