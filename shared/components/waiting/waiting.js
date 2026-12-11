/* Shared library — waiting screen "bubble-battle@v1" (TV). Any game's TV can drop it into its 1024 x 576 stage:
   var w = GNWaiting({ stage, img(cid, frame), qr: url, titleHtml, sub, empty });
   w.update(state)  state = { joined, players: [{ id, characterId, push, dodge }] } (push/dodge = running totals)
   w.show(bool)     hidden while the game runs (the physics loop stops too).
   Needs bubble-battle/engine.js + bubble.css + waiting/waiting.css; colours come from the theme (--gn-*). */
(function () {
  'use strict';
  window.GNWaiting = function (o) {
    var W = 1024, H = 576;
    var box = document.createElement('div');
    box.className = 'gn-wait';
    box.innerHTML =
      '<div class="tv-field" aria-hidden="true"><div class="tv-shadows"></div><div class="tv-bubbles"></div><div class="tv-fx"></div></div>' +
      '<p class="gn-wait__empty">' + (o.empty || '用手機選好角色，就會在這裡出現喔！') + '</p>' +
      (o.qr ? '<figure class="gn-wait__qr"><img src="' + o.qr + '" alt="加入遊戲 QR code" draggable="false" /><figcaption>掃碼加入</figcaption></figure>' : '') +
      '<section class="gn-wait__banner" aria-live="polite"><div class="gn-wait__t">' + (o.titleHtml || '') + '</div>' +
      '<p class="gn-wait__sub">' + (o.sub || '等齊所有玩家，一齊開始遊戲！') + '</p>' +
      '<p class="gn-wait__n">已加入 <b>0</b></p></section>';
    o.stage.appendChild(box);
    var q = function (s) { return box.querySelector(s); };
    var BE = BubbleEngine({ bubLayer: q('.tv-bubbles'), shLayer: q('.tv-shadows'), fxLayer: q('.tv-fx'), img: o.img });
    var bubbles = BE.bubbles, slotOf = BE.slotOf, joined = -1, on = true;
    function update(s) {
      var t = BE.now(), list = (s.players || []).slice(), seen = {};
      BE.order = list.map(function (p) { return p.id; });
      list.forEach(function (p) { seen[p.id] = 1; });
      for (var id in bubbles) if (!seen[id]) { BE.removeBubble(bubbles[id]); delete bubbles[id]; delete slotOf[id]; }
      BE.assignSlots(list);
      var n = Math.max(1, list.length);
      BE.baseR = Math.max(34, Math.min(BE.R0, Math.sqrt(0.30 * (W * (H - 130)) / (n * Math.PI))));
      list.forEach(function (p) {
        var b = bubbles[p.id];
        if (!b) { b = bubbles[p.id] = BE.makeBubble(p); b.lastPush = p.push || 0; b.lastDodge = p.dodge || 0; return; }
        if (p.characterId !== b.cid) BE.setChar(b, p.characterId);
        var push = p.push || 0, dodge = p.dodge || 0;
        if (push < b.lastPush || dodge < b.lastDodge) { b.lastPush = push; b.lastDodge = dodge; return; }
        if (on && !b.popped) BE.queueInput(b, push - b.lastPush, dodge > b.lastDodge ? 1 : 0, t);
        b.lastPush = push; b.lastDodge = dodge;
      });
      var j = s.joined != null ? s.joined : list.length;
      if (j !== joined) { joined = j; var c = q('.gn-wait__n b'); c.textContent = String(j); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
      q('.gn-wait__empty').hidden = list.length > 0;
    }
    function show(v) {
      v = !!v;
      if (v === on) return;
      on = v; box.hidden = !v;
      if (v) { BE.resetClock(); BE.startLoop(); } else BE.stopLoop();
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) BE.resetClock(); });
    return { update: update, show: show, engine: BE, el: box, get shown() { return on; } };
  };
})();
