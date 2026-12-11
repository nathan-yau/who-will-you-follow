// Game-night platform core (shared by every game backend): HTTP helpers, host login, the shared
// player identity ("join once, stay joined between games"), the shared character roster and the
// active game (game night). Blob store: "wwyf-platform" (one store for the platform; each game has its own).
//   night                 { active: <gameId>, at }                         which game the TV + phones show
//   players/<id>          { id, tokenHash, characterId, nickname, joinedAt } platform identity (one per phone)
//   claims/<characterId>  { playerId, at }                                  one player per character (onlyIfNew)
//   roster                { added: [{ id, name, tagline, v, at }], renamed: { id: name }, removed: [id] }
//   charimg/<id>          { type, b64, at }                                 uploaded character image
//   rl/*                  host-login rate limiting
import { getStore } from '@netlify/blobs';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import BASE_ROSTER from '../../shared/characters/characters.json' with { type: 'json' };
import GAMES from '../../games/registry.json' with { type: 'json' };

export const GAME_IDS = GAMES.games.map((g) => g.id);
export const DEFAULT_GAME = GAMES.default || GAME_IDS[0];
export const BASE_CHARACTERS = BASE_ROSTER.characters.map((c) => ({ id: c.id, name: c.name, tagline: c.tagline || '' }));
const BASE_IDS = new Set(BASE_CHARACTERS.map((c) => c.id));
export const HOST_CHARACTER = 'character_01';   // the host (Nathan): shown in the picker, never joinable

export const platformStore = () => getStore({ name: 'wwyf-platform', consistency: 'strong' });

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
    h['Access-Control-Allow-Headers'] = 'Content-Type, X-Player-Id, X-Player-Token, X-Admin-Token';
    h['Access-Control-Expose-Headers'] = 'X-Night';
    h['Access-Control-Max-Age'] = '7200';
  }
  return h;
}
export const json = (req, status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) },
});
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

/* ---------------- host login (one PIN for the whole platform) ----------------
   per IP: 5 failed attempts within 10 min -> locked for 10 min; global: 30 within 10 min -> 5 min. */
const SESSION_MS = 12 * 3600 * 1000;
const RL_IP = { max: 5, window: 10 * 60e3, lock: 10 * 60e3 };
const RL_ALL = { max: 30, window: 10 * 60e3, lock: 5 * 60e3 };
function sign(payload) {
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return p + '.' + createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
}
export function verifyAdmin(req) {
  const t = req.headers.get('x-admin-token') || '';
  const [p, sig] = t.split('.');
  if (!p || !sig || !process.env.SESSION_SECRET) fail(401, 'unauthorized', '請重新登入');
  const exp = createHmac('sha256', process.env.SESSION_SECRET).update(p).digest('base64url');
  const a = Buffer.from(sig), e = Buffer.from(exp);
  if (a.length !== e.length || !timingSafeEqual(a, e)) fail(401, 'unauthorized', '請重新登入');
  let data; try { data = JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { fail(401, 'unauthorized'); }
  if (!data.exp || data.exp < now()) fail(401, 'expired', '登入已過期，請重新登入');
}
function clientIp(req, context) {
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
export async function adminLogin(req, context) {
  const s = platformStore();
  const b = await body(req);
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || !process.env.SESSION_SECRET) fail(500, 'not_configured', '伺服器尚未設定管理密碼');
  const ipKey = 'rl/ip-' + sha(clientIp(req, context)).slice(0, 32);
  const [ipRec, allRec] = await Promise.all([s.get(ipKey, { type: 'json' }), s.get('rl/all', { type: 'json' })]);
  const wait = Math.max(lockedFor(ipRec), lockedFor(allRec));
  if (wait) fail(429, 'locked', lockMsg(wait));
  const a = Buffer.from(sha(b.password || '')), e = Buffer.from(sha(pw));
  if (!timingSafeEqual(a, e)) {
    const [ipR] = await Promise.all([noteFailure(s, ipKey, RL_IP), noteFailure(s, 'rl/all', RL_ALL)]);
    await new Promise((r) => setTimeout(r, 600));
    if (lockedFor(ipR)) fail(429, 'locked', lockMsg(lockedFor(ipR)));
    fail(401, 'bad_password', '密碼錯誤');
  }
  if (ipRec) await s.delete(ipKey);
  return { token: sign({ role: 'admin', iat: now(), exp: now() + SESSION_MS, n: rid(6) }), expiresIn: SESSION_MS };
}

/* ---------------- shared character roster ----------------
   Base characters come from shared/characters/characters.json (the static artwork); the host can add
   characters (name + uploaded image), rename any character and remove / restore any character. */
let rosterCache = null;
export async function getRosterDoc(fresh) {
  if (!fresh && rosterCache && now() - rosterCache.t < 3000) return rosterCache.data;
  const d = (await platformStore().get('roster', { type: 'json' })) || {};
  const data = { added: Array.isArray(d.added) ? d.added : [], renamed: d.renamed && typeof d.renamed === 'object' ? d.renamed : {}, removed: Array.isArray(d.removed) ? d.removed : [] };
  rosterCache = { t: now(), data };
  return data;
}
export const setRosterCache = (data) => { rosterCache = { t: now(), data }; };
/** the merged roster: [{ id, name, tagline, custom, v }] (removed ones excluded unless all = true) */
export async function roster(fresh, all = false) {
  const d = await getRosterDoc(fresh);
  const gone = new Set(d.removed);
  const list = [...BASE_CHARACTERS.map((c) => ({ ...c, custom: false })), ...d.added.map((c) => ({ id: c.id, name: c.name, tagline: c.tagline || '', custom: true, v: c.v || 1 }))]
    .map((c) => (d.renamed[c.id] ? { ...c, name: d.renamed[c.id] } : c));
  return all ? list.map((c) => ({ ...c, removed: gone.has(c.id) })) : list.filter((c) => !gone.has(c.id));
}
/** a character a player may pick right now (exists, not removed) */
export async function validCharacter(cid) {
  if (typeof cid !== 'string' || cid.length > 40) return false;   // (the host character is blocked in the picker only, as before)
  const d = await getRosterDoc(false);
  if (d.removed.includes(cid)) return false;
  return BASE_IDS.has(cid) || d.added.some((c) => c.id === cid);
}
export const isBaseCharacter = (cid) => BASE_IDS.has(cid);

/* ---------------- shared player identity ---------------- */
export async function platformPlayer(req, b = {}) {
  const id = req.headers.get('x-player-id') || b.playerId;
  const token = req.headers.get('x-player-token') || b.token;
  if (!id || !token || typeof id !== 'string' || typeof token !== 'string' || id.length > 40) return null;
  const p = await platformStore().get('players/' + id, { type: 'json' });
  if (!p) return null;
  const a = Buffer.from(sha(token)), e = Buffer.from(p.tokenHash);
  return a.length === e.length && timingSafeEqual(a, e) ? p : null;
}
/** remove a player from the whole game night (identity + character claim) */
export async function platformKick(id) {
  const s = platformStore();
  const p = await s.get('players/' + id, { type: 'json' });
  if (!p) return false;
  await s.delete('players/' + id);
  const c = await s.get('claims/' + p.characterId, { type: 'json' });
  if (c && c.playerId === id) await s.delete('claims/' + p.characterId);
  return true;
}

/* ---------------- game night: the active game ---------------- */
let nightCache = null;
export async function getNight(fresh) {
  if (!fresh && nightCache && now() - nightCache.t < 2000) return nightCache.data;
  const n = await platformStore().get('night', { type: 'json' }).catch(() => null);
  const data = { active: n && GAME_IDS.includes(n.active) ? n.active : DEFAULT_GAME, at: (n && n.at) || 0 };
  nightCache = { t: now(), data };
  return data;
}
export const setNightCache = (data) => { nightCache = { t: now(), data }; };
