/* Shared API client (platform). On Netlify the API is same-origin (/api); the GitHub Pages preview
   (github.io) calls the Netlify site directly (CORS is allowed there). Local testing: a page on localhost /
   127.0.0.1 uses same-origin /api, or ?api=<base url of /api> (remembered for the tab) for another local server.
   Each game's API lives at /api/<ns>/ — the script tag says which: <script src=".../api.js" data-api="undercover">
   (default "wwyf" = Who Will You Follow). WWYF.platform(...) calls /api/platform/ (game night, identity, roster).
   The player identity (id + token) is the game-night identity: the same for every game. */
(function () {
  'use strict';
  var NETLIFY = 'https://game-inventory.netlify.app';
  var me = document.currentScript;
  var SELF_ROOT = me ? new URL('../../', me.src).href : '/';   // site root (this file is platform/js/api.js)
  var NS = (me && me.getAttribute('data-api')) || 'wwyf';
  var ROOT = /\.github\.io$/.test(location.hostname) ? NETLIFY + '/api' : '/api';
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try {
      var q = new URLSearchParams(location.search).get('api');
      if (q) sessionStorage.setItem('wwyf.api', q.replace(/\/+$/, ''));
      var o = sessionStorage.getItem('wwyf.api');
      if (o) ROOT = o;
    } catch (e) {}
  }
  var BASE = ROOT + '/' + NS;
  var PKEY = 'wwyf.player';
  var nightFns = [], lastNight = null;

  function getPlayer() {
    try { var p = JSON.parse(localStorage.getItem(PKEY) || 'null'); return p && p.id && p.token ? p : null; } catch (e) { return null; }
  }
  function setPlayer(p) { try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch (e) {} }
  /* A game page calls this when the game no longer knows the player (removed, or the game's 新一場). The
     identity belongs to the whole game night, so it is only marked here; the character page asks the platform
     whether it is still valid (then it rejoins automatically) and forgets it only if the host removed the player. */
  function clearPlayer() { var p = getPlayer(); if (p) { p.stale = 1; setPlayer(p); } }
  function forgetPlayer() { try { localStorage.removeItem(PKEY); } catch (e) {} }

  function night(active) {
    if (!active || active === lastNight) return;
    lastNight = active;
    nightFns.forEach(function (fn) { try { fn(active); } catch (e) {} });
  }
  function call(base, method, path, data, headers) {
    // GETs carry no body -> no Content-Type, so a cross-origin GET (github.io -> netlify) stays a
    // "simple" request without a CORS preflight round trip
    var h = method === 'GET' ? {} : { 'Content-Type': 'application/json' };
    for (var k in headers || {}) h[k] = headers[k];
    return fetch(base + path, {
      method: method, headers: h, cache: 'no-store',
      body: method === 'GET' ? undefined : JSON.stringify(data || {})
    }).then(function (r) {
      night(r.headers.get('X-Night'));
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || ('HTTP ' + r.status)); e.status = r.status; e.code = j.error; throw e; }
        if (j && j.night && j.night.active) night(j.night.active);
        return j;
      });
    });
  }
  function request(method, path, data, headers) { return call(BASE, method, path, data, headers); }
  function platform(method, path, data, headers) { return call(ROOT + '/platform', method, path, data, headers); }
  function requestNs(ns, method, path, data, headers) { return call(ROOT + '/' + ns, method, path, data, headers); }
  function playerHeaders() {
    var p = getPlayer();
    return p ? { 'X-Player-Id': p.id, 'X-Player-Token': p.token } : {};
  }
  function adminToken() { try { return localStorage.getItem('wwyf.admin') || ''; } catch (e) { return ''; } }

  window.WWYF = {
    base: BASE, root: ROOT, ns: NS,
    getPlayer: getPlayer, setPlayer: setPlayer, clearPlayer: clearPlayer, forgetPlayer: forgetPlayer,
    request: request, platform: platform, requestNs: requestNs, playerHeaders: playerHeaders,
    onNight: function (fn) { nightFns.push(fn); if (lastNight) fn(lastNight); },
    get night() { return lastNight; },
    lobby: function () { return request('GET', '/lobby'); },
    /* join this page's game with the game-night identity (the character page creates the identity first) */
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
    /* shared character roster -> { characters: [{ id, name, tagline, custom, v, removed }] }
       (all = include removed ones, for showing players who already use them); offline: the base characters.json */
    roster: function (all) {
      return platform('GET', '/roster' + (all ? '?all=1' : '')).catch(function () {
        return fetch(SELF_ROOT + 'shared/characters/characters.json', { cache: 'no-cache' }).then(function (r) { return r.json(); });
      });
    },
    /* character artwork URL (any page depth). Host-added characters are served by the API (the site's _redirects
       rewrite on Netlify; the GitHub Pages preview has no rewrites, so it asks the Netlify API directly). */
    charImg: function (id, frame, c) {
      var f = encodeURIComponent(id) + '/' + (frame || 'stale1') + '.webp?v=';
      // host-added characters: ask the API directly (works on Netlify and on the GitHub Pages preview alike)
      if ((c && c.custom) || /^custom_/.test(id || '')) return ROOT + '/platform/char-img/' + f + 'c' + ((c && c.v) || 1);
      return SELF_ROOT + 'shared/characters/' + f + '6';
    },
    admin: function (method, path, data) { return request(method, '/admin/' + path, data, { 'X-Admin-Token': adminToken() }); },
    platformAdmin: function (method, path, data) { return platform(method, '/admin/' + path, data, { 'X-Admin-Token': adminToken() }); }
  };
})();
