/* Shared library — confetti. GNConfetti.burst(container, n, colors?) drops n pieces over the container
   (absolute layer, removed after 4 s). Respects prefers-reduced-motion (no pieces). */
(function () {
  'use strict';
  var DEF = ['#f6c94c', '#ec8c7b', '#9fbedd', '#8db07c', '#f5ab9b', '#c9a7e8'];
  function burst(box, n, colors) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    colors = colors || DEF;
    var layer = document.createElement('div');
    layer.className = 'gn-confetti';
    for (var i = 0; i < (n || 60); i++) {
      var p = document.createElement('i');
      p.style.left = (Math.random() * 100).toFixed(1) + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = (Math.random() * 0.8).toFixed(2) + 's';
      p.style.animationDuration = (2 + Math.random() * 1.6).toFixed(2) + 's';
      p.style.setProperty('--dx', ((Math.random() - 0.5) * 160).toFixed(0) + 'px');
      p.style.setProperty('--rot', (Math.random() * 720 - 360).toFixed(0) + 'deg');
      layer.appendChild(p);
    }
    box.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 4500);
  }
  window.GNConfetti = { burst: burst };
})();
