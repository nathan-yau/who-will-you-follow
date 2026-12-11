/* 大電視 — helpers shared by this game's pages: the theme from the manifest, mode texts and the how-to slides
   (same text on the TV and in the admin). TV + host only: there is no phone page and no character picking. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // the TV follows the theme set in the manifest (the admin keeps the plain host look)
  var theme = window.GameNight && document.documentElement.hasAttribute('data-theme') ? GameNight.manifest('big-tv').then(function (m) { return GameNight.applyTheme(m.theme); }).catch(function () {}) : Promise.resolve();
  var MODES = {
    normal: { name: '普通', short: '講嘢、做動作都得', rule: '可以用講嘢同動作提示，但唔可以講答案入面嘅任何一個字，亦唔可以講人名。', ruleLines: ['可以用講嘢同動作提示', '但唔可以講答案入面嘅任何一個字，亦唔可以講人名'] }
  };
  var ORDER = ['normal'];
  var HOWTO = [
    { title: '大電視', body: '<p>2 至 8 隊對賽，每隊輪流玩。</p><p>每隊有<b>一啲人背住電視</b>，負責<b>估字</b>；</p><p>其他隊友望住電視上嘅字，</p><p>用<b>動作</b>或者<b>描述</b>幫佢哋估！</p><p>估中最多嘅隊伍<b>勝出</b>。</p>' },
    { title: '提示規則', body: '<p>提示嘅人<b>唔可以講答案入面任何一個字</b>，</p><p>亦<b>唔可以講任何人名</b>。</p><p>估字嘅人唔可以偷望電視！</p>' },
    { title: '犯規 = 作廢', body: '<p>講咗答案嘅字、講咗人名，</p><p>或者估字嘅人偷望電視——</p><p>呢條題目<b>作廢</b>，唔計分，換下一條！</p>' },
    { title: '回合同計分', body: '<p>每個回合每隊有自己一份題目，</p><p>題目有唔同類別，<b>隊與隊唔會重複</b>。</p><p>講嘢同動作都得；限時內估中最多條嘅隊伍贏。</p>' }
  ];
  /* TV scenery (files in games/big-tv/img/bg-<name>.jpg, 1024 x 576 stage coordinates):
     box = [x, y, w, h] where the question (picture on top, text below) and every TV screen is drawn; cat = [centre x, y] of the category label;
     card = a cream rounded card drawn behind the box (the audience scene has an empty sky, so the content gets its own card there) */
  var BGS = {
    audience: { name: '觀眾', box: [112, 6, 800, 472], cat: [30, 18], card: null, lay: { imgH: 400, txtTop: 380 } },
    tvframe: { name: '電視機', box: [296, 152, 396, 268], cat: [494, 440], card: null },
    stage: { name: '舞台', box: [130, 44, 764, 392], cat: [512, 444], card: null }
  };
  window.BT = {
    esc: esc, ready: theme, BGS: BGS, BG_ORDER: ['audience', 'tvframe', 'stage'],
    zhNum: function (n) { return ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n] || String(n); },
    bgUrl: function (k) { return '/games/big-tv/img/bg-' + (BGS[k] ? k : 'audience') + '.jpg'; },
    /* a picture question's image (served by the game API, long-cached; only the TV and the host ever get its id) */
    imgUrl: function (id) {
      if (!id) return '';
      // 'd:<question id>:<hash>' = a picture bundled with the game (static file), anything else = a host upload served by the API
      if (id.indexOf('d:') === 0) { var p = id.split(':'); return '/games/big-tv/data/img/' + encodeURIComponent(p[1]) + '.webp' + (p[2] ? '?v=' + p[2] : ''); }
      return window.WWYF ? WWYF.base + '/img/' + encodeURIComponent(id) : '';
    }, MODES: MODES, ORDER: ORDER, howto: HOWTO,
    modeName: function (m) { return (MODES[m] || {}).name || ''; },
    /* m:ss (whole seconds, rounded up) / m:ss.t for the race stopwatch */
    clock: function (ms, tenths) {
      ms = Math.max(0, ms);
      var s = tenths ? Math.floor(ms / 1000) : Math.ceil(ms / 1000), t = tenths ? Math.floor((ms % 1000) / 100) : 0;
      return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) + (tenths ? '.' + t : '');
    },
    reasonText: function (r) { return r === 'time' ? '時間到！' : r === 'clear' ? '全部題目完成！' : r === 'host' ? '提早結束' : ''; }
  };
})();
