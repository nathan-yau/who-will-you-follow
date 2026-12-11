// Platform API (/api/platform/*): game night (active game), the shared player identity + character picker,
// and the shared character roster (host can add / rename / remove characters). See core.mjs for the blob layout.
import {
  platformStore, json, fail, body, update, listKeys, sha, rid, now, cleanNick, cleanText, verifyAdmin, adminLogin,
  roster, getRosterDoc, setRosterCache, validCharacter, isBaseCharacter, platformPlayer, platformKick,
  getNight, setNightCache, GAME_IDS, HOST_CHARACTER,
} from './core.mjs';

const ONLINE_MS = 15000;
const IMG_MAX = 400 * 1024;        // decoded bytes (the admin page resizes to <= 512 px webp/png first)
const IMG_TYPES = { 'image/webp': 1, 'image/png': 1, 'image/jpeg': 1 };
const FRAMES = ['stale1', 'stale2', 'running1', 'running2', 'hit1', 'hit2'];

async function takenCharacters(s) { return (await listKeys(s, 'claims/')).map((k) => k.slice(7)); }
async function claim(s, characterId, playerId) {
  const key = 'claims/' + characterId;
  const r = await s.setJSON(key, { playerId, at: now() }, { onlyIfNew: true });
  if (r.modified) return true;
  const cur = await s.getWithMetadata(key, { type: 'json' });
  if (!cur) return claim(s, characterId, playerId);
  if (cur.data.playerId === playerId) return true;
  const owner = await s.get('players/' + cur.data.playerId, { type: 'json' });
  if ((!owner || owner.characterId !== characterId) && now() - (cur.data.at || 0) > 10000) {   // stale claim (grace covers an in-flight join)
    const w = await s.setJSON(key, { playerId, at: now() }, { onlyIfMatch: cur.etag });
    return w.modified;
  }
  return false;
}
async function release(s, characterId, playerId) {
  const cur = await s.get('claims/' + characterId, { type: 'json' });
  if (cur && cur.playerId === playerId) await s.delete('claims/' + characterId);
}
const pub = (p) => ({ id: p.id, characterId: p.characterId, nickname: p.nickname || '', joinedAt: p.joinedAt });

/** POST join { characterId, nickname? } (+ player headers to keep the same identity / switch character) */
async function join(req, s) {
  const b = await body(req);
  const cid = b.characterId;
  if (!(await validCharacter(cid))) fail(400, 'bad_character', '角色不存在');
  const existing = await platformPlayer(req, b);
  if (existing) {
    if (existing.characterId !== cid) {
      if (!(await claim(s, cid, existing.id))) fail(409, 'taken', '這個角色已被其他玩家選走了');
      const old = existing.characterId;
      await update(s, 'players/' + existing.id, (p) => { p.characterId = cid; if (b.nickname !== undefined) p.nickname = cleanNick(b.nickname); return p; });
      await release(s, old, existing.id);
    } else if (b.nickname !== undefined) {
      await update(s, 'players/' + existing.id, (p) => { p.nickname = cleanNick(b.nickname); return p; });
    }
    await s.setJSON('seen/' + existing.id, { t: now() });
    return { player: pub(await s.get('players/' + existing.id, { type: 'json' })), token: req.headers.get('x-player-token') || b.token, rejoined: true, night: await getNight(true) };
  }
  const id = rid(9), token = rid(24);
  if (!(await claim(s, cid, id))) fail(409, 'taken', '這個角色已被其他玩家選走了');
  const p = { id, tokenHash: sha(token), characterId: cid, nickname: cleanNick(b.nickname), joinedAt: now() };
  await s.setJSON('players/' + id, p);
  await s.setJSON('seen/' + id, { t: now() });
  return { player: pub(p), token, rejoined: false, night: await getNight(true) };
}
async function me(req, s) {
  const p = await platformPlayer(req);
  if (!p) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
  await s.setJSON('seen/' + p.id, { t: now() });
  return { player: pub(p), night: await getNight(false) };
}
async function lobby(s) {
  const [taken, players, night] = await Promise.all([takenCharacters(s), listKeys(s, 'players/'), getNight(false)]);
  return { taken, joined: players.length, night };
}
async function setNight(req) {
  const b = await body(req);
  if (!GAME_IDS.includes(b.game)) fail(400, 'bad_game', '遊戲不存在');
  const data = { active: b.game, at: now() };
  await platformStore().setJSON('night', data);
  setNightCache(data);
  return { ok: true, night: data };
}
async function adminPlayers(s) {
  const keys = await listKeys(s, 'players/');
  const ps = (await Promise.all(keys.map((k) => s.get(k, { type: 'json' })))).filter(Boolean);
  const seen = await Promise.all(ps.map((p) => s.get('seen/' + p.id, { type: 'json' })));
  const t = now();
  return { players: ps.map((p, i) => ({ ...pub(p), online: !!seen[i] && t - seen[i].t < ONLINE_MS })).sort((a, b) => a.joinedAt - b.joinedAt) };
}
async function kick(req, s) {
  const b = await body(req);
  if (!(await platformKick(String(b.playerId || '')))) fail(404, 'no_player', '找不到此玩家');
  await s.delete('seen/' + b.playerId);
  return { ok: true };
}
/** 新的一晚: everybody leaves the game night (each game keeps its own data until its own 新一場) */
async function clearNight(s) {
  const keys = [...await listKeys(s, 'players/'), ...await listKeys(s, 'claims/'), ...await listKeys(s, 'seen/')];
  await Promise.all(keys.map((k) => s.delete(k)));
  return { ok: true, removed: keys.filter((k) => k.startsWith('players/')).length };
}

/* ---------------- character roster ---------------- */
async function saveRoster(s, fn) {
  const next = await update(s, 'roster', (d) => fn(d || { added: [], renamed: {}, removed: [] }), true);
  setRosterCache(next);
  return next;
}
const nameOf = (v) => cleanText(v, 24);
function decodeImage(dataUrl) {
  const m = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!m || !IMG_TYPES[m[1]]) fail(400, 'bad_image', '請上載 PNG、JPG 或 WebP 圖片');
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > IMG_MAX) fail(413, 'image_too_big', '圖片太大（最多 400 KB）');
  return { type: m[1], b64: m[2] };
}
async function addCharacter(req, s) {
  const b = await body(req);
  const name = nameOf(b.name);
  if (!name) fail(400, 'bad_name', '請輸入角色名稱');
  const img = decodeImage(b.image);
  const id = 'custom_' + rid(6).replace(/[^A-Za-z0-9]/g, 'x');
  await s.setJSON('charimg/' + id, { ...img, at: now() });
  await saveRoster(s, (d) => { d.added.push({ id, name, tagline: cleanText(b.tagline, 40), v: 1, at: now() }); return d; });
  return { ok: true, id, roster: await roster(true, true) };
}
async function exists(cid) { const d = await getRosterDoc(true); return isBaseCharacter(cid) || d.added.some((c) => c.id === cid); }
async function renameCharacter(req, s) {
  const b = await body(req);
  const name = nameOf(b.name);
  if (!name) fail(400, 'bad_name', '請輸入角色名稱');
  if (!(await exists(b.id))) fail(404, 'no_character', '角色不存在');
  await saveRoster(s, (d) => {
    const a = d.added.find((c) => c.id === b.id);
    if (a) a.name = name; else d.renamed[b.id] = name;
    return d;
  });
  return { ok: true, roster: await roster(true, true) };
}
async function replaceImage(req, s) {
  const b = await body(req);
  const d0 = await getRosterDoc(true);
  if (!d0.added.some((c) => c.id === b.id)) fail(400, 'not_custom', '只可以更換自己加入的角色圖片');
  const img = decodeImage(b.image);
  await s.setJSON('charimg/' + b.id, { ...img, at: now() });
  await saveRoster(s, (d) => { const a = d.added.find((c) => c.id === b.id); if (a) a.v = (a.v || 1) + 1; return d; });
  return { ok: true, roster: await roster(true, true) };
}
/** remove: hidden from every picker (players already using it keep it); restore brings it back */
async function removeCharacter(req, s) {
  const b = await body(req);
  if (b.id === HOST_CHARACTER) fail(400, 'host', '主持人角色不可以移除');
  if (!(await exists(b.id))) fail(404, 'no_character', '角色不存在');
  await saveRoster(s, (d) => { if (!d.removed.includes(b.id)) d.removed.push(b.id); return d; });
  return { ok: true, roster: await roster(true, true) };
}
async function restoreCharacter(req, s) {
  const b = await body(req);
  await saveRoster(s, (d) => { d.removed = d.removed.filter((x) => x !== b.id); return d; });
  return { ok: true, roster: await roster(true, true) };
}
/** GET char-img/<id>/<frame>.webp — uploaded art (one picture for every animation frame) */
async function charImage(req, s, rest) {
  const [id, frame] = rest.split('/');
  const f = String(frame || '').replace(/\.webp$/, '');
  if (!/^custom_[A-Za-z0-9_-]{1,20}$/.test(id || '') || !FRAMES.includes(f)) return new Response('not found', { status: 404 });
  const d = await s.get('charimg/' + id, { type: 'json' });
  if (!d) return new Response('not found', { status: 404 });
  return new Response(Buffer.from(d.b64, 'base64'), { status: 200, headers: { 'Content-Type': d.type, 'Cache-Control': 'public, max-age=300' } });
}

const ROUTES = {
  'GET night': async () => ({ night: await getNight(true) }),
  'GET lobby': (req, s) => lobby(s),
  'POST join': join,
  'GET me': me,
  'GET roster': async (req) => ({ characters: await roster(false, new URL(req.url).searchParams.get('all') === '1'), host: HOST_CHARACTER }),
  'POST admin/login': (req, s, ctx) => adminLogin(req, ctx),
  'POST admin/night': setNight,
  'GET admin/players': (req, s) => adminPlayers(s),
  'POST admin/kick': kick,
  'POST admin/clear': (req, s) => clearNight(s),
  'GET admin/roster': async () => ({ characters: await roster(true, true), host: HOST_CHARACTER }),
  'POST admin/character-add': addCharacter,
  'POST admin/character-rename': renameCharacter,
  'POST admin/character-image': replaceImage,
  'POST admin/character-remove': removeCharacter,
  'POST admin/character-restore': restoreCharacter,
};

export async function handle(req, path, context) {
  const s = platformStore();
  if (req.method === 'GET' && path.startsWith('char-img/')) return charImage(req, s, path.slice(9));
  const route = ROUTES[`${req.method} ${path}`];
  if (!route) return json(req, 404, { error: 'not_found', message: '找不到此 API' });
  try {
    if (path.startsWith('admin/') && path !== 'admin/login') verifyAdmin(req);
    return json(req, 200, await route(req, s, context));
  } catch (e) {
    if (e && e.status && e.code) return json(req, e.status, { error: e.code, message: e.message });
    console.error(e);
    return json(req, 500, { error: 'server_error', message: '伺服器錯誤，請稍後再試' });
  }
}
