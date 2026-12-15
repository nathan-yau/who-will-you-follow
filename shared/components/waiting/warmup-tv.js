/* Shared TV host for the warm-up. Game pages own their screen / roster poll.
   Only this module delivers inputs to the local engine, across all transports. */
(function () {
  'use strict';
  var WINDOW = 15000, MAX_AGE = 1000;
  function percentile(sorted, p) {
    return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
  }
  window.GNWarmupTV = function (o) {
    var game = null, epoch = 0, players = new Map(), pending = new Map();
    var clock = WWYF_RT.clock(), lastFrame = 0, lastTime = 0;
    var heartbeat, inputTimer, fetching = false, lastHttp = -Infinity;
    var applied = [], room = null, announced = false, reporting = false, reportAgain = false;
    var receiver = '', hasLeader = false, remote = false, source = null, serverState = 'off';
    var hybrid = false, previewLink = false, preview = null;
    var options = Object.assign({}, o, { onAction: onAction, onFrame: onFrame,
      onEvent: function (b, kind) { if (battle) battle.event(b, kind); },
      onSound: function (kind) { if (battle && battle.sound) battle.sound(kind); }
    });
    var classic = BubbleEngine(options), engine = classic, mode = 'classic', serial = 0;
    var local = window.GNLocalRTC && window.GNLocalRTC({
      tv: true, allowed: function (id) { return players.has(id); },
      onMessage: function (id, data) { receive(id, data, 0, 'rtc'); },
      onState: function () {
        // Announce signaling readiness immediately. Peer counts can wait for
        // the normal heartbeat instead of sending 20 reports at once.
        if (game && local && local.ready !== announced) report();
      }
    });
    function syncLocal() {
      if (!local || (remote && !hybrid)) return;
      var host = window.GameGroup && GameGroup.adminToken();
      // A TV-hosted game has one elected receiver. Hybrid viewers have
      // no simulation lease; only signed-in viewers can signal a LAN peer.
      var receiverOK = hybrid ? previewLink : !battle || battle.primaryDevice;
      local.sync(game, room && !document.hidden && link.ready && host && receiverOK ? room : null);
    }
    function checkReceiver() {
      if (!battle || !game) return;
      var device = battle.primaryDevice || '';
      if (receiver === device) return;
      receiver = device;
      syncLocal();
      if (device) report();
    }
    var bubbles = engine.bubbles, now = function () { return performance.now(); };
    var link = WWYF_RT.link({ tv: true, onMessage: receive, onState: function (state) {
      if (!game || (remote && !hybrid)) return;
      syncLocal();
      if (state !== 'connecting') report();
      if (!remote && !link.ready) schedule(0);
    } });

    var battle = window.GNBattleHost && window.GNBattleHost(o, engine, link, clock);
    // The authoritative simulation never runs on a server-hosted display.
    // A preview can only animate between frames from this particular lease.
    function stopPreview() {
      if (preview) preview.stop();
      preview = null;
    }
    function setSource(next) {
      if (source && (next.epoch !== source.epoch || next.serial !== source.serial ||
          next.leader !== source.leader || next.version !== source.version ||
          next.mode !== 'play' || next.sealing)) stopPreview();
      source = next;
    }
    function previewAvailable(id) {
      return preview && players.has(id) && !document.hidden && server && server.isReady() &&
        source && source.mode === 'play' && !source.sealing;
    }
    function drawn(sample) {
      if (sample) sample.frame = Math.max(0, Math.round(now() - sample.at));
    }
    var server = window.GNServerLink && window.GNServerLink({
      tv: true,
      onState: function (state) {
        serverState = state;
        if (state !== 'ready') stopPreview();
      },
      onBattle: function (state) {
        if (!source || !state || state.adventure === 1 || state.gameId !== game ||
            source.epoch !== state.epoch || source.serial !== state.serial ||
            !state.settings || !state.settings.server || state.settings.mode !== mode ||
            !Array.isArray(state.rows) || !Number.isSafeInteger(state.version) ||
            state.version < source.version || (state.version > source.version && !state.control) ||
            (state.version === source.version && (state.mode !== source.mode || state.at < source.at))) return;
        setSource(state);
        if (battle) battle.remote(state);
      },
      onPreview: function (id, event) {
        if (previewAvailable(id)) preview.input(id, event, 'server');
      },
      onFrame: function (frame) {
        if (!source || source.mode !== 'play' || source.sealing || frame.mode !== mode ||
            document.hidden || !players.size || !server.isReady()) return;
        if (!preview && hybrid && window.GNHybridTV)
          preview = window.GNHybridTV({ engine: engine, mode: mode, settings: source.settings, onFrame: drawn });
        if (preview) preview.frame(frame);
        else engine.remoteFrame(frame);
      }
    });
    function syncServer() {
      if (!server) return;
      if (!source || !players.size || document.hidden) { stopPreview(); server.close(); }
      else server.sync(game, source);
    }
    function recordSkip(p, reason) {
      p.skips.push({ at: now(), reason: reason });
      if (p.skips.length > 128) p.skips.shift();
    }
    function onAction(b, kind, result, delay, sample) {
      if (o.onAction) o.onAction(b, kind, result, delay);
      var p = players.get(b.id);
      if (result === 'applied') {
        if (sample) applied.push(sample);
      } else if (p && result !== 'cleared') recordSkip(p, result);
    }
    function onFrame() {
      // Claim/renewal completes independently of the slower roster poll.
      checkReceiver();
      if (engine.scene && battle && battle.stream) battle.stream(local);
      if (!applied.length) return;
      var end = now();
      applied.forEach(function (sample) { sample.frame = Math.max(0, Math.round(end - sample.at)); });
      applied.length = 0;
    }
    function summarize(samples) {
      var waits = [], frames = [], totals = [];
      samples.forEach(function (s) {
        if (s.latency !== null) waits.push(s.latency);
        if (s.frame === undefined) return;
        frames.push(s.frame);
        if (s.latency !== null) totals.push(s.latency + s.frame);
      });
      [waits, frames, totals].forEach(function (a) { a.sort(function (x, y) { return x - y; }); });
      return { n: samples.length, timed: waits.length, p50: percentile(waits, 0.5), p95: percentile(waits, 0.95),
        frameN: frames.length, frame50: percentile(frames, 0.5), frame95: percentile(frames, 0.95),
        totalN: totals.length, total50: percentile(totals, 0.5), total95: percentile(totals, 0.95) };
    }
    function metrics() {
      var t = now(), since = t - WINDOW;
      var fps = t - lastTime >= 500 ? Math.round((engine.stats.frames - lastFrame) * 1000 / (t - lastTime)) : null;
      var rows = [], paths = { rtc: [], rt: [], http: [] };
      var skips = { cooldown: 0, popped: 0, stale: 0, overflow: 0, other: 0 };
      players.forEach(function (p, id) {
        p.samples = p.samples.filter(function (s) { return s.at >= since; });
        p.skips = p.skips.filter(function (s) { return s.at >= since; });
        p.skips.forEach(function (s) { skips[Object.hasOwn(skips, s.reason) ? s.reason : 'other']++; });
        var via = 'idle', waits = [], queue = 0, n = p.samples.length;
        p.samples.forEach(function (s) {
          if (via === 'idle') via = s.via;
          else if (via !== s.via) via = 'both';
          paths[s.via].push(s);
          if (s.latency !== null) waits.push(s.latency);
          queue += s.queue;
        });
        waits.sort(function (a, b) { return a - b; });
        rows.push({ id: id, via: via,
          n: n, queue: n ? Math.round(queue / n) : null, skipped: p.skips.length,
          p50: percentile(waits, 0.5), p95: percentile(waits, 0.95) });
      });
      Object.keys(paths).forEach(function (k) { paths[k] = summarize(paths[k]); });
      return { fps: fps, players: rows, paths: paths, skips: skips, localPeers: local ? local.count : 0 };
    }
    function report() {
      if (!game || (remote && !hybrid) || document.hidden) return;
      var device = battle && battle.primaryDevice;
      var token = (hybrid || device || (!battle && room)) && window.GameGroup && GameGroup.adminToken();
      if (hybrid ? !token || !source : hasLeader && !device) return;
      if (reporting) { reportAgain = true; return; }
      var ticket = epoch;
      reporting = true;
      announced = !!(local && local.ready);
      var body = { gameId: game, local: announced ? room : null, state: link.ready ? 'ably' : 'poll',
        reason: link.reason || (link.state === 'off' ? 'off' : ''), metrics: metrics() };
      if (body.metrics.fps !== null) { lastTime = now(); lastFrame = engine.stats.frames; }
      if (hybrid) {
        body.epoch = source.epoch; body.serial = source.serial; body.leader = source.leader;
      } else if (device) body.device = device;
      var headers = token ? { 'X-Admin-Token': token } : {};
      WWYF.request('POST', '/rt-status', body, headers).catch(function () {}).finally(function () {
        if (ticket !== epoch) return;
        reporting = false;
        if (reportAgain) { reportAgain = false; report(); }
      });
    }

    // High water marks are per player AND page session. The phone includes a
    // short ordered tail; an older message arriving later cannot undo a dodge.
    var adventureKeys = ['move', 'a', 'upA', 'b', 'upB', 'c', 'item', 'chat', 'find'];
    function deliver(id, events, route, serverTime, baseline, receivedAt) {
      var p = players.get(id), b = bubbles[id];
      if (!p || !b || !Array.isArray(events)) return;
      var t = receivedAt === undefined ? now() : receivedAt, stamp = clock.time(t);
      events.slice(-10).forEach(function (e) {
        if (!e || typeof e.s !== 'string' || !/^[a-z0-9]{1,16}$/i.test(e.s) ||
            !Number.isSafeInteger(e.q) || e.q < 1) return;
        if (mode === 'classic') {
          if ((e.m && e.m !== mode) || !['push', 'dodge', 'find'].includes(e.k)) return;
        } else if (e.m !== mode || e.v !== serial ||
          !(mode === 'adventure' ? adventureKeys : ['move', 'a', 'b', 'find']).includes(e.k) ||
          (e.k === 'chat' && (e.x < 1 || e.x > 12 || e.y !== 0)) ||
          !Number.isInteger(e.x) || !Number.isInteger(e.y) || Math.abs(e.x) > 100 || Math.abs(e.y) > 100) return;
        if (remote && (!previewAvailable(id) || e.hint !== e.s + e.q.toString(36) ||
            !Number.isSafeInteger(e.ts) || e.ts < 0 || (stamp && e.ts && Math.abs(stamp - e.ts) > 400) ||
            (e.h != null && (!Number.isInteger(e.h) || e.h < 0 || e.h > 580)))) return;
        if (e.q <= (p.sequences.get(e.s) || 0)) return;
        if (p.sequences.size >= 12 && !p.sequences.has(e.s)) p.sequences.delete(p.sequences.keys().next().value);
        p.sequences.set(e.s, e.q);
        if (baseline || (battle && battle.paused)) return;
        if (route === 'http' && serverTime - e.at > MAX_AGE) { recordSkip(p, 'stale'); return; }
        var latency = stamp && Number.isFinite(e.ts) && e.ts > 0 ? stamp - e.ts : null;
        if (!Number.isFinite(latency) || latency < 0 || latency > 10000) latency = null;
        var queue = Math.max(0, Math.min(MAX_AGE, Number(e.w) || 0));
        var sample = { at: t, via: route, queue: queue, latency: latency };
        if (remote && !preview.input(id, e, route, sample)) return;
        p.samples.push(sample);
        if (p.samples.length > 128) p.samples.shift();
        if (remote) return;
        if (route === 'http') { lastHttp = t; p.rtAt = -Infinity; }
        engine.queueAction(b, e.k, t, sample, e);
      });
    }
    function receive(id, data, publishedAt, route) {
      if (!game || document.hidden || !data || typeof data !== 'object') return;
      if (data.v === 2 && data.g !== game) return;
      if (remote) {
        if (!previewLink || !previewAvailable(id) || data.preview !== true || data.v !== 2 ||
            data.epoch !== source.epoch || data.version !== source.version || data.serial !== source.serial ||
            data.leader !== source.leader || !Array.isArray(data.events) || data.events.length !== 1 ||
            (publishedAt && clock.time(now()) - publishedAt > 400)) return;
        deliver(id, data.events, route || 'rt');
        return;
      }
      if (data.preview) return;
      // Ignore provider replay after a long disconnect. Only compare server
      // timestamps, never the uncalibrated clock on a phone or TV.
      if (publishedAt && clock.time(now()) - publishedAt > MAX_AGE) return;
      var p = players.get(id), b = bubbles[id];
      if (!p || !b) {
        // A just-joined phone may beat its roster entry. Never create a bubble
        // from a transport message. Wait for membership from the game server.
        if (pending.size < 64 && data.v === 2 && Array.isArray(data.events)) {
          pending.set(id, { via: route || 'rt', events: data.events.slice(-4), t: now() });
        }
        return;
      }
      p.rtAt = now();
      engine.stats.rtMsgs = (engine.stats.rtMsgs || 0) + 1;
      if (data.v === 2) { deliver(id, data.events, route || 'rt'); return; }
      if (mode !== 'classic') return;
      // Old phone pages send cumulative counters over the original channel.
      if (typeof data.s !== 'string') return;
      if (p.legacySid !== data.s) { p.legacySid = data.s; p.legacyP = p.legacyD = 0; }
      var push = data.p | 0, dodge = data.d | 0;
      if (!b.popped && !(battle && battle.paused)) engine.queueInput(b, push - p.legacyP, dodge > p.legacyD, now());
      p.legacyP = Math.max(p.legacyP, push); p.legacyD = Math.max(p.legacyD, dodge);
    }
    function inputs(s, baseline) {
      if (!game || game !== s.gameId || document.hidden) return;
      (s.players || []).forEach(function (row) {
        var p = players.get(row.id);
        if (!p) return;
        deliver(row.id, row.events, 'http', s.t, baseline);
        // The full roster and lightweight poll can finish in either order.
        if (p.lastPoll > s.t) return;
        var push = row.push || 0, dodge = row.dodge || 0, b = bubbles[row.id];
        if (mode === 'classic' && !baseline && !(battle && battle.paused) && !b.popped && p.push != null && push >= p.push && dodge >= p.dodge) {
          engine.queueInput(b, push - p.push, dodge > p.dodge, now());
        }
        p.push = push; p.dodge = dodge; p.lastPoll = s.t;
      });
    }

    // Keep high-frequency fallback reads off the full game/roster endpoint.
    // Only one sparse poll in flight, and slow it down when all phones use RT.
    function interval() {
      var t = now(), mixed = !link.ready || t - lastHttp < 5000;
      players.forEach(function (p) { if (t - p.rtAt > 16000) mixed = true; });
      return mixed ? 125 : 400;
    }
    function schedule(ms) {
      clearTimeout(inputTimer); inputTimer = 0;
      if (!game || remote || !players.size || document.hidden || fetching) return;
      inputTimer = setTimeout(pollInputs, ms);
    }
    function pollInputs() {
      inputTimer = 0;
      if (!game || remote || document.hidden || fetching) return;
      var ticket = epoch, start = now(), failed = false;
      fetching = true;
      WWYF.request('GET', '/mini/inputs').then(function (s) {
        if (ticket !== epoch || s.gameId !== game) return;
        clock.sample(s.t, start, s.warmupMs);
        inputs(s, false);
      }).catch(function () { failed = true; }).finally(function () {
        if (ticket !== epoch) return;
        fetching = false;
        schedule(failed ? 1000 : Math.max(20, interval() - (now() - start)));
      });
    }
    function remove(id) {
      engine.clearInputs(bubbles[id]);
      engine.removeBubble(bubbles[id]);
      delete bubbles[id]; delete engine.slotOf[id];
      players.delete(id);
    }
    // The controller and both transports outlive a mode. Only replace the
    // field, sprites and simulation. Never replay the old input tail.
    function useMode(next, state) {
      var running = engine.running;
      players.forEach(function (_, id) { remove(id); });
      pending.clear();
      engine.order = [];
      engine.stopLoop();
      mode = next;
      engine = next === 'classic' ? classic : GNPartyTV(options, next, state);
      bubbles = engine.bubbles;
      if (battle) battle.bindEngine(engine);
      if (running) engine.startLoop();
      lastFrame = engine.stats.frames;
      lastTime = now();
      applied.length = 0;
    }
    function stop() {
      if (battle) battle.stop();
      game = null; epoch++;
      stopPreview();
      remote = hybrid = previewLink = false; source = null;
      if (server) server.close();
      clearInterval(heartbeat); clearTimeout(inputTimer);
      inputTimer = 0; fetching = false; lastHttp = -Infinity;
      room = null; announced = reporting = reportAgain = false; applied.length = 0;
      receiver = ''; hasLeader = false;
      if (local) local.close();
      link.close(); pending.clear();
      players.forEach(function (_, id) { remove(id); });
      engine.order = [];
      engine.stopLoop();
      if (mode !== 'classic') useMode('classic');
    }
    function update(s, requestStart) {
      if (!s.gameId || s.phase !== 'lobby' || s.screen === 'howto') {
        if (game || engine.running) stop();
        return;
      }
      clock.sample(s.t, requestStart, s.warmupMs);
      if (game === s.gameId && battle && !battle.accepts(s.battle)) return;
      var fromServer = !!(s.battle && s.battle.settings.server);
      var mixed = fromServer && !!s.battle.settings.hybrid;
      var initial = game !== s.gameId || fromServer !== remote || hybrid !== mixed ||
        (mixed && source && (source.epoch !== s.battle.epoch || source.serial !== s.battle.serial));
      if (initial) {
        if (game) stop();
        game = s.gameId;
        remote = fromServer;
        hybrid = mixed;
        if (remote) engine.stopLoop();
        else if (!engine.running) { engine.resetClock(); engine.startLoop(); }
        lastTime = now(); lastFrame = engine.stats.frames;
        if (!remote || hybrid) heartbeat = setInterval(report, 5000);
      }
      hasLeader = !!(s.battle && s.battle.leader);
      var selected = s.battle && s.battle.settings.mode || 'classic';
      var changed = selected !== mode || (selected !== 'classic' && serial !== s.battle.serial);
      if (changed) useMode(selected, s.battle);
      serial = s.battle && s.battle.serial || 0;
      var list = s.players || [], seen = new Set(list.map(function (p) { return p.id; }));
      players.forEach(function (_, id) { if (!seen.has(id)) remove(id); });
      engine.order = Array.from(seen);
      engine.assignSlots(list);
      engine.baseR = Math.max(34, Math.min(engine.R0,
        Math.sqrt(0.30 * engine.W * (engine.H - 130) / (Math.max(1, list.length) * Math.PI))));
      list.forEach(function (row) {
        var b = bubbles[row.id];
        if (!players.has(row.id)) {
          b = bubbles[row.id] = engine.makeBubble(row);
          // A roster entry can arrive before the matching frame. The first
          // authoritative draw replaces these transforms with real positions.
          if (remote && mode === 'classic') b.el.style.transform = b.sh.style.transform = b.tag.style.transform = 'scale(0)';
          players.set(row.id, { sequences: new Map(), samples: [], skips: [], rtAt: -Infinity });
          var early = pending.get(row.id);
          if (early && now() - early.t <= MAX_AGE) deliver(row.id, early.events, early.via, null, false, early.t);
        }
        if (b.cid !== row.characterId) engine.setChar(b, row.characterId);
      });
      pending.clear();
      if (battle) battle.update(s);
      if (remote) {
        // A roster poll can lag behind the latest live score checkpoint.
        if (!source || s.battle.epoch !== source.epoch || s.battle.version !== source.version ||
            s.battle.serial !== source.serial || s.battle.at >= source.at) setSource(s.battle);
        syncServer();
        if (hybrid) {
          previewLink = !!(s.rt && players.size && window.GNHybridTV);
          room = previewLink && s.local || null;
          // Hybrid has no HTTP takeover window. Drop the preview channel
          // immediately when disabled and keep the socket running.
          if (previewLink) link.sync(game, true);
          else link.close();
          syncLocal();
          if (initial && !previewLink) report();
        }
        return;
      }
      inputs(s, initial || changed);
      room = s.rt && s.local || null;
      link.sync(game, !!s.rt);
      checkReceiver();
      syncLocal();
      if (initial && !s.rt) report();
      if (!inputTimer) schedule(interval());
    }
    document.addEventListener('visibilitychange', function () {
      if (!game) return;
      if (remote) {
        syncServer();
        if (hybrid) syncLocal();
        return;
      }
      if (document.hidden) {
        if (local) local.close();
        schedule(0);
        players.forEach(function (_, id) { engine.clearInputs(bubbles[id]); });
      } else {
        syncLocal();
        lastTime = now(); lastFrame = engine.stats.frames;
        engine.resetClock(); schedule(0);
      }
    });
    window.addEventListener('pagehide', stop);
    return { update: update, stop: stop, get engine() { return engine; }, metrics: metrics,
      get transport() {
        if (!remote) return link.state;
        return server && server.isReady() ? 'server' : server ? serverState : 'down';
      } };
  };
})();
