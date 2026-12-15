// Shared platform core (shared by every game backend): HTTP helpers, host login, the shared
// player identity ("join once, stay joined between games"), the shared character roster and the
// active game (event). Blob store: "wwyf-platform" (one store for the platform; each game has its own).
//   night                 shared appearance, active game, entry modes and warm-ups
//   players/<id>          { id, tokenHash, characterId, nickname, joinedAt } platform identity (one per phone)
//   seen/<id>             { t } shared heartbeat from the picker and individual games
//   claims/<characterId>  { playerId, at }                                  one player per character (onlyIfNew)
//   roster                { added, renamed, removed, icons, iconStyle, iconRevision } (see characters.mjs)
//   charimg/<id>          { type, b64, at }                                 legacy artwork (read only)
//   rl/*                  host-login rate limiting
import { scope, scopedStore, directory } from './scope.mjs';
import { matchesPassword } from './passwords.mjs';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import GAMES from '../../games/registry.json' with { type: 'json' };

import THEMES from '../../shared/themes/registry.json' with { type: 'json' };

export const GAME_IDS = GAMES.games.map((g) => g.id);
export const DEFAULT_GAME = GAMES.default || GAME_IDS[0];
export const platformStore = () => scopedStore('wwyf-platform', ['night', 'roster', 'charimg/', 'rl/']);

/* ---------------- helpers ---------------- */
export const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
export const rid = (n = 9) => randomBytes(n).toString('base64url');
export const now = () => Date.now();
const ALLOWED_ORIGINS = ['https://nathan-yau.github.io'];
export function cors(req) {
  const o = req.headers.get('origin');
  const h = { 'Vary': 'Origin' };
  if (o && ALLOWED_ORIGINS.includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type, X-Player-Id, X-Player-Token, X-Admin-Token, X-Group-Generation';
    h['Access-Control-Expose-Headers'] = 'X-Night, X-Night-Revision';
    h['Access-Control-Max-Age'] = '7200';
  }
  return h;
}
export const json = (req, status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) },
});
export function errorResponse(req, error) {
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 && typeof error.code === 'string')
    return json(req, error.status, { error: error.code, message: error.message });
  console.error(error);
  return json(req, 500, { error: 'server_error', message: '伺服器錯誤，請稍後再試' });
}
export class HttpError extends Error { constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; } }
export const fail = (status, code, msg) => { throw new HttpError(status, code, msg); };
export async function body(req) {
  if (req.method !== 'POST') return {};
  try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; }
}
export function cleanNick(n) {
  if (typeof n !== 'string') return '';
  return n.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
}
export function cleanText(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : ''; }
export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomBytes(4).readUInt32LE() % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** read-modify-write a JSON key with an ETag guard; fn(null) for a missing key when create = true */
export async function update(s, key, fn, create = false) {
  for (let i = 0; i < 6; i++) {
    const cur = await s.getWithMetadata(key, { type: 'json' });
    if (!cur && !create) return null;
    const next = fn(cur ? structuredClone(cur.data) : null);
    if (next === undefined) return cur ? cur.data : null;
    const r = await s.setJSON(key, next, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (r.modified) return next;
  }
  fail(409, 'busy', '伺服器忙碌，請再試一次');
}
export async function listKeys(s, prefix) {
  const out = [];
  for await (const page of s.list({ prefix, paginate: true })) out.push(...page.blobs.map((b) => b.key));
  return out;
}

/* ---------------- host login (group admins and platform-wide system administrators) ----------------
   per IP: 5 failed attempts within 10 min -> locked for 10 min; global: 30 within 10 min -> 5 min. */
const SESSION_MS = 12 * 3600 * 1000;
const RL_IP = { max: 5, window: 10 * 60e3, lock: 10 * 60e3 };
const RL_ALL = { max: 30, window: 10 * 60e3, lock: 5 * 60e3 };
// Invalidate system sessions when the deployment rotates its system password.
function systemVersion() {
  return createHmac('sha256', process.env.SESSION_SECRET).update('system:' + process.env.SYSTEM_ADMIN_PASSWORD).digest('base64url');
}
function sign(payload) {
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return p + '.' + createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
}
export function verifyAdmin(req, systemOnly = false) {
  const t = req.headers.get('x-admin-token') || '';
  const [p, sig, extra] = t.split('.');
  if (extra !== undefined) fail(401, 'unauthorized');
  if (!p || !sig || !process.env.SESSION_SECRET) fail(401, 'unauthorized', '請重新登入');
  const exp = createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
  const a = Buffer.from(sig), e = Buffer.from(exp);
  if (a.length !== e.length || !timingSafeEqual(a, e)) fail(401, 'unauthorized', '請重新登入');
  let data; try { data = JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { fail(401, 'unauthorized'); }
  if (!data.exp || data.exp < now()) fail(401, 'expired', '登入已過期，請重新登入');
  if (data.role === 'system' && process.env.SYSTEM_ADMIN_PASSWORD && data.version === systemVersion()) return data;
  const group = scope();
  // Tokens issued before groups existed only belong to the original group.
  const legacy = group.legacy && data.groupId === undefined;
  if (systemOnly || data.role !== 'admin' || (!legacy && (data.groupId !== group.id || data.authVersion !== group.authVersion)))
    fail(401, 'unauthorized', '請使用此群組的管理密碼重新登入');
  return data;
}
export function clientIp(req, context) {
  return (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
}
const lockedFor = (rec) => (rec && rec.until && rec.until > now() ? rec.until - now() : 0);
const lockMsg = (ms) => `嘗試次數過多，請在 ${Math.max(1, Math.ceil(ms / 60e3))} 分鐘後再試`;
async function noteFailure(s, key, rule) {
  return update(s, key, (r) => {
    const t = now();
    if (!r || t - r.first > rule.window) r = { first: t, fails: 0, until: 0 };
    r.fails += 1;
    if (r.fails >= rule.max) { r.until = t + rule.lock; r.first = t; r.fails = 0; }
    return r;
  }, true).catch(() => null);
}
export function issueAdminToken(group = scope(), system = false) {
  if (!process.env.SESSION_SECRET) fail(503, 'not_configured', '伺服器尚未設定登入金鑰');
  const identity = system ? { role: 'system', version: systemVersion() } : { role: 'admin', groupId: group.id, authVersion: group.authVersion };
  return { token: sign({ ...identity, iat: now(), exp: now() + SESSION_MS, n: rid(6) }), expiresIn: SESSION_MS };
}
export async function checkPassword(req, context, password, system = false, change = false) {
  const group = scope();
  const s = system ? directory() : platformStore();
  const secret = system ? process.env.SYSTEM_ADMIN_PASSWORD : group.legacy ? process.env.ADMIN_PASSWORD : null;
  if (!process.env.SESSION_SECRET || ((system || group.legacy) && !secret))
    fail(503, 'not_configured', system ? '平台尚未設定總管理員密碼或登入金鑰' : '伺服器尚未設定管理密碼或登入金鑰');
  const ipKey = 'rl/ip-' + sha(clientIp(req, context)).slice(0, 32);
  const [ipRec, allRec] = await Promise.all([s.get(ipKey, { type: 'json' }), s.get('rl/all', { type: 'json' })]);
  const wait = Math.max(lockedFor(ipRec), lockedFor(allRec));
  if (wait) fail(429, 'locked', lockMsg(wait));
  const ok = secret
    ? typeof password === 'string' && timingSafeEqual(Buffer.from(sha(password)), Buffer.from(sha(secret)))
    : await matchesPassword(password, group.credential);
  if (!ok) {
    const [ipR] = await Promise.all([noteFailure(s, ipKey, RL_IP), noteFailure(s, 'rl/all', RL_ALL)]);
    await new Promise((r) => setTimeout(r, 600));
    if (lockedFor(ipR)) fail(429, 'locked', lockMsg(lockedFor(ipR)));
    fail(change ? 400 : 401, 'bad_password', change ? '目前密碼錯誤' : '密碼錯誤');
  }
  if (ipRec) await s.delete(ipKey);
}
export async function adminLogin(req, context, system = false) {
  const { password } = await body(req);
  await checkPassword(req, context, password, system);
  return issueAdminToken(scope(), system);
}

/* ---------------- shared player identity ---------------- */
export async function platformPlayer(req, b = {}) {
  const id = req.headers.get('x-player-id') || b.playerId;
  const token = req.headers.get('x-player-token') || b.token;
  if (!id || !token || typeof id !== 'string' || typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const p = await platformStore().get('players/' + id, { type: 'json' });
  if (!p) return null;
  const a = Buffer.from(sha(token)), e = Buffer.from(p.tokenHash);
  return a.length === e.length && timingSafeEqual(a, e) ? p : null;
}
// Only an explicit game join supplies initial state. Profile updates refresh
// existing display snapshots without adding players or touching their roles.
export async function syncParticipant(s, { id, characterId, nickname = '' }, initial) {
  let rejoined;
  const member = await update(s, 'players/' + id, old => {
    rejoined = !!old;
    if (old && old.characterId === characterId && old.nickname === nickname && !old.tokenHash) return;
    const player = old || { ...initial, id, joinedAt: now() };
    delete player.tokenHash;
    return { ...player, characterId, nickname };
  }, !!initial);
  return { member, rejoined };
}

/** remove a player from the whole event (identity + character claim) */
export async function platformKick(id) {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return false;
  const s = platformStore();
  const p = await s.get('players/' + id, { type: 'json' });
  if (!p) return false;
  await s.delete('players/' + id);
  const c = await s.get('claims/' + p.characterId, { type: 'json' });
  if (c && c.playerId === id) await s.delete('claims/' + p.characterId);
  return true;
}

/* ---------------- event: the active game ---------------- */
const THEME_IDS = new Set(Object.entries(THEMES.themes).flatMap(([name, t]) => t.versions.map(v => name + '@' + v)));
export const validTheme = id => THEME_IDS.has(id);
export const gameById = id => GAMES.games.find(g => g.id === id);
export const validWarmup = (game, id) => id === 'none' || (typeof id === 'string' && id === game.waitingScreen);

// Upgrade existing {active, at} nights on read. The first allowed mode is the default.
export function resolveNight(raw = {}) {
  const game = gameById(raw.active) || gameById(DEFAULT_GAME);
  const modes = Object.fromEntries(GAMES.games.map(g => {
    const mode = raw.modes?.[g.id];
    return [g.id, g.joinModes.includes(mode) ? mode : g.joinModes[0]];
  }));
  // A missing or obsolete selection inherits the game's declared default.
  const warmups = Object.fromEntries(GAMES.games.map(g => {
    const id = raw.warmups?.[g.id];
    return [g.id, validWarmup(g, id) ? id : g.waitingScreen || 'none'];
  }));
  const theme = validTheme(raw.theme) ? raw.theme : THEMES.default;
  return {
    ...(!scope().legacy && {
      group: { code: scope().code, name: scope().name },
      generation: Number.isSafeInteger(raw.generation) && raw.generation > 0 ? raw.generation : 1,
    }),
    active: game.id, theme, scheme: THEMES.themes[theme.split('@')[0]].scheme || 'light',
    warmups, warmup: warmups[game.id],
    battleEpoch: Number.isSafeInteger(raw.battleEpoch) ? raw.battleEpoch : 0,
    modes, joinMode: modes[game.id], teamEpoch: raw.teamEpoch || '',
    revision: Number.isSafeInteger(raw.revision) ? raw.revision : 0, at: raw.at || 0,
  };
}
let nightCache = null;
export async function getNight(fresh) {
  if (!scope().legacy && scope().night) return scope().night;
  if (scope().legacy && !fresh && nightCache && now() - nightCache.t < 2000) return nightCache.data;
  const data = resolveNight((await platformStore().get('night', { type: 'json' })) || {});
  setNightCache(data);
  return data;
}
export function setNightCache(data) {
  if (!scope().legacy) { scope().night = data; return; }
  if (!nightCache || data.revision >= nightCache.data.revision) nightCache = { t: now(), data };
}
