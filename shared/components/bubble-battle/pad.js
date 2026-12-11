/* Shared library — waiting screen: bubble battle phone pad (衝過去 / 避開啊).
   The phone only sends batched counters; the TV runs the physics (engine.js). Same limits as the TV:
   push at most 2 per rolling second, dodge 0.9 s cooldown, batches at most every 250 ms.
   var pad = GNPad({ dash: el, dodge: el, send(push, dodge, seq) -> Promise, onError(e) });
   pad.enable(bool) — disabled while the game runs. */
(function () {
  'use strict';
  window.GNPad = function (o) {
    var PUSH_PER_SEC = 2, DODGE_CD = 900, SEND_MS = 250;
    var pushTimes = [], lastDodge = -1e9, pendPush = 0, pendDodge = 0, inFlight = false, lastSend = 0, sendT = 0, seq = 0, on = true;
    function schedule() {
      if (sendT || inFlight || !on || (!pendPush && !pendDodge)) return;
      sendT = setTimeout(flush, Math.max(0, lastSend + SEND_MS - Date.now()));
    }
    function flush() {
      sendT = 0;
      if (inFlight || !on || (!pendPush && !pendDodge)) return;
      var push = pendPush, dodge = pendDodge;
      pendPush = 0; pendDodge = 0;
      seq = Math.max(Date.now(), seq + 1);
      inFlight = true; lastSend = Date.now();
      o.send(push, dodge, seq).catch(function (e) { if (o.onError) o.onError(e); }).then(function () { inFlight = false; schedule(); });
    }
    function bounce(b, cls) { b.classList.remove(cls); void b.offsetWidth; b.classList.add(cls); }
    function act(kind) {
      if (!on) return false;
      var t = Date.now();
      if (kind === 'dash') {
        pushTimes = pushTimes.filter(function (x) { return t - x < 1000; });
        if (pushTimes.length >= PUSH_PER_SEC) { bounce(o.dash, 'is-wait'); return false; }
        pushTimes.push(t); pendPush++; bounce(o.dash, 'is-hit');
      } else {
        if (t - lastDodge < DODGE_CD) { bounce(o.dodge, 'is-wait'); return false; }
        lastDodge = t; pendDodge = 1; bounce(o.dodge, 'is-hit');
        o.dodge.classList.add('is-cooling'); setTimeout(function () { o.dodge.classList.remove('is-cooling'); }, DODGE_CD);
      }
      if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
      schedule();
      return true;
    }
    o.dash.addEventListener('pointerdown', function (e) { e.preventDefault(); act('dash'); });
    o.dodge.addEventListener('pointerdown', function (e) { e.preventDefault(); act('dodge'); });
    return {
      act: act,
      enable: function (v) { on = !!v; o.dash.disabled = !on; o.dodge.disabled = !on; if (!on) { pendPush = 0; pendDodge = 0; } }
    };
  };
})();
