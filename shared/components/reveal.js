/* Shared library — reveal animation. GNReveal.flip(el) plays a card flip on an element that has a
   .gn-flip__front and .gn-flip__back child (adds .is-flipped); GNReveal.pop(el) = a bouncy entrance;
   GNReveal.stamp(el, text) puts a rubber stamp (e.g. 臥底 / 平民) on top of el. */
(function () {
  'use strict';
  function flip(el) { el.classList.remove('is-flipped'); void el.offsetWidth; el.classList.add('is-flipped'); }
  function pop(el) { el.classList.remove('gn-pop'); void el.offsetWidth; el.classList.add('gn-pop'); }
  function stamp(el, text, kind) {
    var s = el.querySelector('.gn-stamp');
    if (!s) { s = document.createElement('span'); el.appendChild(s); }
    s.className = 'gn-stamp' + (kind ? ' gn-stamp--' + kind : '');
    s.textContent = text;
  }
  window.GNReveal = { flip: flip, pop: pop, stamp: stamp };
})();
