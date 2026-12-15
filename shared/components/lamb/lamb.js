/* Shared library — GNLamb.render(container, n) draws up to 20 walking lambs
   with the two walk frames supplied by the active theme. */
(function () {
  'use strict';
  function render(box, n) {
    n = Math.max(0, Math.min(20, n | 0));
    if (box._n === n) return;
    box._n = n;
    var h = '';
    for (var i = 0; i < n; i++) h += '<span class="gn-lamb" style="--i:' + i + '"><img class="f1" alt="" data-gn-asset="lamb-walk1"><img class="f2" alt="" data-gn-asset="lamb-walk2"></span>';
    box.innerHTML = h;
    GameTheme.sync(box);
  }
  window.GNLamb = { render: render };
})();
