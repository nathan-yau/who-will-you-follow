// Shared waiting-room transport. Each game supplies its existing scoped store and
// lifecycle. Hybrid preview channels carry inputs only. They cannot publish
// scores, feed inputs to the server, or claim the simulation lease.
import { createHmac, randomBytes } from 'node:crypto';
import { body, fail, gameById, getNight, now, platformPlayer, platformStore, sha, update, verifyAdmin } from './core.mjs';
import { roster } from './characters.mjs';
import { createBattle, partyModes } from './bubble-battle.mjs';
import { scope } from './scope.mjs';
import { signTicket, verifyServer } from './warmup-tickets.mjs';

const REPORT_TTL = 25_000, EVENT_TTL = 4_000, EVENT_LIMIT = 10;
const REASONS = new Set(['off', 'started', 'token', 'connect', 'drop', 'quota', 'sdk', 'no_key']);
const PLAYER = /^[\w-]{1,40}$/;
const activity = () => JSON.stringify([scope().id, scope().generation]);

function apiKey() {
  const k = process.env.ABLY_API_KEY || '', i = k.indexOf(':');
  return i > 0 && k.slice(0, i).includes('.') && i < k.length - 1 ? { name: k.slice(0, i), secret: k.slice(i + 1) } : null;
}

function signedRequest(key, channel, player, grant) {
  const caps = grant || { [channel]: [player ? 'publish' : 'subscribe'] };
  const capability = JSON.stringify(caps, Object.keys(caps).sort());
  const tr = { keyName: key.name, ttl: 3_600_000, capability, timestamp: now(), nonce: randomBytes(16).toString('hex') };
  if (player) tr.clientId = player.id;
  const text = [tr.keyName, tr.ttl, capability, tr.clientId || '', tr.timestamp, tr.nonce, ''].join('\n');
  tr.mac = createHmac('sha256', key.secret).update(text).digest('base64');
  return tr;
}

const bounded = (n, limit) => Number.isFinite(n) ? Math.min(limit, Math.max(0, Math.round(n))) : null;
function routeStats(path) {
  const out = {};
  for (const field of ['n', 'timed', 'frameN', 'totalN']) out[field] = bounded(path?.[field], 1e6) ?? 0;
  for (const field of ['p50', 'p95', 'frame50', 'frame95', 'total50', 'total95']) out[field] = bounded(path?.[field], 60000);
  return out;
}
function diagnostics(input) {
  const players = [];
  for (const p of Array.isArray(input?.players) ? input.players.slice(0, 60) : []) {
    if (typeof p?.id !== 'string' || !PLAYER.test(p.id)) continue;
    players.push({
      id: p.id, via: ['rtc', 'rt', 'http', 'both'].includes(p.via) ? p.via : 'idle',
      n: bounded(p.n, 1e6), p50: bounded(p.p50, 60_000), p95: bounded(p.p95, 60_000),
      queue: bounded(p.queue, 60_000), skipped: bounded(p.skipped, 1e6),
    });
  }
  const out = { fps: bounded(input?.fps, 240), players };
  if (input?.paths) {
    out.paths = Object.fromEntries(['rtc', 'rt', 'http'].map(k => [k, routeStats(input.paths[k])]));
    out.skips = Object.fromEntries(['cooldown', 'popped', 'stale', 'overflow', 'other']
      .map(k => [k, bounded(input.skips?.[k], 1e6) ?? 0]));
    out.localPeers = bounded(input.localPeers, 60) ?? 0;
  }
  return out;
}

const adventureActions = new Set(['c', 'item', 'chat', 'upA', 'upB']);
const inputKeys = new Set(['push', 'dodge', 'find', 'a', 'b', 'move', ...adventureActions]);
function readEvents(events, at) {
  if (!Array.isArray(events) || !events.length || events.length > EVENT_LIMIT) fail(400, 'bad_events', '無效的暖場操作');
  return events.map(e => {
    if (typeof e?.s !== 'string' || !/^[a-zA-Z0-9]{1,16}$/.test(e.s) ||
        !Number.isSafeInteger(e.q) || e.q < 1 || !inputKeys.has(e.k) ||
        (adventureActions.has(e.k) && e.m !== 'adventure') ||
        (e.m === 'adventure' && (e.k === 'push' || e.k === 'dodge')) ||
        !Number.isFinite(e.w) || !Number.isFinite(e.ts) || e.ts < 0 || e.ts > Number.MAX_SAFE_INTEGER)
      fail(400, 'bad_events', '無效的暖場操作');
    const event = { s: e.s, q: e.q, k: e.k, w: bounded(e.w, 60_000), ts: Math.round(e.ts), at };
    if (adventureActions.has(e.k) || e.k === 'move' || e.k === 'a' || e.k === 'b' ||
        (e.k === 'find' && e.m && e.m !== 'classic')) {
      if (!partyModes.has(e.m) || !Number.isSafeInteger(e.v) || e.v < 0 ||
          ![e.x, e.y].every(n => Number.isInteger(n) && Math.abs(n) <= 100) ||
          (e.k === 'chat' && (e.x < 1 || e.x > 12 || e.y !== 0))) {
        fail(400, 'bad_events', '無效的暖場方向');
      }
      Object.assign(event, { m: e.m, v: e.v, x: e.x, y: e.y });
      if (e.m === 'adventure' && e.k === 'upA' && Number.isFinite(e.h)) event.h = bounded(e.h, 580);
    }
    return event;
  });
}

// Old pages post cumulative deltas. New pages identify individual events across
// both transports, so an uncertain publish can safely be retried over HTTP.
function mergeInput(old, gameId, events, legacy, at) {
  const m = old && (!old.gameId || old.gameId === gameId) ? old : { push: 0, dodge: 0, seq: 0 };
  if (events) {
    const ring = m.events || [];
    let added = false;
    for (const e of events) {
      if (ring.some(prev => prev.s === e.s && prev.q === e.q)) continue;
      ring.push(e);
      added = true;
    }
    if (!added) return;
    m.events = ring.filter(e => at - e.at <= EVENT_TTL).slice(-EVENT_LIMIT);
  } else {
    const { push, dodge, seq } = legacy;
    if (seq && seq <= m.seq) return;
    if (seq) m.seq = seq;
    if (push) { m.push += push; m.pt = at; }
    if (dodge) { m.dodge += dodge; m.dt = at; }
  }
  m.t = at;
  m.gameId = gameId;
  return m;
}

async function listWithEtags(s, prefix) {
  const out = [];
  for await (const page of s.list({ prefix, paginate: true })) out.push(...page.blobs);
  return out;
}

export function createWarmup({ game, getMeta, inLobby }) {
  // Never use a cached roster as proof of membership. Reuse blob data only
  // after a fresh listing confirms its ETag, and isolate every activity.
  const activities = new Map();
  function cache() {
    const key = activity();
    const entry = activities.get(key) || { blobs: new Map() };
    activities.delete(key);
    activities.set(key, entry);
    if (activities.size > 16) activities.delete(activities.keys().next().value);
    return entry;
  }
  const battle = createBattle({ getMeta, inLobby, cache });
  async function activeGame() {
    if ((await getNight(false)).active !== game) fail(409, 'night_changed', '遊戲已切換');
  }
  function requireLobby(meta) {
    if (!inLobby(meta)) fail(409, 'started', '遊戲已開始');
  }
  const wanted = (meta, battle) => inLobby(meta) && !meta.rtOff && !!apiKey() &&
    (!battle?.settings.server || battle.settings.hybrid);
  async function requireTVInput(s, meta) {
    if ((await battle.read(s, meta)).settings.server)
      fail(409, 'server_mode', '請透過暖場伺服器連線操作');
  }

  function requireSigning() {
    if (!process.env.SESSION_SECRET) fail(503, 'not_configured', '伺服器尚未設定登入金鑰');
  }

  async function serverTicket(req, s) {
    requireSigning();
    const meta = await getMeta(s);
    requireLobby(meta);
    const tv = new URL(req.url).searchParams.get('as') === 'tv';
    let id = '';
    if (!tv) {
      const player = await platformPlayer(req);
      if (!player || !(await s.get('players/' + player.id, { type: 'json' })))
        fail(404, 'not_joined', '尚未加入或已被移出遊戲');
      id = player.id;
    }
    const state = await battle.read(s, meta, true);
    if (!state.settings.server) fail(409, 'server_off', '伺服器模式已關閉');
    const session = { gameId: state.gameId, epoch: state.epoch, serial: state.serial,
      mode: state.settings.mode, role: tv ? 'tv' : 'phone', id };
    const ticket = signTicket({ group: scope().code, generation: scope().generation,
      game, api: gameById(game).api, ...session });
    return { ticket, ...session };
  }

  // Never forward game-specific roles, words, credentials or input history.
  // Match the TV's display name when a nickname is absent or duplicated.
  async function serverPlayers(s) {
    const [players, data] = await Promise.all([
      listWithEtags(s, 'players/').then(entries => readBlobs(s, entries, cache().blobs)),
      roster(platformStore()),
    ]);
    const chars = new Map(data.characters.map(c => [c.id, c]));
    const names = new Map();
    const members = players.filter(Boolean).map(({ id, characterId, nickname = '', joinedAt }) => {
      const c = chars.get(characterId);
      const name = nickname || c?.name || c?.iconName || '';
      names.set(name, (names.get(name) || 0) + 1);
      return { id, characterId, nickname, joinedAt, name };
    });
    for (const p of members) {
      const c = chars.get(p.characterId);
      if (names.get(p.name) > 1 && c) p.name += '・' + (c.iconName || c.name);
    }
    return members.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }

  async function serverSync(req, s) {
    requireSigning();
    const raw = await req.text();
    if (!verifyServer(req, raw)) fail(401, 'unauthorized');
    let b;
    try { b = JSON.parse(raw); } catch { fail(400, 'bad_battle'); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) fail(400, 'bad_battle');
    const meta = await getMeta(s);
    requireLobby(meta);
    const [checkpoint, players] = await Promise.all([battle.serverSync(s, meta, b), serverPlayers(s)]);
    return { ...checkpoint, players, t: now() };
  }

  async function token(req, s, role = '') {
    const key = apiKey();
    if (!key) fail(503, 'rt_no_key', '未設定即時連線');
    await activeGame();
    const meta = await getMeta(s);
    requireLobby(meta);
    if (meta.rtOff) fail(409, 'rt_off', '即時連線已關閉');
    // A grant can live much longer than a snapshot. Never sign one from
    // another Function instance's cached view of the previous room.
    const state = await battle.read(s, meta, true);
    const hybrid = state.settings.hybrid;
    if (state.settings.server && !hybrid) fail(409, 'server_mode', '已切換至伺服器模式');
    // Preserve the old lobby names. Even a still-valid preview token cannot
    // reach the normal input channel or a later hybrid room's signaling.
    const namespace = sha(activity()).slice(0, 24) + ':';
    const suffix = hybrid ? ':preview:' + state.epoch + ':' + state.serial : ':lobby';
    const channel = 'wwyf:' + namespace + (game === 'who-will-you-follow' ? '' : game + ':') + meta.gameId + suffix;
    let player;
    const params = new URL(req.url).searchParams;
    if (role ? role === 'phone' : params.get('as') !== 'tv') {
      player = await platformPlayer(req);
      if (!player || !(await s.get('players/' + player.id, { type: 'json' }))) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
    }
    // Preserve the original input-only grant for older clients. The separate
    // scoreboard channel never lets a phone publish or receive raw inputs.
    if (!role && !hybrid && params.get('battle') === '1' && (player || req.headers.has('x-admin-token'))) {
      if (!player) verifyAdmin(req);
      const results = channel + ':battle';
      const grant = { [channel]: [player ? 'publish' : 'subscribe'], [results]: [player ? 'subscribe' : 'publish'] };
      return { channel, results, tokenRequest: signedRequest(key, channel, player, grant) };
    }
    if (!role) return { channel, tokenRequest: signedRequest(key, channel, player) };

    // Separate capabilities for negotiation. A regular TV or another player
    // cannot subscribe to these private descriptions, or publish answers.
    if (!meta.rtLocal || params.get('room') !== meta.rtLocal || params.get('game') !== meta.gameId)
      fail(409, 'local_off', '本地連線已關閉或暖場已重開');
    const prefix = channel + ':local:' + meta.rtLocal;
    const offer = prefix + ':offers', reply = prefix + ':reply:';
    const receive = player ? reply + player.id : offer;
    const send = player ? offer : reply;
    const grant = { [receive]: ['subscribe'], [player ? offer : reply + '*']: ['publish'] };
    return { receive, send, tokenRequest: signedRequest(key, null, player, grant) };
  }

  async function report(req, s) {
    await activeGame();
    const [b, meta] = await Promise.all([body(req), getMeta(s)]);
    if (!inLobby(meta) || b.gameId !== meta.gameId) return { ok: false };
    const state = b.state === 'ably' && wanted(meta) ? 'ably' : 'poll';
    const { leader, settings, epoch, serial } = await battle.read(s, meta);
    const hybrid = settings.hybrid;
    if (settings.server && !hybrid) return { ok: false };
    const trusted = !!((hybrid || leader || meta.rtLocal) && req.headers.has('x-admin-token') && verifyAdmin(req));
    if (hybrid) {
      // The authoritative leader is a server. A signed-in viewer may
      // advertise its preview link, never the server's checkpoint device.
      if (!trusted || b.serial !== serial || b.epoch !== epoch) return { ok: false };
    } else {
      // Only the elected TV can advertise its route while it owns a lease.
      const sender = trusted && typeof b.device === 'string' ? sha(b.device).slice(0, 20) : '';
      if (sender !== leader || (b.device && !trusted) || b.serial !== undefined) return { ok: false };
    }
    if (!trusted && meta.rtLocal && wanted(meta)) {
      // A second public display still gets normal input. Its heartbeat must
      // not displace a fresh, authenticated local receiver.
      const current = await tvReport(s, meta, true);
      if (!current?.leader && current?.local === meta.rtLocal && now() - current.at < 12000) return { ok: true };
    }
    const data = {
      local: trusted && state === 'ably' && b.local === meta.rtLocal ? meta.rtLocal : null,
      state, reason: state === 'poll' && REASONS.has(b.reason) ? b.reason : '',
      gameId: meta.gameId, leader, at: now(), metrics: diagnostics(b.metrics),
      ...(hybrid ? { epoch, serial } : {}),
    };
    if (!data.local && data.metrics.localPeers) data.metrics.localPeers = 0;
    await s.setJSON('rt/tv', data);
    cache().tv = { t: now(), data };
    return { ok: true };
  }

  async function tvReport(s, meta, fresh) {
    if (!inLobby(meta)) return null;
    const c = cache();
    if (fresh || !c.tv || now() - c.tv.t >= 1000) {
      const data = await s.get('rt/tv', { type: 'json' }).catch(() => null);
      c.tv = { t: now(), data };
    }
    const tv = c.tv.data;
    return tv && tv.gameId === meta.gameId && now() - tv.at < REPORT_TTL ? tv : null;
  }
  // A heartbeat can outlive a lease. Do not put phones back on the old
  // receiver while a new owner is attaching its realtime channels.
  function forLeader(tv, state) {
    if (state?.settings.hybrid) return tv?.serial === state.serial && tv.epoch === state.epoch ? tv : null;
    if (tv?.serial !== undefined) return null;
    return (tv?.leader || '') === (state?.leader || '') ? tv : null;
  }
  async function phone(s, meta) {
    if (!inLobby(meta)) return undefined;
    const [state, reported] = await Promise.all([battle.read(s, meta), wanted(meta) ? tvReport(s, meta) : null]);
    if (!wanted(meta, state)) return { active: false, battle: state };
    const tv = forLeader(reported, state);
    // A public display may listen without ever posting a heartbeat. Only
    // advertise a local peer once an authenticated TV confirms it is ready.
    const active = state.settings.hybrid || tv?.state === 'ably';
    const view = { active, battle: state };
    if (!tv && !active) view.prime = true;
    if (active && meta.rtLocal && tv?.local === meta.rtLocal) view.local = meta.rtLocal;
    return view;
  }
  async function admin(s, meta) {
    const selected = (await getNight(false)).active === game;
    const controls = selected && inLobby(meta) && (await getNight(false)).warmup !== 'none'
      ? await battle.admin(s, meta, (await snapshot(s)).players) : undefined;
    const serverOnly = controls?.settings.server && !controls.settings.hybrid;
    const tv = selected && !serverOnly ? forLeader(await tvReport(s, meta, true), controls) : null;
    const on = !meta.rtOff, hasKey = !!apiKey();
    const active = on && hasKey && tv?.state === 'ably';
    const reason = serverOnly ? 'server' : !hasKey ? 'no_key' : !on ? 'off' : !selected || !inLobby(meta) ? 'started'
      : active ? '' : tv?.reason || 'no_tv';
    const report = tv ? { at: tv.at, gameId: tv.gameId, metrics: tv.metrics || null } : null;
    const phase = inLobby(meta) ? 'lobby' : meta.screen === 'howto' ? 'howto' : meta.phase;
    const local = !!meta.rtLocal, localReady = !!(active && local && tv?.local === meta.rtLocal);
    return { battle: controls, rt: { on, hasKey, active, reason, local, localReady, localRoom: local ? meta.rtLocal : null }, report, phase, gameId: meta.gameId };
  }
  // Rotate signaling only. The host's optional LAN address stays out of the
  // game API, public state and storage. Existing phones retry on room change.
  async function refreshLocal(req, s) {
    await activeGame();
    const { gameId, room } = await body(req);
    const meta = await update(s, 'meta', m => {
      requireLobby(m);
      if (!wanted(m) || !m.rtLocal || m.gameId !== gameId || m.rtLocal !== room)
        fail(409, 'local_changed', '暖場連線已更改，請重新整理');
      m.rtLocal = randomBytes(12).toString('hex');
      return m;
    });
    return { ok: true, ...(await admin(s, meta)) };
  }

  async function configure(req, s, local = false) {
    const { on } = await body(req);
    if (typeof on !== 'boolean') fail(400, 'bad_realtime', '請選擇是否啟用即時連線');
    // Preserve the other preference even when two hosts change different switches.
    await update(s, 'realtime', v => ({ ...v, [local ? 'local' : 'off']: local ? on : !on }), true);
    const meta = await update(s, 'meta', m => {
      if (local) {
        if (!!m.rtLocal === on) return;
        if (on) m.rtLocal = randomBytes(12).toString('hex');
        else delete m.rtLocal;
        return m;
      }
      if (!m.rtOff === on) return;
      if (on) delete m.rtOff;
      else m.rtOff = true;
      return m;
    });
    return { ok: true, ...(await admin(s, meta)) };
  }

  async function act(req, s) {
    // The router verifies active game and generation. Read membership in both
    // stores, phase and counters together. Never write before all checks pass.
    const b = await body(req), at = now();
    const id = req.headers.get('x-player-id') || b.playerId;
    if (typeof id !== 'string' || !PLAYER.test(id)) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
    const key = 'mini/' + id;
    const [identity, member, meta, cur] = await Promise.all([
      platformPlayer(req, b), s.get('players/' + id, { type: 'json' }),
      getMeta(s).then(async meta => { await requireTVInput(s, meta); return meta; }),
      s.getWithMetadata(key, { type: 'json' }),
    ]);
    if (!identity || !member) fail(404, 'not_joined', '尚未加入或已被移出遊戲');
    requireLobby(meta);
    const v2 = b.events !== undefined;
    if ((v2 || b.gameId !== undefined) && b.gameId !== meta.gameId) fail(409, 'game_changed', '暖場已重開');
    const events = v2 ? readEvents(b.events, at) : null;
    const legacy = { push: Math.min(4, Math.max(0, Math.floor(Number(b.push) || 0))), dodge: b.dodge ? 1 : 0, seq: Math.floor(Number(b.seq) || 0) };
    const apply = old => mergeInput(old, meta.gameId, events, legacy, at);
    let record = cur?.data;
    if (events || legacy.push || legacy.dodge) {
      const next = apply(record ? structuredClone(record) : null);
      if (next) {
        const write = await s.setJSON(key, next, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
        record = write.modified ? next : await update(s, key, apply, true);
      }
    }
    return { ok: true, phase: 'lobby', gameId: meta.gameId, push: record?.push || 0, dodge: record?.dodge || 0, t: now() };
  }

  async function readBlobs(s, entries, c) {
    return Promise.all(entries.map(async ({ key, etag }) => {
      const prev = c.get(key);
      if (prev && etag && prev.etag === etag) return prev.data;
      const current = await s.getWithMetadata(key, { type: 'json' });
      if (current) c.set(key, current);
      return current?.data;
    }));
  }

  async function snapshot(s, inputsOnly = false) {
    const c = cache().blobs;
    // A list supplies current ETags. Even a recently active player incurs
    // no additional blob read until their input record actually changes.
    const [roster, inputs] = await Promise.all([
      inputsOnly ? [] : listWithEtags(s, 'players/'), listWithEtags(s, 'm'),
    ]);
    const live = new Set([...roster, ...inputs].map(b => b.key));
    for (const k of c.keys()) if ((!inputsOnly || !k.startsWith('players/')) && !live.has(k)) c.delete(k);
    const counters = inputs.filter(b => b.key.startsWith('mini/'));
    const [members, values, [state]] = await Promise.all([
      readBlobs(s, roster, c), readBlobs(s, counters, c), readBlobs(s, inputs.filter(b => b.key === 'meta'), c),
    ]);
    const meta = state || await getMeta(s);
    const actions = new Map(), t = now();
    if (inLobby(meta)) counters.forEach(({ key }, i) => {
      const m = values[i];
      if (!m || (m.gameId && m.gameId !== meta.gameId)) return;
      actions.set(key.slice(5), { push: m.push || 0, dodge: m.dodge || 0, pt: m.pt || 0, dt: m.dt || 0,
        events: (m.events || []).filter(e => t - e.at <= EVENT_TTL) });
    });
    return { meta, players: members.filter(Boolean), actions };
  }

  async function inputs(req, s) {
    const start = now();
    await activeGame();
    const { meta, actions } = await snapshot(s, true);
    requireLobby(meta);
    await requireTVInput(s, meta);
    const t = now();
    return { gameId: meta.gameId, t, warmupMs: t - start, players: [...actions].map(([id, { push, dodge, events }]) => ({ id, push, dodge, events })) };
  }

  return {
    wanted, phone, admin, snapshot, battle,
    routes: {
      'GET rt-token': (req, s) => token(req, s), 'POST rt-status': report,
      'POST admin/realtime': (req, s) => configure(req, s),
      'POST admin/local': (req, s) => configure(req, s, true),
      'POST admin/local-refresh': refreshLocal,
      'GET admin/local-token': (req, s) => token(req, s, 'tv'),
      'GET local-token': (req, s) => token(req, s, 'phone'),
      'GET mini/server-ticket': serverTicket, 'POST mini/server-sync': serverSync,
      'GET rt-ready': async (req, s) => {
        await activeGame();
        const meta = await getMeta(s);
        if (!wanted(meta)) return { gameId: meta.gameId, active: false };
        const [state, tv] = await Promise.all([battle.read(s, meta), tvReport(s, meta, true)]);
        return { gameId: meta.gameId, active: state.settings.hybrid ||
          (!state.settings.server && forLeader(tv, state)?.state === 'ably') };
      },
      'POST admin/battle-sync': battle.sync,
      'POST admin/battle': async (req, s) => admin(s, await battle.control(req, s)),
      'GET admin/warmup': async (req, s) => admin(s, await getMeta(s)),
      'POST mini/act': act, 'GET mini/inputs': inputs,
    },
  };
}
