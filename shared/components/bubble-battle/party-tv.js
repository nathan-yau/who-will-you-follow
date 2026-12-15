/* Canvas adapter for directional warm-ups. The existing GNWarmupTV owns
   identity, delivery, deduplication, clock sampling, pause and the TV lease. */
(function () {
  'use strict';
  var assets = new URL('.', document.currentScript.src);
  var TAU = Math.PI * 2, STEP = 1 / 60;
  var font = ' "Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif';
  function circle(ctx, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.closePath();
  }
  function plate(ctx, x, y, w, h, radius, fill) {
    ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, h, radius);
    ctx.fillStyle = fill; ctx.fill();
  }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function image(src) {
    var im = new Image();
    im.src = src;
    return im;
  }
  window.GNPartyTV = function (o, mode, state) {
    var field = o.bubLayer.parentElement, canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d'), hud = document.createElement('div');
    var title = window.GNPartyCatalog[mode].title;
    var running = false, paused = false, request, last = null, accumulated = 0;
    var stats = { frames: 0, mode: mode }, bubbles = Object.create(null);
    var fx = [], names = [], placed = [], banner, low = false, lastHUD, lastStatus = '';
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)'), lowSetting = false;
    var motion = window.GNCharacterMotion;
    var sky = mode === 'tiles' ? image(new URL('cloud-sea.png', assets).href) : null;
    var seed = (state.gameId + '-' + state.epoch + '-' + state.serial).split('').reduce(function (a, c) {
      return Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
    }, 2166136261);
    var g = {
      players: [], time: 0, seed: seed, settings: state.settings || {}, hud: '', avatar: avatar, sky: drawSky, fx: effect, pose: pose,
      random: function () { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; },
      get lowFx() { return low; },
      score: function (p, n, label) {
        if (!running || paused || !Number.isInteger(n) || n <= 0 || !p || p.resting) return;
        p.score += n;
        pose(p, 'win');
        // A scrolling course anchors its score effects in world space.
        if (rules && rules.reward) rules.reward(p, n, label);
        else effect(p.x, p.y - 24, label || '+' + n, '#fff2a0');
        o.onEvent(p, 'pickup');
      },
      banner: function (heading, sub, seconds) {
        banner = { title: heading, sub: sub || '', start: g.time, end: g.time + (seconds || 2) };
        o.onEvent(null, 'perfect');
      }
    };
    var rules = window.GNPartyModes[mode](g);
    canvas.className = 'gn-party-field';
    canvas.dataset.mode = mode;
    canvas.width = 1536; canvas.height = 864;
    ctx.scale(1.5, 1.5);
    hud.className = 'gn-party-hud';
    var tag = document.createElement('strong'), summary = document.createElement('span');
    tag.textContent = title;
    hud.append(tag, summary);
    field.append(canvas, hud);
    field.dataset.party = mode;
    field.classList.add('has-party');

    function drawSky(c) {
      var gradient = c.createLinearGradient(0, 152, 0, 576);
      gradient.addColorStop(0, '#468ba1'); gradient.addColorStop(1, '#123d61');
      c.fillStyle = gradient; c.fillRect(0, 152, 1024, 424);
      if (sky && sky.naturalWidth) c.drawImage(sky, -10, 72, 1044, 588);
      if (low) return;
      for (var i = 0; i < 19; i++) {
        var t = g.time * (10 + i % 4 * 5);
        var x = (i * 233 + Math.cos(t / 22 + i) * 21 + 32) % 1024;
        var y = 589 - (i * 117 + t) % 457;
        c.fillStyle = i % 2 ? '#ffeab476' : '#f9ffff70';
        circle(c, x, y, 1 + i % 3); c.fill();
      }
    }
    function effect(x, y, text, color) {
      if (!Number.isFinite(x + y)) return;
      fx.push({ x: x, y: y, text: text, color: color || 'white', time: g.time });
      if (fx.length > (low ? 6 : 24)) fx.shift();
    }
    // Draw labels after all avatars. Move a crowded label by one row or
    // to the opposite side of its character before overlapping another.
    function labels(c, label) {
      var p = label.p, x = label.x, y = label.y, r = label.r, found = label.found;
      c.globalAlpha = label.alpha;
      var text = String(p.name || ''), size = found ? 17 : 13;
      c.font = '800 ' + size + 'px' + font;
      if (text !== p.measured || found !== p.highlight) {
        p.measured = text; p.highlight = found;
        if (!found && c.measureText(text).width > 84) {
          var letters = Array.from(text);
          while (letters.length > 1 && c.measureText(letters.join('') + '…').width > 84) letters.pop();
          text = letters.join('') + '…';
        }
        p.label = text;
        p.width = Math.min(600, Math.ceil(c.measureText(text).width + 15));
      }
      var mark = p.team != null && p.badge ? 16 : 0;
      var w = p.width + mark, h = found ? 25 : 16;
      var left = clamp(x, 3 + w / 2, 1021 - w / 2), top = clamp(y + r + 1, 155, 574 - h);
      var above = y - r * 1.6 - h - 2;
      var options = [top, above, top + h + 2, above - h - 2];
      var best = Infinity;
      for (var i = 0; i < options.length; i++) {
        var a = options[i], penalty = i;
        if (a < 153 || a + h > 575) continue;
        for (var n = 0; n < placed.length; n++) {
          var other = placed[n];
          if (Math.abs(other.x - left) * 2 < other.w + w + 3 &&
            other.y < a + h + 1 && a < other.y + other.h + 1) penalty += 30;
        }
        for (var j = 0; j < names.length; j++) {
          var player = names[j];
          if (player !== label && Math.abs(player.x - left) < player.r + w / 2 &&
            a < player.y + player.r && a + h > player.y - player.r * 1.32) penalty += 5;
        }
        if (penalty < best) { best = penalty; top = a; }
        if (!penalty) break;
      }
      placed.push({ x: left, y: top, w: w, h: h });
      plate(c, left, top, w, h, h / 2, found ? '#ffe98b' : '#142637ec');
      if (mark) {
        c.fillStyle = found ? '#5b290e' : p.color;
        c.fillText(p.badge, left - w / 2 + 12, top + h / 2, mark);
      }
      c.fillStyle = found ? '#5b290e' : '#fffdf4';
      c.fillText(p.label, left + mark / 2, top + h / 2, p.width - 8);
    }
    // Events take priority over locomotion. Use the match clock and the
    // actual accepted skill so a rejected tap never interrupts a TV pose.
    function pose(p, name) {
      p.motion = name;
      p.motionStart = g.time;
    }
    function skill(p, key, wasCarrier) {
      var primary = key === 'a';
      if (mode === 'tiles') return primary ? 'jump' : 'dash';
      if (mode === 'soccer' && !p.run) return 'kick';
      if (mode === 'paint' && primary) return 'cast';
      if (primary) return 'dash';
      if (mode === 'giant') return p.shield > g.time ? 'guard' : 'cast';
      if (mode === 'infection') return wasCarrier ? 'cast' : 'guard';
      return 'dodge';
    }
    function sprite(c, p, x, y, r) {
      var moving = Math.hypot(p.vx, p.vy) > 22;
      if ((p.carrier && p.wasCarrier === false) || (p.stun > g.time && p.stun !== p.lastStun)) pose(p, 'hit');
      p.lastStun = p.stun; p.wasCarrier = p.carrier;
      var action = p.motion, elapsed = (g.time - p.motionStart) * 1000;
      if (p.out && !p.waiting) {
        action = 'fall';
        elapsed = Math.min(.999, (g.time - p.fellAt) / .44) * motion.duration(action);
      } else if (p.resting || !action || elapsed >= motion.duration(action)) {
        elapsed = now() + p.phase;
        if (p.resting) action = 'idle';
        else if (p.badge === '★') {
          action = 'win'; elapsed = (g.time - p.motionStart) * 1000;
        }
        else if (moving) action = 'run';
        else if (p.shield > g.time) action = 'guard';
        // Teeter and flail on a cracking tile before the real fall.
        else if (p.badge === '!') action = 'fall';
        else action = motion.idleAction ? motion.idleAction(elapsed, reduced.matches) : 'idle';
      }
      return motion.draw(c, p.art, {
        action: action, frame: motion.frameAt(action, elapsed, reduced.matches || p.resting),
        x: x, y: y - r * .36, size: Math.min(r * 3.7, r * 2.8 + 19), facing: p.facing
      });
    }
    function avatar(c, p, x, y, r, groundY) {
      if (!(r > 0) || !Number.isFinite(x + y + r)) return;
      c.save();
      var found = g.time < p.located;
      var tint = p.color || '#33779f';
      if (p.resting && !found) c.globalAlpha *= .52;
      c.textBaseline = 'middle'; c.textAlign = 'center';
      // Anchor the feet, not the face. On a jump the shadow stays on the tile.
      if (!p.out) {
        var floor = groundY == null ? y : groundY;
        var shadow = r * (1 - Math.min(.36, (floor - y) / 110));
        c.beginPath(); c.ellipse(x, floor + r * .83, shadow, shadow * .24, 0, 0, TAU);
        c.fillStyle = '#11223263'; c.fill();
        if (found || p.team != null || p.badge) {
          c.lineWidth = found ? 4 : 2.5;
          c.strokeStyle = found ? '#ffe16e' : tint; c.stroke();
        }
      }
      if (!(p.faceUntil > g.time) && Math.abs(p.vx) > 22) p.facing = p.vx < 0 ? -1 : 1;
      var im = p.art;
      if (!motion || !sprite(c, p, x, y, r)) {
        if (im && im.naturalWidth) {
          var scale = r * 2.36 / Math.max(im.naturalWidth, im.naturalHeight);
          var w = im.naturalWidth * scale, h = im.naturalHeight * scale;
          var relative = motion && motion.iconScale ? motion.iconScale(im) : 1;
          c.save(); c.translate(x, y - r * .18);
          c.scale(relative * (p.facing < 0 ? -1 : 1), 1);
          c.drawImage(im, -w / 2, -h / 2, w, h); c.restore();
        } else {
          c.fillStyle = '#243950'; c.font = '800 17px' + font;
          c.fillText(Array.from(p.name || '●')[0], x, y, r * 1.4);
        }
      }
      if (found) {
        var tip = Math.max(168, y - r * 1.56 - 6 + (low ? 0 : 3 * Math.cos(g.time * 12)));
        c.beginPath(); c.moveTo(x - 10, tip - 12); c.lineTo(x + 10, tip - 12);
        c.lineTo(x, tip); c.closePath();
        c.lineWidth = 2; c.strokeStyle = '#683c19'; c.stroke();
        c.fillStyle = '#ffe16e'; c.fill();
      }
      if ((p.badge && p.team == null && !p.out) || p.resting) {
        var badge = p.resting ? 'Zz' : String(p.badge);
        c.font = '900 14px' + font;
        var bw = Math.min(65, Math.max(18, c.measureText(badge).width + 6));
        var bx = clamp(x + r + 5, 1 + bw / 2, 1022 - bw / 2), by = Math.max(153, y - r * 1.45);
        plate(c, bx, by, bw, 18, 9, '#192d44');
        c.fillStyle = '#fff4b2'; c.fillText(badge, bx, by + 9, bw - 3);
      }
      if (!p.out) names.push({ p: p, x: x, y: y, r: r, found: found, alpha: c.globalAlpha });
      c.restore();
    }
    function render() {
      low = lowSetting || reduced.matches;
      var status = g.hud || '左邊移動　右邊出招';
      if (status !== lastHUD) {
        lastHUD = status;
        if (window.GNPartyHUD) window.GNPartyHUD(summary, mode, status);
        else summary.textContent = status;
      }
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 152, 1024, 424); ctx.clip();
      ctx.clearRect(0, 152, 1024, 424);
      names.length = placed.length = 0;
      ctx.save(); rules.draw(ctx); ctx.restore();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      names.sort(function (a, b) { return Number(a.found) - Number(b.found) || b.y - a.y; });
      names.forEach(function (row) { labels(ctx, row); });
      ctx.globalAlpha = 1;
      ctx.font = '900 19px' + font; ctx.lineJoin = 'round';
      fx = fx.filter(function (f) {
        var age = g.time - f.time;
        if (age >= .78) return false;
        ctx.globalAlpha = clamp((.78 - age) * 4, 0, 1);
        var y = clamp(f.y - (low ? 0 : age * 35), 167, 557);
        // Keep the feedback near the action without painting over a face.
        // Choose a side only once, so crossing players cannot flip the text.
        if (f.left == null) {
          var half = Math.min(87, ctx.measureText(f.text).width / 2) + 5;
          var gap = 0;
          for (var i = 0; i < names.length; i++) {
            var a = names[i];
            if (Math.abs(a.x - f.x) < half + a.r && Math.abs(a.y - y) < a.r + 14)
              gap = Math.max(gap, a.r + half + 4);
          }
          f.left = clamp(f.x + (f.x < 512 ? gap : -gap), half, 1024 - half);
        }
        var x = f.left;
        ctx.strokeStyle = '#0a2034'; ctx.lineWidth = 4; ctx.strokeText(f.text, x, y, 174);
        ctx.fillStyle = f.color; ctx.fillText(f.text, x, y, 174);
        return true;
      });
      ctx.globalAlpha = 1;
      if (banner && banner.end > g.time) {
        var t = g.time - banner.start;
        ctx.translate(512, 349 + (low ? 0 : -28 * Math.exp(-10 * t)));
        if (!low) for (var i = 0; i < 28; i++) {
          ctx.fillStyle = ['#ffe27b','#c7f8de','#eea2b9','#75d1ff'][i % 4];
          ctx.fillRect(Math.sin(i * 69 + t) * 370, (t * 168 + i * 83) % 344 - 180, 6, 10);
        }
        plate(ctx, 0, -57, 435, 114, 31, '#192a42ee');
        ctx.fillStyle = '#ffe997'; ctx.font = '900 32px' + font;
        ctx.fillText(banner.title, 0, banner.sub ? -15 : 0, 394);
        ctx.fillStyle = '#fff'; ctx.font = '700 19px' + font;
        ctx.fillText(banner.sub, 0, 24, 395);
      } else if (!g.players.length) {
        plate(ctx, 512, 325, 318, 58, 25, '#183447ec');
        ctx.fillStyle = 'white'; ctx.font = '700 20px' + font;
        ctx.fillText('掃碼揀角色，一齊加入！', 512, 354);
      }
      ctx.restore();
    }
    function clear(p) {
      p.dx = p.dy = p.vx = p.vy = 0;
      p.until = 0;
      if (rules.release) rules.release(p);
    }
    function now() { return Math.round(g.time * 1000); }
    function frame() {
      if (!running) return;
      var t = performance.now();
      if (!paused && !document.hidden) {
        accumulated += last == null ? 0 : clamp((t - last) / 1000, 0, .1);
        while (accumulated >= STEP) {
          accumulated -= STEP;
          g.time += STEP;
          for (var i = 0; i < g.players.length; i++) {
            var p = g.players[i];
            if (p.until <= t) p.dx = p.dy = 0;
            if (!p.resting && now() - p.lastMove >= 30000) {
              p.resting = true; clear(p); o.onEvent(p, 'rest');
            }
          }
          rules.step(STEP);
        }
        render();
        stats.frames++;
        o.onFrame();
        var next = g.players.map(function (p) { return p.status + '/' + p.color; }).join('|');
        if (lastStatus !== next) { lastStatus = next; o.onEvent(null, 'status'); }
      }
      last = t;
      request = requestAnimationFrame(frame);
    }
    function setChar(p, id) {
      p.cid = id;
      var src = o.img(id, 'stale1');
      if (src !== p.src) {
        p.src = src; p.art = image(src);
        if (motion && motion.prepare) {
          var current = p.art;
          var ready = motion.prepare(current);
          if (mode === 'adventure') ready.then(function (ok) {
            if (ok && running && current === p.art) motion.prepare(current, true);
          });
        }
      }
    }
    function makeBubble(row) {
      var p = { id: row.id, name: row.nickname || '', x: 512, y: 360, vx: 0, vy: 0, dx: 0, dy: 0,
        lastMove: now(), score: 0, combo: 0, best: 0, active: 0, perfect: 0, survival: 0,
        resting: false, located: -10, status: '', color: '', badge: '', until: 0, lastAct: -10,
        facing: 1, phase: g.players.length * 2089, tapsAt: { a: -2, b: -2 } };
      setChar(p, row.characterId);
      g.players.push(p); rules.join(p);
      return p;
    }
    function removeBubble(p) {
      rules.leave(p);
      var i = g.players.indexOf(p);
      if (i >= 0) g.players.splice(i, 1);
    }
    function queue(p, key, time, sample, event) {
      var accepted = false;
      if (paused) return false;
      if (key === 'find') {
        if (g.time >= p.located + 3) { p.located = g.time + 2; pose(p, 'jump'); accepted = true; }
      } else if (rules.control) {
        if (key !== 'chat') {
          var scale = Math.max(100, Math.hypot(event.x, event.y));
          p.dx = event.x / scale; p.dy = event.y / scale; p.until = time + 700;
        }
        if (p.dx || p.dy || key !== 'move') { p.lastMove = now(); p.resting = false; }
        accepted = rules.control(p, key, event);
        if (accepted && !['upA','upB','chat'].includes(key) &&
            (key !== 'move' || ((p.dx || p.dy) && g.time - p.lastAct >= 1))) {
          p.active++; p.lastAct = g.time;
          o.onEvent(p, key === 'a' ? 'push' : 'move');
        }
      } else {
        var length = Math.max(100, Math.hypot(event.x, event.y));
        p.dx = event.x / length; p.dy = event.y / length;
        p.until = time + 700;
        if (p.dx || p.dy || key !== 'move') {
          p.lastMove = now();
          p.resting = false;
        }
        if (key === 'move') accepted = true;
        else if (g.time - p.tapsAt[key] >= .16) {
          p.tapsAt[key] = g.time;
          var wasCarrier = p.carrier;
          accepted = rules.action(p, key) !== false;
          if (accepted) pose(p, skill(p, key, wasCarrier));
        }
        if (accepted && (key !== 'move' || ((p.dx || p.dy) && g.time - p.lastAct >= 1))) {
          p.active++; p.lastAct = g.time;
          o.onEvent(p, key === 'a' ? 'push' : key === 'b' ? 'dodge' : 'move');
        }
      }
      o.onAction(p, key, accepted ? 'applied' : 'cooldown', Math.max(0, performance.now() - time), sample);
      return accepted;
    }
    return {
      stats: stats, bubbles: bubbles, slotOf: {}, slots: [], order: [], W: 1024, H: 576, R0: 22, now: now,
      makeBubble: makeBubble, removeBubble: removeBubble, clearInputs: clear, queueAction: queue,
      setChar: setChar, assignSlots: function (list) {
        list.forEach(function (row) { if (bubbles[row.id]) setChar(bubbles[row.id], row.characterId); });
      },
      scene: rules.snapshot,
      configure: function (settings) {
        lowSetting = settings.fx === 'low'; low = lowSetting || reduced.matches;
        g.settings = settings;
        if (rules.configure) rules.configure(settings);
      },
      resetScores: function () {
        g.players.forEach(function (p) { p.score = p.active = p.perfect = p.survival = p.combo = p.best = 0; });
        fx = [];
      },
      pause: function (value) {
        paused = !!value;
        if (paused) {
          g.players.forEach(function (p) {
            p.until = p.dx = p.dy = 0;
            if (rules.release) rules.release(p);
          });
          render();
        }
        last = null;
      },
      resetClock: function () { last = null; accumulated = 0; },
      get running() { return running; },
      startLoop: function () {
        if (running) return;
        running = true;
        request = requestAnimationFrame(frame);
      },
      stopLoop: function () {
        running = false; cancelAnimationFrame(request);
        field.classList.remove('has-party'); delete field.dataset.party;
        canvas.remove(); hud.remove();
      }
    };
  };
})();
