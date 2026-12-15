/* Shared API client (platform). On Netlify the API is same-origin (/api); the GitHub Pages preview
   (github.io) calls the Netlify site directly (CORS is allowed there). Local testing: a page on localhost /
   127.0.0.1 uses same-origin /api, or ?api=<base url of /api> (remembered for the tab) for another local server.
   Each game's API lives at /api/<ns>/ — the script tag says which: <script src=".../api.js" data-api="undercover">
   (default "wwyf" = Who Will You Follow). WWYF.platform(...) calls /api/platform/ (event, identity, roster).
   The player identity (id + token) is the event identity: the same for every game. */
(function () {
  'use strict';
  var NETLIFY = 'https://game-inventory.netlify.app';
  var me = document.currentScript;
  var NS = (me && me.getAttribute('data-api')) || 'wwyf';
  var ROOT = /\.github\.io$/.test(location.hostname) ? NETLIFY + '/api' : '/api';
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try {
      var q = new URLSearchParams(location.search).get('api');
      if (q) sessionStorage.setItem(GameGroup.key('wwyf.api'), q.replace(/\/+$/, ''));
      var o = sessionStorage.getItem(GameGroup.key('wwyf.api'));
      if (o) ROOT = o;
    } catch (e) {}
  }

  var SYSTEM = ROOT + '/system';
  ROOT = GameGroup.apiRoot(ROOT);
  var BASE = ROOT + '/' + NS;
  var PKEY = GameGroup.key('wwyf.player');
  var nightFns = [], lastNight = null, lastRevision = -1;

  function currentNight() { return window.GameNight && GameNight.current; }
  function getPlayer() {
    try {
      var p = JSON.parse(localStorage.getItem(PKEY) || 'null'), n = currentNight();
      if (GameGroup.scoped && p && n && p.generation !== n.generation) return null;
      return p && p.id && p.token ? p : null;
    } catch (e) { return null; }
  }
  function setPlayer(p) {
    if (GameGroup.closed) return;
    if (GameGroup.scoped) {
      var n = currentNight();
      if (!n) return;
      p = Object.assign({}, p, { generation: n.generation });
    }
    try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch (e) {}
  }
  /* A game page calls this when the game no longer knows the player (removed, or the game's 新一場). The
     identity belongs to the whole event, so it is only marked here; the character page asks the platform
     whether it is still valid (then it rejoins automatically) and forgets it only if the host removed the player. */
  function clearPlayer() { var p = getPlayer(); if (p) { p.stale = 1; setPlayer(p); } }
  function forgetPlayer() {
    if (GameGroup.closed || (GameGroup.scoped && !getPlayer())) return;
    try { localStorage.removeItem(PKEY); } catch (e) {}
  }

  function night(active, revision, data) {
    if (!active || (!data && revision != null && revision < lastRevision)) return;
    if (data && GameGroup.scoped) {
      if (!data.group || data.group.code !== GameGroup.code || !Number.isInteger(data.generation)) {
        GameGroup.close('unknown_group');
        throw new Error('群組資料不符');
      }
      var n = currentNight();
      if (n && data.generation < n.generation) throw new Error('此活動已結束');
    }
    if (revision == null || revision >= lastRevision) {
      lastNight = active;
      if (revision != null) lastRevision = revision;
    }
    nightFns.forEach(function (fn) { try { fn(active, revision, data); } catch (e) { console.error(e); } });
  }
  async function call(base, method, path, data, headers) {
    var system = base === SYSTEM;
    var h = Object.assign(method === 'GET' ? {} : { 'Content-Type': 'application/json' }, headers);
    var fallback = !system && GameGroup.adminFallback(h['X-Admin-Token']);
    if (!system && GameGroup.scoped && method !== 'GET' && path !== '/admin/login') {
      var n = currentNight() || await GameNight.ready || await GameNight.refresh();
      if (!n || !Number.isInteger(n.generation)) throw new Error('未能確認目前活動');
      h['X-Group-Generation'] = String(n.generation);
    }
    async function send(retry) {
      if (!system && GameGroup.closed) throw new Error('群組已關閉');
      var r = await fetch(base + path, {
        method: method, headers: h, cache: 'no-store',
        body: method === 'GET' ? undefined : JSON.stringify(data || {})
      });
      var j = await r.json().catch(function () { return {}; });
      if (!system) {
        if (GameGroup.closed) throw new Error('群組已關閉');
        if (j.error === 'unknown_group' || j.error === 'group_disabled') GameGroup.close(j.error);
        if (j.error === 'generation_changed') GameGroup.restart();
        if (r.status === 401 && h['X-Admin-Token']) {
          var next = GameGroup.rejectAdminToken(h['X-Admin-Token']);
          if (next && !retry && next === fallback && next !== h['X-Admin-Token']) {
            h['X-Admin-Token'] = next;
            return send(true);
          }
          // Leave any newer session untouched. Its owner must choose how to proceed.
          if (next) throw new Error('登入狀態已更改，請重新操作。');
        }
        if (j.night && j.night.active) night(j.night.active, j.night.revision, j.night);
        else {
          var revision = r.headers.get('X-Night-Revision');
          night(r.headers.get('X-Night'), revision == null ? null : Number(revision));
        }
      }
      if (!r.ok) {
        var e = new Error(j.message || ('HTTP ' + r.status));
        e.status = r.status;
        e.code = j.error;
        throw e;
      }
      return j;
    }
    return send(false);
  }
  function request(method, path, data, headers) { return call(BASE, method, path, data, headers); }
  function platform(method, path, data, headers) { return call(ROOT + '/platform', method, path, data, headers); }
  function requestNs(ns, method, path, data, headers) {
    return call(ns === 'system' ? SYSTEM : ROOT + '/' + ns, method, path, data, headers);
  }
  function playerHeaders() {
    var p = getPlayer();
    return p ? { 'X-Player-Id': p.id, 'X-Player-Token': p.token } : {};
  }

  // WWYF remains the compatibility name for existing game modules.
  window.GameAPI = window.WWYF = {
    base: BASE, root: ROOT, ns: NS,
    getPlayer: getPlayer, setPlayer: setPlayer, clearPlayer: clearPlayer, forgetPlayer: forgetPlayer,
    request: request, platform: platform, requestNs: requestNs, playerHeaders: playerHeaders,
    onNight: function (fn) { nightFns.push(fn); if (lastNight) fn(lastNight); },
    get night() { return lastNight; },
    lobby: function () { return request('GET', '/lobby'); },
    /* join this page's game with the event identity (the character page creates the identity first) */
    join: function (characterId, nickname) {
      var body = { characterId: characterId };
      if (nickname !== undefined) body.nickname = nickname;
      return request('POST', '/join', body, playerHeaders()).then(function (r) {
        var p = getPlayer();
        var token = r.token || (p && p.token);
        setPlayer({ id: (r.player && r.player.id) || p.id, token: token, characterId: (r.player && r.player.characterId) || characterId });
        return r;
      });
    },
    me: function () { return request('GET', '/me', null, playerHeaders()); },
    heartbeat: function () { return request('POST', '/heartbeat', {}, playerHeaders()); },
    // 身份揭曉: the player tapped 揭曉我的身份 -> { role, leader }
    revealAck: function () { return request('POST', '/reveal-ack', {}, playerHeaders()); },
    // waiting-room mini game: phones send batched inputs, the TV polls the state
    miniAct: function (push, dodge, seq) { return request('POST', '/mini/act', { push: push, dodge: dodge ? 1 : 0, seq: seq }, playerHeaders()); },
    miniState: function () { return request('GET', '/mini/state'); },
    admin: function (method, path, data) { return request(method, '/admin/' + path, data, { 'X-Admin-Token': GameGroup.adminToken() }); },
    platformAdmin: function (method, path, data) { return platform(method, '/admin/' + path, data, { 'X-Admin-Token': GameGroup.adminToken() }); }
  };
})();
