/* Shared library — countdown. GNCountdown.text(ms) -> "0:45"; GNCountdown.bind(el, getRemainMs) ticks the element
   every 250 ms (adds .is-low at <= 5 s, .is-done at 0). getRemainMs returns null for "no time limit" (shows 不限時). */
(function () {
  'use strict';
  function text(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function bind(el, get) {
    var t = setInterval(tick, 250);
    function tick() {
      var ms = get();
      if (ms == null) { el.textContent = '不限時'; el.classList.remove('is-low', 'is-done'); return; }
      el.textContent = text(ms);
      el.classList.toggle('is-low', ms > 0 && ms <= 5000);
      el.classList.toggle('is-done', ms <= 0);
    }
    tick();
    return { stop: function () { clearInterval(t); }, tick: tick };
  }
  /* server sends "remain" (ms) with its own clock: keep a local deadline from the arrival time */
  function deadline(remain) { return remain == null ? null : Date.now() + remain; }
  window.GNCountdown = { text: text, bind: bind, deadline: deadline };
})();
