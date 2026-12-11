/* Shared library — lamb easter egg: GNLamb.render(container, n, root) draws n walking lambs (max 20) in a row
   (two-frame walk cycle, artwork shared/components/lamb/lamb-walk1/2.webp; root = site root URL). */
(function () {
  'use strict';
  function render(box, n, root) {
    n = Math.max(0, Math.min(20, n | 0));
    if (box._n === n) return;
    box._n = n;
    var u = (root || '') + 'shared/components/lamb/';
    var h = '';
    for (var i = 0; i < n; i++) h += '<span class="gn-lamb" style="--i:' + i + '"><img class="f1" alt="" src="' + u + 'lamb-walk1.webp?v=1"><img class="f2" alt="" src="' + u + 'lamb-walk2.webp?v=1"></span>';
    box.innerHTML = h;
  }
  window.GNLamb = { render: render };
})();
