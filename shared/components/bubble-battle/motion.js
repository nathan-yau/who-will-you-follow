/* Shared TV and controller atlas player. The caller supplies simulation time
   for canvas avatars. Base clips occupy a row each. Adventure poses pack
   across rows to fit longer clips in the same six-column texture. */
(function () {
  'use strict';

  var clips = { idle: 210, run: 72, dash: 58, dodge: 54, jump: 106, kick: 68,
    cast: 82, hit: 80, win: 114, fall: 90, guard: 96 };
  var frames = 6, actions = Object.freeze(Object.keys(clips));
  var script = typeof document !== 'undefined' && document.currentScript;
  var root = script && script.src ? new URL('../../characters/motion-v2/', script.src).href :
    '/shared/characters/motion-v2/';

  function duration(action) {
    return clips[action] ? clips[action] * frames : adventureClips[action].duration;
  }
  // Use the original clock for both clips. The occasional greeting begins
  // on an exact win-frame boundary and never shifts the idle cadence.
  var greetAt = 7 * duration('win'), greetCycle = greetAt + duration('win');
  function idleAction(ms, still) {
    return !still && ms >= 0 && ms % greetCycle >= greetAt ? 'win' : 'idle';
  }
  function frameAt(action, elapsed, still) {
    if (adventureClips[action]) return adventureFrame(action, elapsed, still);
    return still ? (action === 'idle' || action === 'run' ? 0 : 3) :
      Math.floor(Math.max(0, elapsed) / clips[action]) % frames;
  }

  // Each avatar holds its current sheet. A weak index lets classic run, hit
  // and idle images share it without pinning old costumes after a switch.
  var avatars = new WeakMap(), sheets = new Map();
  // Decode as assets arrive. Pace first texture uploads across frames when a
  // whole roster arrives at once. The game can keep showing the normal icon while waiting.
  var waiting = [], scheduled = false, warm;
  function flush() {
    scheduled = false;
    if (!waiting.length) return;
    var job = waiting.shift();
    try {
      if (!warm) {
        var tile = document.createElement('canvas');
        tile.width = tile.height = 72;
        warm = tile.getContext('2d');
      }
      warm.clearRect(0, 0, 72, 72);
      warm.drawImage(job.bitmap, 0, 0, job.cell, job.cell, 0, 0, 72, 72);
    } catch (_) {
      // Warming is optional on devices that temporarily lose a canvas.
    } finally {
      job.resolve(job.bitmap);
      if (waiting.length) schedule();
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    if (document.hidden) setTimeout(flush, 24);
    else requestAnimationFrame(flush);
  }
  function warmBitmap(bitmap, cell) {
    if (typeof requestAnimationFrame === 'undefined') return bitmap;
    return new Promise(function (resolve) {
      waiting.push({bitmap: bitmap, cell: cell, resolve: resolve});
      schedule();
    });
  }
  function decode(image, url) {
    image.decoding = 'async';
    if (image.decode) { image.src = url; return image.decode(); }
    return new Promise(function (resolve, reject) {
      image.onload = resolve; image.onerror = reject;
      image.src = url;
    });
  }
  // One shared retry per sheet, independent of animation and draw frequency.
  // A new URL bypasses a cached error. Invalid dimensions never reach this path.
  async function loadAtlas(url) {
    var image = new Image();
    try {
      await decode(image, url);
    } catch (_) {
      await new Promise(function (resolve) { setTimeout(resolve, 500); });
      image = new Image();
      await decode(image, url + '&retry=1');
    }
    return image;
  }
  // Preload the second sheet only in adventure, after the main sheet.
  // The other seven modes never fetch or decode a second sheet.
  // Cumulative end times in ms. Contact is the very first frame of push
  // and toss. Airborne time is driven by vertical speed in the simulation:
  // the first pose includes 38 ms and the final one is visible by 514 ms.
  var slots = 0;
  function clip(ends, still, loop) {
    var info = { offset: slots, ends: Object.freeze(ends), duration: ends[ends.length - 1],
      still: still, loop: !!loop };
    slots += ends.length;
    return Object.freeze(info);
  }
  var adventureClips = Object.freeze({
    duck:    clip([90, 190, 343, 487, 645, 780], 3, true),
    push:    clip([53, 88, 116, 144, 177, 207, 236, 272, 318], 0),
    carry:   clip([94, 183, 297, 391, 480, 594], 2, true),
    toss:    clip([56, 90, 122, 153, 198, 234, 271, 309, 354], 0),
    carried: clip([82, 147, 231, 313, 378, 462], 2, true),
    slide:   clip([42, 87, 149, 214, 267, 318], 3),
    drop:    clip([41, 90, 129, 184, 255, 336], 4),
    charge:  clip([83, 190, 326, 484, 635, 786], 3),
    bubble:  clip([151, 287, 411, 562, 698, 822], 2, true),
    tumble:  clip([81, 147, 214, 281, 361, 456], 3, true),
    climb:   clip([49, 91, 150, 199, 241, 300], 1, true),
    land:    clip([19, 43, 61, 83, 101, 120], 1),
    walk:    clip([99, 179, 263, 342, 441, 521, 605, 684], 0, true),
    rescue:  clip([48, 105, 156, 280, 370, 468], 3),
    use:     clip([45, 98, 151, 247, 320, 390], 3),
    wave:    clip([68, 142, 254, 332, 448, 540], 2),
    escape:  clip([50, 127, 180, 230, 307, 360], 1),
    sprint:  clip([40, 82, 138, 180, 220, 262, 318, 360], 2, true),
    brake:   clip([25, 59, 96, 124, 150, 180], 2),
    leap:    clip([60, 110, 165, 219, 266, 314, 368, 425, 487, 545], 5),
    jog:     clip([45, 83, 123, 175, 216, 261, 299, 339, 391, 432], 3, true),
    peek:    clip([95, 207, 381, 584, 710, 810], 3),
    balance: clip([102, 231, 318, 403, 535, 640], 1, true),
    fear:    clip([73, 177, 244, 326, 426, 518], 1),
    slam:    clip([31, 63, 92, 126, 155, 192], 1),
    highfive:clip([69, 122, 243, 329, 404, 492], 2),
    float:   clip([107, 217, 334, 457, 601, 712], 2, true),
    burst:   clip([74, 121, 189, 243, 312, 390], 0),
    transform:clip([66, 135, 202, 306, 417, 518], 3)
  });
  var extra = Object.freeze(Object.keys(adventureClips));
  var adventureAvatars = new WeakMap();
  function iconScale(image) {
    if (!image || !window.GNSpriteFacing) return 1;
    var src = typeof image === 'string' ? image : image.src || image.currentSrc || '';
    var m = /(?:^|\/)shared\/characters\/(?:icons\/(pixel|meadow|seaside|christmas)\/(\d\d)|character_(\d\d)\/((?:stale|running|hit)[12]))\.webp$/.exec(src.split(/[?#]/, 1)[0]);
    return m ? window.GNSpriteFacing(m[1] || 'meadow', m[2] || m[3], m[4] || 0) : 1;
  }
  function sheetFor(src, adventure) {
    // Match actual preset paths, never a character id in a URL fragment
    // (custom artwork can have the same #gn-char=... binding).
    var path = src.split(/[?#]/, 1)[0];
    var match = /(?:^|\/)shared\/characters\/(?:icons\/(pixel|meadow|seaside|christmas)\/(\d\d)|character_(\d\d)\/(?:stale|running|hit)[12])\.webp$/.exec(path);
    if (!match) return null;
    var style = match[1] || 'meadow', id = match[2] || match[3];
    if (+id < 1 || +id > (match[3] ? 20 : 60)) return null;
    var url = adventure ? root.replace(/motion-v2\/$/, 'adventure-v1/') + style + '/' + id + '.webp?v=4' :
      root + style + '/' + id + '.webp?v=4';
    var ref = sheets.get(url), sheet = ref && ref.deref();
    if (sheet) return sheet;

    sheet = { image: null, cell: 0, pixel: style === 'pixel' };
    // Browsers without WeakRef still share the same resource by URL.
    if (typeof WeakRef === 'function') sheets.set(url, new WeakRef(sheet));
    sheet.ready = loadAtlas(url).then(function (image) {
      var size = image.naturalWidth / frames;
      if (!Number.isInteger(size) || size <= 0 || image.naturalHeight !== size * (adventure ? Math.ceil(slots / frames) : actions.length)) return false;
      // Resolve the decoded pixels once during loading. A cold draw of 20
      // full WebP sheets can otherwise stall the first visible game frame.
      function ready(bitmap) {
        sheet.image = bitmap || image;
        sheet.cell = size;
        return true;
      }
      if (typeof createImageBitmap === 'function') {
        return createImageBitmap(image).then(function (bitmap) {
          return warmBitmap(bitmap, size);
        }).then(ready, function () { return ready(); });
      }
      return ready();
    }, function () { return false; });
    return sheet;
  }
  function lookup(image, adventure) {
    if (!image) return null;
    var bindings = adventure ? adventureAvatars : avatars;
    if (typeof image === 'string') return sheetFor(image, adventure);
    // During a live reassignment currentSrc can still name the old costume.
    var src = image.src || image.currentSrc || '';
    var binding = bindings.get(image);
    if (!binding || binding.src !== src) {
      binding = { src: src, sheet: sheetFor(src, adventure) };
      bindings.set(image, binding);
    }
    return binding.sheet;
  }
  function prepare(image, adventure) {
    var sheet = lookup(image, adventure === true);
    return sheet ? sheet.ready : Promise.resolve(false);
  }

  function draw(ctx, image, opts, adventure) {
    var row, frame = opts.frame;
    if (!Number.isInteger(frame) || frame < 0) return false;
    if (adventure) {
      var clip = adventureClips[opts.action];
      if (!clip || frame >= clip.ends.length) return false;
      frame += clip.offset;
      row = Math.floor(frame / frames);
      frame %= frames;
    } else {
      row = actions.indexOf(opts.action);
      if (row < 0 || frame >= frames) return false;
    }
    var sheet = lookup(image, adventure);
    if (!sheet || !sheet.cell || image.complete === false) return false;
    var cell = sheet.cell, size = opts.size, mirror = opts.facing < 0;
    if (mirror || sheet.pixel) {
      ctx.save();
      if (mirror) ctx.scale(-1, 1);
      if (sheet.pixel) ctx.imageSmoothingEnabled = false;
    }
    ctx.drawImage(sheet.image, frame * cell, row * cell, cell, cell,
      (mirror ? -opts.x : opts.x) - size / 2, opts.y - size / 2, size, size);
    if (mirror || sheet.pixel) ctx.restore();
    return true;
  }

  // Wait for an in-flight icon swap, but a failed static icon (complete with
  // zero width) can still use its preset sheet. Wake still badges on either load.
  function attach(image, options) {
    var canvas = document.createElement('canvas'), size = options.size || 128;
    var ctx = canvas.getContext('2d'), original = image.style.opacity;
    var loop = 'idle', action = '', started = 0, reduced = false;
    var originalScale = image.style.scale, source = null;
    var running = false, last = '', timer, waiting = null;
    var changes = typeof MutationObserver === 'function' && new MutationObserver(repaint);
    canvas.width = canvas.height = size;
    canvas.className = 'gn-char-motion';
    canvas.setAttribute('aria-hidden', 'true');

    function stop() {
      running = false; last = ''; action = ''; waiting = null;
      clearTimeout(timer);
      if (changes) changes.disconnect();
      image.removeEventListener('load', repaint);
      image.removeEventListener('error', repaint);
      canvas.remove(); image.style.opacity = original; image.style.scale = originalScale; source = null;
    }
    function repaint() {
      if (!running) return;
      if (!image.isConnected) { stop(); return; }
      clearTimeout(timer);
      if (source !== image.src) {
        source = image.src;
        image.style.scale = iconScale(image) < 0 ? '-1 1' : originalScale;
      }
      var t = performance.now(), ms = t - started;
      if (action && ms >= duration(action)) { action = ''; started = t; ms = 0; }
      var name = action || loop;
      var special = extra.indexOf(name) >= 0;
      var sheet = lookup(image, special);
      // Keep the standard clip active while the extra row decodes.
      if (special && (!sheet || !sheet.cell)) {
        if (sheet && waiting !== sheet) {
          waiting = sheet;
          sheet.ready.then(function (ok) { if (ok && waiting === sheet) repaint(); });
        }
        name = 'idle'; special = false;
        sheet = lookup(image);
      }
      if (!sheet || !sheet.cell || image.complete === false) {
        if (last) {
          ctx.clearRect(0, 0, size, size);
          image.style.opacity = original;
          last = '';
        }
        if (sheet !== waiting) {
          waiting = sheet;
          if (sheet && !sheet.cell) sheet.ready.then(function (loaded) {
            if (loaded && waiting === sheet) repaint();
          });
        }
        return;
      }
      if (name === (action || loop)) waiting = null;
      if (name === 'idle') name = idleAction(ms, reduced);
      var frame = frameAt(name, ms, reduced);
      var id = image.src + '|' + name + frame;
      if (last !== id) {
        ctx.clearRect(0, 0, size, size);
        var shown = draw(ctx, image, { action: name, frame: frame, size: size, x: size / 2, y: size / 2 }, special);
        image.style.opacity = shown ? '0' : original;
        last = shown ? id : '';
      }
      if (!reduced || action) {
        var delay;
        if (special) {
          var clip = adventureClips[name];
          var position = clip.loop ? ms % clip.duration : ms;
          // A held non-looping pose (e.g. a fully charged push) can sleep
          // until the next action. A one-shot must still return to its loop.
          if (!action && !clip.loop && frame === clip.ends.length - 1) return;
          delay = (reduced ? clip.duration : clip.ends[frame]) - position;
        } else {
          var interval = reduced ? duration(name) : clips[name];
          delay = interval - ms % interval;
        }
        if (action) delay = Math.min(delay, duration(action) - ms);
        if (name === 'idle' && !reduced) delay = Math.min(delay, greetAt - ms % greetCycle);
        timer = setTimeout(repaint, Math.max(8, Math.ceil(delay)));
      }
    }
    return {
      get painted() { return !!last; },
      still: function (value) { reduced = !!value; repaint(); },
      stop: stop,
      play: function (name, repeat) {
        if (actions.indexOf(name) < 0 && extra.indexOf(name) < 0) return;
        if (!running) {
          running = true; image.after(canvas);
          if (changes) changes.observe(image, { attributes: true, attributeFilter: ['src'] });
          image.addEventListener('load', repaint);
          image.addEventListener('error', repaint);
          started = performance.now();
        }
        if (repeat) {
          if (name !== loop && !action) started = performance.now();
          loop = name;
        } else {
          action = name; started = performance.now();
        }
        repaint();
      }
    };
  }

  function adventureFrame(pose, elapsed, still) {
    var clip = adventureClips[pose];
    if (!clip) return -1;
    if (still) return clip.still;
    var t = Math.max(0, elapsed || 0);
    if (clip.loop) t %= clip.duration;
    var index = 0;
    while (index < clip.ends.length - 1 && t >= clip.ends[index]) index++;
    return index;
  }
  function drawAdventure(ctx, image, pose, opts, elapsed, still) {
    var column = adventureFrame(pose, elapsed, still);
    return draw(ctx, image, { x: opts.x, y: opts.y, size: opts.size, facing: opts.facing,
      action: pose, frame: column }, true);
  }
  window.GNCharacterMotion = Object.freeze({
    adventureActions: extra, adventureClips: adventureClips, drawAdventure: drawAdventure, iconScale: iconScale,
    actions: actions, frames: frames, duration: duration, frameAt: frameAt, idleAction: idleAction,
    prepare: prepare, draw: draw, attach: attach
  });
})();
