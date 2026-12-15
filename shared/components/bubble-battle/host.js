/* A single signed-in TV publishes confirmed results. The other displays
   keep their local animation and consume the same score / ceremony sheet. */
(function () {
  'use strict';
  var deviceId = function () {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), function (n) {
      return n.toString(16).padStart(2, '0');
    }).join('');
  };
  window.GNBattleHost = function (options, engine, link, clock) {
    var hud = GNBattleStage(options), characters = new Map(), device = deviceId();
    var battle, primary = false, leader = '', lease = 0, seq = 0, epoch = 0;
    var players = [], busy = false, dirty = true, nextSync = 0, lastDraw = 0, interval;
    var updated = 0, paused = false, ranks = new Map();
    function names() {
      var used = new Map();
      function label(p) {
        var c = characters.get(p.characterId);
        return p.nickname || (c && (c.name || c.iconName)) || '';
      }
      players.forEach(function (p) {
        var display = label(p);
        used.set(display, (used.get(display) || 0) + 1);
      });
      players.forEach(function (p) {
        var b = engine.bubbles[p.id], c = characters.get(p.characterId);
        var name = label(p);
        if (!b) return;
        if (used.get(name) > 1 && c) name += '・' + (c.iconName || c.name);
        if (b.name !== name) { b.name = name; dirty = true; }
      });
    }
    WWYF.onRoster(function (data) {
      characters = new Map(data.characters.map(function (c) { return [c.id, c]; }));
      names();
    });

    function snapshot() {
      var local = engine.now(), at = clock.time(performance.now()) || Date.now();
      function until(n) { return n > local ? Math.round(at + n - local) : 0; }
      var rows = players.map(function (p) {
        var b = engine.bubbles[p.id];
        return { id: p.id, characterId: b.cid, name: b.name || '', score: b.score, best: b.best,
          combo: b.combo, active: b.active, perfect: b.perfect, resting: !!b.resting,
          status: b.status || '', color: b.color || '',
          survival: Math.floor(b.survival || 0), item: b.item || '', itemUntil: until(b.itemUntil),
          popUntil: b.popped ? until(b.popUntil) : 0, safeUntil: until(b.safeUntil) };
      }).sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });
      rows.forEach(function (r, i) {
        r.rank = i && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1;
        r.worst = Math.max(ranks.get(r.id) || 0, r.rank);
        ranks.set(r.id, r.worst);
      });
      return { gameId: battle.gameId, epoch: battle.epoch, leader: leader,
        version: battle.version, serial: battle.serial, settings: battle.settings, at: at, mode: 'play', rows: rows };
    }
    function restore(state, discardPending) {
      engine.resetScores(discardPending);
      ranks.clear();
      state.rows.forEach(function (r) {
        var b = engine.bubbles[r.id];
        if (!b) return;
        b.score = r.score; b.combo = b.pops = r.combo; b.best = r.best;
        b.scale = Math.min(1.6, 1 + 0.12 * r.combo);
        b.perfect = r.perfect; b.active = r.active; b.survival = r.survival;
        b.resting = !!r.resting;
        if (b.resting) b.vx = b.vy = 0;
        else b.lastMove = engine.now();
        ranks.set(r.id, r.worst);
      });
    }
    // A slow roster read may resolve after an acknowledgement or host reset.
    function accepts(state) {
      return !battle || !!state && (state.epoch > battle.epoch ||
        (state.epoch === battle.epoch && state.gameId === battle.gameId && state.version >= battle.version));
    }
    function bindEngine(next) {
      if (paused) engine.pause(false);
      paused = false;
      engine = next;
      dirty = true;
    }
    function apply(state) {
      if (!state || (battle && (state.epoch < battle.epoch ||
          (state.epoch === battle.epoch && state.version < battle.version)))) return;
      var first = !battle || battle.epoch !== state.epoch;
      if (!first && state.version === battle.version) {
        if (state.at < battle.at || (state.sealing && !battle.sealing)) return;
        if (state.show && battle.show && state.show.step < battle.show.step) return;
      }
      if (first || state.serial !== battle.serial) restore(state, !first);
      if (primary && state.leader && state.leader !== leader) primary = false;
      if (first || state.version !== battle.version) {
        engine.configure(state.settings);
        hud.settings(state.settings);
        dirty = true;
        nextSync = 0;
      }
      if (state.mode !== 'play' && !paused) {
        engine.pause(true);
        paused = true;
      } else if (state.mode === 'play' && paused) {
        if (!primary) restore(state);
        engine.pause(false);
        paused = false;
      }
      // Relay a server-confirmed pause, reveal or resume as soon as the TV
      // draws it. A phone's normal /me poll can be several seconds apart.
      var changed = first || battle.version !== state.version || battle.sealing !== state.sealing ||
        (battle.show && state.show && battle.show.step !== state.show.step);
      battle = state;
      hud.scene(state.sealing ? { mode: 'paused', show: null } : state);
      if (changed && primary && state.leader === leader && link.ready && link.feedback) {
        Promise.resolve(link.feedback(Object.assign({ control: true }, state))).catch(function () {});
      }
    }
    function sync(snap, t) {
      var token = GameGroup.adminToken();
      if (!token) { primary = false; nextSync = t + 1600; return; }
      if (busy || t < nextSync) return;
      var ticket = epoch, version = battle.version, wasPrimary = primary;
      var payload = { gameId: battle.gameId, version: version, epoch: battle.epoch, device: device, seq: ++seq };
      if (primary && !paused) {
        payload.rows = snap.rows;
        payload.sampleAt = snap.at;
      }
      if (primary && battle.sealing) {
        payload.rows = snapshot().rows;
        payload.seal = true;
      }
      busy = true;
      nextSync = t + (payload.seal ? 400 : primary ? (paused || !players.length ? 2300 : 950) : 1800);
      WWYF.request('POST', '/admin/battle-sync', payload, { 'X-Admin-Token': token }).then(function (result) {
        if (ticket !== epoch || battle.version !== version || result.battle.epoch !== battle.epoch) return;
        primary = result.primary;
        if (primary) {
          leader = result.battle.leader;
          lease = performance.now() + 5700;
          if (!wasPrimary) {
            // Keep legitimate taps between the initial roster and a fresh
            // claim. A takeover must always start from the shared checkpoint.
            if (result.battle.rows.length || battle.ready) restore(result.battle);
            nextSync = 0;
            dirty = true;
          }
        }
        apply(result.battle);
      }).catch(function (e) {
        if (ticket === epoch && e.status === 401) primary = false;
      }).finally(function () { if (ticket === epoch) busy = false; });
    }
    // Position packets are ephemeral. Never put them through the scoring
    // checkpoint, or build a queue of stale frames on a slow connection.
    // The engine's tick starts at zero after instructions, a restored tab
    // or a mode restart. Receivers order packets for the whole TV device.
    var sceneSeq = 0, nextScene = 0, nextCloud = 0, pendingScenes = new Set();
    function stream(local) {
      if (!primary || paused || !battle || battle.sealing || !leader ||
          !engine.scene || !players.length || !link.ready) return;
      var t = performance.now();
      if (t < nextScene || t >= lease) return;
      var show = battle.settings.phoneView !== false;
      nextScene = t + (show ? 64 : 185);
      var packet = Object.assign(engine.scene(show), { adventure: 1, q: ++sceneSeq,
        gameId: battle.gameId, epoch: battle.epoch, leader: leader,
        version: battle.version, serial: battle.serial });
      var n = local && local.broadcast ? local.broadcast(packet) : 0;
      // Keep a low-frequency backup when every player is already on LAN.
      if (n >= players.length && t < nextCloud) return;
      if (!link.feedback || pendingScenes.size >= 4) return;
      nextCloud = t + 480;
      var pending = Promise.resolve(link.feedback(packet)).catch(function () {});
      pendingScenes.add(pending);
      pending.then(function () { pendingScenes.delete(pending); });
    }
    function tick() {
      if (!battle || document.hidden) return;
      if (battle.settings.server) {
        // The server owns scoring and the lease. The TV is a viewer even
        // when signed in, and must never upload its own replica as a score.
        if (!paused) hud.top(battle.rows);
        hud.audible(true);
        return;
      }
      var t = performance.now();
      if (primary && t >= lease) primary = false;
      var live = !paused && (primary || !battle.ready);
      if (!dirty && t < nextSync && t - lastDraw < 600) return;
      var snap = live ? snapshot() : null;
      sync(snap, t);
      if (!paused) hud.top(live ? snap.rows : battle.rows);
      hud.audible(primary || !battle.ready);
      lastDraw = t;
      if (dirty && primary && snap && link.ready && link.feedback && t - updated >= 90) {
        updated = t;
        Promise.resolve(link.feedback(snap)).catch(function () {});
      }
      dirty = false;
    }
    function stop() {
      epoch++;
      pendingScenes.clear(); nextScene = nextCloud = 0;
      clearInterval(interval); interval = 0;
      if (paused) engine.pause(false);
      paused = primary = busy = false;
      nextSync = lease = updated = lastDraw = 0;
      battle = null; players = []; leader = ''; ranks.clear();
      hud.stop();
    }
    function update(s) {
      if (!s.battle) return;
      players = s.players || [];
      names();
      apply(s.battle);
      if (!interval && battle && !battle.settings.server) interval = setInterval(tick, 105);
      tick();
    }
    function remote(state) {
      if (!battle || !battle.settings.server || !accepts(state)) return;
      apply(state);
      tick();
    }
    function event(b, kind) {
      if (!battle || paused) return;
      if (kind !== 'bounce') dirty = true;
      hud.sound(kind);
    }
    return { sound: function (kind) { if (battle && !paused) hud.sound(kind); },
      update: update, remote: remote, stop: stop, event: event, bindEngine: bindEngine, accepts: accepts, stream: stream,
      get primaryDevice() { return primary && performance.now() < lease ? device : ''; },
      get paused() { return paused; } };
  };
})();
