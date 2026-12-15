/* Shared library — lobby with selectable warm-up (TV). Any game's TV can drop it into its 1024 x 576 stage:
   var w = GNWaiting({ stage, img(cid, frame), qr: url, titleHtml, sub, empty });
   w.update(state, requestStart) feeds the shared warm-up host. w.show(false)
   stops the transport and engine, including when the game shows instructions. */
(function () {
  'use strict';
  window.GNWaiting = function (o) {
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
    var host = GNWarmup.tv({ bubLayer: q('.tv-bubbles'), shLayer: q('.tv-shadows'), fxLayer: q('.tv-fx'), img: o.img });
    var joined = -1, on = true;
    function update(s, sent) {
      if (!on) return;
      host.update(s, sent);
      var list = s.players || [];
      var j = s.joined != null ? s.joined : list.length;
      if (j !== joined) { joined = j; var c = q('.gn-wait__n b'); c.textContent = String(j); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
      q('.gn-wait__empty').hidden = list.length > 0;
    }
    function show(v) {
      v = !!v;
      if (v === on) return;
      on = v; box.hidden = !v;
      if (!v) host.stop();
    }
    return { update: update, show: show, get engine() { return host.engine; }, host: host, el: box, get shown() { return on; } };
  };
})();
