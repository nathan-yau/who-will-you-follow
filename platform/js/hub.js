/* Platform hub (/): shows tonight's game (theme + title from its manifest) and the game library. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* TV + host only game (manifest usesPhones: false): no 角色選擇, just the notice */
  function noPhone(m) {
    var btn = document.querySelector('.intro .btn');
    if (btn) btn.hidden = true;
    var intro = document.querySelector('.intro');
    if (intro && !document.getElementById('hubNoPhone')) {
      var p = document.createElement('p');
      p.id = 'hubNoPhone'; p.className = 'hub__nophone'; p.setAttribute('role', 'status');
      p.textContent = m.phoneNotice || '呢隻遊戲唔使用手機，睇電視就得';
      intro.appendChild(p);
    }
  }
  Promise.all([GameNight.games(), GameNight.active().catch(function () { return null; })]).then(function (r) {
    var games = r[0], act = r[1] || (games[0] && games[0].id), m = null;
    games.forEach(function (g) { if (g.id === act) m = g; });
    $('hubGames').innerHTML = games.map(function (g) {
      return '<li class="' + (g.id === act ? 'is-on' : '') + '">' + esc(g.shortName || g.name) + '<small>' + esc(g.players.best || '') + '人 · ' + g.durationMin + '分鐘</small></li>';
    }).join('');
    if (!m) return;
    if (m.usesPhones === false) noPhone(m);
    $('hubGame').textContent = m.name;
    document.title = '遊戲之夜 · ' + m.name;
    GameNight.applyTheme(m.theme);
    fetch(m.base + (m.title || 'title.html'), { cache: 'no-cache' }).then(function (x) { return x.ok ? x.text() : ''; }).then(function (h) {
      var tb = document.querySelector('.title-block');
      if (!h || !tb) return;
      var sparks = tb.querySelectorAll('.deco');
      tb.innerHTML = h;
      for (var i = sparks.length - 1; i >= 0; i--) tb.insertBefore(sparks[i], tb.firstChild);
    }).catch(function () {});
  }).catch(function () {});
  /* client-only apps (games/registry.json "apps", e.g. 隨機抽相): a plain link next to TV 畫面 / 主持人; they are not games of the night */
  GameNight.registry().then(function (r) {
    var ids = (r && r.apps || []).map(function (a) { return a.id; });
    return Promise.all(ids.map(function (id) { return GameNight.manifest(id).catch(function () { return null; }); }));
  }).then(function (apps) {
    var box = document.querySelector('.hub__links');
    if (!box) return;
    apps.filter(Boolean).forEach(function (m) {
      var sep = document.createElement('span'); sep.setAttribute('aria-hidden', 'true'); sep.textContent = '·';
      var a = document.createElement('a'); a.href = m.base + ((m.entry && m.entry.app) || 'index.html'); a.textContent = m.shortName || m.name;
      box.appendChild(sep); box.appendChild(a);
    });
  }).catch(function () {});
})();
