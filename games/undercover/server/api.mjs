// 在座各位都係_ _ (誰是臥底 / Who is the Undercover) — basic version. Mounted at /api/undercover/*.
// Players join through the platform (same id + token + character as the game night identity).
// Blob store "game-undercover":
//   meta            { gameId, screen: 'lobby'|'howto'|'game', phase: 'lobby'|'play'|'over', step: 'describe'|'vote'|'result',
//                     round, order: [playerId] (speaking order, alive only), vote: { id, round, openedAt, deadline, closedAt },
//                     result: { round, out, tie, tally: { playerId: n } }, pending: 'civ'|'uc'|null, winner, howto: { page, auto: { on, sec, at } } }
//   config          { civWord, ucWord, ucCount }                           (kept across games; set in the admin)
//   players/<id>    { id, tokenHash, characterId, nickname, joinedAt, role: 'civ'|'uc'|null, word, alive, outRound }
//   claims/<cid>    { playerId, at }       seen/<id> { t }       mini/<id> { push, dodge, seq, pt, dt, t } (lobby bubble battle)
//   ballots/<round>-<voteId>/<playerId> { target, at }                       archive/<ts>-<gameId>
// Privacy: phones only ever get their OWN word (never their role) while the game runs; the TV gets no words / roles
// except the role of an eliminated player (public by the rules) and everything once the game is over.
import { getStore } from '@netlify/blobs';
import { json, fail, body, update, listKeys, rid, now, cleanText, shuffle, verifyAdmin, validCharacter, platformPlayer, platformKick } from '../../../netlify/lib/core.mjs';

const store = () => getStore({ name: 'game-undercover', consistency: 'strong' });
const ONLINE_MS = 15000;
const DEFAULT_CONFIG = { civWord: '珍珠奶茶', ucWord: '絲襪奶茶', ucCount: 1 };
const VOTE_DURATIONS = [0, 20, 30, 45, 60, 90];
const HOWTO_PAGES = 5, HOWTO_SECS = [6, 10, 15];
const MINI_MAX_PUSH = 4;

/* ---------------- state helpers ---------------- */
async function getMeta(s) {
  let m = await s.get('meta', { type: 'json' });
  if (!m) {
    m = { gameId: rid(6), screen: 'lobby', phase: 'lobby', round: 0, at: now() };
    const r = await s.setJSON('meta', m, { onlyIfNew: true });
    if (!r.modified) m = await s.get('meta', { type: 'json' });
  }
  return m;
}
async function getConfig(s) {
  const c = (await s.get('config', { type: 'json' })) || {};
  return { civWord: c.civWord || DEFAULT_CONFIG.civWord, ucWord: c.ucWord || DEFAULT_CONFIG.ucWord, ucCount: [1, 2, 3].includes(c.ucCount) ? c.ucCount : 1, edited: !!c.civWord };
}
async function allPlayers(s) {
  const keys = await listKeys(s, 'players/');
  return (await Promise.all(keys.map((k) => s.get(k, { type: 'json' })))).filter(Boolean).sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
}
async function playerFrom(req, s, b = {}) {
  const pp = await platformPlayer(req, b);   // same token as the game night identity
  if (!pp) return null;
  const p = await s.get('players/' + pp.id, { type: 'json' });
  return p && p.tokenHash === pp.tokenHash ? p : null;
}
const inGame = (p) => p.role === 'civ' || p.role === 'uc';
const voteOpen = (v, t = now()) => !!v && !v.closedAt && (!v.deadline || t < v.deadline);
const ballotPrefix = (v) => `ballots/${v.round}-${v.id}/`;
async function ballots(s, v) {
  const keys = await listKeys(s, ballotPrefix(v));
  const bs = await Promise.all(keys.map((k) => s.get(k, { type: 'json' })));
  return keys.map((k, i) => [k.slice(k.lastIndexOf('/') + 1), bs[i]]).filter((x) => x[1]);
}

/** close a vote that ran out / everyone has voted: tally -> eliminate the top player (a tie eliminates nobody) */
async function settle(s, meta, players) {
  const v = meta.vote;
  if (!v || v.closedAt || meta.phase !== 'play' || meta.step !== 'vote') return meta;
  const alive = players.filter((p) => inGame(p) && p.alive);
  const bs = await ballots(s, v);
  const voters = new Set(alive.map((p) => p.id));
  const counted = bs.filter(([pid, b]) => voters.has(pid) && voters.has(b.target));
  if (voteOpen(v) && counted.length < alive.length) return meta;
  return closeVote(s, players);
}
async function closeVote(s, players0) {
  const players = players0 || await allPlayers(s);
  const meta0 = await getMeta(s);
  if (!meta0.vote || meta0.vote.closedAt) return meta0;
  const alive = players.filter((p) => inGame(p) && p.alive);
  const voters = new Set(alive.map((p) => p.id));
  const tally = {};
  for (const [pid, b] of await ballots(s, meta0.vote)) if (voters.has(pid) && voters.has(b.target)) tally[b.target] = (tally[b.target] || 0) + 1;
  const top = Math.max(0, ...Object.values(tally));
  const leaders = Object.keys(tally).filter((id) => tally[id] === top);
  const out = top > 0 && leaders.length === 1 ? leaders[0] : null;
  let pending = null;
  if (out) {
    await update(s, 'players/' + out, (p) => { p.alive = false; p.outRound = meta0.round; return p; });
    const left = alive.filter((p) => p.id !== out);
    const uc = left.filter((p) => p.role === 'uc').length, civ = left.length - uc;
    pending = uc === 0 ? 'civ' : uc >= civ ? 'uc' : null;
  }
  return update(s, 'meta', (m) => {
    if (!m.vote || m.vote.closedAt) return undefined;
    m.vote.closedAt = now(); m.step = 'result';
    m.result = { round: m.round, out, tie: !out && top > 0, none: top === 0, tally };
    m.pending = pending;
    if (out) m.order = (m.order || []).filter((id) => id !== out);
    return m;
  });
}

/* ---------------- players ---------------- */
async function join(req, s) {
  const b = await body(req);
  const pp = await platformPlayer(req, b);
  if (!pp) fail(401, 'join_platform', '請先選擇角色加入遊戲');
  if (!(await validCharacter(pp.characterId))) fail(400, 'bad_character', '角色不存在');
  const key = 'claims/' + pp.characterId;
  const c = await s.get(key, { type: 'json' });
  if (c && c.playerId !== pp.id) {
    const owner = await s.get('players/' + c.playerId, { type: 'json' });
    if (owner && owner.characterId === pp.characterId) fail(409, 'taken', '這個角色已被其他玩家選走了');
  }
  await s.setJSON(key, { playerId: pp.id, at: now() });
  const cur = await s.get('players/' + pp.id, { type: 'json' });
  if (cur) {
    if (cur.characterId !== pp.characterId || cur.nickname !== (pp.nickname || '') || cur.tokenHash !== pp.tokenHash) {
      const old = cur.characterId;
      await update(s, 'players/' + pp.id, (p) => { p.characterId = pp.characterId; p.nickname = pp.nickname || ''; p.tokenHash = pp.tokenHash; return p; });
      if (old !== pp.characterId) { const oc = await s.get('claims/' + old, { type: 'json' }); if (oc && oc.playerId === pp.id) await s.delete('claims/' + old); }
    }
  } else {
    // joining while a game runs = watch this game, play the next one
    await s.setJSON('players/' + pp.id, { id: pp.id, tokenHash: pp.tokenHash, characterId: pp.characterId, nickname: pp.nickname || '', joinedAt: now(), role: null, word: '', alive: false });
  }
  await s.setJSON('seen/' + pp.id, { t: now() });
  return { ok: true, player: { id: pp.id, characterId: pp.characterId } };
}
async function me(req, s) {
  const p = await playerFrom(req, s);
  if (!p) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
  await s.setJSON('seen/' + p.id, { t: now() });
  let meta = await getMeta(s);
  const players = await allPlayers(s);
  meta = await settle(s, meta, players);
  const fresh = players.find((q) => q.id === p.id) || p;
  const out = { player: { id: p.id, characterId: p.characterId, nickname: p.nickname || '' }, screen: meta.screen, phase: meta.phase, step: meta.step || null, round: meta.round || 0, gameId: meta.gameId };
  if (meta.phase === 'lobby') return out;
  out.inGame = inGame(fresh);
  out.alive = !!fresh.alive;
  if (inGame(fresh)) out.word = fresh.word;          // own word only — never the role
  if (meta.phase === 'play' && meta.step === 'vote' && meta.vote) {
    const v = meta.vote;
    const mine = await s.get(ballotPrefix(v) + p.id, { type: 'json' });
    out.vote = { open: voteOpen(v), remain: v.deadline ? Math.max(0, v.deadline - now()) : null, voted: !!mine, target: mine ? mine.target : null,
      candidates: players.filter((q) => inGame(q) && q.alive && q.id !== p.id).map((q) => ({ id: q.id, characterId: q.characterId })) };
  }
  if (meta.result && (meta.step === 'result' || meta.phase === 'over')) out.result = resultView(meta, players);
  if (meta.phase === 'over') out.over = await overView(s, meta, players, fresh);
  return out;
}
function resultView(meta, players) {
  const r = meta.result; if (!r) return null;
  const o = r.out && players.find((q) => q.id === r.out);
  return { round: r.round, tie: !!r.tie, none: !!r.none, out: o ? { characterId: o.characterId, role: o.role } : null,
    tally: Object.entries(r.tally || {}).map(([id, n]) => ({ characterId: (players.find((q) => q.id === id) || {}).characterId, n })).filter((x) => x.characterId).sort((a, b) => b.n - a.n) };
}
async function overView(s, meta, players, mine) {
  const c = meta.words || await getConfig(s);
  const o = { winner: meta.winner, civWord: c.civWord, ucWord: c.ucWord, uc: players.filter((q) => q.role === 'uc').map((q) => q.characterId) };
  if (mine && inGame(mine)) { o.role = mine.role; o.won = mine.role === meta.winner; }
  return o;
}
async function castVote(req, s) {
  const b = await body(req);
  const p = await playerFrom(req, s, b);
  if (!p) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
  const meta = await getMeta(s);
  const v = meta.vote;
  if (meta.phase !== 'play' || meta.step !== 'vote' || !voteOpen(v)) fail(409, 'vote_closed', '而家唔係投票時間');
  if (!inGame(p) || !p.alive) fail(403, 'out', '你已出局，唔可以投票');
  if (b.target === p.id) fail(400, 'self', '唔可以投自己');
  const t = await s.get('players/' + b.target, { type: 'json' });
  if (!t || !inGame(t) || !t.alive) fail(400, 'bad_target', '請揀一位仲喺場嘅玩家');
  const r = await s.setJSON(ballotPrefix(v) + p.id, { target: t.id, at: now() }, { onlyIfNew: true });
  if (!r.modified) fail(409, 'voted', '你已經投咗票');
  await settle(s, await getMeta(s), await allPlayers(s));
  return { ok: true, target: t.id };
}
async function miniAct(req, s) {
  const b = await body(req);
  const p = await playerFrom(req, s, b);
  if (!p) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
  const meta = await getMeta(s);
  if (meta.screen !== 'lobby') fail(409, 'started', '遊戲已開始');
  const push = Math.max(0, Math.min(MINI_MAX_PUSH, Math.floor(Number(b.push) || 0)));
  const dodge = b.dodge ? 1 : 0, seq = Math.floor(Number(b.seq) || 0), t = now();
  if (!push && !dodge) return { ok: true };
  const r = await update(s, 'mini/' + p.id, (m) => {
    m = m || { push: 0, dodge: 0, seq: 0, pt: 0, dt: 0 };
    if (seq && seq <= m.seq) return m;
    m.push += push; m.dodge += dodge; if (seq) m.seq = seq;
    if (push) m.pt = t; if (dodge) m.dt = t; m.t = t;
    return m;
  }, true);
  return { ok: true, push: r.push, dodge: r.dodge };
}

/* ---------------- TV (public: aggregate only) ---------------- */
async function tvState(s) {
  let meta = await getMeta(s);
  const players = await allPlayers(s);
  meta = await settle(s, meta, players);
  const lobby = meta.screen === 'lobby';
  const minis = lobby ? await Promise.all(players.map((p) => s.get('mini/' + p.id, { type: 'json' }))) : [];
  const order = meta.order || [];
  const out = { screen: meta.screen, phase: meta.phase, step: meta.step || null, round: meta.round || 0, gameId: meta.gameId, joined: players.length, t: now(),
    players: players.map((p, i) => {
      const x = { id: p.id, characterId: p.characterId, nickname: p.nickname || '', joinedAt: p.joinedAt };
      if (lobby) { const m = minis[i] || {}; x.push = m.push || 0; x.dodge = m.dodge || 0; }
      else { x.inGame = inGame(p); x.alive = !!p.alive; x.order = order.indexOf(p.id) + 1; if (!p.alive && inGame(p) && p.outRound) x.outRole = p.role; }
      return x;
    }) };
  if (meta.screen === 'howto') out.howto = howtoView(meta);
  if (meta.phase === 'play' && meta.step === 'vote' && meta.vote) {
    const v = meta.vote, alive = players.filter((p) => inGame(p) && p.alive), ids = new Set(alive.map((p) => p.id));
    const bs = await ballots(s, v);
    out.vote = { open: voteOpen(v), remain: v.deadline ? Math.max(0, v.deadline - now()) : null, voted: bs.filter(([pid]) => ids.has(pid)).length, total: alive.length };
  }
  if (meta.result && (meta.step === 'result' || meta.phase === 'over')) out.result = resultView(meta, players);
  if (meta.phase === 'over') out.over = await overView(s, meta, players, null);
  return out;
}
function howtoView(meta) {
  const h = meta.howto || { page: 0 };
  const a = h.auto && h.auto.on ? h.auto : null;
  let page = h.page || 0;
  if (a) page = (page + Math.floor((now() - a.at) / (a.sec * 1000))) % HOWTO_PAGES;
  return { page, pages: HOWTO_PAGES, auto: a ? { sec: a.sec, at: a.at, start: h.page || 0 } : null, t: now() };
}

/* ---------------- admin ---------------- */
async function adminState(s) {
  let meta = await getMeta(s);
  const players = await allPlayers(s);
  meta = await settle(s, meta, players);
  const seen = await Promise.all(players.map((p) => s.get('seen/' + p.id, { type: 'json' })));
  const t = now();
  const out = { meta: { screen: meta.screen, phase: meta.phase, step: meta.step || null, round: meta.round || 0, gameId: meta.gameId, pending: meta.pending || null, winner: meta.winner || null, howto: meta.screen === 'howto' ? howtoView(meta) : null },
    config: await getConfig(s), voteDurations: VOTE_DURATIONS,
    players: players.map((p, i) => ({ id: p.id, characterId: p.characterId, nickname: p.nickname || '', role: p.role, word: p.word || '', alive: !!p.alive, inGame: inGame(p), order: (meta.order || []).indexOf(p.id) + 1, online: !!seen[i] && t - seen[i].t < ONLINE_MS })) };
  if (meta.vote && meta.step === 'vote') {
    const alive = players.filter((p) => inGame(p) && p.alive), ids = new Set(alive.map((p) => p.id));
    const bs = await ballots(s, meta.vote);
    out.vote = { open: voteOpen(meta.vote), remain: meta.vote.deadline ? Math.max(0, meta.vote.deadline - now()) : null, voted: bs.filter(([pid]) => ids.has(pid)).length, total: alive.length,
      missing: alive.filter((p) => !bs.some(([pid]) => pid === p.id)).map((p) => p.characterId) };
  }
  if (meta.result) out.result = resultView(meta, players);
  return out;
}
async function setConfig(req, s) {
  const b = await body(req);
  const cur = await getConfig(s);
  const next = { civWord: b.civWord !== undefined ? cleanText(b.civWord, 20) : cur.civWord, ucWord: b.ucWord !== undefined ? cleanText(b.ucWord, 20) : cur.ucWord,
    ucCount: [1, 2, 3].includes(b.ucCount) ? b.ucCount : cur.ucCount };
  if (!next.civWord || !next.ucWord) fail(400, 'bad_words', '請填寫兩個詞語');
  if (next.civWord === next.ucWord) fail(400, 'same_words', '平民詞語同臥底詞語唔可以一樣');
  await s.setJSON('config', next);
  return { ok: true, config: { ...next, edited: true } };
}
/** 發牌開始: every joined player gets a role + word (ucCount undercovers), round 1, random speaking order */
async function deal(req, s) {
  const players = await allPlayers(s);
  const c = await getConfig(s);
  if (players.length < c.ucCount * 2 + 1) fail(400, 'too_few', `最少要 ${c.ucCount * 2 + 1} 位玩家（臥底 ${c.ucCount} 人）`);
  const ids = shuffle(players.map((p) => p.id));
  const uc = new Set(ids.slice(0, c.ucCount));
  await Promise.all(players.map((p) => update(s, 'players/' + p.id, (q) => {
    q.role = uc.has(q.id) ? 'uc' : 'civ'; q.word = uc.has(q.id) ? c.ucWord : c.civWord; q.alive = true; delete q.outRound; return q;
  })));
  await Promise.all((await listKeys(s, 'ballots/')).map((k) => s.delete(k)));
  const order = shuffle(players.map((p) => p.id));
  return update(s, 'meta', (m) => ({ gameId: m.gameId, screen: 'game', phase: 'play', step: 'describe', round: 1, order, words: { civWord: c.civWord, ucWord: c.ucWord }, at: now() }))
    .then(() => ({ ok: true }));
}
async function openVote(req, s) {
  const b = await body(req);
  const meta = await getMeta(s);
  if (meta.phase !== 'play') fail(409, 'not_playing', '請先發牌開始遊戲');
  const dur = VOTE_DURATIONS.includes(b.duration) ? b.duration : 0;
  const t = now();
  await update(s, 'meta', (m) => { m.step = 'vote'; m.vote = { id: rid(4), round: m.round, openedAt: t, deadline: dur ? t + dur * 1000 : 0, closedAt: 0 }; m.result = null; m.pending = null; return m; });
  return { ok: true };
}
async function nextStep(s) {
  const meta = await getMeta(s);
  if (meta.phase !== 'play') fail(409, 'not_playing', '遊戲未開始');
  if (meta.pending) {   // the last elimination decided the game
    await update(s, 'meta', (m) => { m.phase = 'over'; m.winner = m.pending; m.pending = null; return m; });
    return { ok: true, over: true };
  }
  await update(s, 'meta', (m) => { m.step = 'describe'; m.round = (m.round || 1) + 1; m.vote = null; m.result = null; m.order = shuffle((m.order || []).slice()); return m; });
  return { ok: true };
}
async function howto(req, s) {
  const b = await body(req);
  const t = now();
  await update(s, 'meta', (m) => {
    const h = m.howto && m.screen === 'howto' ? m.howto : { page: 0 };
    const cur = howtoView(m).page;
    if (b.action === 'exit') { m.screen = m.phase === 'lobby' ? 'lobby' : 'game'; delete m.howto; return m; }
    if (b.action === 'enter') { m.screen = 'howto'; m.howto = { page: 0 }; return m; }
    if (b.action === 'next' || b.action === 'prev') { m.screen = 'howto'; m.howto = { page: (cur + (b.action === 'next' ? 1 : HOWTO_PAGES - 1)) % HOWTO_PAGES, auto: h.auto && h.auto.on ? { ...h.auto, at: t } : undefined }; return m; }
    if (b.action === 'auto') { const sec = HOWTO_SECS.includes(b.sec) ? b.sec : 10; m.screen = 'howto'; m.howto = { page: cur, auto: b.on === false ? undefined : { on: true, sec, at: t } }; return m; }
    fail(400, 'bad_action', '未知的操作');
  });
  return { ok: true, howto: howtoView(await getMeta(s)) };
}
async function kick(req, s) {
  const b = await body(req);
  const p = await s.get('players/' + b.playerId, { type: 'json' });
  if (!p) fail(404, 'no_player', '找不到此玩家');
  await Promise.all(['players/', 'seen/', 'mini/'].map((k) => s.delete(k + p.id)));
  const c = await s.get('claims/' + p.characterId, { type: 'json' });
  if (c && c.playerId === p.id) await s.delete('claims/' + p.characterId);
  await platformKick(p.id);   // 移除 = leaves the whole game night
  await update(s, 'meta', (m) => { if (!(m.order || []).includes(p.id)) return undefined; m.order = m.order.filter((x) => x !== p.id); return m; });
  return { ok: true };
}
/** 新一場: keep the players (and the word settings), clear roles / words / votes, back to the waiting screen */
async function reset(s) {
  const meta = await getMeta(s);
  const players = await allPlayers(s);
  if (meta.phase !== 'lobby' && players.some(inGame)) {
    await s.setJSON(`archive/${now()}-${meta.gameId}`, { gameId: meta.gameId, endedAt: now(), winner: meta.winner || null, words: meta.words || null,
      players: players.map((p) => ({ characterId: p.characterId, role: p.role, alive: !!p.alive })) });
  }
  await Promise.all(players.map((p) => update(s, 'players/' + p.id, (q) => { q.role = null; q.word = ''; q.alive = false; delete q.outRound; return q; })));
  await Promise.all([...await listKeys(s, 'ballots/'), ...await listKeys(s, 'mini/')].map((k) => s.delete(k)));
  const next = { gameId: rid(6), screen: 'lobby', phase: 'lobby', round: 0, at: now() };
  await s.setJSON('meta', next);
  return { ok: true, gameId: next.gameId };
}

/** platform 新的一晚: everybody left the night -> archive a running game, drop every player, back to the waiting screen */
export async function clearNight() {
  const s = store();
  await reset(s);
  const keys = ['players/', 'claims/', 'seen/', 'mini/', 'ballots/'];
  await Promise.all((await Promise.all(keys.map((k) => listKeys(s, k)))).flat().map((k) => s.delete(k)));
  return { ok: true };
}

const ROUTES = {
  'POST join': join,
  'GET me': me,
  'POST heartbeat': me,
  'POST vote': castVote,
  'POST mini/act': miniAct,
  'GET state': (req, s) => tvState(s),
  'GET admin/state': (req, s) => adminState(s),
  'POST admin/config': setConfig,
  'POST admin/deal': deal,
  'POST admin/vote': openVote,
  'POST admin/vote-end': async (req, s) => { await closeVote(s); return { ok: true }; },
  'POST admin/next': (req, s) => nextStep(s),
  'POST admin/howto': howto,
  'POST admin/kick': kick,
  'POST admin/reset': (req, s) => reset(s),
};

export async function handle(req, path) {
  const route = ROUTES[`${req.method} ${path}`];
  if (!route) return json(req, 404, { error: 'not_found', message: '找不到此 API' });
  try {
    if (path.startsWith('admin/')) verifyAdmin(req);
    return json(req, 200, await route(req, store()));
  } catch (e) {
    if (e && e.status && e.code) return json(req, e.status, { error: e.code, message: e.message });
    console.error(e);
    return json(req, 500, { error: 'server_error', message: '伺服器錯誤，請稍後再試' });
  }
}
