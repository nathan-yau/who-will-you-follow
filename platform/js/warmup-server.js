// Optional authoritative warm-up. Nothing starts until the group's host
// opts in. The regular lobby poll remains the authority for mode changes.
(function () {
  'use strict';
  window.GNServerLink = function (options) {
    var tv = !!options.tv, room = null, ws = null, state = 'off', generation = 0;
    var deadline, retry, retries = 0, leader = '', seq = 0, latest = 0;
    function change(next) {
      if (state === next) return;
      state = next;
      if (options.onState) options.onState(next);
    }
    function disconnect() {
      generation++;
      clearTimeout(deadline); clearTimeout(retry);
      if (ws) {
        var previous = ws;
        ws = null;
        previous.onclose = previous.onerror = previous.onmessage = previous.onopen = null;
        previous.close();
      }
    }
    function close() {
      disconnect();
      room = null; retries = 0; latest = 0; seq = 0; leader = '';
      change('off');
    }
    function reconnect(ticket, immediate) {
      if (ticket !== generation || !room) return;
      disconnect();
      change('down');
      if (document.hidden) return;
      var delay = immediate ? 50 : Math.min(7000, 350 * Math.pow(2, retries++));
      retry = setTimeout(connect, delay + Math.floor(Math.random() * 180));
    }
    function watch(ticket, ms) {
      clearTimeout(deadline);
      deadline = setTimeout(function () { reconnect(ticket); }, ms);
    }
    function matches(b) {
      return b && room && b.gameId === room.game && b.epoch === room.epoch && b.serial === room.serial;
    }
    function receive(message, ticket) {
      var body = message.body;
      if (message.type === 'battle') {
        if (!matches(body) || !body.settings || !body.settings.server ||
            body.settings.mode !== room.mode || !body.ready || !body.leader ||
            !Array.isArray(body.rows) || !Number.isSafeInteger(body.version) || body.version < latest) return;
        if (leader !== body.leader || latest !== body.version) seq = 0;
        leader = body.leader; latest = body.version;
        watch(ticket, 5200);
        retries = 0;
        if (options.onBattle) options.onBattle(body);
        if (ticket === generation) change('ready');
        return;
      }
      var packet = tv ? message : body;
      var preview = tv && room && room.hybrid && message.type === 'preview';
      if (state !== 'ready' || (!preview && message.type !== (tv ? 'frame' : 'scene')) ||
          !matches(packet) || packet.leader !== leader || packet.version !== latest ||
          !Number.isSafeInteger(packet.q) || packet.q <= seq) return;
      seq = packet.q;
      if (preview) {
        if (body && body.event && options.onPreview) options.onPreview(body.id, body.event);
        return;
      }
      if (tv && body && body.mode === room.mode && options.onFrame) options.onFrame(body);
      if (!tv && body.adventure === 1 && options.onBattle) options.onBattle(body);
    }
    function connect() {
      if (!room || document.hidden || ws) return;
      disconnect();
      var ticket = generation;
      change('connecting');
      watch(ticket, 12000);
      WWYF.request('GET', '/mini/server-ticket' + (tv ? '?as=tv' : ''), null,
        tv ? {} : WWYF.playerHeaders()).then(function (grant) {
        if (ticket !== generation || !room) return;
        if (!matches(grant) || grant.mode !== room.mode || grant.role !== (tv ? 'tv' : 'phone') || !grant.ticket) {
          reconnect(ticket); return;
        }
        var url = new URL('/warmup-live', location.href);
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        var socket = ws = new WebSocket(url.href);
        socket.onopen = function () {
          if (generation === ticket) socket.send(JSON.stringify({ticket:grant.ticket}));
        };
        socket.onmessage = function (event) {
          if (generation !== ticket) return;
          var message;
          try { message = JSON.parse(event.data); } catch (_) { reconnect(ticket); return; }
          if (message) receive(message, ticket);
        };
        socket.onclose = function (event) { reconnect(ticket, event.code === 1012); };
        socket.onerror = function () { reconnect(ticket); };
      }).catch(function () { reconnect(ticket); });
    }
    function sync(game, b) {
      if (!game || !b || !b.settings || !b.settings.server || b.gameId !== game) { close(); return; }
      var identity = tv ? '' : WWYF.getPlayer && WWYF.getPlayer()?.id;
      if (matches(b) && room.identity === identity && room.mode === b.settings.mode) {
        // A new host setting can reach the phone before the next checkpoint.
        // Fence commands sent while it is still looking at the previous game.
        if (b.version > latest) {
          latest = b.version;
          if (state === 'ready') change('connecting');
        }
        return;
      }
      close();
      room = {game:game, epoch:b.epoch, serial:b.serial, mode:b.settings.mode, hybrid:!!b.settings.hybrid, identity:identity};
      latest = b.version;
      connect();
    }
    function ready() { return !!(state === 'ready' && ws && ws.readyState === 1); }
    async function publish(data) {
      if (tv || !ready() || !data || data.g !== room.game) throw new Error('server_not_ready');
      if (ws.bufferedAmount > 16384) {
        reconnect(generation);
        throw new Error('server_slow');
      }
      ws.send(JSON.stringify({v:2, g:room.game, events:data.events, version:latest, serial:room.serial}));
    }
    document.addEventListener('visibilitychange', function () {
      if (!room) return;
      if (document.hidden) { disconnect(); change('down'); }
      else connect();
    });
    window.addEventListener('online', function () { if (room && !ready()) connect(); });
    return {sync:sync, close:close, publish:publish, isReady:ready};
  };
})();
