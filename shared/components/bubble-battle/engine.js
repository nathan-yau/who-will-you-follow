/* Shared library — waiting screen: the "bubble battle" engine (TV side).
   Extracted from Who Will You Follow's TV page so every game's waiting screen can reuse it.
   The TV is the only place the physics runs (requestAnimationFrame); phones only send push / dodge counters
   and the game page feeds them in with queueInput(). Nothing is scored. Design units: the 1024 x 576 stage.
   var be = BubbleEngine({ bubLayer, shLayer, fxLayer, img(characterId, frame) });
   be.bubbles / be.slotOf / be.slots / be.stats (live objects), be.baseR (get/set), be.running,
   be.makeBubble(p) / removeBubble(b) / setChar(b, cid) / assignSlots(list) / startPos(id) / respawn(b),
   be.queueInput(b, push, dodge, t), be.startLoop() / stopLoop() / resetClock(). CSS: the .bb* classes. */
(function () {
  'use strict';
  window.BubbleEngine = function (opts) {
  var W = 1024, H = 576;
  var R0 = 54;                     // base bubble radius (design px) — shrinks when very crowded
  // rules
  var PUSH_PER_SEC = 2;            // taps beyond 2 in any rolling second are ignored
  var DODGE_CD = 900;              // ms
  var MOMENTUM_MS = 1500;          // "recent tap power" window
  var POP_MS = 2000;               // popped: sit on the grass this long, then respawn
  var GROW = 0.24, GROW_MAX = 2.8; // +24 % of the original size per pop, capped at 2.8x
  var TIE = 0.15;                  // strengths within 15 % => elastic bounce
  // physics tuning
  var DRAG = 1.25;                 // 1/s exponential slow-down
  var DRIFT = 18;                  // idle drift speed (the bubble's terminal velocity when untouched)
  var PUSH_V = 330, PUSH_MOM = 105;// launch speed + extra per recent tap
  var TAP_POWER = 120;             // strength added per tap in the momentum window
  var MIN_POP = 200;               // a bubble needs at least this strength to pop another one
  var DODGE_SIDE = 380, DODGE_AWAY = 150;
  var VMAX = 900, RESTITUTION = 0.9, RUN_SPEED = 105;
  // motion smoothing (visual only — same rules, same totals, no extra network traffic)
  var STEP = 1 / 120;              // fixed physics timestep (s); rendering interpolates between the last two steps
  var KICK = 0.08;                 // a push / dodge velocity change is eased in over 80 ms (drag-compensated: same speed afterwards)
  var SPREAD_MS = 80;              // several inputs arriving in one network batch are spaced 80 ms apart
  // where bubbles start: a staggered grid below the banner (6/5/6/5 = 22 slots)
  var SLOTS = [];
  [[195, 100, 6], [300, 182, 5], [405, 100, 6], [505, 182, 5]].forEach(function (r) {
    for (var i = 0; i < r[2]; i++) SLOTS.push({ x: r[1] + i * 165, y: r[0] });
  });
  var bubLayer = opts.bubLayer, shLayer = opts.shLayer, fxLayer = opts.fxLayer, img = opts.img;
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function el(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  function now() { return performance.now(); }

  /* ---------- bubbles ---------- */
  var bubbles = {};      // id -> bubble
  var slotOf = {};       // id -> slot index (kept while the player stays joined)
  var order = [];        // ids, joinedAt order
  var baseR = R0;

  function startPos(id) {
    var s = slotOf[id];
    if (s >= 0) return SLOTS[s];
    var h = hash(id);   // overflow (more players than slots): deterministic jitter
    return { x: 90 + (h % 845), y: 170 + ((h >>> 12) % 350) };
  }
  function assignSlots(list) {
    var used = {};
    list.forEach(function (p) { if (slotOf[p.id] >= 0) used[slotOf[p.id]] = 1; });
    list.forEach(function (p) {
      if (slotOf[p.id] !== undefined) return;
      var n = SLOTS.length, s = hash(p.id) % n, i;
      for (i = 0; i < n && used[s]; i++) s = (s + 7) % n;   // 7 is coprime with 22
      slotOf[p.id] = i < n ? s : -1;
      if (i < n) used[s] = 1;
    });
  }

  function setChar(b, cid) {
    b.cid = cid;
    b.imgs.forEach(function (im) { im.src = img(cid, im.getAttribute('data-n')); });
  }
  function makeBubble(p) {
    var st = startPos(p.id);
    var b = {
      id: p.id, cid: '', x: st.x, y: st.y, vx: 0, vy: 0, scale: 1, shown: 1, pops: 0,
      popped: false, popUntil: 0, taps: [], pushQ: [], dodgeAt: -1e9, dodgeQ: 0,
      phase: (hash(p.id) % 1000) / 1000 * Math.PI * 2, spin: (hash(p.id) & 1) ? 1 : -1,
      lastPush: null, lastDodge: null, face: 1, frame: '', lastHit: {}
    };
    b.el = el('div', 'bb spawn', bubLayer);
    var pop = el('div', 'bb__pop', b.el);
    b.lines = el('div', 'bb__lines', pop);
    for (var i = 0; i < 3; i++) el('i', '', b.lines);
    b.ball = el('div', 'bb__ball', pop);
    var spr = el('div', 'bb__spr', b.ball);
    b.imgs = [];
    [['s1', 'stale1'], ['s2', 'stale2'], ['r1', 'running1'], ['r2', 'running2']].forEach(function (f) {
      var im = el('img', 'f-' + f[0], spr); im.alt = ''; im.draggable = false; im.setAttribute('data-n', f[1]); b.imgs.push(im);
    });
    el('i', 'bb__glass', b.ball);
    b.sh = el('div', 'bb-sh', shLayer); el('i', '', b.sh);
    setChar(b, p.characterId);
    setTimeout(function () { b.el.classList.remove('spawn'); }, 500);
    return b;
  }
  function removeBubble(b) {
    b.el.classList.add('gone'); b.sh.remove();
    if (b.hitEl) b.hitEl.remove();
    setTimeout(function () { b.el.remove(); }, 450);
  }

  function nearest(b) {
    var best = null, bd = Infinity;
    for (var id in bubbles) {
      var o = bubbles[id];
      if (o === b || o.popped) continue;
      var d = (o.x - b.x) * (o.x - b.x) + (o.y - b.y) * (o.y - b.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function recentTaps(b, t) {
    while (b.taps.length && t - b.taps[0] > MOMENTUM_MS) b.taps.shift();
    return b.taps.length;
  }
  function strength(b, t) { return Math.hypot(b.vx, b.vy) + TAP_POWER * recentTaps(b, t); }

  // eased impulse: the bubble reaches the same velocity as an instant kick (drag included) but over KICK seconds
  function flushKick(b) { var k = b.kick; if (k) { var w = k.left * Math.exp(-DRAG * k.age); b.vx += k.x * w; b.vy += k.y * w; b.kick = null; } }
  function kick(b, nvx, nvy) { b.kick = { x: nvx - b.vx, y: nvy - b.vy, left: 1, age: 0 }; }
  function applyKick(b, dt) {
    var k = b.kick; if (!k) return;
    var f = Math.min(1, dt / KICK, k.left), w = f * Math.exp(-DRAG * k.age);
    // w < f: the share added later has had less time to decay, so scale it down to match an instant kick
    b.vx += k.x * w; b.vy += k.y * w;
    k.left -= f; k.age += dt;
    if (k.left <= 1e-6) b.kick = null;
  }
  function doPush(b, t) {
    var lastSec = 0;
    for (var i = 0; i < b.taps.length; i++) if (t - b.taps[i] < 1000) lastSec++;
    if (lastSec >= PUSH_PER_SEC) return false;                 // rate cap (also enforced on the phone)
    flushKick(b);
    b.taps.push(t);
    var mom = recentTaps(b, t) - 1;
    var o = nearest(b), dx, dy;
    if (o) { dx = o.x - b.x; dy = o.y - b.y; }
    else { dx = W / 2 - b.x + Math.cos(b.phase) * 120; dy = H * 0.6 - b.y + Math.sin(b.phase) * 80; }
    var d = Math.hypot(dx, dy) || 1, sp = PUSH_V + PUSH_MOM * Math.min(mom, 4);
    kick(b, b.vx * 0.3 + dx / d * sp, b.vy * 0.3 + dy / d * sp);
    b.target = o ? o.id : null;
    return true;
  }
  function doDodge(b, t) {
    if (t - b.dodgeAt < DODGE_CD) return false;                 // cooldown (also enforced on the phone)
    b.dodgeAt = t;
    flushKick(b);
    var o = nearest(b), ax, ay;
    if (o) { ax = b.x - o.x; ay = b.y - o.y; } else { ax = Math.cos(b.phase); ay = Math.sin(b.phase); }
    var d = Math.hypot(ax, ay) || 1; ax /= d; ay /= d;
    var px = -ay, py = ax;                                       // perpendicular; pick the side facing the open field
    if (px * (W / 2 - b.x) + py * (H * 0.6 - b.y) < 0) { px = -px; py = -py; }
    kick(b, b.vx * 0.4 + px * DODGE_SIDE + ax * DODGE_AWAY, b.vy * 0.4 + py * DODGE_SIDE + ay * DODGE_AWAY);
    return true;
  }

  function pop(loser, winner, t) {
    var r = baseR * loser.shown;
    burst(loser.x, loser.y, r);
    loser.popped = true; loser.popUntil = t + POP_MS;
    loser.el.style.display = 'none'; loser.sh.style.display = 'none';
    loser.vx = loser.vy = 0; loser.kick = null; loser.pops = 0; loser.scale = 1; loser.taps = []; loser.pushQ = []; loser.dodgeQ = 0;
    var h = el('div', 'bb-hit', fxLayer);
    h.style.transform = 'translate3d(' + loser.x.toFixed(1) + 'px,' + (loser.y + r * 0.35).toFixed(1) + 'px,0)';
    var hi = el('img', '', h);
    // character_05's hit1 source art is broken (outline only), so it always uses hit2
    var f = loser.cid === 'character_05' ? 'hit2' : (Math.random() < 0.5 ? 'hit1' : 'hit2');
    hi.src = img(loser.cid, f); hi.alt = ''; loser.hitFrame = f;
    el('b', '', h).innerHTML = DAZE;
    loser.hitEl = h;
    winner.pops++;
    winner.scale = Math.min(GROW_MAX, 1 + GROW * winner.pops);
    winner.vx *= 0.7; winner.vy *= 0.7;
    stats.pops++;
  }
  function respawn(b) {
    var st = startPos(b.id);
    b.popped = false; b.x = st.x; b.y = st.y; b.respawned = { x: st.x, y: st.y, at: now() }; b.vx = b.vy = 0; b.kick = null; b.px = st.x; b.py = st.y; b.scale = 1; b.shown = 1; b.pops = 0;
    if (b.hitEl) { b.hitEl.remove(); b.hitEl = null; }
    b.el.style.display = ''; b.sh.style.display = '';
    b.el.classList.remove('spawn'); void b.el.offsetWidth; b.el.classList.add('spawn');
    setTimeout(function () { b.el.classList.remove('spawn'); }, 500);
  }

  var SPARK = '<svg viewBox="0 0 20 20"><path fill="currentColor" d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z"/></svg>';
  var STAR = '<svg viewBox="0 0 120 120"><defs><radialGradient id="tvbg"><stop offset="0" stop-color="#fffef6"/><stop offset=".55" stop-color="#fff3c8"/><stop offset="1" stop-color="#f3d98c"/></radialGradient></defs>' +
    '<polygon points="60.0,2.0 67.8,31.0 89.0,9.8 86.9,33.1 110.2,31.0 89.0,52.2 118.0,60.0 96.7,69.8 110.2,89.0 81.2,81.2 89.0,110.2 69.8,96.7 60.0,118.0 52.2,89.0 31.0,110.2 33.1,86.9 9.8,89.0 31.0,67.8 2.0,60.0 23.3,50.2 9.8,31.0 38.8,38.8 31.0,9.8 50.2,23.3" fill="url(#tvbg)" stroke="#f0d27e" stroke-width="1.5" stroke-linejoin="round" opacity=".95"/>' +
    '<g fill="none" stroke="#e9c86a" stroke-width="3" stroke-linecap="round">' + [20, 70, 160, 250, 300].map(function (a) { return '<path d="M60 4V-6" transform="rotate(' + a + ' 60 60)"/>'; }).join('') + '</g></svg>';
  var DAZE = '<svg viewBox="0 0 60 30"><g stroke="#3b2a1b" stroke-width="2.6" stroke-linecap="round"><path d="M6 22l-5-4"/><path d="M14 12l-3-6"/><path d="M46 12l3-6"/><path d="M54 22l5-4"/></g></svg>';
  function burst(x, y, r) {
    var f = el('div', 'fx', fxLayer), k = r / 50;
    f.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + k.toFixed(3) + ')';
    el('div', 'fx__ring', f);
    el('div', 'fx__star', f).innerHTML = STAR;
    for (var i = 0; i < 9; i++) {
      var d = el('i', 'fx__drop', f);
      d.style.setProperty('--a', (i * 40 + Math.random() * 20) + 'deg');
      d.style.setProperty('--d', (62 + Math.random() * 30) + 'px');
    }
    for (i = 0; i < 4; i++) {
      var s = el('i', 'fx__spark', f); s.innerHTML = SPARK; s.style.color = i % 2 ? '#f2c94c' : '#fff6cf';
      s.style.setProperty('--a', (i * 90 + 45) + 'deg'); s.style.setProperty('--d', '78px');
    }
    setTimeout(function () { f.remove(); }, 800);
  }

  /* ---------- physics ---------- */
  var lastT = 0, running = true;
  var stats = { pops: 0, bounces: 0, frames: 0 };
  function step(dt, t) {
    var ids = Object.keys(bubbles), i, j, b;
    var drag = Math.exp(-DRAG * dt);
    for (i = 0; i < ids.length; i++) {
      b = bubbles[ids[i]];
      if (b.popped) { if (t >= b.popUntil) respawn(b); else continue; }
      // queued inputs from the network
      while (b.pushQ.length && t - b.pushQ[0] > 1000) b.pushQ.shift();   // too old: ignored
      if (b.pushQ.length && t >= b.pushQ[0]) { b.pushQ.shift(); doPush(b, t); }   // due (batches are spread); rate cap inside
      if (b.dodgeQ && t >= b.dodgeQ) {                                     // dodgeQ = due time
        if (t - b.dodgeAt >= DODGE_CD) { doDodge(b, t); b.dodgeQ = 0; }
        else if (t - b.dodgeQ > 300) b.dodgeQ = 0;                        // still cooling down: ignored
      }
      // drag + gentle idle drift (terminal velocity = DRIFT along a slowly turning heading)
      b.phase += dt * 0.35 * b.spin;
      b.vx = b.vx * drag + Math.cos(b.phase) * DRIFT * DRAG * dt;
      b.vy = b.vy * drag + Math.sin(b.phase) * DRIFT * DRAG * dt * 0.7;
      applyKick(b, dt);
      var sp = Math.hypot(b.vx, b.vy);
      if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.shown += (b.scale - b.shown) * Math.min(1, dt * 8);
      // rebound off the TV edges
      var r = baseR * b.shown;
      if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * RESTITUTION; b.edge = t; }
      else if (b.x > W - r) { b.x = W - r; b.vx = -Math.abs(b.vx) * RESTITUTION; b.edge = t; }
      if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy) * RESTITUTION; b.edge = t; }
      else if (b.y > H - r) { b.y = H - r; b.vy = -Math.abs(b.vy) * RESTITUTION; b.edge = t; }
    }
    // collisions
    for (i = 0; i < ids.length; i++) {
      var a = bubbles[ids[i]];
      if (a.popped) continue;
      for (j = i + 1; j < ids.length; j++) {
        b = bubbles[ids[j]];
        if (b.popped || a.popped) continue;
        var dx = b.x - a.x, dy = b.y - a.y, ra = baseR * a.shown, rb = baseR * b.shown;
        var dist = Math.hypot(dx, dy), min = ra + rb;
        if (dist >= min) continue;
        if (dist < 0.01) { dx = 1; dy = 0; dist = 1; }
        var nx = dx / dist, ny = dy / dist;
        var vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;   // < 0 => approaching
        if (vn < -25) {
          var sa = strength(a, t), sb = strength(b, t), hi = Math.max(sa, sb), lo = Math.min(sa, sb);
          if (hi >= MIN_POP && hi > lo * (1 + TIE)) {
            if (sa > sb) pop(b, a, t); else pop(a, b, t);
            continue;
          }
          // elastic bounce (masses ~ area)
          var ma = a.shown * a.shown, mb = b.shown * b.shown;
          var jimp = -2 * vn / (1 / ma + 1 / mb);
          a.vx -= jimp / ma * nx; a.vy -= jimp / ma * ny;
          b.vx += jimp / mb * nx; b.vy += jimp / mb * ny;
          stats.bounces++; a.lastBounce = b.lastBounce = t;
        }
        // separate overlapping bubbles
        var over = (min - dist), wa = (b.shown * b.shown) / (a.shown * a.shown + b.shown * b.shown);
        a.x -= nx * over * wa; a.y -= ny * over * wa;
        b.x += nx * over * (1 - wa); b.y += ny * over * (1 - wa);
      }
    }
  }

  function render(t) {
    var ids = Object.keys(bubbles);
    for (var i = 0; i < ids.length; i++) {
      var b = bubbles[ids[i]];
      if (b.popped) continue;
      var sp = Math.hypot(b.vx, b.vy), k = baseR * b.shown / 50;
      // idle bob fades in/out smoothly (~150 ms) instead of popping in when a fast bubble slows / reverses
      var bobT = Math.max(0, 1 - sp / 200);
      b.bobA = b.bobA === undefined ? bobT : b.bobA + (bobT - b.bobA) * Math.min(1, frameDt * 7);
      var bob = Math.sin(t / 1000 * 1.7 + b.phase * 3) * 4 * b.bobA;
      // interpolate between the previous and the current physics step (a teleport — respawn / reset — snaps)
      var rx = b.x, ry = b.y;
      if (b.px !== undefined && Math.abs(b.x - b.px) + Math.abs(b.y - b.py) < 60) { rx = b.px + (b.x - b.px) * alpha; ry = b.py + (b.y - b.py) * alpha; }
      var y = ry + bob;
      b.el.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + k.toFixed(3) + ')';
      b.el.style.zIndex = String(Math.round(ry + baseR * b.shown));
      var shk = k * (1 - bob / 40);
      b.sh.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + (ry + baseR * b.shown * 1.08).toFixed(2) + 'px,0) scale(' + shk.toFixed(3) + ')';
      // sprite: idle stale1/stale2, fast running1/running2 facing the travel direction
      var f;
      if (sp > RUN_SPEED) {
        if (Math.abs(b.vx) > 20) b.face = b.vx < 0 ? -1 : 1;
        f = (Math.floor(t / 110) % 2) ? 'r2' : 'r1';
      } else {
        b.face = 1;
        f = (Math.floor((t + b.phase * 300) / 480) % 2) ? 's2' : 's1';
      }
      if (f !== b.frame) { b.frame = f; b.el.setAttribute('data-f', f); }
      b.el.classList.toggle('flip', b.face < 0);
      // motion lines behind fast bubbles
      var lo = sp > 160 ? Math.min(1, (sp - 160) / 260) : 0;
      b.lines.style.opacity = lo.toFixed(2);
      if (lo > 0) b.lines.style.transform = 'rotate(' + Math.atan2(b.vy, b.vx).toFixed(3) + 'rad)';
    }
  }

  // fixed-timestep physics (1/120 s) + render interpolation: identical motion whatever the display's frame pacing
  var acc = 0, alpha = 0, frameDt = 0;
  function frame(ts) {
    if (!running) return;
    var t = now();
    frameDt = Math.min(0.1, Math.max(0, (t - (lastT || t)) / 1000));
    acc += frameDt;
    lastT = t;
    if (acc > 0.1) acc = 0.1;                                   // long stall (tab hidden): don't fast-forward
    var st = t - acc * 1000, ids, i;                             // simulated clock stays in sync with now()
    while (acc >= STEP) {
      ids = Object.keys(bubbles);
      for (i = 0; i < ids.length; i++) { var bb = bubbles[ids[i]]; bb.px = bb.x; bb.py = bb.y; }
      st += STEP * 1000; acc -= STEP;
      step(STEP, st);
    }
    alpha = acc / STEP;
    render(t);
    stats.frames++;
    requestAnimationFrame(frame);
  }
  function startLoop() { if (running) return; running = true; lastT = 0; requestAnimationFrame(frame); }
  function stopLoop() { running = false; }
  requestAnimationFrame(frame);

  // inputs that arrive together (one poll / one realtime batch) are spaced SPREAD_MS apart instead of firing on
  // consecutive frames; the first one is applied at once, so the added lag is ≤ SPREAD_MS. Caps unchanged.
  function queueInput(b, push, dodge, t) {
    for (var k = push; k > 0 && b.pushQ.length < PUSH_PER_SEC; k--) {
      var last = b.pushQ.length ? b.pushQ[b.pushQ.length - 1] : -1e9;
      b.pushQ.push(Math.min(t + SPREAD_MS, Math.max(t, last + SPREAD_MS)));
    }
    // a dodge arriving with pushes still queued goes right after the last of them
    if (dodge) b.dodgeQ = b.pushQ.length ? Math.min(t + 2 * SPREAD_MS, Math.max(t, b.pushQ[b.pushQ.length - 1] + SPREAD_MS)) : t;
  }

  return {
    W: W, H: H, R0: R0, bubbles: bubbles, slotOf: slotOf, slots: SLOTS, stats: stats,
    get baseR() { return baseR; }, set baseR(v) { baseR = v; },
    get running() { return running; },
    get order() { return order; }, set order(v) { order = v; },
    startPos: startPos, assignSlots: assignSlots, setChar: setChar, makeBubble: makeBubble, removeBubble: removeBubble,
    respawn: respawn, queueInput: queueInput, startLoop: startLoop, stopLoop: stopLoop,
    resetClock: function () { lastT = 0; }, hash: hash, el: el, now: now
  };
  };
})();
