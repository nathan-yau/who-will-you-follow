/* Three local party arenas. Time and coordinates come from the TV simulation.
   Keep elimination, shields and role rotation separate from the shared scores. */
(function (window) {
  'use strict';
  var modes = window.GNPartyModes = window.GNPartyModes || {};
  var PI = Math.PI, TAU = 2 * PI, X = 512, Y = 356;
  var GOLD = '#ffca3c', BLUE = '#48caff', GREEN = '#47f0aa', BERRY = '#ff538b';
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function seconds(end, t) { return Math.max(0, Math.ceil(end - t)); }
  function cooldown(p, t, a, b) {
    return (p.sa > t ? ' · ' + a + seconds(p.sa, t) + '秒' : '') +
      (p.sb > t ? ' · ' + b + seconds(p.sb, t) + '秒' : '');
  }
  function ready(p) { return p.svIn && !p.resting; }
  function leave(p) { p.svIn = false; }
  function place(p, x, y) {
    p.x = x; p.y = y;
    p.vx = p.vy = p.sa = p.sb = p.burst = p.stun = p.shield = 0;
    p.face = Math.atan2(Y - y, X - x);
    p.badge = p.status = '';
    p.color = BLUE;
    p.awake = true;
  }
  function face(p) {
    if (Math.hypot(p.dx, p.dy) > 0.08) p.face = Math.atan2(p.dy, p.dx);
    return p.face;
  }
  function dash(p, t, speed, duration) {
    var angle = face(p);
    p.vx = speed * Math.cos(angle); p.vy = speed * Math.sin(angle);
    p.burst = t + duration;
  }
  function walk(p, t, dt, speed, margin) {
    if (p.burst <= t) {
      face(p);
      // Smooth steering without increasing diagonal speed.
      var k = Math.min(1, 17 * dt), vel = speed / Math.max(1, Math.hypot(p.dx, p.dy));
      p.vx += (p.dx * vel - p.vx) * k;
      p.vy += (p.dy * vel - p.vy) * k;
    }
    p.x = clamp(p.x + p.vx * dt, margin, 1024 - margin);
    p.y = clamp(p.y + p.vy * dt, 152 + margin, 556 - margin);
  }
  function disc(c, x, y, r, fill, stroke, width) {
    c.beginPath(); c.arc(x, y, r, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = width || 2; c.strokeStyle = stroke; c.stroke(); }
  }
  function star(c, x, y, r, color) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = i * PI / 5, l = i % 2 ? r * 0.45 : r;
      c.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
    }
    c.closePath(); c.fillStyle = color; c.fill();
  }
  function particleTrail(c, p, t) {
    if (p.burst <= t) return;
    for (var i = 4; i >= 1; i--) {
      disc(c, p.x - p.vx * i * 0.018, p.y - p.vy * i * 0.018, 14 - i * 2, '#ffffff66');
    }
  }
  function player(g, c, p, r, lift) {
    var y = p.y - (lift || 0);
    if (p.shield > g.time) {
      disc(c, p.x, y, r + 7, '#74edff55', '#baffff', 3);
      star(c, p.x - r, y - r, 6, 'white');
    }
    g.avatar(c, p, p.x, y, r, p.y);
  }
  function skyWash(c, top, bottom) {
    var gradient = c.createLinearGradient(0, 152, 0, 576);
    gradient.addColorStop(0, top); gradient.addColorStop(1, bottom);
    c.fillStyle = gradient; c.fillRect(0, 152, 1024, 424);
  }

  // A floating mint causeway. Several stones can be cracking at once.
  modes.tiles = function (g) {
    var cols = 12, rows = 6, w = 80, h = 59, left = 32, top = 175;
    var tiles, order, cursor, next, playing, until = 0, champion;
    function under(p) {
      return tiles[Math.floor((p.x - left) / w) + cols * Math.floor((p.y - top) / h)];
    }
    function start() {
      cursor = 0; next = g.time + 2; until = 0; champion = null;
      tiles = [];
      for (var i = 0; i < cols * rows; i++) {
        var x = i % cols, y = Math.floor(i / cols);
        // Keep a navigable centre for the endgame, with scattered holes early.
        tiles.push({ x: left + x * w, y: top + y * h, odd: (x + y) % 2,
          priority: Math.hypot((x - 5.5) / 2, y - 2.5) + g.random() * 2.4, fall: Infinity });
      }
      order = tiles.slice().sort(function (a, b) { return b.priority - a.priority; });
      playing = false;
      g.players.forEach(function (p) { if (ready(p)) spawn(p); });
    }
    function spawn(p) {
      // A full 20-person round starts on 20 different stones.
      var open = tiles.filter(function (tile) { return !tile.taken; });
      var t = open.length ? open[Math.floor(g.random() * open.length)] : tiles[0];
      t.taken = true;
      place(p, t.x + w / 2, t.y + h / 2);
      p.air = 0; p.out = p.waiting = false;
      p.fellAt = -10;
      p.status = '留在地板上';
    }
    function join(p) {
      p.svIn = true;
      p.waiting = p.out = true;
      p.fellAt = -10;
      p.status = '下輪加入';
      if (!tiles) start();
      else if (!until && !cursor) spawn(p);
    }
    function alive(p) { return ready(p) && !p.out; }
    function action(p, key) {
      var t = g.time;
      if (!alive(p) || until) return false;
      if (key === 'a' && t >= p.sa) {
        p.sa = t + 1.08; p.air = t + 0.64;
      } else if (key === 'b' && t >= p.sb) {
        p.sb = t + 1.65; dash(p, t, 425, 0.19);
      } else return false;
      return true;
    }
    function finish(winner, solo) {
      until = g.time + 3;
      champion = winner;
      if (winner) {
        winner.badge = '★'; winner.status = '勝出 +1';
        g.score(winner, 1, '留到最後 +1');
      }
      g.banner(winner ? winner.name + ' 勝出！' : solo ? '再跳一次！' : '平手！',
        winner ? '最後一人 · +1 分' : '下一輪全員回來', 3);
    }
    function step(dt) {
      var t = g.time;
      if (!tiles) start();
      if (until) {
        if (t < until) { g.hud = '下一輪 · ' + seconds(until, t) + ' 秒'; return; }
        start();
      }
      var awake = g.players.filter(ready);
      if (!awake.length) {
        playing = false;
        g.players.forEach(function (p) { p.waiting = p.out = true; p.status = '休息中'; });
        g.hud = '等待玩家加入';
        return;
      }
      // A second player joining a solo practice should not wait out a round.
      if (!playing && awake.some(function (p) { return p.waiting || !p.awake; })) start();
      if (g.players.filter(alive).length >= 2) playing = true;
      if (t >= next && cursor < order.length) {
        order[cursor++].fall = t + 1.45;
        next = t + 0.49 - 0.28 * cursor / order.length;
      }
      g.players.forEach(function (p) {
        if (p.resting) {
          p.waiting = p.out = true; p.awake = false; p.status = '休息中';
          return;
        }
        if (!alive(p)) { p.status = p.waiting ? '下輪加入' : '掉落 · 下輪再來'; return; }
        walk(p, t, dt, 189, 37);
        p.y = clamp(p.y, top + 8, top + rows * h - 8);
        var tile = under(p);
        if (tile.fall <= t && !(p.air > t)) {
          p.out = true; p.fellAt = t; p.status = '掉落 · 下輪再來';
          g.fx(p.x, p.y, '啊！', '#fff4af');
          return;
        }
        var danger = tile.fall < Infinity;
        p.color = danger ? '#fc6339' : '#24b78e';
        p.badge = danger ? '!' : '';
        p.status = (p.air > t ? '跳躍中' : danger ? '快跳！' : '安全') + cooldown(p, t, '跳', '衝');
      });
      var leftIn = g.players.filter(alive);
      g.hud = (playing ? '剩下 ' + leftIn.length + ' 人' : '單人練習') + ' · 地板變橙就要走！';
      if ((playing && leftIn.length <= 1) || !leftIn.length) finish(leftIn[0], !playing);
    }
    // Four reusable 2× faces keep gradients, bevels and cracks off the hot
    // rendering path. Drawing never consumes the simulation's random stream.
    var stones = [];
    function paintStone(c, kind) {
      var warm = kind >= 2, urgent = kind === 3;
      var colors = [
        ['#c6ffe8', '#80e2c5', '#3da99f', '#165b71'],
        ['#99f5df', '#5fcebd', '#2e9d9b', '#13516b'],
        ['#ffdf80', '#ff9b39', '#d46629', '#842f36'],
        ['#ff9863', '#fa5642', '#ca3d31', '#722230']
      ][kind];
      function block(x, y, width, height, radius, fill) {
        c.beginPath(); c.roundRect(x, y, width, height, radius); c.fillStyle = fill; c.fill();
      }
      block(0, 8, 76, 54, 10, '#092d5445');
      block(0, 5, 76, 55, 10, colors[3]);
      block(0, 3, 76, 55, 10, colors[2]);
      var glaze = c.createLinearGradient(0, 0, 16, 54);
      glaze.addColorStop(0, colors[0]); glaze.addColorStop(1, colors[1]);
      block(0, 0, 76, 53, 10, glaze);
      c.lineWidth = 1.5; c.strokeStyle = '#ffffff60'; c.stroke();
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = 2.4; c.strokeStyle = '#ffffffb8';
      c.beginPath(); c.moveTo(4, 11); c.quadraticCurveTo(4, 4, 11, 4);
      c.lineTo(31, 4); c.moveTo(36, 4); c.lineTo(39, 4); c.stroke();
      if (warm) {
        // The crack grows branches before the drop. Its silhouette is still
        // distinct from a sound tile without relying on the colour change.
        c.beginPath(); c.moveTo(20, 0); c.lineTo(40, 14); c.lineTo(28, 28);
        c.lineTo(49, 34); c.lineTo(37, 53);
        c.moveTo(28, 28); c.lineTo(18, 22); c.lineTo(1, 35);
        if (urgent) {
          c.moveTo(40, 14); c.lineTo(56, 19); c.lineTo(75, 10);
          c.moveTo(49, 34); c.lineTo(63, 37); c.lineTo(64, 44);
        }
        c.strokeStyle = urgent ? '#7a2633' : '#974030'; c.lineWidth = urgent ? 5 : 4; c.stroke();
        c.strokeStyle = '#ffd985'; c.lineWidth = 1; c.stroke();
      } else {
        c.fillStyle = '#ffffff2e'; c.beginPath();
        c.moveTo(55, 48); c.lineTo(71, 32); c.lineTo(71, 42); c.quadraticCurveTo(71, 48, 65, 48); c.fill();
      }
    }
    function stone(c, kind) {
      // Non-DOM renderers can use the same artwork directly.
      if (typeof document === 'undefined') return paintStone(c, kind);
      if (!stones[kind]) {
        var image = document.createElement('canvas');
        image.width = 160; image.height = 130;
        var brush = image.getContext('2d');
        brush.scale(2, 2); brush.translate(2, 1);
        paintStone(brush, kind);
        stones[kind] = image;
      }
      c.drawImage(stones[kind], -2, -1, 80, 65);
    }
    function tileArt(c, tile, t) {
      var warn = tile.fall - t, falling = warn <= 0;
      if (warn < -0.44) return;
      var x = tile.x + 2, y = tile.y + 2, danger = warn < Infinity;
      c.save();
      c.translate(x + 38, y + 26);
      if (falling) {
        c.globalAlpha = Math.max(0, 1 + warn / 0.44);
        if (!g.lowFx) {
          c.translate(0, 460 * warn * warn);
          c.rotate(warn * (tile.odd ? 0.7 : -0.7));
          c.scale(1 + warn, 1 + warn);
        }
      } else if (!g.lowFx && warn < 0.65) {
        c.translate(Math.sin(t * 45) * 1.8, Math.sin(t * 39));
        c.rotate(Math.sin(t * 34) * 0.038);
      }
      if (danger && tile.odd) c.scale(-1, 1);
      c.translate(-38, -26);
      stone(c, danger ? (warn < 0.55 ? 3 : 2) : tile.odd);
      if (!danger && !g.lowFx) {
        var shine = Math.sin(t * 1.8 + x * 0.09 + y * 0.17);
        if (shine > 0.975) {
          var size = 190 * (shine - 0.975);
          c.fillStyle = '#ffffffbe';
          c.beginPath(); c.ellipse(63, 12, size, size / 4, 0, 0, TAU); c.fill();
          c.beginPath(); c.ellipse(63, 12, size / 4, size, 0, 0, TAU); c.fill();
        }
      }
      c.restore();
    }
    function draw(c) {
      g.sky(c);
      if (!tiles) return;
      c.save();
      var t = until ? until - 3 : g.time;
      tiles.forEach(function (tile) { if (tile.fall <= t) tileArt(c, tile, t); });
      tiles.forEach(function (tile) { if (tile.fall > t) tileArt(c, tile, t); });
      g.players.forEach(function (p) {
        if (!ready(p) || p.waiting) return;
        if (p.out) {
          var f = (g.time - p.fellAt) / 0.44;
          if (f < 1) {
            c.globalAlpha = 1 - f;
            g.avatar(c, p, p.x, p.y + 80 * f * f, 17 - 14 * f);
            c.globalAlpha = 1;
          }
          return;
        }
        var lift = p.air > g.time ? Math.min(p.y - 184, 39 * Math.sin((p.air - g.time) * PI / 0.64)) : 0;
        if (!g.lowFx) particleTrail(c, p, g.time);
        if (champion === p) {
          var spin = g.lowFx ? 0 : g.time * 2;
          for (var i = 0; i < 8; i++) star(c, p.x + 43 * Math.cos(spin + i * PI / 4),
            p.y + 43 * Math.sin(spin + i * PI / 4), 7, GOLD);
        }
        player(g, c, p, champion === p ? 23 : 17, lift);
      });
      c.restore();
    }
    return { join: join, leave: leave, action: action, step: step, draw: draw,
      capture: function () {
        return [champion && champion.id, until, (tiles || []).map(function (tile) {
          return Number.isFinite(tile.fall) ? Math.round(tile.fall * 1000) : null;
        })];
      },
      restore: function (data, players) {
        champion = players[data[0]]; until = data[1];
        if (tiles) tiles.forEach(function (tile, i) { tile.fall = data[2][i] == null ? Infinity : data[2][i] / 1000; });
      },
      gauge: function () {
        return { champion: champion, alive: g.players.filter(alive).length,
          total: g.players.filter(function (p) { return ready(p) && !p.waiting; }).length };
      } };
  };

  // A new round chooses the least-used starting role. Rejoining and waking
  // players enter from the rim, never replacing a live king or carrier.
  function rounds(g, rules) {
    var started = false, solo = false, until = 0, last;
    function join(p) { p.svIn = true; p.awake = false; p.turns = 0; p.status = '準備入場'; }
    function enter(p, angle, main) {
      place(p, main ? X : X + 385 * Math.cos(angle), main ? Y : Y + 137 * Math.sin(angle));
      rules.enter(p, main, solo, angle);
    }
    function start(list) {
      solo = list.length === 1;
      var candidates = list.filter(function (p) { return p !== last; });
      var main = solo ? list[0] : candidates.reduce(function (a, b) { return b.turns < a.turns ? b : a; });
      if (!solo) { main.turns++; last = main; }
      started = true;
      rules.start(list, main, solo);
      var i = 0;
      list.forEach(function (p) { enter(p, p === main ? 0 : TAU * i++ / (list.length - 1), p === main); });
    }
    function finish(title, sub) {
      until = g.time + 3;
      started = false;
      g.banner(title, sub, 3);
    }
    function step(dt) {
      g.players.forEach(function (p) {
        if (p.resting) { p.awake = false; p.status = '休息中'; }
      });
      if (g.time < until) { g.hud = '下一輪 · ' + seconds(until, g.time) + ' 秒'; return; }
      var list = g.players.filter(ready);
      if (!list.length) { started = false; g.hud = '等待玩家加入'; return; }
      if (!started || solo !== (list.length === 1) || !rules.valid(list, solo)) start(list);
      list.forEach(function (p) { if (!p.awake) enter(p, TAU * g.random(), false); });
      rules.step(list, dt, solo, finish);
    }
    function action(p, key) {
      if (!ready(p) || !started || !p.awake || p.stun > g.time) return false;
      if (key === 'a' ? p.sa > g.time : key !== 'b' || p.sb > g.time) return false;
      return rules.action(p, key, solo);
    }
    function draw(c) {
      c.save();
      rules.draw(c, g.players.filter(function (p) { return ready(p) && p.awake; }));
      c.restore();
    }
    return { join: join, leave: leave, step: step, action: action, draw: draw,
      capture: function () { return [started, solo, until, rules.capture()]; },
      restore: function (data, players) {
        started = data[0]; solo = data[1]; until = data[2];
        rules.restore(data[3], players);
      },
      gauge: function () {
        var state = rules.gauge();
        if (solo || (!started && g.time >= until)) state.clock = 0;
        return state;
      } };
  }

  modes.giant = function (g) {
    var king, hp, max, end, wave, flash = 0;
    var radius = 43, small = 16;
    function start(list, main) {
      king = main; wave = null; flash = 0;
      hp = max = 3 + Math.ceil((list.length - 1) * 1.8);
      end = g.time + 25;
    }
    function enter(p, boss) {
      p.color = boss ? GOLD : BLUE; p.badge = boss ? '♛' : '';
      p.strike = false; p.guard = g.time + 0.7; p.wave = null;
    }
    function action(p, key) {
      var t = g.time;
      if (key === 'a') {
        var boss = p === king;
        p.sa = t + (boss ? 1.95 : 1.15);
        p.strike = true; p.paid = false;
        dash(p, t, boss ? 438 : 563, boss ? 0.43 : 0.24);
      } else if (p === king) {
        p.sb = t + 4;
        wave = { x: p.x, y: p.y, start: t, paid: false };
        g.fx(p.x, p.y, '震波！', GOLD);
      } else {
        p.sb = t + 3.4; p.shield = t + 1.05;
      }
      return true;
    }
    function shockSize(t) { return Math.max(0, (t - wave.start - 0.22) * 322); }
    function repel(p, origin, strong) {
      var angle = Math.atan2(p.y - origin.y, p.x - origin.x);
      p.burst = g.time + (strong ? 0.23 : 0.14);
      p.vx = Math.cos(angle) * (strong ? 465 : 240);
      p.vy = Math.sin(angle) * (strong ? 465 : 240);
      p.strike = false;
      if (strong) { p.guard = g.time + 1.35; p.stun = g.time + 0.42; }
    }
    function hit(p, origin) {
      if (p.shield > g.time || p.guard > g.time) return;
      repel(p, origin, true);
      // A sweep of a crowd is worth one point, not a point per phone.
      if (!origin.paid) { g.score(king, 1, '擊退 +1'); origin.paid = true; }
    }
    function step(list, dt, solo, finish) {
      var t = g.time;
      if (wave && shockSize(t) > 200) wave = null;
      walk(king, t, dt, 135, 84);
      var damage = 0;
      list.forEach(function (p) {
        if (p === king) return;
        walk(p, t, dt, p.stun > t ? 0 : 184, 33);
        if (wave && p.wave !== wave && shockSize(t) > 0 && Math.abs(distance(p, wave) - shockSize(t)) <= small + 6) {
          p.wave = wave; hit(p, wave);
        }
        if (distance(p, king) <= radius + small) {
          if (king.burst > t && p.shield <= t && p.guard <= t) hit(p, king);
          if (p.strike && p.burst > t) {
            damage++;
            repel(p, king, false);
            g.score(p, 1, '撞中 +1');
          } else if (p.burst <= t) repel(p, king, false);
        }
        p.status = (p.stun > t ? '被擊退' : p.shield > t ? '護盾中' : '挑戰者') + cooldown(p, t, '撞', '盾');
      });
      // Credit all valid hits on the finishing tick, independent of roster order.
      if (damage) { hp = Math.max(0, hp - damage); flash = t + 0.17; }
      king.status = '王 ' + hp + '/' + max + cooldown(king, t, '撞', '波');
      g.hud = solo ? '泡泡王練習 · 等待挑戰者' : '泡泡王 ' + hp + ' / ' + max + ' · ' + seconds(end, t) + ' 秒';
      if (solo) return;
      if (hp === 0) finish('挑戰成功！', '泡泡王倒下了，下一位接棒');
      else if (t >= end) {
        g.score(king, 2, '守住了 +2');
        finish(king.name + ' 守住王位！', '守城成功 · +2 分');
      }
    }
    function draw(c, list) {
      var t = g.time, motion = g.lowFx ? 0 : t;
      skyWash(c, '#3c2c7b', '#7f3f85');
      // Ringside pennants and an oval, gold-trimmed wrestling mat.
      for (var i = 0; i < 26; i++) {
        var x = i * 40, tail = 180 + 8 * Math.sin(i * 0.72 + motion);
        c.fillStyle = i % 2 ? '#ed6f9e' : '#f6bf59';
        c.beginPath(); c.moveTo(x, 152); c.lineTo(x + 32, 152); c.lineTo(x + 16, tail); c.fill();
        star(c, x + 15, 551 + Math.sin(i * 1.6) * 8, 5 + Math.sin(motion * 2 + i), '#ffd47b');
      }
      c.beginPath(); c.ellipse(X, Y, 471, 174, 0, 0, TAU);
      c.fillStyle = '#59469e'; c.fill(); c.strokeStyle = '#ffc56e'; c.lineWidth = 4; c.stroke();
      c.beginPath(); c.ellipse(X, Y, 452, 158, 0, 0, TAU);
      c.strokeStyle = '#e1bcff55'; c.lineWidth = 2; c.stroke();
      disc(c, X, Y, 117, '#f4c6ff12', '#ebdaff2b', 4);
      star(c, X, Y, 94, '#ebdaff2b');
      if (wave) {
        var r = shockSize(t);
        disc(c, wave.x, wave.y, r || 49, '#ffdc7024', '#fff1a8', 7);
        disc(c, wave.x, wave.y, Math.max(0, r - 12), null, '#ffab67', 3);
      }
      list.forEach(function (p) {
        if (p === king) return;
        if (!g.lowFx) particleTrail(c, p, t);
        if (p.stun > t) star(c, p.x + 12, p.y - 19, 7, GOLD);
        player(g, c, p, small);
      });
      if (!king || !ready(king)) return;
      if (!g.lowFx) particleTrail(c, king, t);
      for (var s = -1; s <= 1; s += 2)
        star(c, king.x + s * (radius + 7), king.y - 12 + s * Math.sin(motion * 4) * 8, 8, flash > t ? '#fff' : GOLD);
      player(g, c, king, radius);
      var y = king.y - radius - 32;
      c.fillStyle = '#221747'; c.fillRect(king.x - 55, y, 110, 13);
      c.fillStyle = hp * 3 < max ? '#ff6967' : '#ffde63';
      c.fillRect(king.x - 53, y + 2, 106 * hp / max, 9);
    }
    return rounds(g, { start: start, enter: enter, action: action, step: step, draw: draw,
      capture: function () { return [king && king.id, hp, max, end, wave, flash]; },
      restore: function (data, players) {
        king = players[data[0]]; hp = data[1]; max = data[2]; end = data[3]; wave = data[4]; flash = data[5];
      },
      gauge: function () { return { king: king, life: max ? hp / max : 1, clock: (end - g.time) / 25 }; },
      valid: function (list) { return list.includes(king); } });
  };

  modes.infection = function (g) {
    var end, stations = [{ x: 183, y: 269 }, { x: 841, y: 443 }];
    function start() {
      end = g.time + 28;
      stations.forEach(function (s) { s.ready = 0; });
    }
    function enter(p, main, solo, angle) {
      // Space the survivors around the lab edges, clear of both cure pads.
      if (!main) {
        var d = ((angle / TAU + 0.05) % 1) * 2320;
        p.x = d < 840 ? 92 + d : d < 1160 ? 932 : d < 2000 ? 932 - (d - 1160) : 92;
        p.y = d < 840 ? 194 : d < 1160 ? 194 + d - 840 : d < 2000 ? 514 : 514 - (d - 2000);
        p.face = Math.atan2(Y - p.y, X - p.x);
      }
      p.carrier = main && !solo;
      p.entered = g.time;
      p.canTag = g.time + 1.2;
      p.shield = p.carrier ? 0 : g.time + 1.7;
      p.tagged = false;
      p.tags = 0;
    }
    function carriers() { return g.players.filter(function (p) { return ready(p) && p.awake && p.carrier; }); }
    function station(p) { return stations.find(function (s) { return distance(s, p) <= 51; }); }
    function action(p, key) {
      var t = g.time;
      if (key === 'a') {
        p.sa = t + (p.carrier ? 1.45 : 1.85);
        dash(p, t, 463, 0.22);
      } else if (p.carrier) {
        var s = station(p);
        if (!s || s.ready > t || carriers().length < 2) return false;
        s.ready = t + 5;
        p.sb = t + 4; p.shield = t + 2;
        p.carrier = false;
        g.fx(p.x, p.y, '解毒成功！', GREEN);
      } else {
        p.sb = t + 4.4; p.shield = t + 1.2;
      }
      return true;
    }
    function identify(p, t, count) {
      p.color = p.carrier ? BERRY : GREEN;
      p.badge = p.carrier ? '毒' : p.shield > t ? '盾' : '';
      var role = p.shield > t ? '護盾中' : '倖存者';
      if (p.carrier) {
        var s = station(p);
        role = count === 1 ? '感染者 · 先傳染' : !s ? '感染者 · 到綠站' :
          s.ready > t ? '綠站 ' + seconds(s.ready, t) + '秒' : p.sb > t ? '等候解毒' : '撳技能解毒';
      }
      p.status = role + cooldown(p, t, '衝', p.carrier ? '藥' : '盾');
    }
    function step(list, dt, solo, finish) {
      var t = g.time, spreaders = carriers();
      list.forEach(function (p) { walk(p, t, dt, p.carrier ? 171 : 149, 34); });
      // A newly infected player gets a moment to turn around. Resolve the
      // closest permitted contact, never an instant chain through a crowd.
      var left = 0;
      list.forEach(function (p) {
        if (p.carrier) return;
        var nearest, dist = 35;
        if (p.shield <= t) spreaders.forEach(function (source) {
          if (source.canTag > t) return;
          var d = distance(source, p);
          if (d < dist) { nearest = source; dist = d; }
        });
        if (!nearest) { left++; return; }
        p.carrier = true; p.canTag = t + 0.85; p.sb = t + 1.5;
        g.fx(p.x, p.y, '感染！', BERRY);
        // Cure and reinfection never farm another point from the same target.
        if (!p.tagged) { g.score(nearest, 1, '感染 +1'); nearest.tags++; p.tagged = true; }
      });
      list.forEach(function (p) { identify(p, t, list.length - left); });
      g.hud = solo ? '單人練習 · 等待感染者' :
        '倖存 ' + left + ' · 感染 ' + (list.length - left) + ' · ' + seconds(end, t) + ' 秒';
      if (solo) return;
      if (!left) {
        list.forEach(function (p) { if (p.tags) g.score(p, 1, '全場感染 +1'); });
        finish('全場感染！', '成功傳播的感染者再得 1 分');
      } else if (t >= end) {
        list.forEach(function (p) {
          if (!p.carrier && t - p.entered >= 4) g.score(p, 2, '生還 +2');
        });
        finish(left + ' 人成功生還！', '參與滿 4 秒的倖存者得 2 分');
      }
    }
    function draw(c, list) {
      var t = g.time, motion = g.lowFx ? 0 : t;
      skyWash(c, '#184765', '#15334f');
      c.lineWidth = 1; c.strokeStyle = '#8ef3fa1a';
      c.beginPath();
      for (var x = 0; x <= 1024; x += 48) { c.moveTo(x, 152); c.lineTo(x, 576); }
      for (var y = 172; y < 576; y += 48) { c.moveTo(0, y); c.lineTo(1024, y); }
      c.stroke();
      // Bio lab with animated warning tape and two illuminated cure pads.
      for (var i = -1; i < 34; i++) {
        var a = i * 32 + (motion * 14 % 32);
        c.fillStyle = '#fcc863aa';
        c.beginPath(); c.moveTo(a, 152); c.lineTo(a + 14, 152);
        c.lineTo(a + 7, 161); c.lineTo(a - 7, 161); c.fill();
      }
      stations.forEach(function (s) {
        var open = s.ready <= t, pulse = Math.sin(motion * 3);
        var color = open ? GREEN : '#abbccc';
        disc(c, s.x, s.y, 51, open ? '#176952' : '#2e4562', color, 3);
        if (open) {
          disc(c, s.x, s.y, 57 + pulse * 3, '#44ffbd16', '#9bffe777', 2);
          c.fillStyle = '#daffeb';
          c.fillRect(s.x - 7, s.y - 21, 14, 42); c.fillRect(s.x - 21, s.y - 7, 42, 14);
        } else {
          // The recovering station fills in the same five seconds as its cooldown.
          disc(c, s.x, s.y, 31, '#193348', '#526e89', 6);
          c.beginPath(); c.arc(s.x, s.y, 31, -PI / 2, TAU * (1 - (s.ready - t) / 5) - PI / 2);
          c.strokeStyle = GREEN; c.lineWidth = 6; c.stroke();
          c.fillStyle = color;
          c.fillRect(s.x - 4, s.y - 13, 8, 26); c.fillRect(s.x - 13, s.y - 4, 26, 8);
        }
      });
      list.forEach(function (p) {
        if (!g.lowFx) particleTrail(c, p, t);
        if (p.carrier) {
          for (var i = 0; i < 4; i++) {
            var a = motion * 1.7 + i * PI / 2;
            disc(c, p.x + Math.cos(a) * 25, p.y - 5 + Math.sin(a) * 23, 3.5, BERRY, '#fff1ef', 1);
          }
        }
        player(g, c, p, 17);
      });
    }
    return rounds(g, { start: start, enter: enter, action: action, step: step, draw: draw,
      capture: function () { return [end, stations[0].ready, stations[1].ready]; },
      restore: function (data) { end = data[0]; stations[0].ready = data[1]; stations[1].ready = data[2]; },
      gauge: function () {
        return { infected: carriers().length, clock: (end - g.time) / 28,
          total: g.players.filter(function (p) { return ready(p) && p.awake; }).length };
      },
      valid: function (list, solo) { return solo ? !list[0].carrier && list[0].awake : carriers().length > 0; } });
  };
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
