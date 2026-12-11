/* 大電視 — idle animation on the waiting screens (cover / 準備開始 and the next-team 準備 screen).
   Uses the game's own character sprites (shared/characters/character_XX/{running1,running2,stale1,stale2,hit1,hit2}.webp).
   Each character runs back and forth along the bottom (running1 / running2 as a two-frame animation, mirrored when it turns),
   sometimes stops and idles (stale1 / stale2), and now and then does a playful hit pose (hit1 / hit2).
   Decoration only. prefers-reduced-motion: the characters just stand there (stale1), nothing moves. */
(function () {
  'use strict';
  var root = document.getElementById('idle');
  if (!root) return;
  var BASE = '../../../shared/characters/';
  var POSES = ['stale1', 'stale2', 'running1', 'running2', 'hit1', 'hit2'];
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var chars = Array.prototype.map.call(root.querySelectorAll('.bt-idle__ch'), function (el, i) {
    return { el: el, img: el.querySelector('img'), id: el.getAttribute('data-ch'), x: 0, dir: i % 2 ? -1 : 1, mode: 'run', until: 0, frame: 0, frameAt: 0, speed: 62 + i * 9, src: '' };
  });
  var W = 1024, running = false, raf = 0, last = 0, started = false;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function setSrc(c, pose) {
    var s = BASE + c.id + '/' + pose + '.webp';
    if (c.src !== s) { c.src = s; c.img.src = s; }
  }
  function place(c) {
    c.el.style.transform = 'translateX(' + c.x.toFixed(1) + 'px)';
    c.img.style.transform = c.dir < 0 ? 'scaleX(-1)' : 'scaleX(1)';
  }
  function size() {
    var w = chars[0] && chars[0].el.offsetWidth || 118;
    return w;
  }
  function reset() {
    var w = size(), n = chars.length;
    chars.forEach(function (c, i) {
      c.x = 40 + (W - 80 - w) * (i + 0.5) / n - w / 2 + rnd(-20, 20);
      c.x = Math.max(8, Math.min(W - w - 8, c.x));
      c.dir = i % 2 ? -1 : 1;
      c.mode = 'run'; c.until = performance.now() + rnd(2500, 6000);
      c.frame = 0; c.frameAt = 0;
      setSrc(c, 'running1'); place(c);
    });
  }
  function still() {   // reduced motion: stand in a row, idle pose
    var w = size(), n = chars.length;
    chars.forEach(function (c, i) {
      c.x = 40 + (W - 80 - w) * (i + 0.5) / n - w / 2; c.dir = 1;
      setSrc(c, 'stale1'); place(c);
    });
  }
  function step(now) {
    raf = 0;
    if (!running) return;
    var dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
    var w = size();
    chars.forEach(function (c) {
      if (now >= c.until) {
        // choose what to do next
        if (c.mode === 'run') {
          var r = Math.random();
          if (r < 0.62) { c.mode = 'idle'; c.until = now + rnd(1800, 3600); }
          else if (r < 0.82) { c.mode = 'hit'; c.until = now + rnd(1400, 2200); }
          else { c.dir = -c.dir; c.until = now + rnd(2500, 6000); }
        } else {
          c.mode = 'run'; c.until = now + rnd(3000, 7000);
          if (Math.random() < 0.5) c.dir = -c.dir;
        }
        c.frame = 0; c.frameAt = now;
      }
      if (c.mode === 'run') {
        c.x += c.dir * c.speed * dt;
        if (c.x <= 8) { c.x = 8; c.dir = 1; }
        if (c.x >= W - w - 8) { c.x = W - w - 8; c.dir = -1; }
        if (now - c.frameAt > 170) { c.frame ^= 1; c.frameAt = now; }
        setSrc(c, c.frame ? 'running2' : 'running1');
      } else if (c.mode === 'idle') {
        if (now - c.frameAt > 650) { c.frame ^= 1; c.frameAt = now; }
        setSrc(c, c.frame ? 'stale2' : 'stale1');
      } else {
        if (now - c.frameAt > 380) { c.frame ^= 1; c.frameAt = now; }
        setSrc(c, c.frame ? 'hit2' : 'hit1');
      }
      place(c);
    });
    raf = requestAnimationFrame(step);
  }
  function sync() {
    var show = !root.hidden;
    if (show && !started) {
      started = true;
      chars.forEach(function (c) { POSES.forEach(function (p) { var im = new Image(); im.src = BASE + c.id + '/' + p + '.webp'; }); });
    }
    if (show && reduced && reduced.matches) { running = false; still(); return; }
    if (show && !running) { running = true; reset(); last = performance.now(); raf = requestAnimationFrame(step); }
    if (!show && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  }
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  if (reduced && reduced.addEventListener) reduced.addEventListener('change', sync);
  sync();

  window.BT_IDLE = {
    get chars() { return chars.map(function (c) { return { id: c.id, x: c.x, dir: c.dir, mode: c.mode, src: c.img.getAttribute('src'), flip: c.img.style.transform }; }); },
    get running() { return running; }
  };
})();
