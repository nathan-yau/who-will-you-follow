/* Platform hub (/): shows tonight's game (theme + title from its manifest) and the game library. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  Promise.all([GameNight.games(), GameNight.active().catch(function () { return null; })]).then(function (r) {
    var games = r[0], act = r[1] || (games[0] && games[0].id), m = null;
    games.forEach(function (g) { if (g.id === act) m = g; });
    $('hubGames').innerHTML = games.map(function (g) {
      return '<li class="' + (g.id === act ? 'is-on' : '') + '">' + esc(g.shortName || g.name) + '<small>' + esc(g.players.best || '') + '人 · ' + g.durationMin + '分鐘</small></li>';
    }).join('');
    if (!m) return;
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
})();
