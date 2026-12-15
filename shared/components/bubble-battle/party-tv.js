/* Canvas adapter for directional warm-ups. The existing GNWarmupTV owns
   identity, delivery, deduplication, clock sampling, pause and the TV lease. */
(function (window) {
  'use strict';
  var assets = typeof document !== 'undefined' && new URL('.', document.currentScript.src);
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
  // Shared stage art is deliberately independent of the translated controller messages.
  var ink = '#10233e', mint = '#6af4bb', berry = '#ff6797', gold = '#ffda64';
  function dot(c, x, y, r, color) {
    circle(c, x, y, r); c.fillStyle = color; c.fill();
  }
  function shape(c, coords, fill, edge) {
    c.beginPath(); c.moveTo(coords[0], coords[1]);
    for (var i = 2; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
    c.closePath(); c.fillStyle = fill; c.fill();
    if (edge) { c.lineWidth = 1.5; c.strokeStyle = edge; c.stroke(); }
  }
  function star(c, x, y, r, color) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = i * Math.PI / 5, length = i % 2 ? r * .49 : r;
      c.lineTo(x + length * Math.sin(a), y - length * Math.cos(a));
    }
    c.closePath(); c.fillStyle = color; c.fill(); c.strokeStyle = '#733e2b'; c.lineWidth = 1.5; c.stroke();
  }
  function symbol(c, kind, x, y, size, tint) {
    c.save(); c.translate(x, y); c.scale(size / 10, size / 10);
    c.lineJoin = c.lineCap = 'round';
    if (kind === 0) dot(c, 0, 0, 8.5, tint);
    else if (kind === 1) shape(c, [0,-10,10,0,0,10,-10,0], tint);
    else if (kind === 2) shape(c, [0,-10,10,8,-10,8], tint);
    else if (kind === 3) {
      c.fillStyle = tint; c.fillRect(-3,-9,6,18); c.fillRect(-9,-3,18,6);
    } else if (kind === 'crown') {
      shape(c, [-10,-6,-4,-2,0,-9,4,-2,10,-6,7,6,-7,6], gold, '#794517');
      plate(c, 0, 4, 14, 3, 1.5, '#ff9733');
      dot(c, 0, 0, 2, '#e5416a');
    } else if (kind === 'shield') {
      shape(c, [-8,-6,0,-9,8,-6,7,3,0,10,-7,3], tint, '#174467');
      shape(c, [0,-7,6,-5,5,2,0,7], '#fff8');
    } else if (kind === 'germ') {
      c.strokeStyle = tint; c.lineWidth = 2.4;
      for (var j = 0; j < 8; j++) {
        c.rotate(TAU / 8); c.beginPath(); c.moveTo(6,0); c.lineTo(9,0); c.stroke();
      }
      dot(c, 0, 0, 7.3, tint); dot(c, -3, -1, 1.45, ink); dot(c, 3, -1, 1.45, ink);
    } else if (kind === 'crack') {
      shape(c, [0,-10,9,6,7,8,-7,8,-9,6], '#ffbe4a');
      shape(c, [0,-7,2,1,-1,1,0,7,-4,-1,-1,-1], '#9b3241');
    } else if (kind === 'sleep') {
      dot(c, 0, 0, 8, '#fff0a4'); dot(c, 4, -3, 7, ink);
    } else if (kind === 'star') star(c, 0, 0, 9, gold);
    c.restore();
  }
  function bar(c, x, w, fraction, tint) {
    plate(c, x, -10, w, 20, 10, '#020d25b3');
    var fill = clamp(fraction, 0, 1) * (w - 6);
    if (!(fill > 0)) return;
    var left = x - w / 2 + 3;
    plate(c, left + fill / 2, -7, fill, 14, 7, tint);
    if (fill > 10) plate(c, left + fill / 2, -5, fill - 7, 4, 2, '#ffffff65');
  }
  function ring(c, value, tint) {
    if (!(value > 0)) return;
    c.beginPath(); c.arc(0, 0, 36, -TAU / 4, TAU * (Math.min(1, value) - .25));
    c.lineWidth = 5; c.strokeStyle = tint; c.stroke();
  }
  function portrait(c, p) {
    var im = p && p.art;
    if (!im || !im.naturalWidth) return false;
    var scale = 51 / Math.max(im.naturalWidth, im.naturalHeight);
    var w = im.naturalWidth * scale, h = im.naturalHeight * scale;
    c.drawImage(im, -w/2, -h/2, w, h);
    return true;
  }
  // All progress comes from the simulation's own counters and clocks. Keep
  // the gauge in the header, clear of all hit boxes, avatars and nameplates.
  function drawGauge(c, mode, state, celebrate) {
    var w = mode === 'crown' ? 318 : mode === 'paint' ? 602 : 514;
    c.save(); c.translate(512, 76); c.lineCap = c.lineJoin = 'round';
    plate(c, 0, -22, w, 50, 25, '#051d365e');
    plate(c, 0, -25, w, 50, 25, '#ffffff57');
    plate(c, 0, -23, w - 4, 46, 23, '#0c213dee');
    dot(c, 0, 3, 42, '#081d3690'); dot(c, 0, 0, 41, celebrate || '#ffffff80'); dot(c, 0, 0, 39, ink);
    dot(c, 0, 0, 32, mode === 'infection' ? '#292451' : '#fff7d9');
    if (mode === 'soccer') {
      c.save(); c.scale(1.7,1.7); state.football(c, {x:0,y:0,spin:0}); c.restore();
      for (var side = 0; side < 2; side++) {
        var d = side ? 1 : -1, points = state.goals[side];
        symbol(c, side, d * 230, 0, 14, state.teams[side].color);
        // A gold star banks each group of ten, with pips for single goals.
        if (points > state.goals[1 - side]) symbol(c, 'crown', d * 230, -23, 10);
        var tens = Math.floor(points / 10);
        for (var i = 0; i < 10; i++) {
          var x = d * (57 + i * 16);
          dot(c, x, tens ? 7 : 0, 6, i < points % 10 ? state.teams[side].color : '#ffffff32');
          if (i < tens) star(c, x, -8, 7, gold);
        }
      }
    } else if (mode === 'paint') {
      var high = Math.max.apply(null, state.counts);
      for (var team = 0; team < 4; team++) {
        var offset = -277 + team * 123 + (team >= 2 ? 92 : 0), value = state.counts[team];
        symbol(c, team, offset, 0, 12, state.teams[team].color);
        bar(c, offset + 62, 86, value / state.total, state.teams[team].color);
        if (high && value === high) symbol(c, 'crown', offset, -23, 10);
      }
      // Brush dipped in ink, surrounded by the tally clock.
      shape(c, [-6,-3,11,-21,19,-14,2,4], '#f49e42', '#9b5223');
      shape(c, [-3,-8,8,2,1,9,-10,-1], '#c4dbe7', ink);
      shape(c, [-10,-1,1,9,-8,17,-22,19,-16,10], '#e85080', '#8e214b');
      ring(c, state.clock, '#ffba72');
    } else if (mode === 'crown') {
      if (!portrait(c, state.owner)) state.jewel(c, 0, 1, 1.1);
      else symbol(c, 'crown', 0, -34, 11);
      for (var j = 0; j < 2; j++) symbol(c, 'shield', -75 - 40*j, 0, 16, j < state.shield ? '#78e4ff' : '#495f79');
      for (var k = 0; k < 3; k++) star(c, 66 + k*32, 0, 12, state.owner && state.charge * 3 > k ? gold : '#505c75');
      ring(c, state.charge, gold);
    } else if (mode === 'tiles') {
      if (!portrait(c, state.champion)) {
        plate(c, 0, -15, 42, 34, 7, '#258878'); plate(c, 0, -18, 42, 30, 7, '#62deb6');
        shape(c, [-9,-18,1,-7,-4,0,10,12,6,2,2,-1,7,-7], '#136a6a');
      }
      var step = Math.min(26, 184 / Math.max(1, Math.ceil(state.total / 2) - 1));
      for (var n = 0; n < state.total; n++) {
        var px = (n%2 ? 1 : -1) * (55 + Math.floor(n/2)*step);
        plate(c, px, -7, Math.min(16, step - 2), 15, 4, n < state.alive ? mint : '#ffffff30');
      }
    } else {
      var giant = mode === 'giant', live = giant ? state.life : state.total ? 1 - state.infected / state.total : 0;
      var color = giant ? (live > .33 ? gold : '#ff7968') : mint;
      if (giant) {
        if (portrait(c, state.king)) symbol(c, 'crown', 0, -32, 12);
        else symbol(c, 'crown', 0, 0, 24);
      } else symbol(c, 'germ', 0, 0, 23, berry);
      symbol(c, 'shield', -232, 0, 13, color); bar(c, -133, 164, live, color);
      if (giant) {
        bar(c, 133, 164, state.clock, state.clock < .25 ? '#ff7968' : mint);
        dot(c, 232, 0, 11, '#e2fff7');
        c.strokeStyle = ink; c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(232,-7); c.lineTo(232,0); c.lineTo(237,3); c.stroke();
      } else {
        symbol(c, 'germ', 232, 0, 12, berry); bar(c, 133, 164, state.total ? 1 - live : 0, berry);
      }
      ring(c, state.clock, state.clock < .25 ? '#ff9867' : giant ? gold : mint);
    }
    c.restore();
  }
  window.GNPartyTV = function (o, mode, state) {
    var headless = !!o.headless, field, canvas, ctx, hud, summary;
    var running = headless, paused = false, request, last = null, accumulated = 0;
    var stats = { frames: 0, mode: mode }, bubbles = Object.create(null);
    var fx = [], names = [], placed = [], banner, low = false, lastHUD, lastStatus = '';
    var reduced = !headless && window.matchMedia('(prefers-reduced-motion: reduce)'), lowSetting = false;
    var motion = window.GNCharacterMotion;
    var sky = !headless && mode === 'tiles' ? image(new URL('cloud-sea.png', assets).href) : null;
    var seed = (state.gameId + '-' + state.epoch + '-' + state.serial).split('').reduce(function (a, c) {
      return Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
    }, 2166136261);
    var g = {
      players: [], time: 0, seed: seed, settings: state.settings || {}, hud: '', avatar: avatar, sky: drawSky, fx: effect, pose: pose,
      random: function () { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; },
      get lowFx() { return low; },
      sound: function (kind) { if (o.onSound && running && !paused) o.onSound(kind); },
      score: function (p, n, label) {
        if (!running || paused || !Number.isInteger(n) || n <= 0 || !p || p.resting) return;
        p.score += n;
        pose(p, 'win');
        // A scrolling course anchors its score effects in world space.
        if (rules && rules.reward) rules.reward(p, n, label);
        else effect(p.x, p.y - 24, label, '#ffde65', n);
        o.onEvent(p, mode === 'adventure' ? 'status' : 'pickup');
      },
      banner: function (heading, sub, seconds, color) {
        banner = { color: color || gold, start: g.time, end: g.time + (seconds || 2) };
        o.onEvent(null, 'perfect');
      }
    };
    var rules = window.GNPartyModes[mode](g);
    function attach() {
      field.append(canvas, hud);
      field.dataset.party = mode;
      field.classList.add('has-party');
    }
    if (!headless) {
      field = o.bubLayer.parentElement;
      canvas = document.createElement('canvas');
      canvas.className = 'gn-party-field';
      canvas.dataset.mode = mode;
      canvas.width = 1536; canvas.height = 864;
      ctx = canvas.getContext('2d');
      ctx.scale(1.5, 1.5);
      hud = document.createElement('div');
      hud.className = 'gn-party-hud';
      var tag = document.createElement('strong');
      summary = document.createElement('span');
      tag.textContent = window.GNPartyCatalog[mode].title;
      hud.append(tag, summary);
      attach();
    }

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
    function effect(x, y, label, color, points) {
      if (!Number.isFinite(x + y)) return;
      if (headless) fx = fx.filter(function (f) { return g.time - f.time < .68; });
      fx.push({ x: x, y: y, points: points, color: color || 'white', time: g.time });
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
        symbol(c, p.team, left - w / 2 + 12, top + h / 2, 6, found ? '#5b290e' : p.color);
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
          dot(c, x, y, r, tint); dot(c, x - r * .3, y - r * .3, r * .23, '#ffffffa8');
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
        var badge = p.resting ? 'sleep' : p.badge === '★' ? 'star' : p.badge === '!' ? 'crack' :
          p.carrier ? 'germ' : p.shield > g.time ? 'shield' : 'crown';
        var bx = clamp(x + r + 4, 12, 1012), by = Math.max(163, y - r * 1.1);
        dot(c, bx, by, 10, ink);
        symbol(c, badge, bx, by, 7.8, p.carrier ? berry : '#85edff');
      }
      if (!p.out) names.push({ p: p, x: x, y: y, r: r, found: found, alpha: c.globalAlpha });
      c.restore();
    }
    function render() {
      low = lowSetting || reduced.matches;
      var status = g.hud || '左邊移動　右邊出招';
      if (status !== lastHUD) {
        lastHUD = status;
        summary.textContent = status;
      }
      ctx.clearRect(0, 0, 1024, 576);
      ctx.save();
      if (mode !== 'adventure') {
        ctx.beginPath(); ctx.rect(0, 152, 1024, 424); ctx.clip();
      }
      names.length = placed.length = 0;
      ctx.save(); rules.draw(ctx); ctx.restore();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      names.sort(function (a, b) { return Number(a.found) - Number(b.found) || b.y - a.y; });
      names.forEach(function (row) { labels(ctx, row); });
      ctx.lineJoin = 'round';
      fx = fx.filter(function (f) {
        var age = g.time - f.time;
        if (age >= .68) return false;
        ctx.globalAlpha = clamp((.68 - age) * 4, 0, 1);
        var y = clamp(f.y - (low ? 0 : age * 30), 174, 554);
        // Choose the clearer side once so passing avatars do not flip rewards.
        if (f.left == null) {
          var gap = 0;
          for (var i = 0; i < names.length; i++) {
            var a = names[i];
            if (Math.abs(a.x - f.x) < 16 + a.r && Math.abs(a.y - y) < a.r + 14)
              gap = Math.max(gap, a.r + 17);
          }
          f.left = clamp(f.x + (f.x < 512 ? gap : -gap), 18, 1006);
        }
        var x = f.left;
        if (f.points) {
          for (var n = 0; n < f.points; n++) star(ctx, x + (n - (f.points - 1) / 2) * 16, y, 10, f.color);
        } else {
          var ray = low ? 9 : 5 + age * 14;
          ctx.save(); ctx.translate(x, y);
          for (var j = 0; j < 6; j++) {
            ctx.rotate(TAU / 6);
            plate(ctx, 0, ray, 3, 7, 1.5, f.color);
          }
          ctx.restore();
        }
        return true;
      });
      ctx.restore();
      var won = banner && banner.end > g.time;
      if (rules.gauge && g.players.length) drawGauge(ctx, mode, rules.gauge(), won && banner.color);
      if (won && !low) {
        var t = g.time - banner.start;
        ctx.save(); ctx.globalAlpha = clamp((banner.end - g.time) * 3, 0, 1);
        for (var i = 0; i < 26; i++) {
          ctx.fillStyle = i % 2 ? banner.color : i % 4 ? '#fff4b0' : '#ffffff';
          ctx.fillRect(512 + Math.sin(i * 69 + t*.4) * 342, (t * 124 + i * 71) % 136, 5, 9);
        }
        ctx.restore();
      }
    }
    function clear(p) {
      p.dx = p.dy = p.vx = p.vy = 0;
      p.tap = null;
      p.until = 0;
      if (rules.release) rules.release(p);
    }
    // A polling response or repaired input tail can contain both edges of
    // a short stick tap. Only restore a press that missed every physics tick.
    // Never extend a running player's movement when the stick is released.
    function trackTap(p, key, dx, dy, e) {
      var tap = p.tap;
      if (tap && (tap.steps || tap.start.s !== e.s)) tap = p.tap = null;
      if (key !== 'move') { p.tap = null; return; }
      if (dx || dy) {
        if (!tap && !p.dx && !p.dy) tap = p.tap = { start: e, steps: 0 };
        if (tap) { tap.dx = dx; tap.dy = dy; }
      } else if (tap) {
        var start = tap.start;
        var ms = start.ts > 0 && e.ts > start.ts ? e.ts - start.ts :
          e.at > start.at ? e.at - start.at : start.w - e.w;
        tap.steps = clamp(Math.round((ms || 0) / (STEP * 1000)), 1, 6);
      }
    }
    var tapping = [];
    function now() { return Math.round(g.time * 1000); }
    function advance(seconds, wall) {
      if (!running || paused) return;
      accumulated += seconds;
      while (accumulated + 1e-10 >= STEP) {
        accumulated -= STEP;
        g.time += STEP;
        var t = headless ? now() : wall;
        for (var i = 0; i < g.players.length; i++) {
          var p = g.players[i];
          if (p.until <= t) p.dx = p.dy = 0;
          if (p.tap) {
            if (!p.tap.steps || p.until <= t) p.tap = null;
            else {
              p.dx = p.tap.dx; p.dy = p.tap.dy;
              tapping.push(p);
            }
          }
          if (!p.resting && now() - p.lastMove >= 30000) {
            p.resting = true; clear(p); o.onEvent(p, 'rest');
          }
        }
        rules.step(STEP);
        // Expose the real neutral stick to snapshots and subsequent input.
        while (tapping.length) {
          var actor = tapping.pop();
          actor.dx = actor.dy = 0;
          if (actor.tap && !--actor.tap.steps) actor.tap = null;
        }
      }
    }
    function frame() {
      if (!running) return;
      var t = performance.now();
      if (!paused && !document.hidden) {
        advance(last == null ? 0 : clamp((t - last) / 1000, 0, .1), t);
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
      if (headless) return;
      var src = o.img(id, 'stale1');
      if (src !== p.src) {
        p.src = src; p.art = image(src);
        if (motion && motion.prepare) {
          var current = p.art;
          var ready = motion.prepare(current);
          if (mode === 'adventure') ready.then(function (ok) {
            if (ok && bubbles[p.id] === p && current === p.art) motion.prepare(current, true);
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
          if (mode === 'adventure') trackTap(p, key, event.x / scale, event.y / scale, event);
          p.dx = event.x / scale; p.dy = event.y / scale; p.until = time + 700;
        }
        if (p.dx || p.dy || key !== 'move') { p.lastMove = now(); p.resting = false; }
        accepted = rules.control(p, key, event);
        if (accepted && !['upA','upB','chat'].includes(key) &&
            (key !== 'move' || ((p.dx || p.dy) && g.time - p.lastAct >= 1))) {
          p.active++; p.lastAct = g.time;
          o.onEvent(p, 'move');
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
      // The ack belongs to the same physics state as this actor row. It
      // advances on rejection too, so a rejected input never replays forever.
      if (mode === 'adventure' && event && event.s) {
        p.lastInput = [event.s, event.q, now(), accepted ? 1 : 0];
      }
      if (!headless) o.onAction(p, key, accepted ? 'applied' : 'cooldown', Math.max(0, performance.now() - time), sample);
      return accepted;
    }
    // A frame carries only draw inputs. Never copy live entities, input tails,
    // collision graphs, image references or functions to the wire.
    var fields = ['id', 'x', 'y', 'vx', 'vy', 'facing', 'resting', 'located'];
    if (mode === 'adventure') {
      fields.push('pose', 'anim', 'flags', 'charge', 'power', 'pack', 'say', 'coins', 'ground');
    } else {
      fields.push('motion', 'motionStart', 'color', 'badge', 'shield');
      if (mode === 'tiles') fields.push('air', 'out', 'waiting', 'fellAt', 'burst');
      else if (mode === 'giant' || mode === 'infection') fields.push('awake', 'carrier', 'stun', 'burst');
      else fields.push('faceUntil', 'run', 'team');
    }
    function capture() {
      var pairs;
      if (mode === 'adventure' && g.settings.hybrid) {
        for (var p of g.players) if (p.rider) (pairs ||= []).push([p.id, p.rider.id]);
      }
      return { mode: mode, t: now(), hud: g.hud, field: rules.capture(), pairs: pairs,
        banner: banner && banner.end > g.time ? banner : null,
        fx: fx.filter(function (f) { return g.time - f.time < .68; }),
        actors: g.players.map(function (p) {
          return fields.map(function (k) {
            var v = p[k];
            if (k === 'coins') return v && v.slice();
            return typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
          });
        }) };
    }
    var remoteRegion;
    function remoteFrame(data, project) {
      if (headless || !data || data.mode !== mode || !Array.isArray(data.actors) || !data.field) return false;
      if (field.dataset.party !== mode) attach();
      g.time = data.t / 1000;
      g.hud = data.hud; banner = data.banner; fx = data.fx || [];
      if (o.onSound) {
        if (mode === 'adventure') {
          var region = data.field.boss ? 'boss' : data.field.world;
          if (region !== remoteRegion) o.onSound('region-' + region);
          remoteRegion = region;
        }
        if (data.sounds) data.sounds.forEach(function (kind) { o.onSound(kind); });
      }
      var roster = g.players;
      g.players = [];
      data.actors.forEach(function (row) {
        var p = bubbles[row[0]];
        if (!p) return;
        for (var i = 1; i < fields.length; i++) p[fields[i]] = row[i];
        g.players.push(p);
      });
      try {
        rules.restore(data.field, bubbles);
        // The Hybrid presenter may adjust only this draw's actor transforms.
        // No control(), step(), sounds or score calls run during prediction.
        if (project) project(g.players, mode === 'adventure' ? rules.scene() : null);
        render();
        stats.frames++;
      } finally { g.players = roster; }
      return true;
    }
    return {
      stats: stats, bubbles: bubbles, slotOf: {}, slots: [], order: [], W: 1024, H: 576, R0: 22, now: now,
      advance: advance, capture: capture, remoteFrame: remoteFrame,
      makeBubble: makeBubble, removeBubble: removeBubble, clearInputs: clear, queueAction: queue,
      setChar: setChar, assignSlots: function (list) {
        list.forEach(function (row) { if (bubbles[row.id]) setChar(bubbles[row.id], row.characterId); });
      },
      scene: !rules.snapshot ? undefined : function (full) {
        var packet = rules.snapshot(full);
        if (full && mode === 'adventure') {
          packet.ack = packet.actors.map(function (row) { return bubbles[row[0]].lastInput || null; });
        }
        return packet;
      },
      configure: function (settings) {
        lowSetting = settings.fx === 'low'; low = lowSetting || !!reduced.matches;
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
            p.tap = null;
            if (rules.release) rules.release(p);
          });
          if (!headless) render();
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
        running = false;
        if (headless) return;
        remoteRegion = null;
        cancelAnimationFrame(request);
        field.classList.remove('has-party'); delete field.dataset.party;
        canvas.remove(); hud.remove();
      }
    };
  };
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
