/* Lobby: shows the joined player's character and the live player count. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var me = window.WWYF && WWYF.getPlayer();
  if (!me) { window.location.replace(GameGroup.url('../../../characters/')); return; }

  var chars = {};
  var shown = null;
  var lastCount = -1;
  var img = WWYF.charImg;

  function show(id) {
    if (!id || id === shown) return;
    shown = id;
    $('f1').src = img(id, 'stale1');
    $('f2').src = img(id, 'stale2');
    var c = chars[id] || {};
    $('f1').alt = c.name || '';
    $('nameText').textContent = c.name || '';
  }

  // One filled dot per joined player; dots shrink and wrap (up to 3 rows) as the count grows.
  var ROW_W = 288, ROW_H = 30, MAX_D = 15.4;
  function renderDots(n) {
    var row = $('playerDots');
    var d = MAX_D;
    for (var rows = 1; rows <= 3; rows++) {
      d = Math.min(MAX_D, ROW_W / Math.ceil(n / rows), ROW_H / rows);
      if (d >= 9 || rows === 3) break;
    }
    row.style.setProperty('--d', d.toFixed(2));
    var have = row.children.length;
    for (var i = have; i < n; i++) {
      var dot = document.createElement('i');
      if (have) dot.className = 'new';
      row.appendChild(dot);
    }
    while (row.children.length > n) row.removeChild(row.lastChild);
  }
  function setCount(n) {
    n = Math.max(0, n | 0);
    if (n === lastCount) return;
    var b = $('joined');
    b.textContent = n;
    if (lastCount >= 0) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    lastCount = n;
    renderDots(n);
  }

  var polling = false;
  function poll() {
    if (polling) return;
    polling = true;
    var sent = performance.now();
    return WWYF.me().then(function (r) {
      // 身份揭曉: once the host has started the stage, the phone moves to the identity page (and stays there)
      // (already seen + the TV on a round screen: straight to the round page)
      if (r.revealed) {
        controls.exit(true);
        pad.stop();
        window.location.replace(GameGroup.url(r.seen && r.round ? '../round/' : '../identity/'));
        return;
      }
      show(r.player.characterId);
      if (r.player.characterId !== me.characterId) { me.characterId = r.player.characterId; WWYF.setPlayer(me); }
      setCount(r.joined);
      setStarted(r.phase === 'started', r.screen === 'howto');
      pad.update(r, sent);
    }).catch(function (e) {
      if (e.status === 404 || e.status === 401) {
        WWYF.clearPlayer();
        window.location.replace(GameGroup.url('../../../characters/?removed=1'));
      }
      // other errors: keep the last known count and retry on the next poll
    }).finally(function () { polling = false; });
  }

  var started = false;

  var howtoOn = false;
  // howto = the TV is showing 玩法說明 (before 身份揭曉): the game counts as started, phones just point at the TV
  function setStarted(v, howto) {
    v = !!v; howto = v && !!howto;
    if (v === started && howto === howtoOn) return;
    started = v; howtoOn = howto;
    document.body.classList.toggle('is-howto', howto);
    document.body.classList.toggle('is-started', v);
    $('wait').innerHTML = howto ? '請睇 TV 玩法說明' : v ? '遊戲已開始！' : '等待其他玩家加入<span class="lb-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>';
    $('hint').textContent = howto ? '主持人會逐頁講解玩法，請留意 TV！' : v ? '請看 TV，留意主持人的指示！' : '當所有人準備好後，遊戲就會開始！';
    if (v) { controls.exit(false); pad.stop(); }
  }

  var controls = GNBattlePhone($('pad'), {
    avatar: img,
    name: function (id) { return (chars[id] || {}).name || ''; },
    onVisibility: function (_, quiet) { $('quietHint').hidden = !quiet; },
    onError: function (e) {
      if (e.status === 409 && e.code === 'started') setStarted(true);
      if (e.status === 404 || e.status === 401) {
        WWYF.clearPlayer(); window.location.replace(GameGroup.url('../../../characters/?removed=1'));
      }
    }
  });
  var pad = GNWarmup.phone(controls);
  window.sendMiniGameAction = pad.act;

  WWYF.onRoster(function (d, namesChanged) {
    if (!namesChanged) return;
    d.characters.forEach(function (c) { chars[c.id] = c; });
    shown = null; show(me.characterId);
  });

  poll();
  // status poll every 3 s (also acts as the heartbeat) + explicit heartbeat every 5 s while hidden tabs skip polls
  setInterval(function () { if (!document.hidden) poll(); }, 3000);
  setInterval(function () { if (document.hidden) WWYF.heartbeat().catch(function () {}); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
})();
