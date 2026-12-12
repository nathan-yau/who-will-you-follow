/* 隨機抽相 — everything runs in this page: the photos are read from the chosen folder / files with the browser's own file APIs and are
   NEVER uploaded (there is no server for this app). Picking: the winner is chosen first (crypto random), then a shuffle of small
   thumbnails slows down and lands on it, and the full photo is shown contained (not cropped). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|jfif)$/i;
  var CHAR_L = '../../shared/characters/character_02/', CHAR_R = '../../shared/characters/character_09/';
  var photos = [];          // [{ file, name }]
  var drawn = {};           // index -> true (already picked)
  var noRepeat = true, busy = false, thumbs = {}, fullUrl = null, curIdx = -1, anim = 0;

  /* ---------- sprites: idle (stale) / running while shuffling ---------- */
  var frame = 0, mode = 'idle';
  function sprites() {
    frame = (frame + 1) % 2;
    var f = (mode === 'run' ? 'running' : 'stale') + (frame + 1) + '.webp';
    $('chL').src = CHAR_L + f; $('chR').src = CHAR_R + f;
  }
  var spriteT = 0;
  function setMode(m) { mode = m; clearInterval(spriteT); sprites(); spriteT = setInterval(sprites, m === 'run' ? 130 : 800); }
  setMode('idle');

  function rnd(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  function setState(s) { $('pp').setAttribute('data-state', s); }
  function isImg(f) { return (f.type && f.type.indexOf('image/') === 0) || IMG_EXT.test(f.name || ''); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- load photos ---------- */
  function setPhotos(files) {
    var list = Array.prototype.filter.call(files, function (f) { return isImg(f) && f.name.charAt(0) !== '.'; });
    Object.keys(thumbs).forEach(function (k) { URL.revokeObjectURL(thumbs[k]); });
    if (fullUrl) URL.revokeObjectURL(fullUrl);
    thumbs = {}; fullUrl = null; curIdx = -1; drawn = {}; anim++;
    photos = list.map(function (f) { return { file: f, name: f.name }; });
    $('img').hidden = true; $('img').removeAttribute('src'); $('bad').hidden = true;
    $('empty').hidden = photos.length > 0; $('frame').className = 'pp-frame';
    setState(photos.length ? 'ready' : 'empty');
    if (!photos.length) {
      $('empty').querySelector('.pp-empty__t').textContent = files.length ? '揀咗嘅嘢入面冇相片' : '揀一個放相片嘅資料夾';
      $('empty').querySelector('.pp-empty__s').textContent = files.length ? '請揀一個淨係有相片嘅資料夾，或者直接揀幾張相' : '相片只喺你部機讀取，唔會上載去任何地方';
    }
    refresh(photos.length ? '揀好喇，撳「抽一張」！' : '');
  }
  function left() { return photos.length - Object.keys(drawn).length; }
  function refresh(extra) {
    var n = photos.length;
    $('info').textContent = !n ? '未揀相片' : extra || ('共 ' + n + ' 張' + (noRepeat ? ' · 未抽 ' + left() + ' 張' : ''));
    $('bGo').disabled = !n || busy; $('bReset').disabled = !n || busy || !Object.keys(drawn).length;
    $('bDir').disabled = busy; $('bFiles').disabled = busy;
  }
  function walk(dir, out, depth) {
    var it = dir.entries(), step = function () {
      return it.next().then(function (r) {
        if (r.done) return;
        var h = r.value[1];
        if (h.kind === 'file') {
          if (!IMG_EXT.test(h.name)) return step();
          return h.getFile().then(function (f) { out.push(f); }).then(step);
        }
        return depth < 3 ? walk(h, out, depth + 1).then(step) : step();
      });
    };
    return step();
  }
  var HAS_DIR = typeof window.showDirectoryPicker === 'function';
  $('hint').hidden = HAS_DIR;
  $('bDir').addEventListener('click', function () {
    if (!HAS_DIR) { $('inDir').click(); return; }
    window.showDirectoryPicker({ mode: 'read' }).then(function (dir) {
      var out = []; $('info').textContent = '讀取緊…';
      return walk(dir, out, 0).then(function () { setPhotos(out); });
    }).catch(function (e) { if (!e || e.name !== 'AbortError') { $('info').textContent = '讀取唔到呢個資料夾，試吓「揀相片」'; } else refresh(); });
  });
  $('bFiles').addEventListener('click', function () { $('inFiles').click(); });
  $('inDir').addEventListener('change', function () { var f = this.files; if (f && f.length) setPhotos(f); this.value = ''; });
  $('inFiles').addEventListener('change', function () { var f = this.files; if (f && f.length) setPhotos(f); this.value = ''; });

  /* ---------- thumbnails (small, so the shuffle is smooth even with big phone photos) ---------- */
  function makeThumb(i) {
    if (thumbs[i]) return Promise.resolve(thumbs[i]);
    var file = photos[i].file;
    var draw = function (src, w, h) {
      var k = Math.min(1, 360 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      return new Promise(function (res) { c.toBlob(function (b) { if (!b) return res(null); thumbs[i] = URL.createObjectURL(b); res(thumbs[i]); }, 'image/jpeg', 0.72); });
    };
    var viaImg = function () {
      return new Promise(function (res) {
        var u = URL.createObjectURL(file), im = new Image();
        im.onload = function () { draw(im, im.naturalWidth, im.naturalHeight).then(function (t) { URL.revokeObjectURL(u); res(t); }); };
        im.onerror = function () { URL.revokeObjectURL(u); res(null); };
        im.src = u;
      });
    };
    if (window.createImageBitmap) {
      return createImageBitmap(file).then(function (bm) { return draw(bm, bm.width, bm.height).then(function (t) { if (bm.close) bm.close(); return t; }); }).catch(viaImg);
    }
    return viaImg();
  }

  /* ---------- the pick ---------- */
  function pool() {
    var all = photos.map(function (_, i) { return i; });
    if (!noRepeat) return all;
    var rest = all.filter(function (i) { return !drawn[i]; });
    return rest;
  }
  function showImg(src, cls) {
    var im = $('img'); im.hidden = false; $('empty').hidden = true; $('bad').hidden = true;
    im.className = 'pp-img'; im.src = src;
    if (cls) { void im.offsetWidth; im.classList.add(cls); }
  }
  function go() {
    if (busy || !photos.length) return;
    var p = pool(), notice = '';
    if (!p.length) { drawn = {}; p = pool(); notice = '全部都抽晒，重新洗牌！'; }
    var win = p[rnd(p.length)], mine = ++anim;
    busy = true; setState('spin'); setMode('run'); $('frame').className = 'pp-frame is-spin'; refresh('抽緊…');
    // decoys: other photos for the shuffle (up to 20), the winner is the last frame
    var others = photos.map(function (_, i) { return i; }).filter(function (i) { return i !== win; });
    for (var a = others.length - 1; a > 0; a--) { var b = rnd(a + 1), t = others[a]; others[a] = others[b]; others[b] = t; }
    others = others.slice(0, 20);
    Promise.all(others.concat([win]).map(makeThumb)).then(function (urls) {
      if (mine !== anim) return;
      var seq = urls.slice(0, -1).filter(Boolean), last = urls[urls.length - 1];
      var steps = seq.length ? Math.min(22, Math.max(10, seq.length + 4)) : 0, k = 0, seqIdx = 0;
      var frames = [];
      for (k = 0; k < steps; k++) frames.push(seq[(seqIdx++) % seq.length]);
      frames.push(last);
      if (!last) frames.pop();
      var i = 0;
      (function next() {
        if (mine !== anim) return;
        if (i >= frames.length) return land(win, mine, notice);
        var u = frames[i], n = frames.length;
        showImg(u, 'is-tick'); $('img').classList.add('is-spin');
        var d = 55 + 380 * Math.pow(i / Math.max(1, n - 1), 2.3);   // starts fast, slows down, then lands
        i++; setTimeout(next, d);
      })();
    });
  }
  function land(idx, mine, notice) {
    var u = URL.createObjectURL(photos[idx].file), old = fullUrl, im = new Image();
    var done = function (ok) {
      if (mine !== anim) { URL.revokeObjectURL(u); return; }
      fullUrl = u; if (old) URL.revokeObjectURL(old);
      drawn[idx] = true; curIdx = idx; busy = false; setMode('idle');
      if (!ok) { $('bad').hidden = false; }
      else showImg(u, 'is-win');
      $('frame').className = 'pp-frame is-win'; setState('win');
      refresh((notice ? notice + ' ' : '') + '第 ' + (Object.keys(drawn).length) + ' 張：' + photos[idx].name);
    };
    im.onload = function () { done(true); }; im.onerror = function () { done(false); };
    im.src = u;
  }
  $('bGo').addEventListener('click', go);
  $('bReset').addEventListener('click', function () { drawn = {}; refresh('已重新洗牌，全部相片都可以再抽'); });
  $('seg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-rep]'); if (!b) return;
    noRepeat = b.getAttribute('data-rep') === '1';
    Array.prototype.forEach.call($('seg').querySelectorAll('[data-rep]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    refresh();
  });
  document.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && e.target === document.body) { e.preventDefault(); go(); } });
  refresh();
})();
