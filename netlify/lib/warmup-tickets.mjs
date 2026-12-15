// Only the Functions API can grant a socket identity. A ticket is sent in
// the first WebSocket message, never a query parameter or a server log.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function mac(purpose, value) {
  const key = process.env.SESSION_SECRET;
  if (!key) throw new Error('Warm-up signing is not configured');
  return createHmac('sha256', key).update('warmup/v1/' + purpose + '\n' + value).digest('base64url');
}
function valid(purpose, value, signature) {
  if (!process.env.SESSION_SECRET || typeof signature !== 'string' || !/^[\w-]{43}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(mac(purpose, value)));
}

export function signTicket(claims) {
  const data = Buffer.from(JSON.stringify({ ...claims, exp: Date.now() + 30000,
    nonce: randomBytes(12).toString('base64url') })).toString('base64url');
  return data + '.' + mac('join', data);
}

export function verifyTicket(token) {
  if (typeof token !== 'string' || token.length > 1600) return null;
  const fields = token.split('.');
  if (fields.length !== 2 || !valid('join', fields[0], fields[1])) return null;
  try {
    const c = JSON.parse(Buffer.from(fields[0], 'base64url'));
    if (!Number.isSafeInteger(c.exp) || c.exp <= Date.now() || !c.nonce ||
        !/^[a-z0-9]{8}$/.test(c.group) || !/^[\w-]{1,40}$/.test(c.gameId) ||
        !Number.isSafeInteger(c.generation) || c.generation < 1 ||
        !Number.isSafeInteger(c.epoch) || !Number.isSafeInteger(c.serial) ||
        !((c.api === 'wwyf' && c.game === 'who-will-you-follow') ||
          (c.api === 'undercover' && c.game === 'undercover')) ||
        !(c.role === 'tv' ? c.id === '' : c.role === 'phone' && typeof c.id === 'string' && /^[\w-]{1,64}$/.test(c.id)))
      return null;
    return c;
  } catch { return null; }
}

// Bind a checkpoint to the exact route, generation and bytes. A player's
// join ticket (or an admin session) can never be used to write a frame.
function payload(path, generation, timestamp, body) {
  return ['POST', path, generation, timestamp, body].join('\n');
}
export function signServer(path, generation, rawBody) {
  const timestamp = String(Date.now());
  return { 'Content-Type': 'application/json', 'X-Group-Generation': String(generation),
    'X-Warmup-Time': timestamp, 'X-Warmup-Proof': mac('sync', payload(path, generation, timestamp, rawBody)) };
}
export function verifyServer(req, rawBody) {
  const time = req.headers.get('X-Warmup-Time');
  if (req.method !== 'POST' || !/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > 15000) return false;
  return valid('sync', payload(new URL(req.url).pathname, req.headers.get('X-Group-Generation'), time, rawBody),
    req.headers.get('X-Warmup-Proof'));
}
