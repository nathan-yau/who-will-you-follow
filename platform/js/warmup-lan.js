/* The TV host can supply an address or ask the browser for local host candidates.
   Share it only between the admin tab and TV on this origin for this room. */
(function () {
  'use strict';
  var TTL = 4 * 60 * 60 * 1000;
  function valid(ip) {
    if (typeof ip !== 'string' || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(ip)) return false;
    var octets = ip.split('.').map(Number);
    if (octets.some(function (x) { return x > 255; }) || octets[3] === 255 || octets[3] === 0) return false;
    return octets[0] === 10 || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168);
  }
  // Only accept a single bare address or an explicit IPv4 address field.
  // Wrapped DNS entries, gateways and other lines can contain valid private IPs.
  function parse(text) {
    if (typeof text !== 'string' || text.length > 65536) return [];
    if (valid(text.trim())) return [text.trim()];
    var addresses = new Set();
    text.split(/[\r\n]+/).forEach(function (line) {
      var match = /^\s*IPv4\s*(?:Address|位址|地址)[\s.．·]*[:：]\s*([\d.]+)(?:\s*[(（](?:Preferred|慣用|惯用|首選|首选|優先|优先)[)）])?\s*$/i.exec(line);
      if (match && valid(match[1])) addresses.add(match[1]);
    });
    return Array.from(addresses);
  }

  // Called only by the host's detect button. Gather without a remote peer,
  // external ICE services or media. Never try to resolve a masked mDNS name.
  function detect() {
    return new Promise(function (resolve) {
      var addresses = new Set(), mdns = false, finished = false, pc, channel, timer;
      function collect(ip) {
        if (valid(ip)) addresses.add(ip);
        else if (typeof ip === 'string' && /^[a-z0-9-]{1,63}\.local\.?$/i.test(ip)) mdns = true;
      }
      function candidate(line) {
        if (typeof line !== 'string') return;
        var match = /^(?:a=)?candidate:\S+\s+1\s+udp\s+\d+\s+(\S+)\s+\d+\s+typ\s+host(?:\s|$)/i.exec(line.trim());
        if (match) collect(match[1]);
      }
      function finish() {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (pc) {
          pc.onicecandidate = pc.onicegatheringstatechange = null;
          try {
            var desc = pc.localDescription;
            if (desc && desc.sdp) desc.sdp.split(/[\r\n]+/).forEach(candidate);
          } catch (_) {}
          try { if (channel) channel.close(); } catch (_) {}
          try { pc.close(); } catch (_) {}
        }
        resolve({ addresses: Array.from(addresses), mdns: mdns });
      }
      function check() { if (!finished && pc.iceGatheringState === 'complete') finish(); }
      try {
        if (!window.RTCPeerConnection) return finish();
        timer = setTimeout(finish, 2500);
        pc = new window.RTCPeerConnection({ iceServers: [] });
        pc.onicecandidate = function (event) {
          var c = event.candidate;
          if (!c) return finish();
          if (c.type === 'host' && c.protocol === 'udp') collect(c.address);
          candidate(c.candidate);
        };
        pc.onicegatheringstatechange = check;
        channel = pc.createDataChannel('warmup-lan');
        pc.createOffer().then(function (offer) {
          if (!finished) return pc.setLocalDescription(offer);
        }).then(check).catch(finish);
      } catch (_) { finish(); }
    });
  }
  function key() { return GameGroup.key('warmup.tvAddress'); }
  function read(gameId, room) {
    if (!gameId || !room) return '';
    try {
      var stored = JSON.parse(localStorage.getItem(key()));
      if (!stored) return '';
      if (!Number.isFinite(stored.expires) || stored.expires <= Date.now() || !valid(stored.ip)) {
        localStorage.removeItem(key());
        return '';
      }
      return stored.gameId === gameId && stored.room === room ? stored.ip : '';
    } catch (_) { return ''; }
  }
  function save(gameId, room, ip) {
    if (!gameId || !room || (ip !== '' && !valid(ip))) throw new Error('invalid_lan_address');
    if (!ip) { localStorage.removeItem(key()); return; }
    localStorage.setItem(key(), JSON.stringify({ gameId: gameId, room: room, ip: ip, expires: Date.now() + TTL }));
  }
  window.GNWarmupLAN = { valid: valid, read: read, save: save, parse: parse, detect: detect };
})();
