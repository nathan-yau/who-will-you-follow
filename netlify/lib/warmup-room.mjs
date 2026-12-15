// A single process owns each warm-up room. Checkpoint only scores and roster
// changes through the same scoped handler as the TV. Never store physics ticks
// in Blobs or call a host from a browser-provided URL.
import { randomBytes } from 'node:crypto';
import { signServer } from './warmup-tickets.mjs';
import { createEngine } from './warmup-engine.mjs';

const classic = new Set(['push', 'dodge', 'find']);
const party = new Set(['a', 'b', 'move', 'find']);
const trail = new Set([...party, 'upA', 'upB', 'c', 'item', 'chat']);

function eventFor(e, b, now) {
  if (!e || typeof e.s !== 'string' || !/^[a-z0-9]{1,16}$/i.test(e.s) ||
      !Number.isSafeInteger(e.q) || e.q < 1 || !Number.isFinite(e.w) || e.w < 0 || e.w > 750 ||
      !Number.isSafeInteger(e.ts) || e.ts < 0) return;
  const event = { s:e.s, q:e.q, k:e.k, ts:e.ts, w:e.w, at:now };
  const mode = b.settings.mode;
  if (mode === 'classic') return classic.has(e.k) && !e.m ? event : null;
  if (e.m !== mode || e.v !== b.serial || !(mode === 'adventure' ? trail : party).has(e.k) ||
      ![e.x, e.y].every(v => Number.isInteger(v) && Math.abs(v) <= 100) ||
      (e.k === 'chat' && (e.x < 1 || e.x > 12 || e.y))) return;
  Object.assign(event, {m:mode, v:b.serial, x:e.x, y:e.y});
  if (e.k === 'upA' && Number.isFinite(e.h)) event.h = Math.max(0, Math.min(580, Math.round(e.h)));
  return event;
}

export function createRoom(c, dispatch, remove) {
  const device = randomBytes(16).toString('hex');
  const path = '/api/groups/' + c.group + '/' + c.api + '/mini/server-sync';
  const peers = new Set(), sequences = new Map();
  // Opaque visual event ids deduplicate RTC, Ably and the WebSocket relay.
  // Never put controller sessions, input tails or client clocks on the TV.
  const recent = new Map();
  let battle, engine, lease = 0, seq = 0, q = 0, members = new Set();
  let syncing = false, stopped = false, nextSync = 0, scoresAt = 0, frameAt = 0, sceneAt = 0;
  let last = performance.now(), idleAt, timer;
  const alive = () => !stopped && battle?.ready && engine && performance.now() < lease;
  const playing = () => alive() && battle.mode === 'play' && !battle.sealing;
  const admitted = p => p.tv || members.has(p.id);
  function post(p, message, disposable) {
    if (p.ws.readyState !== 1) return;
    // A slow display must never block the rest of the room. Stale frames
    // are superseded by the next complete snapshot.
    if (p.ws.bufferedAmount > 1024 * 1024) { p.ws.close(1013); return; }
    if (disposable && p.ws.bufferedAmount > 48 * 1024) return;
    p.ws.send(message);
  }
  function state() {
    const live = playing();
    const body = {...battle, control:true};
    if (live) { body.rows = engine.rows(); body.at = Math.max(Date.now(), body.at); }
    return JSON.stringify({type:'battle', body});
  }
  function announce() {
    if (!alive()) return;
    const message = state();
    for (const p of peers) {
      if (!admitted(p)) continue;
      post(p, message);
      p.ready = true;
    }
  }
  function stamp() {
    return {gameId:c.gameId, epoch:c.epoch, serial:c.serial, leader:battle.leader, version:battle.version, q:++q};
  }
  function hint(id, event, key, accepted) {
    if (!battle.settings.hybrid || typeof key !== 'string' || !/^[a-z0-9]{1,22}$/i.test(key)) return;
    const sent = recent.get(id) || [];
    if (sent.length >= 12) sent.shift();
    sent.push({key, until:performance.now()+210});
    recent.set(id, sent);
    // Rejects also go in the next frame so a speculative pose is cancelled.
    if (!accepted || event.k === 'chat') return;
    let message;
    for (const p of peers) if (p.ready && p.tv) {
      const {k,x,y,h} = event;
      message ||= JSON.stringify({type:'preview', ...stamp(), body:{id, event:{k,x,y,h,hint:key}}});
      post(p, message, true);
    }
  }

  function broadcast(now) {
    if (now >= scoresAt) {
      scoresAt = now + 420;
      announce();
    }
    if (!playing()) return;
    const list = [...peers].filter(p => p.ready && admitted(p));
    if (now >= frameAt && list.some(p => p.tv)) {
      frameAt = now + 40;
      const body = engine.frame();
      if (battle.settings.hybrid && recent.size) {
        for (const [id, events] of recent) {
          while (events.length && events[0].until <= now) events.shift();
          if (!events.length || !members.has(id)) recent.delete(id);
          else (body.hints ||= []).push([id,events.map(e => e.key)]);
        }
      }
      const msg = JSON.stringify({type:'frame', ...stamp(), body});
      for (const p of list) if (p.tv) post(p, msg, true);
    }
    if (c.mode !== 'adventure' || now < sceneAt || !list.some(p => !p.tv)) return;
    const full = battle.settings.phoneView !== false;
    sceneAt = now + (full ? 48 : 155);
    const snapshot = engine.scene(full);
    const {motion, ack, coins, ...publicScene} = snapshot;
    const scene = {...publicScene, ...stamp(), adventure:1};
    const slots = new Map(scene.actors.map((row, i) => [row[0], i]));
    for (const p of list) {
      if (p.tv) continue;
      const i = slots.get(p.id);
      if (i == null) continue;
      // Never forward another controller's session id, input ACK or private trajectory.
      const own = full ? [i, motion?.[i], ack?.[i], coins?.[i]] : undefined;
      post(p, JSON.stringify({type:'scene', body:{...scene, own}}), true);
    }
  }

  function packet() {
    const body = {gameId:c.gameId, epoch:c.epoch, serial:c.serial, device, seq:++seq};
    if (battle) {
      body.version = battle.version;
      if (engine && (playing() || battle.sealing)) {
        body.rows = engine.rows(); body.sampleAt = Date.now();
        if (battle.sealing) body.seal = true;
      }
    }
    const raw = JSON.stringify(body);
    return new Request('https://warmup.internal' + path, {
      method:'POST', headers:signServer(path, c.generation, raw), body:raw
    });
  }

  async function checkpoint() {
    if (syncing || stopped) return;
    syncing = true;
    const start = performance.now();
    nextSync = start + (battle && battle.mode !== 'play' ? 1500 : 950);
    try {
      const res = await dispatch(packet(), {});
      if (stopped) return;
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500 && res.status !== 429) stop(4009);
        return;
      }
      const {battle:b, players, primary, stale} = await res.json();
      if (stopped) return;
      if (b.epoch !== c.epoch || b.serial !== c.serial || b.gameId !== c.gameId ||
          !b.settings.server || b.settings.mode !== c.mode) { stop(4009); return; }
      if (!primary && !stale) { stop(1013); return; }
      const changed = !battle || b.version !== battle.version || b.sealing !== battle.sealing;
      if (changed) recent.clear();
      battle = b;
      if (stale) {
        // A pause or awards command raced with our write. Freeze the old
        // simulation first, then seal its final rows with the new version.
        lease = 0; nextSync = 0; scoresAt = 0;
        return;
      }
      lease = 0;
      members = new Set(players.map(p => p.id));
      for (const id of sequences.keys()) if (!members.has(id)) sequences.delete(id);
      for (const id of recent.keys()) if (!members.has(id)) recent.delete(id);
      if (!engine) engine = createEngine(b);
      engine.update(b, players.map(p => ({...p, nickname:p.name || p.nickname})));
      lease = start + 5700;
      for (const p of peers) {
        if (!admitted(p) && (p.ready || p.joined <= start)) p.ws.close(4003);
      }
      if (changed || [...peers].some(p => !p.ready)) {
        announce();
        scoresAt = performance.now() + 420;
        sceneAt = frameAt = 0;
      }
      if (b.sealing) nextSync = 0;
    } catch {
      // A temporary store failure is recoverable while we still hold the
      // lease. Once expired fence all inputs until a fresh claim.
      nextSync = performance.now() + 750;
    } finally { syncing = false; }
  }
  function stop(code = 1012) {
    if (stopped) return;
    stopped = true; clearInterval(timer);
    remove();
    for (const peer of peers) peer.ws.close(code);
    peers.clear();
    engine?.stop();
  }
  function tick() {
    const now = performance.now();
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Preserve the room through short network interruptions. No ticks or
    // repeated writes after the last client has gone.
    if (!peers.size) {
      if (idleAt == null) {
        idleAt = now;
        if (!syncing && playing()) checkpoint();
      }
      if (now - idleAt > 10000) stop();
      return;
    }
    if (now >= nextSync) checkpoint();
    if (!alive()) return;
    try {
      if (playing()) engine.step(elapsed);
      broadcast(now);
    } catch (err) {
      console.error('Warm-up simulation failed', err.name);
      stop(1011);
    }
  }
  function join(ws, claims) {
    if (stopped || peers.size >= 115) { ws.close(1013); return; }
    const p = {ws, id:claims.id, tv:claims.role === 'tv', ready:false, joined:performance.now()};
    idleAt = null;
    peers.add(p);
    if (alive() && admitted(p)) { post(p, state()); p.ready = true; }
    else nextSync = Math.min(nextSync, performance.now() + 90);
    return {
      leave() { peers.delete(p); },
      input(msg) {
        if (!p.ready || p.tv || !playing() || !members.has(p.id) || msg?.v !== 2 ||
            msg.g !== c.gameId || msg.version !== battle.version || msg.serial !== c.serial ||
            !Array.isArray(msg.events) || msg.events.length > 4) return;
        const seen = sequences.get(p.id) || new Map();
        sequences.set(p.id, seen);
        for (const raw of msg.events) {
          const event = eventFor(raw, battle, Date.now());
          if (!event || event.q <= (seen.get(event.s) || 0)) continue;
          if (!seen.has(event.s) && seen.size >= 12) seen.delete(seen.keys().next().value);
          seen.set(event.s, event.q);
          const accepted = engine.input(p.id, event);
          hint(p.id, event, raw.hint, accepted);
        }
      }
    };
  }
  timer = setInterval(tick, 1000 / 60);
  timer.unref();
  return {join, stop};
}
