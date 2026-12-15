// Platform API (/api/platform/*): event (active game), the shared player identity + character picker,
// and the shared character roster (host can add / rename / remove characters). See core.mjs for the blob layout.
import {
  platformStore, json, fail, body, update, listKeys, sha, rid, now, cleanNick, verifyAdmin, adminLogin,
  platformPlayer, platformKick,
  getNight, setNightCache, gameById, resolveNight, validTheme, validWarmup, syncParticipant,
} from './core.mjs';

import { scope } from './scope.mjs';
import { changeGroupPassword } from './groups.mjs';
import { characterRoutes, validCharacter } from './characters.mjs';
import { teamRoute, clearTeams, syncTeamCharacter } from './teams.mjs';

const ONLINE_MS = 15000;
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
async function join(req, s, context, lifecycle) {
  return registerCharacter(req, s, await body(req), lifecycle);
}
async function registerCharacter(req, s, b, lifecycle) {
  const night = await getNight(true);
  // The character step never assigns a team. Require the exact round of
  // team registration so an old individual picker cannot reserve a character.
  const individual = night.joinMode === 'individual' && (b.joinMode ?? 'individual') === 'individual' &&
    (!b.game || b.game === night.active);
  const team = night.joinMode === 'team' && b.joinMode === 'team' && b.game === night.active &&
    night.teamEpoch && b.teamEpoch === night.teamEpoch;
  if (!individual && !team) fail(409, 'night_changed', '加入方式已更改，請重新加入');
  const cid = b.characterId;
  if (!(await validCharacter(s, cid))) fail(400, 'bad_character', '角色不存在');
  const existing = await platformPlayer(req, b);
  if (existing) {
    const switching = existing.characterId !== cid;
    const nickname = team || b.nickname === undefined ? existing.nickname : cleanNick(b.nickname);
    let player = existing;
    if (switching || nickname !== existing.nickname) {
      if (switching && !(await claim(s, cid, existing.id))) fail(409, 'taken', '這個角色已被其他玩家選走了');
      player = await update(s, 'players/' + existing.id, p => ({ ...p, characterId: cid, nickname }));
      if (!player) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
      // An inactive game's TV may return before the original phone reconnects.
      await Promise.all([
        lifecycle?.refreshParticipant(pub(player)),
        switching && syncTeamCharacter(s, night, player.id, cid),
      ]);
      if (switching) await release(s, existing.characterId, existing.id);
    }
    await s.setJSON('seen/' + existing.id, { t: now() });
    return { player: pub(player), token: req.headers.get('x-player-token') || b.token, rejoined: true, night };
  }
  const id = rid(9), token = rid(24);
  if (!(await claim(s, cid, id))) fail(409, 'taken', '這個角色已被其他玩家選走了');
  const p = { id, tokenHash: sha(token), characterId: cid, nickname: team ? '' : cleanNick(b.nickname), joinedAt: now() };
  await s.setJSON('players/' + id, p);
  await s.setJSON('seen/' + id, { t: now() });
  return { player: pub(p), token, rejoined: false, night };
}
// Only the platform authenticates and owns characters. A game keeps a display
// snapshot and its own private round state, never a second claim or password.
export async function enterIndividual(req, s, game, initial, legacy = false) {
  const b = await body(req);
  const night = await getNight(true);
  if (night.active !== game || night.joinMode !== 'individual') fail(409, 'night_changed', '遊戲已切換');
  let p = await platformPlayer(req, b);
  let token = req.headers.get('x-player-token') || b.token;
  if (!p) {
    if (!legacy || token || req.headers.has('x-player-id')) fail(401, 'join_platform', '請重新選擇角色');
    // Legacy /api/join creates an ordinary platform identity.
    const r = await registerCharacter(req, platformStore(), { ...b, game });
    p = r.player;
    token = r.token;
  }
  const { member, rejoined } = await syncParticipant(s, p, initial);
  await platformStore().setJSON('seen/' + p.id, { t: now() });
  return { ok: true, player: pub(member), token, rejoined };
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
// One optimistic update covers appearance, routing and registration. An unrelated
// theme change never invalidates a team session or resets a running game.
async function updateNight(s, b, reset = false) {
  let oldEpoch;
  const night = await update(s, 'night', raw => {
    const n = resolveNight(raw || {});
    if (!scope().legacy && n.generation !== scope().generation) fail(409, 'generation_changed', '已開始新活動');
    if (b.expectedRevision !== undefined && b.expectedRevision !== n.revision)
      fail(409, 'stale_night', '其他主持人已更新設定，請重新選擇');
    const game = gameById(b.game === undefined ? n.active : b.game);
    if (!game) fail(400, 'bad_game', '遊戲不存在');
    if (b.theme !== undefined && !validTheme(b.theme)) fail(400, 'bad_theme', '主題不存在');
    const mode = b.joinMode === undefined ? n.modes[game.id] : b.joinMode;
    if (!game.joinModes.includes(mode)) fail(400, 'bad_mode', '遊戲不支援這種加入方式');
    if (b.warmup !== undefined) {
      if (!validWarmup(game, b.warmup)) fail(400, 'bad_warmup', '這款遊戲不支援此暖場選項');
      n.warmups[game.id] = b.warmup;
    }
    if (reset || game.id !== n.active) n.battleEpoch++;
    oldEpoch = n.teamEpoch;
    if (reset || mode !== n.modes[game.id]) n.teamEpoch = rid();
    n.modes[game.id] = mode;
    if (reset && !scope().legacy) n.generation++;
    const { group, ...state } = resolveNight({ ...n, active: game.id, theme: b.theme || n.theme, at: now(), revision: n.revision + 1 });
    return state;
  }, true);
  const result = resolveNight(night);
  setNightCache(result);
  if ((!reset || scope().legacy) && oldEpoch && oldEpoch !== night.teamEpoch) await clearTeams(oldEpoch);
  return result;
}
async function setNight(req, s) {
  const b = await body(req);
  if (b.game === undefined && b.theme === undefined && b.joinMode === undefined && b.warmup === undefined) fail(400, 'bad_game', '請選擇設定');
  return { ok: true, night: await updateNight(s, b) };
}

async function teamRequest(req, path, lifecycle) {
  const night = await getNight(true);
  const teams = ['team', 'captain'].includes(night.joinMode) && await lifecycle.teamNames(night.active);
  if (!teams) fail(409, 'stale_team', '目前未開放隊伍加入');
  return teamRoute(req, path, { night, teams });
}
async function adminPlayers(s) {
  const keys = await listKeys(s, 'players/');
  const ps = (await Promise.all(keys.map((k) => s.get(k, { type: 'json' })))).filter(Boolean);
  const seen = await Promise.all(ps.map((p) => s.get('seen/' + p.id, { type: 'json' })));
  const t = now();
  return { players: ps.map((p, i) => ({ ...pub(p), online: !!seen[i] && t - seen[i].t < ONLINE_MS })).sort((a, b) => a.joinedAt - b.joinedAt) };
}
async function kick(req, s, context, lifecycle) {
  const b = await body(req);
  if (!(await platformKick(String(b.playerId || '')))) fail(404, 'no_player', '找不到此玩家');
  await s.delete('seen/' + b.playerId);
  await Promise.all([
    lifecycle.removeParticipant(b.playerId),
    syncTeamCharacter(s, await getNight(true), b.playerId, null),
  ]);
  return { ok: true };
}
/** 開始新活動: the router also resets every game after the platform clears its players */
async function clearNight(s) {
  if (!scope().legacy) return { ok: true, night: await updateNight(s, {}, true) };
  const keys = [...await listKeys(s, 'players/'), ...await listKeys(s, 'claims/'), ...await listKeys(s, 'seen/')];
  await Promise.all(keys.map((k) => s.delete(k)));
  return { ok: true, night: await updateNight(s, {}, true), removed: keys.filter((k) => k.startsWith('players/')).length };
}

/** Read-only fallback for character photos saved before the built-in catalog. */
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
  'POST admin/login': (req, s, ctx) => adminLogin(req, ctx),
  'POST admin/password': (req, s, ctx) => changeGroupPassword(req, ctx),
  'POST admin/night': setNight,
  'GET admin/players': (req, s) => adminPlayers(s),
  'POST admin/kick': kick,
  'POST admin/clear': (req, s) => clearNight(s),
  ...characterRoutes,
};

export async function handle(req, path, context, lifecycle) {
  const s = platformStore();
  if (req.method === 'GET' && path.startsWith('char-img/')) return charImage(req, s, path.slice(9));
  const key = req.method + ' ' + path;
  const route = ['GET teams','POST team/join','POST team/leave','GET admin/teams','POST admin/team-kick'].includes(key)
    ? () => teamRequest(req, path, lifecycle) : ROUTES[key];
  if (!route) return json(req, 404, { error: 'not_found', message: '找不到此 API' });
  if (path.startsWith('admin/') && path !== 'admin/login') verifyAdmin(req);
  return json(req, 200, await route(req, s, context, lifecycle));
}
