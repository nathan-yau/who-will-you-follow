/* Shared library — waiting screen: the "bubble battle" engine (TV side).
   Extracted from Who Will You Follow's TV page so every game's waiting screen can reuse it.
   The TV runs the physics (requestAnimationFrame) and receives ordered push / dodge actions.
   Only the primary TV settles points. Arena and labels use 1024 × 576 design units.
   var be = BubbleEngine({ bubLayer, shLayer, fxLayer, img, onAction, onEvent, onFrame });
   be.configure({ items, fx }) / pause(boolean) / resetScores(). Times and deadlines are in be.now() ms.
   be.bubbles / be.slotOf / be.slots / be.stats (live objects), be.baseR (get/set), be.running,
   be.makeBubble(p) / removeBubble(b) / setChar(b, cid) / assignSlots(list) / startPos(id) / respawn(b),
   be.queueAction(b, kind, be.now()) / clearInputs(b), be.queueInput(b, push, dodge, t) for legacy counters,
   be.startLoop() / stopLoop() / resetClock(). CSS: the .bb* classes. */
(function (window) {
  'use strict';
  window.BubbleEngine = function (opts) {
  var headless = !!opts.headless, simulationTime = 0;
  var W = 1024, H = 576;
  var motion = window.GNCharacterMotion;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var R0 = 54;                     // base bubble radius (design px) — shrinks when very crowded
  // rules
  var PUSH_PER_SEC = 2;            // taps beyond 2 in any rolling second are ignored
  var DODGE_CD = 900;              // ms
  var MOMENTUM_MS = 500, DASH_MS = 450, EVADE_MS = 150;
  var POP_MS = 800, SAFE_MS = 1200, REST_MS = 30000;
  var GROW = 0.12, GROW_MAX = 1.6, TOP = 152;
  var TIE = 0.15;                  // strengths within 15 % => elastic bounce
  // physics tuning
  var DRAG = 1.25;                 // 1/s exponential slow-down
  var DRIFT = 18;                  // idle drift speed (the bubble's terminal velocity when untouched)
  var PUSH_V = 330, PUSH_MOM = 50; // launch speed + extra per recent tap
  var TAP_POWER = 50;             // strength added per tap in the momentum window
  var MIN_POP = 200;               // a bubble needs at least this strength to pop another one
  var DODGE_SIDE = 380, DODGE_AWAY = 150;
  var VMAX = 900, RESTITUTION = 0.9, RUN_SPEED = 105;
  // motion smoothing (visual only — same rules, same totals, no extra network traffic)
  var STEP = 1 / 120;              // fixed physics timestep (s); rendering interpolates between the last two steps
  var KICK = 0.035;                // ease in over 35 ms, compensating for drag
  var MAX_PENDING = 8, MAX_AGE_MS = 1000;  // per bubble, bound the backlog after a stall
  // where bubbles start: a staggered grid below the banner (6/5/6/5 = 22 slots)
  var SLOTS = [];
  [[207, 100, 6], [308, 182, 5], [410, 100, 6], [512, 182, 5]].forEach(function (r) {
    for (var i = 0; i < r[2]; i++) SLOTS.push({ x: r[1] + i * 165, y: r[0] });
  });
  var bubLayer = opts.bubLayer, shLayer = opts.shLayer, fxLayer = opts.fxLayer, img = opts.img;
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function el(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  var pausedAt = null, practice = null, items = [], itemCap = 5, nextItemAt = 0, lowFx = false;
  var roster = [], field = [], side = 0, tags = [];
  function wall() { return headless ? simulationTime : performance.now(); }
  function now() { return pausedAt === null ? wall() : pausedAt; }
  function emit(b, kind) { if (!b.dummy && opts.onEvent) opts.onEvent(b, kind); }
  function clamp(x, min, max) { return Math.max(min, Math.min(max, x)); }
  function radius(b) { return baseR * b.shown; }
  function shielded(b, t) { return b.safeUntil > t || b.evadeUntil > t; }
  function moving(b) { return !b.popped && !b.resting; }
  function eligible(b, t) { return moving(b) && !shielded(b, t); }
  function speed(b) { return b.item === 'speed' ? 1.3 : 1; }
  function dense() { return lowFx || roster.length > 20; }
  function clearItem(b) { b.item = ''; b.itemUntil = 0; }
  function clearField() {
    items.forEach(function (p) { if (p.el) p.el.remove(); });
    items.length = 0; nextItemAt = 0;
  }
  function configure(o) {
    var prev = itemCap;
    if (Number.isFinite(o.items)) itemCap = clamp(Math.floor(o.items), 0, 5);
    if (!prev && itemCap) nextItemAt = now() + itemDelay();
    if (o.fx !== undefined) lowFx = o.fx === 'low';
    while (items.length > itemCap) items.pop().el?.remove();
    if (!itemCap) {
      clearField();
      Object.values(bubbles).forEach(clearItem);
    }
  }
  // Keep gameplay deadlines on the same time base as phone input receipts.
  // Never advance cooldowns, remaining item time or idle time during a pause.
  function pause(value) {
    if (!!value === (pausedAt !== null)) return;
    var stamp = wall(), delta = stamp - pausedAt;
    pausedAt = value ? stamp : null;
    lastT = stamp; acc = 0;
    if (!headless) [bubLayer, shLayer, fxLayer].forEach(function (layer) { layer.classList.toggle('bb-paused', !!value); });
    var all = Object.values(bubbles);
    if (practice) all.push(practice);
    all.forEach(function (b) {
      if (value) { clearQueue(b); return; }
      ['popUntil', 'safeUntil', 'evadeUntil', 'dashUntil', 'itemUntil', 'findUntil', 'findAt',
        'dodgeAt', 'lastMove', 'born', 'lastBounce', 'lastAttack', 'celebrateAt'].forEach(function (k) {
        if (Number.isFinite(b[k]) && (b[k] > 0 || k === 'lastMove' || k === 'born' || k === 'findAt')) b[k] += delta;
      });
      b.taps = b.taps.map(function (t) { return t + delta; });
      if (b.evasion) b.evasion.start += delta;
    });
    if (!value && nextItemAt) nextItemAt += delta;
  }
  function resetScores(discardPending) {
    Object.values(bubbles).forEach(function (b) {
      if (discardPending) clearQueue(b);
      b.score = b.active = b.combo = b.pops = b.best = b.perfect = b.survival = 0;
      b.born = now(); b.scale = 1; disarm(b);
    });
  }

  /* ---------- bubbles ---------- */
  var bubbles = Object.create(null);      // id -> bubble
  var slotOf = Object.create(null);       // id -> slot index (kept while the player stays joined)
  var order = [];        // ids, joinedAt order
  var baseR = R0;

  function startPos(id) {
    var s = slotOf[id];
    if (s >= 0) return { x: clamp(SLOTS[s].x, side + baseR, W - side - baseR), y: SLOTS[s].y };
    var h = hash(id);   // overflow (more players than slots): deterministic jitter
    return { x: 90 + (h % 845), y: 210 + ((h >>> 12) % 305) };
  }
  function assignSlots(list) {
    side = list.length <= 4 ? 138 : list.length <= 12 ? 42 : 0;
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
    if (headless) return;
    b.imgs.forEach(function (im) {
      im.src = img(cid, im.getAttribute('data-n'));
      im.style.scale = motion && motion.iconScale && motion.iconScale(im) < 0 ? '-1 1' : '';
    });
    if (motion && motion.prepare && b.imgs.length) motion.prepare(b.imgs[0]);
  }
  function makeBubble(p) {
    var st = spawnPoint(p.id), t = now();
    if (!p.dummy && practice) removePractice();
    if (!nextItemAt) nextItemAt = t + itemDelay();
    var b = {
      id: p.id, cid: '', x: st.x, y: st.y, vx: 0, vy: 0, scale: 1, shown: 1, pops: 0,
      name: p.name || p.nickname || '', dummy: !!p.dummy, active: 0, score: 0, combo: 0, best: 0,
      perfect: 0, survival: 0, born: t, lastMove: t, resting: false, item: '', itemUntil: 0,
      safeUntil: p.dummy ? 0 : t + SAFE_MS, evadeUntil: 0, dashUntil: 0, lastAttack: -Infinity, serial: 0, power: 0,
      celebrateAt: -Infinity, findAt: -Infinity, findUntil: 0, lastBounce: -Infinity, target: null,
      popped: false, popUntil: 0, taps: [], actions: [], dodgeAt: -1e9,
      phase: (hash(p.id) % 1000) / 1000 * Math.PI * 2, spin: (hash(p.id) & 1) ? 1 : -1,
      lastPush: null, lastDodge: null, face: 1, frame: '', lastHit: {}
    };
    if (headless) { setChar(b, p.characterId); return b; }
    b.el = el('div', 'bb spawn', bubLayer);
    var pop = el('div', 'bb__pop', b.el);
    b.lines = el('div', 'bb__lines', pop);
    for (var i = 0; i < 3; i++) el('i', '', b.lines);
    b.ball = el('div', 'bb__ball', pop);
    var spr = el('div', 'bb__spr', b.ball);
    b.imgs = [];
    if (b.dummy) el('span', 'bb__practice', spr);
    else [['s1', 'stale1'], ['s2', 'stale2'], ['r1', 'running1'], ['r2', 'running2']].forEach(function (f) {
      var im = el('img', 'f-' + f[0], spr); im.alt = ''; im.draggable = false; im.setAttribute('data-n', f[1]); b.imgs.push(im);
    });
    if (motion && !b.dummy) b.sprite = makeSprite(spr);
    el('i', 'bb__glass', b.ball);
    b.sh = el('div', 'bb-sh', shLayer); el('i', '', b.sh);
    b.tag = el('div', 'bb-name', fxLayer);
    b.label = el('span', 'bb-name__text', b.tag);
    b.icon = el('span', 'bb__status', b.ball);
    b.crown = el('span', 'bb__crown', b.ball);
    b.crown.innerHTML = '<svg viewBox="0 0 40 26" aria-hidden="true">' +
      '<path d="M3 6l10 7 7-11 7 11 10-7-4 17H7Z" fill="#ffdb47" stroke="#9d5519" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M8 18h24" stroke="#fff5a2" stroke-width="2"/><circle cx="20" cy="13" r="2.6" fill="#f35749"/></svg>';
    b.el.classList.toggle('practice', b.dummy);
    setChar(b, p.characterId);
    setTimeout(function () { b.el.classList.remove('spawn'); }, 500);
    return b;
  }
  function removeBubble(b) {
    clearInputs(b);
    if (!b.dummy && !Object.keys(bubbles).some(function (id) { return id !== b.id; })) {
      clearField(); removePractice();
    }
    if (headless) return;
    b.tag.remove();
    b.el.classList.add('gone'); b.sh.remove();
    if (b.hitEl) b.hitEl.remove();
    setTimeout(function () { b.el.remove(); }, 450);
  }

  // Space to the closest wall or player along their projected route. A
  // respawn in the projected path of a dash is worse than a slightly tight gap.
  function clearance(x, y, r, except, others) {
    var room = Math.min(x - side - r, W - side - x - r, y - TOP - r, H - y - r) + 32;
    for (var i = 0; i < others.length; i++) {
      var p = others[i];
      if (p === except || p.popped) continue;
      var dx = x - p.x, dy = y - p.y, v2 = p.vx * p.vx + p.vy * p.vy;
      var dt = v2 ? clamp((dx * p.vx + dy * p.vy) / v2, 0, 0.32 * speed(p)) : 0;
      room = Math.min(room, Math.hypot(dx - p.vx * dt, dy - p.vy * dt) - radius(p) - r);
    }
    return room;
  }
  function spawnPoint(id) {
    var others = Object.values(bubbles), home = startPos(id), b = bubbles[id];
    var best = home, room = clearance(home.x, home.y, baseR, b, others);
    if (room >= 8) return home;
    // Search across the whole arena, independent of assigned roster slots.
    for (var y = TOP + baseR + 6; y <= H - baseR; y += 74) {
      for (var x = side + baseR + 6; x <= W - side - baseR; x += 96) {
        var score = clearance(x, y, baseR, b, others);
        if (score > room) { room = score; best = { x: x, y: y }; }
      }
    }
    return best;
  }
  function removePractice() {
    if (!practice) return;
    var d = practice; practice = null;
    if (headless) return;
    d.el.remove(); d.sh.remove(); d.tag.remove();
    if (d.hitEl) d.hitEl.remove();
  }
  function updateField() {
    roster = Object.values(bubbles);
    if (roster.length === 1 && !practice) {
      practice = makeBubble({ id: '@practice', name: '練習', dummy: true });
    } else if (roster.length !== 1) removePractice();
    field = practice ? roster.concat(practice) : roster;
    if (!headless) [bubLayer, shLayer, fxLayer].forEach(function (layer) { layer.classList.toggle('bb-low', dense()); });
  }
  function nearest(b, t) {
    var best, previous, gap = Infinity, oldGap = Infinity;
    for (var i = 0; i < field.length; i++) {
      var o = field[i];
      if (o === b || !eligible(o, t)) continue;
      var d = Math.max(0, Math.hypot(o.x - b.x, o.y - b.y) - radius(o) - radius(b));
      if (o.id === b.target) { previous = o; oldGap = d; }
      if (d < gap) { gap = d; best = o; }
    }
    return previous && gap >= oldGap * 0.8 ? previous : best;
  }
  // Earliest approach of two circles under the arena's exponential drag.
  function impact(b, o) {
    var dx = o.x - b.x, dy = o.y - b.y, r = radius(o) + radius(b);
    var vx = o.vx * speed(o) - b.vx * speed(b), vy = o.vy * speed(o) - b.vy * speed(b);
    var a = vx * vx + vy * vy, dot = dx * vx + dy * vy, c = dx * dx + dy * dy - r * r;
    if (dot >= 0 || c <= 0 || !a) return Infinity;
    var disc = dot * dot - a * c;
    if (disc <= 0) return Infinity;
    var travel = (-dot - Math.sqrt(disc)) / a;
    return travel * DRAG < 1 ? -Math.log(1 - DRAG * travel) / DRAG : Infinity;
  }
  function strength(b) { return Math.hypot(b.vx, b.vy) + b.power; }
  function disarm(b) { b.dashUntil = 0; b.power = 0; b.evasion = null; }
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
  function doPush(b, t, guardedAtPress) {
    while (b.taps.length && t - b.taps[0] >= 1000) b.taps.shift();
    if (b.taps.length >= PUSH_PER_SEC) return false;
    flushKick(b);
    b.taps.push(t);
    var o = nearest(b, t), dx, dy;
    if (o) { dx = o.x - b.x; dy = o.y - b.y; }
    else { dx = W / 2 - b.x + Math.cos(b.phase) * 120; dy = (TOP + H) / 2 - b.y + Math.sin(b.phase) * 80; }
    var d = Math.hypot(dx, dy) || 1, again = t - b.lastAttack <= MOMENTUM_MS;
    var sp = PUSH_V + (again ? PUSH_MOM : 0);
    // Lock the launch heading. A second tap retargets but never multiplies speed.
    kick(b, dx / d * sp, dy / d * sp);
    b.target = o ? o.id : null;
    disarm(b); b.serial++;
    if (!guardedAtPress && !shielded(b, t)) {
      b.lastAttack = t; b.dashUntil = t + DASH_MS;
      b.power = TAP_POWER * (again ? 2 : 1);
    }
    return true;
  }

  function doDodge(b, t) {
    if (t - b.dodgeAt < DODGE_CD) return false;
    b.dodgeAt = t;
    flushKick(b);
    disarm(b);
    var o = null, soonest = 0.55;
    for (var i = 0; i < field.length; i++) {
      var other = field[i];
      if (other === b || !eligible(other, t)) continue;
      var eta = impact(b, other);
      if (eta < soonest) { o = other; soonest = eta; }
    }
    // Keep the old route as a counterfactual. Only a real miss against this
    // particular dash can earn the point, never the initial button press.
    if (o && !o.dummy && soonest <= 0.25 && o.dashUntil >= t + soonest * 1000 &&
        !shielded(b, t) && (b.x - o.x) * o.vx + (b.y - o.y) * o.vy > 0) {
      b.evasion = { opponent: o, serial: o.serial, start: t, x: b.x, y: b.y,
        vx: b.vx * speed(b), vy: b.vy * speed(b), crossed: false };
    }
    b.evadeUntil = t + EVADE_MS;
    o = o || nearest(b, t);
    var ax = o ? b.x - o.x : Math.cos(b.phase), ay = o ? b.y - o.y : Math.sin(b.phase);
    var d = Math.hypot(ax, ay) || 1; ax /= d; ay /= d;
    var px = -ay, py = ax;
    function space(sideSign) {
      var x = b.x + (px * DODGE_SIDE * sideSign + ax * DODGE_AWAY) * 0.28;
      var y = b.y + (py * DODGE_SIDE * sideSign + ay * DODGE_AWAY) * 0.28;
      return clearance(x, y, radius(b), b, field);
    }
    var sign = space(1) >= space(-1) ? 1 : -1;
    kick(b, sign * px * DODGE_SIDE + ax * DODGE_AWAY, sign * py * DODGE_SIDE + ay * DODGE_AWAY);
    return true;
  }
  function judgeDodge(b, t) {
    var ev = b.evasion, o = ev.opponent, age = t - ev.start;
    if (age > 500 || bubbles[o.id] !== o || !moving(b) || !moving(o) ||
        o.serial !== ev.serial || !o.dashUntil) { b.evasion = null; return; }
    var dt = (1 - Math.exp(-age * DRAG / 1000)) / DRAG;
    var oldX = ev.x + ev.vx * dt, oldY = ev.y + ev.vy * dt, r = radius(o) + radius(b);
    if (o.dashUntil >= t && Math.hypot(o.x - oldX, o.y - oldY) <= r) ev.crossed = true;
    var dx = b.x - o.x, dy = b.y - o.y;
    if (!ev.crossed || Math.hypot(b.x - oldX, b.y - oldY) < 12 || Math.hypot(dx, dy) <= r + 1 ||
        dx * (b.vx * speed(b) - o.vx * speed(o)) + dy * (b.vy * speed(b) - o.vy * speed(o)) <= 0) return;
    b.evasion = null; b.score++; b.perfect++;
    callout(b, 'speed', 'perfect');
    if (!headless && !dense()) {
      var echo = el('div', 'bb-echo', fxLayer);
      echo.style.transform = translate(ev.x, ev.y) + ' scale(' + radius(b) / 50 + ')';
      setTimeout(function () { echo.remove(); }, 550);
    }
    emit(b, 'perfect');
  }
  function translate(x, y) { return 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; }
  function callout(b, item, kind, points) {
    if (headless) return;
    var fx = el('div', 'bb-note ' + kind, fxLayer);
    fx.style.transform = translate(clamp(b.x, 66, W - 66), Math.max(TOP + 48, b.y - radius(b) + 4));
    // Only local, fixed SVG shapes enter the animated layer.
    el('span', '', fx).innerHTML = MARK[item].repeat(points || 1);
    setTimeout(function () { fx.remove(); }, 760);
  }
  function pop(loser, winner, t) {
    if (!headless) showPop(loser);
    loser.popped = true; loser.popUntil = t + POP_MS;
    loser.vx = loser.vy = 0; loser.pops = loser.combo = 0; loser.scale = 1;
    clearInputs(loser); clearItem(loser); disarm(winner);
    winner.vx *= 0.7; winner.vy *= 0.7;
    if (loser.dummy) { emit(winner, 'practice'); return; }
    winner.celebrateAt = t;
    var points = winner.item === 'star' ? 2 : 1;
    if (points === 2) clearItem(winner);
    winner.score += points; winner.pops++; winner.combo++;
    winner.best = Math.max(winner.best, winner.combo);
    winner.scale = Math.min(GROW_MAX, 1 + GROW * winner.pops);
    callout(winner, 'star', 'score', points);
    stats.pops++;
    emit(winner, 'pop');
  }
  function showPop(loser) {
    burst(loser.x, loser.y, radius(loser));
    loser.el.style.display = 'none'; loser.sh.style.display = 'none';
    if (loser.dummy) return;
    var h = el('div', 'bb-hit', fxLayer);
    h.style.transform = translate(loser.x, loser.y) + (loser.face < 0 ? ' scaleX(-1)' : '');
    var hi = el('img', '', h);
    var f = loser.cid === 'character_05' ? 'hit2' : (Math.random() < 0.5 ? 'hit1' : 'hit2');
    hi.src = img(loser.cid, f); hi.alt = ''; loser.hitFrame = f;
    if (motion && motion.iconScale && motion.iconScale(hi) < 0) hi.style.scale = '-1 1';
    if (motion) {
      loser.hitSprite = makeSprite(h);
      loser.hitImage = hi;
    }
    el('b', '', h).innerHTML = DAZE;
    loser.hitEl = h;
  }
  function respawn(b, time) {
    var st = spawnPoint(b.id), t = time === undefined ? now() : time;
    clearInputs(b);
    b.popped = false; b.popUntil = 0; b.x = st.x; b.y = st.y; b.respawned = { x: st.x, y: st.y, at: t };
    b.vx = b.vy = 0; b.px = st.x; b.py = st.y; b.scale = b.shown = 1;
    b.pops = b.combo = 0; b.born = t; b.safeUntil = b.dummy ? 0 : t + SAFE_MS;
    if (!headless) showRespawn(b);
    emit(b, 'respawn');
  }
  function showRespawn(b) {
    if (b.hitEl) { b.hitEl.remove(); b.hitEl = b.hitImage = b.hitSprite = null; }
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
    var f = el('div', 'fx', fxLayer), k = Math.min(dense() ? 0.65 : 1.1, r / 50);
    f.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + k.toFixed(3) + ')';
    el('div', 'fx__ring', f);
    el('div', 'fx__star', f).innerHTML = STAR;
    for (var i = 0; i < (dense() ? 3 : 9); i++) {
      var d = el('i', 'fx__drop', f);
      d.style.setProperty('--a', (i * 40 + Math.random() * 20) + 'deg');
      d.style.setProperty('--d', (62 + Math.random() * 30) + 'px');
    }
    for (i = 0; i < (dense() ? 0 : 4); i++) {
      var s = el('i', 'fx__spark', f); s.innerHTML = SPARK; s.style.color = i % 2 ? '#f2c94c' : '#fff6cf';
      s.style.setProperty('--a', (i * 90 + 45) + 'deg'); s.style.setProperty('--d', '78px');
    }
    setTimeout(function () { f.remove(); }, 800);
  }

  /* ---------- shared pickups ---------- */
  var ITEM_KIND = ['shield', 'speed', 'star'];
  function emblem(path) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="currentColor" ' +
      'stroke-linejoin="round" stroke-width="1.4" d="' + path + '"/></svg>';
  }
  var MARK = {
    shield: emblem('M12 2L21 5V11Q21 18 12 22Q3 18 3 11V5ZM12 5V18Q18 15 18 11V7Z'),
    speed: emblem('M14 2L4 14H11L10 22L20 10H13Z'),
    star: emblem('M12 2L15 8L22 9L17 14L18 21L12 17L6 21L7 14L2 9L9 8Z')
  };
  function itemDelay() { return 8000 + Math.random() * 4000; }
  function makeItem(x, y, kind) {
    var node;
    if (!headless) {
      node = el('div', 'bb-item bb-' + kind, bubLayer);
      el('span', '', node).innerHTML = MARK[kind];
      node.style.transform = translate(x, y);
    }
    return { x: x, y: y, kind: kind, el: node };
  }
  function spawnItem() {
    var st, kind = ITEM_KIND[Math.floor(Math.random() * ITEM_KIND.length)];
    for (var n = 0; n < 64; n++) {
      var x = side + 28 + Math.random() * (W - side * 2 - 56), y = TOP + 28 + Math.random() * (H - TOP - 56);
      if (clearance(x, y, 29, null, field) < 0) continue;
      if (items.some(function (p) { return Math.hypot(p.x - x, p.y - y) < 74; })) continue;
      if (roster.some(function (b) {
        st = startPos(b.id);
        return Math.hypot(st.x - x, st.y - y) < baseR + 18;
      })) continue;
      items.push(makeItem(x, y, kind));
      break;
    }
  }
  // Fraction of this physics step at which a moving circle reached the
  // collection radius. Resolve simultaneous contacts once, in stable order.
  function contact(b, item) {
    var dx = b.px - item.x, dy = b.py - item.y, r = radius(b) + 26;
    var c = dx * dx + dy * dy - r * r;
    if (c <= 0) return 0;
    var vx = b.x - b.px, vy = b.y - b.py, dot = dx * vx + dy * vy;
    if (dot >= 0) return Infinity;
    var a = vx * vx + vy * vy, disc = dot * dot - a * c;
    return disc < 0 ? Infinity : (-dot - Math.sqrt(disc)) / a;
  }
  function pickups(t) {
    if (!itemCap || !roster.length) return;
    var count = roster.length, limit = Math.min(itemCap, count <= 4 ? 1 : count <= 12 ? 3 : 5);
    if (t >= nextItemAt) {
      nextItemAt = t + itemDelay();
      if (items.length < limit) spawnItem();
    }
    for (var i = items.length - 1; i >= 0; i--) {
      var item = items[i], winner = null, first = Infinity;
      for (var j = 0; j < count; j++) {
        var b = roster[j];
        if (!moving(b) || b.item) continue;
        var hit = contact(b, item);
        if (hit <= 1 && hit < first) { first = hit; winner = b; }
      }
      if (!winner) continue;
      items.splice(i, 1); if (item.el) item.el.remove();
      winner.item = item.kind; winner.itemUntil = t + (item.kind === 'speed' ? 3000 : 5000);
      callout(winner, item.kind, 'pickup');
      emit(winner, 'pickup');
    }
  }

  /* ---------- physics ---------- */
  var lastT = 0, running = true;
  var stats = { pops: 0, bounces: 0, frames: 0 };
  function bounds(b, t) {
    var r = radius(b), x = clamp(b.x, side + r, W - side - r), y = clamp(b.y, TOP + r, H - r);
    if (x === b.x && y === b.y) return;
    if (x !== b.x) b.vx = Math.sign(x - b.x) * Math.abs(b.vx) * RESTITUTION;
    if (y !== b.y) b.vy = Math.sign(y - b.y) * Math.abs(b.vy) * RESTITUTION;
    b.x = x; b.y = y; b.edge = t;
    disarm(b);
  }
  function collide(a, b, t) {
    var dx = b.x - a.x, dy = b.y - a.y, min = radius(a) + radius(b);
    var d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    var dist = Math.sqrt(d2);
    if (dist < 0.01) { dx = 1; dy = 0; dist = 1; }
    var nx = dx / dist, ny = dy / dist;
    var vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    var ma = a.shown * a.shown, mb = b.shown * b.shown;
    // Matching the predicted attack even briefly disqualifies a perfect dodge.
    if (a.evasion && a.evasion.opponent === b) a.evasion = null;
    if (b.evasion && b.evasion.opponent === a) b.evasion = null;
    if (vn < -25) {
      if (!shielded(a, t) && !shielded(b, t)) {
        var sa = strength(a), sb = strength(b);
        var winner = sa > sb ? a : b, loser = winner === a ? b : a;
        if (!winner.dummy && winner.dashUntil > t && Math.max(sa, sb) >= MIN_POP &&
            Math.max(sa, sb) > Math.min(sa, sb) * (1 + TIE)) {
          if (loser.item !== 'shield') { pop(loser, winner, t); return; }
          clearItem(loser); callout(loser, 'shield', 'perfect'); emit(loser, 'shield');
        }
      }
      // A bounced dash is spent. Speed items affect travel only, never impact power.
      disarm(a); disarm(b);
      var impulse = -2 * vn / (1 / ma + 1 / mb);
      a.vx -= impulse / ma * nx; a.vy -= impulse / ma * ny;
      b.vx += impulse / mb * nx; b.vy += impulse / mb * ny;
      stats.bounces++; a.lastBounce = b.lastBounce = t;
      emit(a.dummy ? b : a, 'bounce');
    }
    var over = min - dist, wa = mb / (ma + mb);
    a.x -= nx * over * wa; a.y -= ny * over * wa;
    b.x += nx * over * (1 - wa); b.y += ny * over * (1 - wa);
  }
  function step(dt, t) {
    var i, j, b, drag = Math.exp(-DRAG * dt);
    for (i = 0; i < field.length; i++) {
      b = field[i];
      b.px = b.x; b.py = b.y;
      if (b.popped) { if (t >= b.popUntil) respawn(b, t); else continue; }
      if (b.item && t >= b.itemUntil) clearItem(b);
      if (b.dashUntil <= t) b.power = 0;
      if (!b.dummy && !b.resting && t - b.lastMove >= REST_MS) {
        b.resting = true; b.vx = b.vy = 0;
        disarm(b); b.kick = null; emit(b, 'rest');
      }
      if (b.actions.length) applyAction(b, t);
      if (b.resting) continue;
      if (!b.dummy && b.active) b.survival = Math.max(b.survival, Math.floor((t - b.born) / 1000));
      b.phase += dt * 0.35 * b.spin;
      b.vx = b.vx * drag + Math.cos(b.phase) * DRIFT * DRAG * dt;
      b.vy = b.vy * drag + Math.sin(b.phase) * DRIFT * DRAG * dt * 0.7;
      applyKick(b, dt);
      var sp = Math.hypot(b.vx, b.vy);
      if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * dt * speed(b); b.y += b.vy * dt * speed(b);
      b.shown += (b.scale - b.shown) * Math.min(1, dt * 8);
      bounds(b, t);
    }
    for (i = 0; i < field.length; i++) {
      var a = field[i];
      if (!moving(a)) continue;
      for (j = i + 1; j < field.length && !a.popped; j++) {
        if (moving(field[j])) collide(a, field[j], t);
      }
    }
    // Separation at the edge of a crowded group can itself cross the wall.
    for (i = 0; i < field.length; i++) {
      b = field[i];
      if (b.popped) continue;
      bounds(b, t);
      if (b.evasion) judgeDodge(b, t);
    }
    pickups(t);
  }

  /* ---------- fixed-size nameplates and feedback ---------- */
  function nameplate(b, x, y, r, t) {
    var found = b.findUntil > t, tag = b.tag, name = b.name || '';
    if (name !== b.labelName || b.fullLabel !== found || b.wasOut !== b.popped || b.wasIdle !== b.resting) {
      b.labelName = name; b.fullLabel = found; b.wasOut = b.popped; b.wasIdle = b.resting;
      b.label.textContent = name;
      tag.classList.toggle('bb-found', found);
      tag.classList.toggle('bb-out', b.popped);
      tag.classList.toggle('bb-idle', b.resting);
      // Read layout only on a change. CSS uses the font's actual text width.
      b.labelWidth = tag.offsetWidth || Math.min(found ? W - 12 : 109, 22 + Array.from(name).length * 15);
    }
    if (b.popped) tag.style.setProperty('--bb-life', clamp((1 - (b.popUntil - t) / POP_MS) * 100, 0, 100) + '%');
    var w = b.labelWidth, tx = clamp(x, w / 2 + 3, W - w / 2 - 3);
    // Move a label in small, discrete rows, keeping it close to the same bubble.
    var home = clamp(y + r - 9, TOP + 4, H - 27), ty = home;
    var offsets = [0, -25, 25, -50, 50];
    for (var i = 0; i < offsets.length; i++) {
      var test = home + offsets[i];
      if (test < TOP + 3 || test > H - 26) continue;
      if (!tags.some(function (other) {
        return Math.abs(other.y - test) < 24 && Math.abs(other.x - tx) < (w + other.w) / 2 + 2;
      })) { ty = test; break; }
    }
    tags.push({ x: tx, y: ty, w: w });
    tag.style.transform = translate(tx, ty) + ' translateX(-50%)';
  }
  function drawState(b, t) {
    var guard = b.safeUntil > t, found = b.findUntil > t;
    var state = [guard, guard && b.safeUntil - t < 340, found, b.item, b.combo, b.resting,
      b.evadeUntil > t, b.dashUntil > t, t - b.lastBounce < 155].join('|');
    if (b.renderState === state) return;
    b.renderState = state;
    var cls = b.el.classList;
    cls.toggle('guard', guard);
    cls.toggle('fading', guard && b.safeUntil - t < 340);
    cls.toggle('located', found);
    cls.toggle('rest', b.resting);
    cls.toggle('evading', b.evadeUntil > t);
    cls.toggle('charging', b.dashUntil > t);
    cls.toggle('bounce', t - b.lastBounce < 155);
    cls.toggle('fire', b.combo >= 3);
    cls.toggle('crowned', b.combo >= 5);
    cls.toggle('rainbow', b.combo >= 8);
    b.el.setAttribute('data-item', b.item);
    if (b.iconItem !== b.item) {
      b.iconItem = b.item;
      b.icon.innerHTML = MARK[b.item] || '';
    }
  }
  function makeSprite(parent) {
    var canvas = el('canvas', 'bb-motion', parent);
    canvas.width = canvas.height = 144;
    canvas.setAttribute('aria-hidden', 'true');
    return { ctx: canvas.getContext('2d'), parent: parent, last: '' };
  }
  // Classic bubbles are DOM elements. Reuse the physics loop and only
  // rasterise into a bubble when it actually changes costume or pose.
  function animate(b, t, sp) {
    var sprite = b.popped ? b.hitSprite : b.sprite;
    if (!sprite) return;
    var still = b.resting || (reduced && reduced.matches);
    var action = sp > RUN_SPEED ? 'run' : 'idle', ms = t - b.born + b.phase * 870;
    if (b.popped) {
      action = 'hit'; ms = Math.min(1 - 1e-6, 1 - (b.popUntil - t) / POP_MS) * motion.duration(action);
    } else if (t - b.dodgeAt < motion.duration('dodge') && b.dodgeAt >= b.lastAttack) {
      action = 'dodge'; ms = t - b.dodgeAt;
    } else if (b.dashUntil > t) {
      action = 'dash'; ms = (1 - (b.dashUntil - t) / DASH_MS) * motion.duration(action);
    } else if (t - b.celebrateAt < motion.duration('win')) {
      action = 'win'; ms = t - b.celebrateAt;
    } else if (t - b.findAt < motion.duration('jump')) {
      action = 'jump'; ms = t - b.findAt;
    } else if (b.safeUntil > t && action === 'idle') {
      action = 'guard';
    }
    if (action === 'idle' && motion.idleAction) action = motion.idleAction(ms, still);
    var index = motion.frameAt(action, ms, still);
    // Preserve the original illustrated run and hit variants when available.
    var im = b.popped ? b.hitImage : action === 'run' ? b.imgs[index < 3 ? 2 : 3] : b.imgs[0];
    if (!im.naturalWidth || !im.complete) im = b.imgs[0];
    var key = (im.currentSrc || im.src) + '|' + action + index;
    if (key === sprite.last && im.complete) return;
    sprite.ctx.clearRect(0, 0, 144, 144);
    var shown = motion.draw(sprite.ctx, im, { x: 72, y: 72, size: 144, action: action, frame: index });
    sprite.parent.classList.toggle('has-motion', shown);
    sprite.last = shown ? key : '';
  }
  function render(t) {
    tags.length = 0;
    // Found labels have first choice of position and draw over all normal ones.
    var display = field.slice().sort(function (a, b) { return (b.findUntil > t) - (a.findUntil > t); });
    for (var i = 0; i < display.length; i++) {
      var b = display[i];
      if (b.popped) { animate(b, t, 0); nameplate(b, b.x, b.y, 36, t); continue; }
      drawState(b, t);
      var sp = Math.hypot(b.vx, b.vy), k = baseR * b.shown / 50;
      // idle bob fades in/out smoothly (~150 ms) instead of popping in when a fast bubble slows / reverses
      var bobT = Math.max(0, 1 - sp / 200);
      b.bobA = b.bobA === undefined ? bobT : b.bobA + (bobT - b.bobA) * Math.min(1, frameDt * 7);
      var bob = Math.sin(t / 1000 * 1.7 + b.phase * 3) * 4 * b.bobA;
      // interpolate between the previous and the current physics step (a teleport — respawn / reset — snaps)
      var rx = b.x, ry = b.y;
      if (b.px !== undefined && Math.abs(b.x - b.px) + Math.abs(b.y - b.py) < 60) { rx = b.px + (b.x - b.px) * alpha; ry = b.py + (b.y - b.py) * alpha; }
      var y = clamp(ry + bob, TOP + radius(b), H - radius(b));
      nameplate(b, rx, y, radius(b), t);
      b.el.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + k.toFixed(3) + ')';
      b.el.style.zIndex = b.findUntil > t ? '1999' : String(Math.round(ry + baseR * b.shown));
      b.el.classList.toggle('near-top', y - radius(b) < TOP + 22);
      var shk = k * (1 - bob / 40);
      b.sh.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + (ry + baseR * b.shown * 1.08).toFixed(2) + 'px,0) scale(' + shk.toFixed(3) + ')';
      animate(b, t, sp);
      // Keep ordinary images available while a new roster costume is loading.
      var f;
      if (sp > RUN_SPEED) {
        if (Math.abs(b.vx) > 20) b.face = b.vx < 0 ? -1 : 1;
        f = (Math.floor(t / 110) % 2) ? 'r2' : 'r1';
      } else {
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
  // stop → start can happen between two animation frames on a lobby reset.
  var framePending = false;
  function scheduleFrame() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(frame);
  }
  function frame() {
    framePending = false;
    if (!running) return;
    updateField();
    var t = now();
    frameDt = Math.min(0.1, Math.max(0, (t - (lastT || t)) / 1000));
    acc += frameDt;
    lastT = t;
    if (acc > 0.1) acc = 0.1;                                   // long stall (tab hidden): don't fast-forward
    var st = t - acc * 1000;                             // simulated clock stays in sync with now()
    while (acc >= STEP) {
      st += STEP * 1000; acc -= STEP;
      step(STEP, st);
    }
    alpha = acc / STEP;
    render(t);
    // The DOM for this frame has been updated. Display scan-out and the
    // compositor are outside the simulation's timing boundary.
    if (opts.onFrame) opts.onFrame();
    stats.frames++;
    scheduleFrame();
  }
  function startLoop() { if (running) return; running = true; lastT = 0; scheduleFrame(); }
  function stopLoop() { running = false; acc = 0; }
  if (!headless) scheduleFrame();

  // Queue time uses the TV clock at receipt and dispatch, independent of both
  // the phone's clock and the simulated timestamps of catch-up steps.
  function report(b, kind, result, at, sample) {
    if (opts.onAction) opts.onAction(b, kind, result, Math.max(0, now() - at), sample);
  }
  function queueAction(b, kind, t, sample) {
    if (!Number.isFinite(t)) t = now();
    // A burst can arrive as a background tab wakes, before the first frame.
    if (b.actions.length >= MAX_PENDING) discardStale(b, t);
    if (kind !== 'push' && kind !== 'dodge' && kind !== 'find') report(b, kind, 'invalid', t);
    else if (pausedAt !== null) report(b, kind, 'paused', t);
    else if (kind === 'find') {
      if (t - b.findAt < 5000) { report(b, kind, 'cooldown', t); return false; }
      b.findAt = t; b.findUntil = t + 2000;
      emit(b, 'find'); report(b, kind, 'applied', t, sample); return true;
    }
    else if (b.popped) report(b, kind, 'popped', t, sample);
    else if (b.actions.length >= MAX_PENDING) report(b, kind, 'overflow', t);
    else { b.actions.push({ kind: kind, at: t, sample: sample, guarded: shielded(b, t) }); return true; }
    return false;
  }
  function clearInputs(b) {
    b.kick = null; b.taps.length = 0; b.dodgeAt = b.lastAttack = -Infinity;
    b.evadeUntil = 0; disarm(b); clearQueue(b);
  }
  function clearQueue(b) {
    while (b.actions.length) {
      var a = b.actions.shift();
      report(b, a.kind, b.popped ? 'popped' : 'cleared', a.at);
    }
  }
  function discardStale(b, time) {
    while (b.actions.length && time - b.actions[0].at > MAX_AGE_MS) {
      var a = b.actions.shift();
      report(b, a.kind, 'stale', a.at);
    }
  }
  function applyAction(b, t) {
    // One action per simulation step in arrival order.
    discardStale(b, now());
    if (!b.actions.length || b.actions[0].at > t) return;
    var a = b.actions.shift();
    if (b.resting) {
      b.resting = false; b.born = t; b.safeUntil = t + SAFE_MS;
      emit(b, 'wake');
    }
    var applied = a.kind === 'push' ? doPush(b, t, a.guarded) : doDodge(b, t);
    if (applied) { b.lastMove = t; b.active++; emit(b, a.kind); }
    report(b, a.kind, applied ? 'applied' : 'cooldown', a.at, a.sample);
  }
  // Counter-only clients cannot supply ordering. Retain their push-first convention.
  function queueInput(b, push, dodge, t) {
    for (var k = Math.min(push, PUSH_PER_SEC); k > 0; k--) queueAction(b, 'push', t);
    if (dodge) queueAction(b, 'dodge', t);
  }

  // The room clock advances in the same fixed ticks as the browser. No
  // wall-clock timers, sprite creation or DOM reads run on the room host.
  function advance(seconds) {
    if (!headless || pausedAt !== null || !running) return;
    updateField();
    acc += seconds;
    while (acc + 1e-10 >= STEP) {
      acc -= STEP;
      simulationTime += STEP * 1000;
      step(STEP, simulationTime);
    }
  }
  var fields = ['id', 'x', 'y', 'vx', 'vy', 'shown', 'phase', 'combo', 'resting', 'popped',
    'item', 'born', 'popUntil', 'safeUntil', 'dashUntil', 'evadeUntil', 'findUntil',
    'dodgeAt', 'lastAttack', 'celebrateAt', 'findAt', 'lastBounce'];
  function capture() {
    updateField();
    return { mode: 'classic', t: Math.round(now()), radius: baseR,
      items: items.map(function (item) { return [item.x, item.y, item.kind]; }),
      actors: field.map(function (b) {
        return fields.map(function (key) {
          var v = b[key];
          if (typeof v !== 'number') return v;
          return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
        });
      }) };
  }
  function remoteFrame(data, project) {
    if (headless || !data || data.mode !== 'classic' || !Array.isArray(data.actors)) return false;
    if (opts.onSound && data.sounds) data.sounds.forEach(function (kind) { opts.onSound(kind); });
    updateField();
    baseR = data.radius;
    frameDt = clamp((data.t - lastT) / 1000, 0, .1);
    lastT = data.t; alpha = 1;
    field = [];
    data.actors.forEach(function (row) {
      var b = row[0] === '@practice' ? practice : bubbles[row[0]];
      if (!b) return;
      var popped = b.popped, prior = b.celebrateAt;
      for (var i = 1; i < fields.length; i++) b[fields[i]] = row[i] == null ? -Infinity : row[i];
      if (!popped && b.popped) showPop(b);
      else if (popped && !b.popped) showRespawn(b);
      if (b.celebrateAt > prior && data.t - b.celebrateAt < 650) callout(b, 'star', 'score', 1);
      field.push(b);
    });
    if (project) project(field);
    // Retain settled pickup nodes so CSS animations survive frame changes.
    var old = items;
    items = data.items.map(function (row) {
      var i = old.findIndex(function (p) { return p.x === row[0] && p.y === row[1] && p.kind === row[2]; });
      return i >= 0 ? old.splice(i, 1)[0] : makeItem(row[0], row[1], row[2]);
    });
    old.forEach(function (p) { p.el.remove(); });
    render(data.t);
    stats.frames++;
    return true;
  }
  return {
    W: W, H: H, R0: R0, bubbles: bubbles, slotOf: slotOf, slots: SLOTS, stats: stats,
    advance: advance, capture: capture, remoteFrame: remoteFrame,
    get baseR() { return baseR; }, set baseR(v) { baseR = v; },
    get running() { return running; }, get paused() { return pausedAt !== null; },
    get items() { return items; }, get practice() { return practice; },
    configure: configure, pause: pause, resetScores: resetScores,
    get order() { return order; }, set order(v) { order = v; },
    startPos: startPos, assignSlots: assignSlots, setChar: setChar, makeBubble: makeBubble, removeBubble: removeBubble,
    respawn: respawn, queueInput: queueInput, queueAction: queueAction, clearInputs: clearInputs,
    startLoop: startLoop, stopLoop: stopLoop,
    resetClock: function () { lastT = 0; acc = 0; }, hash: hash, el: el, now: now
  };
  };
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
