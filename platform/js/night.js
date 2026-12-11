/* Game night: which game the TV and the phones show, game manifests and themes.
   <script src=".../platform/js/night.js" data-game="who-will-you-follow" data-role="tv|phone"></script>
   (after api.js). On a game page it follows the host's game switch (admin 遊戲之夜): the X-Night header on every
   game API response says which game is active; when it changes the TV jumps to that game's TV page and a phone
   goes through the character page, which rejoins the new game with the same identity + character.
   GameNight.root        site root URL (works on Netlify, localhost and the GitHub Pages sub-path)
   GameNight.games()     -> Promise [manifest]   (games/registry.json order)
   GameNight.manifest(id)-> Promise manifest
   GameNight.applyTheme(spec) 'meadow@v1' -> <link> to shared/themes/meadow/v1/theme.css, <html data-theme="meadow">
   GameNight.active()    -> Promise active game id (GET /api/platform/night) */
(function () {
  'use strict';
  var me = document.currentScript;
  var ROOT = new URL('../../', me.src).href;
  var GAME = me.getAttribute('data-game') || '', ROLE = me.getAttribute('data-role') || '';
  var V = 1, reg = null, mans = {};
  function getJSON(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function registry() { return reg || (reg = getJSON(ROOT + 'games/registry.json?v=' + V)); }
  function manifest(id) {
    return mans[id] || (mans[id] = getJSON(ROOT + 'games/' + id + '/manifest.json?v=' + V).then(function (m) { m.base = ROOT + 'games/' + id + '/'; return m; }));
  }
  function games() { return registry().then(function (r) { return Promise.all(r.games.map(function (g) { return manifest(g.id); })); }); }
  function themeUrl(spec) {
    var p = String(spec || 'meadow@v1').split('@');
    return { name: p[0], url: ROOT + 'shared/themes/' + p[0] + '/' + (p[1] || 'v1') + '/theme.css' };
  }
  function applyTheme(spec) {
    var t = themeUrl(spec), id = 'gn-theme';
    var l = document.getElementById(id);
    document.documentElement.setAttribute('data-theme', t.name);
    if (l && l.getAttribute('href') === t.url) return Promise.resolve();
    return new Promise(function (res) {
      var n = document.createElement('link');
      n.rel = 'stylesheet'; n.href = t.url; n.id = id;
      n.onload = n.onerror = function () { if (l) l.remove(); res(); };
      document.head.appendChild(n);
      setTimeout(res, 1500);
    });
  }
  function active() {
    return window.WWYF ? WWYF.platform('GET', '/night').then(function (r) { return r.night.active; }) : Promise.resolve(null);
  }
  function go(id) {
    if (ROLE === 'tv') return manifest(id).then(function (m) { location.replace(m.base + m.entry.tv); });
    location.replace(ROOT + 'characters/?auto=1');
  }
  if (GAME && window.WWYF) {
    WWYF.onNight(function (a) { if (a && a !== GAME) go(a); });   // game pages poll their API anyway: no extra requests
  }
  window.GameNight = { root: ROOT, game: GAME, role: ROLE, games: games, manifest: manifest, registry: registry, applyTheme: applyTheme, themeUrl: themeUrl, active: active };
})();
