/* Shared library — how-to slides with autoplay (TV). The host pages through them from the admin; with autoplay
   the server sends { page, pages, auto: { sec, at, start }, t } and every TV computes the page locally from the
   same clock, with a progress bar. var h = GNHowto(el, slides) — slides = [{ title, body (html) }];
   h.show(state) / h.hide(). */
(function () {
  'use strict';
  window.GNHowto = function (el, slides) {
    var skew = 0, st = null, raf = 0, shown = -1;
    el.innerHTML = '<div class="gn-howto__card"><p class="gn-howto__n"></p><h2 class="gn-howto__t"></h2><div class="gn-howto__b"></div></div><div class="gn-howto__bar"><i></i></div>';
    var n = el.querySelector('.gn-howto__n'), t = el.querySelector('.gn-howto__t'), b = el.querySelector('.gn-howto__b'), bar = el.querySelector('.gn-howto__bar'), fill = bar.querySelector('i');
    function cur() {
      if (!st) return { page: 0, frac: 0 };
      if (!st.auto) return { page: st.page, frac: 0 };
      var now = Date.now() + skew, per = st.auto.sec * 1000, k = Math.max(0, now - st.auto.at);
      return { page: (st.auto.start + Math.floor(k / per)) % slides.length, frac: (k % per) / per };
    }
    function draw() {
      var c = cur();
      if (c.page !== shown) {
        shown = c.page;
        var s = slides[c.page] || {};
        n.textContent = (c.page + 1) + ' / ' + slides.length;
        t.textContent = s.title || '';
        b.innerHTML = s.body || '';
        el.classList.remove('is-in'); void el.offsetWidth; el.classList.add('is-in');
      }
      bar.hidden = !(st && st.auto);
      fill.style.transform = 'scaleX(' + c.frac.toFixed(3) + ')';
      raf = st && st.auto ? requestAnimationFrame(draw) : 0;
    }
    return {
      show: function (s) { if (s && s.t) skew = s.t - Date.now(); st = s; el.hidden = false; cancelAnimationFrame(raf); draw(); },
      hide: function () { st = null; shown = -1; el.hidden = true; cancelAnimationFrame(raf); raf = 0; },
      get page() { return cur().page; }
    };
  };
})();
