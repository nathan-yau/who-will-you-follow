/* Optional LAN shortcut. Each phone offers one data-only connection. One private
   offer and one answer include gathered host candidates. The ordinary warm-up
   transport remains independent, including while this link is unavailable. */
(function () {
  'use strict';
  var LABEL = 'warmup', RETRY = [5000, 30000], MAX_PACKET = 4096;

  function localAddress(ip) {
    if (/^[a-z0-9-]{1,63}\.local\.?$/i.test(ip)) return true;
    if (/^(?:[fF][cCdD][0-9a-f]{2}|fe[89ab][0-9a-f]):[0-9a-f:]+$/i.test(ip) || ip === '::1') return true;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
    var a = ip.split('.').map(Number);
    return a.every(function (n) { return n <= 255; }) &&
      (a[0] === 10 || a[0] === 127 || (a[0] === 192 && a[1] === 168) ||
       (a[0] === 172 && a[1] >= 16 && a[1] <= 31) || (a[0] === 169 && a[1] === 254));
  }
  function description(sdp, outgoing) {
    if (typeof sdp !== 'string' || sdp.length > 16384 || /[\0\r](?!\n)/.test(sdp)) return null;
    var lines = sdp.trim().split(/\r?\n/), kept = [], media = 0, hosts = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^m=/i.test(line)) {
        if (!/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/i.test(line)) return null;
        media++;
      }
      if (/^a=remote-candidates/i.test(line)) return null;
      if (/^a=candidate:/i.test(line)) {
        var c = line.split(/\s+/);
        if (c[1] !== '1' || !/^udp$/i.test(c[2]) || !localAddress(c[4]) ||
            c[6] !== 'typ' || c[7] !== 'host' || /\s(?:raddr|rport)\s/i.test(line)) {
          if (outgoing) continue;
          return null;
        }
        hosts++;
      }
      // The default address can expose a public interface even after candidate filtering.
      if (/^[oc]=/i.test(line)) {
        var ip = line.split(/\s+/).pop();
        if (ip !== '0.0.0.0' && ip !== '::' && !localAddress(ip)) {
          if (!outgoing) return null;
          line = line.replace(/IN IP[46] \S+$/, 'IN IP4 0.0.0.0');
        }
      }
      kept.push(line);
    }
    return media === 1 && hosts ? kept.join('\r\n') + '\r\n' : null;
  }

  // The browser owns the original ICE candidates, including its .local
  // names. A TV operator can additionally advertise their own LAN address
  // to joined phones via their authenticated, per-player answer channel.
  function tvCandidates(sdp, ip) {
    if (!window.GNWarmupLAN || !window.GNWarmupLAN.valid(ip)) return [];
    var extra = [], ports = new Set();
    var lines = sdp.split('\r\n').filter(function (line) { return /^a=candidate:/i.test(line); });
    if (lines.some(function (line) { return line.split(/\s+/)[4] === ip; })) return [];
    lines.forEach(function (line) {
      var words = line.slice(2).split(/\s+/), port = Number(words[5]);
      if (extra.length >= 4 || !/\.local\.?$/i.test(words[4]) || !Number.isInteger(port) ||
          port < 1024 || port > 65535 || ports.has(port)) return;
      // Only use the TV's own UDP host candidates from the validated answer.
      ports.add(port);
      words[4] = ip;
      extra.push({ candidate: words.join(' '), sdpMLineIndex: 0 });
    });
    return extra;
  }

  window.GNLocalRTC = function (o) {
    var tv = !!o.tv, game = '', room = '', signal = null, peers = new Map();
    var failures = 0, retryAt = 0, count = 0, ready = false;
    function notify() {
      var n = 0;
      peers.forEach(function (p) { if (p.open) n++; });
      var active = tv ? !!(signal && signal.ready) : n > 0;
      if (n === count && active === ready) return;
      count = n; ready = active;
      if (o.onState) o.onState();
    }
    function release() {
      var old = signal;
      signal = null;
      if (old) { clearTimeout(old.timer); if (old.handle) old.handle.close(); }
    }
    // Only sync() retries. Stop after three unsuccessful attempts until the room changes.
    function backoff() {
      retryAt = failures < RETRY.length ? performance.now() + RETRY[failures++] : Infinity;
    }
    function live(p) { return peers.get(p.id) === p; }
    function remove(p) {
      if (!live(p)) return;
      peers.delete(p.id);
      clearTimeout(p.timer); clearTimeout(p.disconnectTimer);
      if (p.finish) p.finish();
      if (p.dc) p.dc.close();
      p.pc.close();
    }
    function lost(p) {
      if (!live(p)) return;
      remove(p);
      if (!tv) { release(); backoff(); }
      notify();
    }
    function down(run) {
      if (signal !== run) return;
      release(); backoff();
      peers.forEach(function (p) { if (!p.open) remove(p); });
      notify();
    }
    function close() {
      game = room = ''; retryAt = failures = 0;
      release(); peers.forEach(remove); notify();
    }
    function valid(data) {
      return data && data.v === 2 && data.g === game &&
        (data.hello === true || (Array.isArray(data.events) && data.events.length <= 4));
    }
    function channel(p, dc) {
      if (!live(p) || p.dc || dc.label !== LABEL || dc.ordered || dc.maxRetransmits !== 0) {
        dc.close(); return;
      }
      p.dc = dc;
      dc.onclose = dc.onerror = function () { lost(p); };
      dc.onopen = function () {
        if (!live(p)) return;
        clearTimeout(p.timer);
        p.open = true;
        if (!tv) { failures = retryAt = 0; release(); }
        notify();
      };
      if (tv) dc.onmessage = function (e) {
        if (!live(p) || !p.open || !o.allowed(p.id) || typeof e.data !== 'string' || e.data.length > MAX_PACKET) return;
        var data;
        try { data = JSON.parse(e.data); } catch (_) { return; }
        if (valid(data)) o.onMessage(p.id, data);
      };
      else if (o.onScene) dc.onmessage = function (e) {
        if (!live(p) || !p.open || typeof e.data !== 'string' || e.data.length > 16384) return;
        var packet;
        try { packet = JSON.parse(e.data); } catch (_) { return; }
        if (packet && packet.adventure === 1 && packet.gameId === game) o.onScene(packet);
      };
      if (dc.readyState === 'open') dc.onopen();
    }
    function gather(p) {
      var pc = p.pc;
      if (pc.iceGatheringState === 'complete') return Promise.resolve();
      return new Promise(function (resolve) {
        p.finish = function () {
          clearTimeout(timer); clearTimeout(late);
          p.finish = pc.onicegatheringstatechange = pc.onicecandidate = null;
          resolve();
        };
        // Allow a slow Wi-Fi interface more time when the initial window
        // contains no usable candidate. Complete gathering still wins early.
        var late = 0, timer = setTimeout(function () {
          if (description(pc.localDescription.sdp, true)) { p.finish(); return; }
          late = setTimeout(p.finish, 2500);
          pc.onicecandidate = function () {
            if (p.finish && description(pc.localDescription.sdp, true)) p.finish();
          };
        }, 1500);
        pc.onicegatheringstatechange = function () { if (p.finish && pc.iceGatheringState === 'complete') p.finish(); };
      });
    }
    async function negotiate(run, id, nonce, offer) {
      var p;
      try {
        var pc = new window.RTCPeerConnection({ iceServers: [] });
        p = { id: id, nonce: nonce, pc: pc };
        peers.set(id, p);
        p.timer = setTimeout(function () { lost(p); }, 9000);
        pc.onconnectionstatechange = pc.oniceconnectionstatechange = function () {
          if (!live(p)) return;
          var states = [pc.connectionState, pc.iceConnectionState];
          if (states.includes('closed') || states.includes('failed')) return lost(p);
          if (states.includes('disconnected')) {
            if (!p.disconnectTimer) p.disconnectTimer = setTimeout(function () { lost(p); }, 2000);
          } else { clearTimeout(p.disconnectTimer); p.disconnectTimer = 0; }
        };
        if (tv) {
          pc.ondatachannel = function (e) { channel(p, e.channel); };
          await pc.setRemoteDescription({ type: 'offer', sdp: offer });
        } else channel(p, pc.createDataChannel(LABEL, { ordered: false, maxRetransmits: 0 }));
        if (!live(p)) return;
        var desc = tv ? await pc.createAnswer() : await pc.createOffer();
        if (!live(p)) return;
        await pc.setLocalDescription(desc);
        if (!live(p)) return;
        await gather(p);
        if (!live(p) || signal !== run) return;
        var sdp = description(pc.localDescription.sdp, true);
        if (!sdp) return lost(p);
        var message = { type: tv ? 'answer' : 'offer', nonce: nonce, sdp: sdp };
        if (tv && window.GNWarmupLAN && window.GameGroup && window.GameGroup.adminToken()) {
          var ip = window.GNWarmupLAN.read(game, room);
          if (tvCandidates(sdp, ip).length) message.tvAddress = ip;
        }
        await run.handle.send(id, message);
      } catch (_) {
        if (p) lost(p); else if (!tv) down(run);
      }
    }
    function receive(run, sender, msg) {
      if (signal !== run || !msg || typeof msg.nonce !== 'string' || !/^[a-z0-9-]{1,48}$/i.test(msg.nonce)) return;
      if (tv) {
        if (msg.type !== 'offer' || !sender || !o.allowed(sender) || peers.has(sender)) return;
        var offer = description(msg.sdp, false);
        if (offer) negotiate(run, sender, msg.nonce, offer);
      } else {
        var p = peers.get(null);
        if (!p || p.answered || msg.type !== 'answer' || p.nonce !== msg.nonce) return;
        var answer = description(msg.sdp, false);
        if (!answer) return;
        p.answered = true;
        p.pc.setRemoteDescription({ type: 'answer', sdp: answer }).then(function () {
          if (!live(p) || signal !== run || p.open || !p.pc.addIceCandidate) return;
          tvCandidates(answer, msg.tvAddress).forEach(function (candidate) {
            // A browser may reject a supplementary candidate. Leave normal
            // mDNS checks and the concurrent Ably path intact in that case.
            try { p.pc.addIceCandidate(candidate).catch(function () {}); } catch (_) {}
          });
        }, function () { lost(p); });
      }
    }
    function sync(gameId, token) {
      if (gameId !== game || token !== room) close();
      if (!gameId || !token || !window.RTCPeerConnection || !window.WWYF_RT || !window.WWYF_RT.signal) return;
      game = gameId; room = token;
      if (tv) peers.forEach(function (p) { if (!o.allowed(p.id)) remove(p); });
      notify();
      if (signal || (!tv && peers.size) || performance.now() < retryAt) return;
      var run = signal = {};
      run.timer = setTimeout(function () { down(run); }, 10000);
      try {
        run.handle = window.WWYF_RT.signal({
          tv: tv, game: game, room: room,
          onMessage: function (sender, data) { receive(run, sender, data); },
          onDown: function () { down(run); },
          onReady: function () {
            if (signal !== run || run.ready) return;
            clearTimeout(run.timer); run.ready = true;
            if (tv) { failures = 0; notify(); }
            else negotiate(run, null, window.crypto.getRandomValues(new Uint32Array(3)).join('-'));
          }
        });
        if (signal !== run) run.handle.close();
      } catch (_) { down(run); }
    }
    function send(data) {
      var p = peers.get(null);
      if (!p || !p.open || p.dc.readyState !== 'open' || p.dc.bufferedAmount || !valid(data)) return false;
      try {
        var text = JSON.stringify(data);
        if (text.length > MAX_PACKET) return false;
        p.dc.send(text); return true;
      } catch (_) { lost(p); return false; }
    }
    function broadcast(packet) {
      if (!tv || !peers.size || packet.adventure !== 1 || packet.gameId !== game) return 0;
      // Each direct peer needs the whole scene but only its own movement
      // history. Serialize the shared part once; leave the cloud copy intact.
      var personal = Array.isArray(packet.motion) && Array.isArray(packet.ack) && Array.isArray(packet.actors);
      var payload = JSON.stringify(personal ? Object.assign({}, packet, {motion:undefined,ack:undefined,coins:undefined}) : packet);
      if (payload.length > 16384) return 0;
      var sent = 0, slots;
      if (personal) {
        slots = new Map();
        packet.actors.forEach(function (row,i) { slots.set(row[0],i); });
        payload = payload.slice(0,-1) + ',"own":';
      }
      peers.forEach(function (p) {
        if (!p.open || !o.allowed(p.id) || p.dc.readyState !== 'open' || p.dc.bufferedAmount > 8192) return;
        var body=payload;
        if (personal) {
          var index=slots.get(p.id);
          if (index==null) return;
          var mine=[index,packet.motion[index],packet.ack[index]];
            if(Array.isArray(packet.coins))mine.push(packet.coins[index]);
            body+=JSON.stringify(mine)+'}';
          if(body.length>16384)return;
        }
        try { p.dc.send(body); sent++; } catch (_) { lost(p); }
      });
      return sent;
    }
    return { sync: sync, close: close, send: send, broadcast: broadcast,
      get ready() { return ready; }, get count() { return count; } };
  };
})();
