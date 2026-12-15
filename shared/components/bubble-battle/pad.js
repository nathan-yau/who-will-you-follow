/* Shared input, local charge timers and transport. The active simulation
   supplies scores, movement outcomes and prizes. phone.js renders the HUD. */
(function () {
  'use strict';

  window.GNPad = function (o) {
    var clock = WWYF_RT.clock(), session = null, charges = [0, 0], dodgeAt = 0, findAt = 0;
    var timer = 0, nextHello = 0, acks = [];
    var x = 0, y = 0, lastX = 0, lastY = 0, movedAt = -Infinity, moveTimer = 0;
    var pointer = null, keys = new Set(), nextAction = { a: 0, b: 0 };
    var held = { a: null, b: null };
    function scene(packet) {
      if (session && session.mode === 'adventure' && o.onScene) o.onScene(packet);
    }
    var server = window.GNServerLink && window.GNServerLink({
      tv: false,
      onBattle: function (b) {
        if (!session || !session.remote || !b) return;
        if (b.adventure === 1) { scene(b); return; }
        // Only this authenticated connection may introduce a new server
        // leader. A slow roster poll may still have the previous checkpoint.
        acceptBattle(b, true, true);
      },
      onState: function (state) {
        if (!session || !session.remote) return;
        session.serverState = state;
        session.realtime = state === 'ready';
        if (o.onConnection) o.onConnection(state);
        refresh();
      }
    });
    var local = window.GNLocalRTC && window.GNLocalRTC({ tv: false, onScene: function (data) {
      if (session && !session.remote) scene(data);
    } });
    var link = WWYF_RT.link({ tv: false, onBattle: function (battle) {
      if (!session || session.remote) return;
      if (battle && battle.adventure === 1) { scene(battle); return; }
      acceptBattle(battle, true);
    }, onState: function (state) {
      acks = []; // ACKs from a previous connection must not tune a new one.
      if (session && session.remote) {
        if (session.hybrid && local) local.sync(session.game, state === 'ably' && session.room);
        return;
      }
      if (local && state !== 'ably') local.close();
      if (state === 'ably') {
        hello();
        if (local && session) local.sync(session.game, session.room);
      }
      else if (session && session.recent.some(function (item) { return item.timer; })) fallback(session);
      if (o.onConnection) o.onConnection(state);
    } });

    // Measure publish ACKs on the phone's monotonic clock. This only estimates
    // the wait before HTTP recovery, not when the TV rendered an action.
    function publish(data, success, failure) {
      var samples = acks, start = performance.now();
      link.publish(data).then(function () {
        if (samples !== acks) return;
        var end = performance.now();
        if (!document.hidden && end - start < 30000) {
          samples.push({ at: end, ms: end - start });
          if (samples.length > 12) samples.shift();
        }
        if (success) success();
      }, function () {
        if (samples === acks && failure) failure();
      });
    }
    function recoveryDelay(time) {
      var recent = acks.filter(function (a) { return time - a.at < 30000; })
        .map(function (a) { return a.ms; }).sort(function (a, b) { return a - b; });
      if (!recent.length) return 250;
      var p90 = recent[Math.ceil(recent.length * 0.9) - 1];
      return Math.max(120, Math.min(400, Math.ceil(p90 * 1.5 + 30)));
    }

    // Keep idle connected players distinguishable from phones waiting for HTTP.
    function hello() {
      if (!session || session.remote || !link.ready) return;
      nextHello = performance.now() + 8000;
      publish({ v: 2, g: session.game, hello: true });
    }
    function clearTail() {
      if (!session) return;
      clearTimeout(session.repair);
      session.repair = 0;
      session.repairedAt = -Infinity;
      cancelThrough(session, session.q);
      session.recent = [];
    }
    function stop() {
      clearTail();
      release(false);
      nextAction = { a: 0, b: 0 };
      session = null; if (local) local.close(); link.close();
      if (server) server.close();
      charges = [0, 0]; dodgeAt = findAt = 0;
      o.dash.disabled = o.dodge.disabled = true;
      if (o.actionA) o.actionA.disabled = o.actionB.disabled = true;
      [o.actionC, o.item, o.chat].forEach(function (el) { if (el) el.disabled = true; });
      if (o.stick) o.stick.disabled = true;
      if (o.find) o.find.disabled = true;
      clearTimeout(timer);
      o.dodge.classList.remove('is-cooling');
      if (o.reset) o.reset();
    }
    function acceptBattle(b, live, fromServer) {
      if (!session || !b || b.gameId !== session.game || !Array.isArray(b.rows) ||
          !Number.isFinite(b.version) || !Number.isFinite(b.at) ||
          ['play', 'paused', 'show'].indexOf(b.mode) < 0) return;
      var old = session.battle;
      var sameEpoch = old && b.epoch === old.epoch;
      var sameTV = sameEpoch && b.leader === old.leader;
      var mode = (b.settings && b.settings.mode) || 'classic';
      var serial = Number.isSafeInteger(b.serial) ? b.serial : 0;
      var remote = !!(b.settings && b.settings.server);
      var hybrid = remote && !!b.settings.hybrid;
      var changed = mode !== session.mode || serial !== session.serial || remote !== session.remote || hybrid !== session.hybrid;
      // The poll elects the TV. Only that publisher can relay a confirmed
      // command. Ordinary score updates never change the mode or version.
      if (fromServer) {
        if (!remote || !sameEpoch || changed || !b.leader || (!sameTV && !b.control)) return;
      } else if (live && (!sameTV || !b.leader || remote)) return;
      if (live && b.control === true) {
        if (b.version === old.version && b.mode !== old.mode) return;
      } else if (live && (b.version !== old.version || b.mode !== 'play' ||
          old.mode !== 'play' || old.sealing || b.sealing)) return;
      if (old && b.epoch < old.epoch) return;
      if (sameEpoch && b.version < old.version) return;
      if (sameEpoch && b.version === old.version) {
        if (changed) return;
        if (remote && !live && old.leader && (!b.leader || b.at <= old.at && !sameTV)) return;
        // Score samples use the TV clock. A new server-elected display may
        // start from a slightly older checkpoint than our last live score.
        if ((sameTV && b.at < old.at) || (old.show && b.show && b.show.step < old.show.step)) return;
        if (b.sealing && !old.sealing) return;
        // Take the new lease immediately but do not roll back the scoreboard.
        if (!sameTV && b.at < old.at) b = Object.assign({}, b, { rows: old.rows, at: old.at });
      }
      if (old && !sameTV && local) local.close();
      if (changed || (old && (!sameTV || old.version !== b.version || b.mode !== 'play'))) clearTail();
      if (changed || (old && !sameEpoch)) {
        release(false);
        // Every hybrid field gets an isolated preview channel. Never race an
        // input into an old TV feed while the new grants are being acquired.
        if (session.hybrid || hybrid) {
          session.room = null;
          link.close();
          if (local) local.close();
        }
        nextAction = { a: 0, b: 0 };
        charges = [0, 0]; dodgeAt = findAt = 0;
        session.pausedAt = session.row = null;
        if (o.reset) o.reset();
      }
      session.mode = mode;
      session.serial = serial;
      session.hybrid = hybrid;
      if (session.remote !== remote) {
        session.remote = remote;
        session.serverState = remote ? (server ? 'connecting' : 'down') : '';
        session.room = null;
        if (remote) {
          link.close();
          if (local) local.close();
        } else if (server) server.close();
      }
      // Keep the phone's charge display on the same paused clock as the TV.
      if (b.mode !== 'play' && session.pausedAt == null) session.pausedAt = performance.now();
      if (b.mode === 'play' && session.pausedAt != null) {
        var delay = performance.now() - session.pausedAt;
        charges = charges.map(function (n) { return n + delay; });
        dodgeAt += delay; findAt += delay;
        session.pausedAt = null;
      }
      session.battle = b;
      if (live) refresh();
    }
    function canPlay(now) {
      return (!session.remote || (server && server.isReady())) &&
        (!session.battle || (!session.battle.sealing && session.battle.mode === 'play')) &&
        !(o.menu && o.menu.open) &&
        !(o.chatMenu && o.chatMenu.open) &&
        !(o.needsTurn && o.needsTurn(session.mode)) &&
        !(session.row && session.row.popUntil > now);
    }
    // Run only while a local cooldown or a server-timed effect is changing.
    // All deadlines are absolute, including after a backgrounded browser wakes.
    function refresh() {
      if (!session) return;
      clearTimeout(timer);
      var t = performance.now(), now = clock.time(t) || Date.now(), next = Infinity;
      if (session.pausedAt != null) t = session.pausedAt;
      var b = session.battle, p = session.player;
      var previous = session.row;
      var row = session.row = b && p && b.rows.find(function (r) { return r.id === p.id; });
      // The engine clears movement charges on respawn. A slow poll can
      // miss the pop entirely and first observe the new protection period.
      if (row && (row.popUntil > now || (previous && !previous.popUntil && !previous.safeUntil && row.safeUntil > now))) {
        clearTail();
        charges = [0, 0]; dodgeAt = 0;
      }
      var blocked = !canPlay(now), party = session.mode !== 'classic';
      if (blocked) { clearTail(); release(false); }
      o.dash.disabled = o.dodge.disabled = blocked || party;
      if (o.actionA) o.actionA.disabled = o.actionB.disabled = blocked || !party;
      [o.actionC, o.item, o.chat].forEach(function (el) {
        if (el) el.disabled = blocked || session.mode !== 'adventure';
      });
      if (o.stick) o.stick.disabled = blocked || !party;
      if (o.find) o.find.disabled = blocked || findAt > t;
      if (dodgeAt > t) o.dodge.classList.add('is-cooling');
      else o.dodge.classList.remove('is-cooling');
      if (o.render) o.render({
        player: p, joined: session.joined, battle: b, row: row, now: now, realtime: session.realtime,
        serverState: session.serverState,
        charges: [charges[0] <= t, charges[1] <= t], findMs: Math.max(0, findAt - t)
      });
      if (session.pausedAt != null) return;
      [charges[0], charges[1], dodgeAt].forEach(function (end) {
        if (end > t) next = Math.min(next, end - t);
      });
      if (findAt > t) next = Math.min(next, ((findAt - t) % 1000) || 1000);
      if (row && b.mode === 'play') {
        [row.popUntil, row.safeUntil, row.itemUntil].forEach(function (end) {
          if (end > now) next = Math.min(next, end - now, 100);
        });
      }
      if (Number.isFinite(next)) timer = setTimeout(refresh, Math.ceil(next));
    }
    function update(state, requestStart) {
      clock.sample(state.t, requestStart, state.warmupMs);
      if (!state.gameId || state.phase !== 'lobby' || state.screen === 'howto' || state.revealed) {
        if (session) stop();
        return;
      }
      if (!session || session.game !== state.gameId) {
        stop();
        session = { game: state.gameId, id: Math.random().toString(36).slice(2, 14),
          preview: Math.random().toString(36).slice(2, 12) || '0', hybrid: false,
          q: 0, recent: [], mode: 'classic', serial: 0, remote: false, covered: 0, repairedAt: -Infinity };
      }
      if (requestStart < session.polledAt) return;
      session.polledAt = requestStart;
      session.player = state.player && state.player.id ? state.player : (WWYF.getPlayer && WWYF.getPlayer());
      session.joined = state.joined;
      session.realtime = !!(state.rt && (state.rt.active || state.rt.prime));
      acceptBattle(state.rt && state.rt.battle, false);
      if (session.remote) {
        if (server) server.sync(session.game, session.battle);
        if (session.hybrid) {
          var rt = state.rt, b = rt && rt.battle;
          if (b && b.epoch === session.battle.epoch && b.serial === session.serial) {
            session.room = rt.active && rt.local || null;
            link.sync(session.game, !!rt.active);
            if (local) local.sync(session.game, link.ready && session.room);
          }
        }
        session.realtime = !!(server && server.isReady());
        refresh();
        return;
      }
      refresh();
      session.room = state.rt && state.rt.active && state.rt.local || null;
      link.sync(session.game, !!(state.rt && state.rt.active), !!(state.rt && state.rt.prime));
      if (local) local.sync(session.game, link.ready && session.room);
      if (performance.now() >= nextHello) hello();
    }

    // A rolling tail repairs a missed / reordered message without waiting for the
    // previous ACK. Identical (session, sequence) pairs survive a transport switch.
    function packet(s, now) {
      return s.recent.filter(function (item) { return now - item.time <= 750; }).map(function (item) {
        var event = { s: s.id, q: item.seq, k: item.kind, ts: item.ts, w: Math.round(now - item.time) };
        if (s.hybrid) event.hint = s.preview + item.seq.toString(36);
        if (item.mode) {
          if (item.hold != null) event.h = item.hold;
          event.m = item.mode; event.v = item.serial;
          event.x = item.x; event.y = item.y;
        }
        return event;
      });
    }
    // A newer packet includes the recent ordered tail. One ACK or one HTTP
    // repair therefore covers all earlier pending actions in the same packet.
    function cancelThrough(s, seq) {
      s.recent.forEach(function (item) {
        if (item.seq <= seq && item.timer) { clearTimeout(item.timer); item.timer = 0; }
      });
    }
    function fallback(s) {
      cancelThrough(s, s.q);
      if (s !== session || s.remote) return;
      var now = performance.now();
      var events = packet(s, now);
      if (!events.length) return;
      var last = events[events.length - 1];
      var neutral = last.k === 'move' && !last.x && !last.y;
      if (document.hidden && !neutral && last.k !== 'upA' && last.k !== 'upB') return;
      // Fold rapid failed joystick publishes into one HTTP repair. An action
      // or release must always go through immediately, even during this wait.
      clearTimeout(s.repair);
      s.repair = 0;
      var hasButton = events.some(function (e) { return e.k !== 'move' && e.q > s.covered; });
      if (!hasButton && !neutral && now - s.repairedAt < 200) {
        s.repair = setTimeout(function () { fallback(s); }, Math.ceil(200 - (now - s.repairedAt)));
        return;
      }
      s.repairedAt = now;
      s.covered = last.q;
      var mode = s.mode, serial = s.serial;
      WWYF.request('POST', '/mini/act', {
        gameId: s.game, events: events
      }, WWYF.playerHeaders()).catch(function (e) {
        if (session !== s || s.mode !== mode || s.serial !== serial) return;
        if (e.status === 409 && e.code === 'started') stop();
        if (o.onError) o.onError(e);
      });
    }
    // Only the newest action goes to the viewer. Neither the controller's
    // session identifier nor its repair tail belongs on a preview channel.
    function preview(s, e, b) {
      if (session !== s || !s.hybrid || !link.ready || !server.isReady() ||
          s.battle.epoch !== b.epoch || s.serial !== b.serial || s.battle.version !== b.version ||
          s.battle.leader !== b.leader || s.battle.mode !== 'play' || s.battle.sealing) return;
      var copy = { v: 2, g: s.game, preview: true, epoch: b.epoch, serial: b.serial,
        version: b.version, leader: b.leader, events: [Object.assign({}, e, { s: s.preview })] };
      if (local && local.ready) local.send(copy);
      // Ably also reaches viewers outside the room. A failed preview
      // requires no repair: the authoritative frames are already on WS.
      return link.publish(copy);
    }
    function send(kind, time, phrase) {
      var s = session;
      if (s.remote && (!server || !server.isReady())) return;
      var item = { time: time, seq: ++s.q, kind: kind, ts: clock.time(time) };
      if (s.mode !== 'classic') {
        item.mode = s.mode; item.serial = s.serial;
        if (kind === 'chat') {
          // Phrase numbers must not move the stick or replace a pending direction.
          item.x = phrase; item.y = 0;
        } else if (kind === 'find') {
          // Locating a player does not steer them on the TV, so keep any
          // unsent analogue change scheduled for its original send slot.
          item.x = x; item.y = y;
        } else {
          item.x = lastX = x; item.y = lastY = y;
        }
        if (s.mode === 'adventure') {
          if (kind === 'a') s.pressAt = time;
          if (kind === 'upA' && s.pressAt != null) {
            item.hold = Math.round(Math.min(580, Math.max(0, time - s.pressAt)));
            s.pressAt = null;
          }
          if (o.predict) o.predict(kind, item.x, item.y, { s:s.id, q:item.seq, h:item.hold, at:time });
          else if (o.onInput) o.onInput(kind, item.x, item.y);
        }
      }
      s.recent.push(item);
      if (s.recent.length > 4) {
        cancelThrough(s, s.recent[0].seq);
        s.recent.shift();
      }
      if (!s.remote && !link.ready) { fallback(s); return; }
      var data = { v: 2, g: s.game, events: packet(s, performance.now()) };
      if (s.remote) {
        // Never repair a server input through the TV route or replay it on
        // reconnect. GNServerLink owns the socket and its retry lifecycle.
        var sent = server.publish(data), b = s.battle;
        if (s.hybrid) sent = sent.then(function () { return preview(s, data.events[data.events.length - 1], b); });
        sent.catch(function () {});
        return;
      }
      // Race the same event IDs on both paths. A blocked or unreliable LAN
      // must never delay Ably, and other TV viewers still get every action.
      if (local && local.ready) local.send(data);
      // A slow ACK must neither block the next action nor cause indefinite replay.
      item.timer = setTimeout(recover, recoveryDelay(time));
      function recover() {
        if (item.timer) fallback(s);
      }
      publish(data, function () {
        s.covered = Math.max(s.covered, item.seq);
        cancelThrough(s, item.seq);
        if (item.seq === s.q) { clearTimeout(s.repair); s.repair = 0; }
      }, recover);
    }

    // Sample motion independently of button taps. A tap always carries the
    // latest direction, even while a change is waiting for its send slot.
    function flushMove() {
      clearTimeout(moveTimer);
      if (!session || session.mode === 'classic' || document.hidden) return;
      var now = performance.now();
      if (!canPlay(clock.time(now) || Date.now())) return;
      var same = x === lastX && y === lastY;
      if (same && !x && !y) return;
      var wait = (same ? 300 : session.remote || link.ready ? 100 : 200) - (now - movedAt);
      // Edges matter at a cliff. Keep the rate limit for analogue drift and
      // refreshes, but publish the first deliberate push or reversal now.
      var edge = session.mode === 'adventure' && !same &&
        ((!lastX && !lastY) || (Math.abs(x) >= 25 && (x * lastX < 0 || Math.abs(lastX) < 12)) ||
          (Math.abs(y) >= 60 && y * lastY < 0));
      if (edge || (!x && !y) || wait <= 0) {
        movedAt = now;
        send('move', now);
        wait = 300;
      }
      if (x || y) moveTimer = setTimeout(flushMove, Math.ceil(wait));
    }
    function direction(dx, dy) {
      if (!session || session.mode === 'classic' || document.hidden ||
          !Number.isFinite(dx) || !Number.isFinite(dy) ||
          !canPlay(clock.time(performance.now()) || Date.now())) return false;
      var scale = 100 / Math.max(100, Math.hypot(dx, dy));
      var nx = Math.round(dx * scale) || 0, ny = Math.round(dy * scale) || 0;
      if (nx === x && ny === y) return true;
      x = nx; y = ny;
      if (o.direction) o.direction(x, y);
      flushMove();
      return true;
    }
    // A second finger or key cannot release an action held by the first.
    function liftAction(kind, notify, owner) {
      if (held[kind] == null || (owner != null && held[kind] !== owner)) return false;
      held[kind] = null;
      if (o.onHold) o.onHold(kind, false);
      if (notify && session && session.mode === 'adventure') {
          var released=performance.now();
          if(kind==='b'&&o.waitB)o.waitB(released);
          send(kind === 'a' ? 'upA' : 'upB', released);
        }
      return true;
    }
    function release(notify) {
      clearTimeout(moveTimer);
      var moving = x || y || lastX || lastY;
      if (notify && document.hidden && (moving || held.a != null || held.b != null)) clearTail();
      liftAction('a', notify);
      liftAction('b', notify);
      pointer = null; keys.clear();
      x = y = lastX = lastY = 0;
      movedAt = -Infinity;
      if (moving && o.direction) o.direction(0, 0);
      if (notify && moving && session && session.mode !== 'classic') {
        send('move', performance.now());
      }
    }
    function keyboardDirection() {
      if (pointer !== null) return;
      function down(code, arrow) { return keys.has(code) || keys.has(arrow) ? 100 : 0; }
      direction(down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'),
        down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp'));
    }
    function keyboard(e) {
      var code = e.code || e.key;
      if (e.type === 'keyup') {
        liftAction('a', true, code);
        liftAction('b', true, code);
      }
      if (!session || session.mode === 'classic' || (e.type === 'keydown' && (e.metaKey || e.altKey || e.ctrlKey)) ||
          e.isComposing || !canPlay(clock.time(performance.now()) || Date.now())) return;
      if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Key[WASD])$/.test(code)) {
        e.preventDefault();
        if (e.type === 'keydown') keys.add(code);
        else keys.delete(code);
        keyboardDirection();
      } else if (e.type === 'keydown') {
        var action = { KeyJ: 'a', KeyK: 'b', KeyF: 'find' }[code];
        if (session.mode === 'adventure') {
          if (code === 'KeyT' || code === 'KeyV') {
            e.preventDefault();
            var toggle = code === 'KeyT' ? o.chat : o.eye;
            if (toggle && !e.repeat) toggle.click();
            return;
          }
          if (code === 'KeyL' || code === 'KeyI') action = code === 'KeyL' ? 'c' : 'item';
          if (code === 'Space' || code === 'Enter') {
            if (e.target === o.actionA) action = 'a';
            if (e.target === o.actionB) action = 'b';
          }
        }
        if (action) {
          e.preventDefault();
          if (!e.repeat) act(action, e, code);
        }
      }
    }
    function bindStick(stick) {
      function steer(e) {
        if (pointer !== e.pointerId) return;
        var bounds = stick.getBoundingClientRect();
        var dx = (e.clientX - bounds.left - bounds.width / 2) / (bounds.width * .36);
        var dy = (e.clientY - bounds.top - bounds.height / 2) / (bounds.height * .36);
        if (Math.hypot(dx, dy) < .12) direction(0, 0);
        else direction(dx * 100, dy * 100);
      }
      function lift(e) {
        if (e.pointerId != null) {
          liftAction('a', true, e.pointerId);
          liftAction('b', true, e.pointerId);
        }
        if (pointer !== e.pointerId) return;
        pointer = null;
        keyboardDirection();
      }
      stick.addEventListener('pointerdown', function (e) {
        // Do not filter on isPrimary: a thumb may already be on a button.
        if (pointer !== null || stick.disabled || e.button !== 0) return;
        e.preventDefault();
        pointer = e.pointerId;
        try { stick.setPointerCapture(pointer); } catch (_) { /* older WebViews */ }
        steer(e);
      });
      stick.addEventListener('pointermove', steer);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
        stick.addEventListener(type, lift);
      });
      window.addEventListener('pointerup', lift);
      window.addEventListener('pointercancel', lift);
    }
    function feedback(btn, accepted, kind, e) {
      if (o.feedback) o.feedback(btn, accepted, kind, e);
      else {
        var cls = accepted ? 'is-hit' : 'is-wait';
        btn.classList.remove(cls); void btn.offsetWidth; btn.classList.add(cls);
      }
      if (accepted && navigator.vibrate && (!o.vibration || o.vibration())) try { navigator.vibrate(15); } catch (_) {}
    }
    function act(kind, e, owner) {
      if (kind === 'dash') kind = 'push';
      if (!session || document.hidden) return false;
      if (kind === 'move') return !!e && direction(e.x, e.y);
      var adventure = session.mode === 'adventure';
      if (adventure && (kind === 'upA' || kind === 'upB')) {
        return liftAction(kind === 'upA' ? 'a' : 'b', true, owner == null ? 'api' : owner);
      }
      var now = performance.now(), dash = kind === 'push', find = kind === 'find', accepted;
      if (!canPlay(clock.time(now) || Date.now())) return false;
      var party = session.mode !== 'classic';
      var extra = adventure && (kind === 'c' || kind === 'item' || kind === 'chat');
      if (!find && !extra && (party ? kind !== 'a' && kind !== 'b' : !dash && kind !== 'dodge')) return false;
      if (kind === 'chat' && (!e || !Number.isInteger(e.x) || e.x < 1 || e.x > 12)) return false;
      if (kind === 'item' && o.item && o.item.hidden) return false;
      if (kind === 'c' && o.actionC && o.actionC.hidden) return false;
      var btn = find ? o.find : extra ? (kind === 'c' ? o.actionC : o[kind]) :
        party ? (kind === 'a' ? o.actionA : o.actionB) : dash ? o.dash : o.dodge;
      if (party && !find) {
        accepted = now >= (nextAction[kind] || 0) && held[kind] == null &&
          (!adventure || kind!=='b' || !o.readyB || o.readyB(now));
        if (accepted) nextAction[kind] = now + (kind === 'chat' ? 1200 : 180);
      } else if (dash) {
        var slot = charges[0] <= now ? 0 : 1;
        accepted = charges[slot] <= now;
        if (accepted) charges[slot] = now + 1000;
      } else if (find) {
        accepted = findAt <= now;
        if (accepted) findAt = now + 5000;
      } else {
        accepted = dodgeAt <= now;
        if (accepted) dodgeAt = now + 900;
      }
      if (accepted) {
        if (adventure && (kind === 'a' || kind === 'b')) {
          held[kind] = owner == null ? 'api' : owner;
          if (o.onHold) o.onHold(kind, true);
        }
        send(kind, now, kind === 'chat' ? e.x : null);
        refresh();
      }
      if (btn) feedback(btn, accepted, dash ? 'dash' : kind, e);
      return accepted;
    }
    function bind(btn, kind) {
      var holdable = kind === 'a' || kind === 'b';
      btn.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        if (act(kind, e, e.pointerId) && holdable && held[kind] != null) {
          try { btn.setPointerCapture(e.pointerId); } catch (_) { /* window handles release */ }
        }
      });
      if (holdable) ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
        btn.addEventListener(type, function (e) { liftAction(kind, true, e.pointerId); });
      });
      // Keyboard and assistive activation have no pointerdown.
      btn.addEventListener('click', function (e) {
        if (e.detail === 0 && act(kind, e, 'click') && holdable) liftAction(kind, true, 'click');
      });
    }
    bind(o.dash, 'push'); bind(o.dodge, 'dodge');
    if (o.find) bind(o.find, 'find');
    if (o.actionA) { bind(o.actionA, 'a'); bind(o.actionB, 'b'); }
    if (o.actionC) bind(o.actionC, 'c');
    if (o.item) bind(o.item, 'item');
    if (o.setChatHandler) o.setChatHandler(function (id) { return act('chat', { x: id }); });
    if (o.stick) bindStick(o.stick);
    // An open modal cannot receive game shortcuts. Drop a held direction
    // immediately if the other thumb opens help while the stick is down.
    [o.menu, o.chatMenu].forEach(function (menu) {
      if (!menu) return;
      menu.addEventListener('focusin', function () { release(true); });
      menu.addEventListener('close', refresh);
    });
    stop();
    window.addEventListener('keydown', keyboard);
    window.addEventListener('keyup', keyboard);
    window.addEventListener('blur', function () { release(true); });
    window.addEventListener('pagehide', function () { release(true); stop(); });
    if (document.addEventListener) document.addEventListener('visibilitychange', function () {
      if (document.hidden) release(true);
      else refresh();
    });
    var wide = window.innerWidth > window.innerHeight;
    window.addEventListener('resize', function () {
      var landscape = window.innerWidth > window.innerHeight;
      if (wide !== landscape) release(true);
      wide = landscape;
      refresh();
    });
    return { act: act, update: update, stop: stop, get transport() {
      if (session && session.remote) return server && server.isReady() ? 'server' : session.serverState;
      return local && local.ready ? 'rtc' : link.ready ? 'rt' : 'http';
    } };
  };
})();
