/* Three continuous, top-down warm-ups. Geometry is in TV pixels, all clocks
   are in simulation seconds. No timers continue ticking behind a pause. */
(function (window) {
  'use strict';
  var modes = window.GNPartyModes = window.GNPartyModes || {};
  const PI = Math.PI, TAU = 2 * PI, CX = 512, CY = 364;
  const teams = [
    { name: '紅', mark: '●', color: '#ff6a73', ink: '#a82e51' },
    { name: '藍', mark: '◆', color: '#43bcff', ink: '#1162b7' },
    { name: '黃', mark: '▲', color: '#ffce3d', ink: '#b96514' },
    { name: '綠', mark: '✚', color: '#51e6ae', ink: '#108870' },
  ];
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const active = p => !p.resting;

  // Tap with the stick at rest to use the contextual direction.
  function aim(p, x, y) {
    if (Math.hypot(p.dx, p.dy) > 0.14) { x = p.dx; y = p.dy; }
    const d = Math.hypot(x, y);
    return d > 0 ? { x: x / d, y: y / d } : { x: 1, y: 0 };
  }
  function ready(g, p, key, delay) {
    if (p.resting || (key !== 'a' && key !== 'b')) return false;
    const prop = key === 'a' ? 'primaryAt' : 'secondaryAt';
    if (g.time < p[prop]) return false;
    p[prop] = g.time + delay;
    return true;
  }
  function face(g, p, x, duration) {
    if (Math.abs(x) > .05) { p.facing = Math.sign(x); p.faceUntil = g.time + duration; }
  }
  function dash(g, p, key, direction, speed, duration) {
    face(g, p, direction.x, duration);
    p.run = { key, until: g.time + duration, x: speed * direction.x, y: speed * direction.y };
  }
  function place(p, x, y) {
    p.x = x; p.y = y; p.vx = p.vy = 0;
    p.primaryAt = p.secondaryAt = 0;
    p.run = null; p.status = '';
  }
  function move(g, p, dt, speed) {
    if (p.resting) { p.run = null; p.vx = p.vy = 0; return; }
    if (p.run && p.run.until <= g.time) p.run = null;
    if (p.run) {
      p.vx = p.run.x; p.vy = p.run.y;
    } else {
      const k = 1 - Math.exp(-24 * dt);
      p.vx += (p.dx * speed - p.vx) * k;
      p.vy += (p.dy * speed - p.vy) * k;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  // A soft separation keeps silhouettes apart in a scrum, without solid bodies
  // that a row of players could use to block an entire goal.
  function space(players, dt, inset = 48) {
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.resting) continue;
      for (let j = i + 1; j < players.length; j++) {
        const q = players[j];
        if (q.resting) continue;
        let x = p.x - q.x, y = p.y - q.y;
        if (Math.abs(x) >= 61 || Math.abs(y) >= 61) continue;
        if (!x && !y) { x = i % 2 ? 1 : -1; y = j % 2 ? 1 : -1; }
        const d = Math.hypot(x, y);
        if (d >= 61) continue;
        const f = Math.min(135, (61 - d) * 5.5) * dt / d;
        p.x += x * f; p.y += y * f; q.x -= x * f; q.y -= y * f;
      }
      p.x = clamp(p.x, inset, 1024 - inset);
      p.y = clamp(p.y, 196, 528);
    }
  }
  function assign(p, team) {
    p.team = team; p.color = teams[team].color; p.badge = teams[team].mark;
  }
  function slot(players, p, n) {
    const counts = Array(n).fill(0);
    players.forEach(q => { if (q !== p && q.team < n) counts[q.team]++; });
    assign(p, counts.indexOf(Math.min(...counts)));
    const taken = new Set(players.filter(q => q !== p && q.team === p.team).map(q => q.slot));
    p.slot = 0;
    while (taken.has(p.slot)) p.slot++;
  }

  /* Canvas primitives and reusable field art. */
  function circle(c, x, y, r, fill, line, width = 1) {
    c.beginPath(); c.arc(x, y, r, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (line) { c.lineWidth = width; c.strokeStyle = line; c.stroke(); }
  }
  function poly(c, points, fill, line, width = 1) {
    c.beginPath(); c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (line) { c.lineWidth = width; c.strokeStyle = line; c.stroke(); }
  }
  function glow(c, x, y, r, color) {
    const gradient = c.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color); gradient.addColorStop(1, 'transparent');
    circle(c, x, y, r, gradient);
  }
  function box(c, x, y, w, h, r, fill, line, width = 1) {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (line) { c.lineWidth = width; c.strokeStyle = line; c.stroke(); }
  }
  function field(paint) {
    // Cache the static scenery at 2x, including the little inlaid motifs.
    let layer;
    return function (c) {
      if (typeof document === 'undefined') { paint(c); return; }
      if (!layer) {
        layer = document.createElement('canvas');
        layer.width = 2048; layer.height = 848;
        const ctx = layer.getContext('2d');
        ctx.scale(2, 2); ctx.translate(0, -152);
        paint(ctx);
      }
      c.drawImage(layer, 0, 152, 1024, 424);
    };
  }
  function people(g, c, front) {
    const radius = g.players.length > 16 ? 18 : g.players.length > 10 ? 21 : 24;
    const ordered = g.players.slice().sort((a, b) => Number(g.time < a.located) - Number(g.time < b.located) ||
      Number(b.resting) - Number(a.resting) || a.y - b.y);
    for (const p of ordered) {
      if (g.lowFx || !p.run || p.resting) continue;
      for (let i = 1; i <= 3; i++) {
        circle(c, p.x - p.run.x * i * .026, p.y - p.run.y * i * .026,
          radius * (1 - i * .18), p.color + '62');
      }
    }
    for (const p of ordered) {
      if (p === front) continue;
      g.avatar(c, p, p.x, p.y, radius);
    }
    if (front) g.avatar(c, front, front.x, front.y, radius);
  }

  /* 1. The crown court. Only a committed dash can break a shield. */
  function star(c, x, y, r, color) {
    const s = r * .25;
    poly(c, [x-r,y, x-s,y-s, x,y-r, x+s,y-s, x+r,y, x+s,y+s, x,y+r, x-s,y+s], color);
  }
  function court(c) {
    const floor = c.createRadialGradient(CX, CY, 35, CX, CY, 525);
    floor.addColorStop(0, '#67489c'); floor.addColorStop(.65, '#463483'); floor.addColorStop(1, '#221f57');
    c.fillStyle = floor; c.fillRect(0, 152, 1024, 424);
    for (let y = CY - 220; y <= CY + 220; y += 44) {
      for (let x = 6; x < 1050; x += 88) {
        poly(c, [x-44,y, x,y-22, x+44,y, x,y+22], '#ded1ff09', '#f3dbff10');
        star(c, x, y, 3, '#e6d5ff4d');
      }
    }
    box(c, 8, 160, 1008, 408, 28, null, '#140e3f', 10);
    box(c, 8, 160, 1008, 408, 28, null, '#ebba70', 3);
    box(c, 15, 167, 994, 394, 23, null, '#f6c6877a', 1.5);
    for (const x of [21, 1003]) {
      for (const y of [185, CY, 543]) {
        poly(c, [x-11,y, x,y-17, x+11,y, x,y+17], '#70eae0', '#ffdf91', 3);
        poly(c, [x-9,y, x,y, x+9,y, x,y+14], '#478fb4');
      }
    }
    for (const y of [164, 564]) {
      for (let x = 80; x <= 960; x += 54) star(c, x, y, 6, '#ffeaa1');
    }
    c.save(); c.translate(CX, CY);
    for (let i = 0; i < 24; i++) {
      c.rotate(TAU / 24);
      poly(c, [-14,-121, 0,i % 3 ? -146 : -167, 14,-121, 0,-102], '#ffd78514', '#ffd78530');
      star(c, 0, -91, i % 3 ? 3 : 7, '#ffd78559');
    }
    circle(c, 0, 0, 113, null, '#ffe2a352', 3);
    circle(c, 0, 0, 107, null, '#ffe2a352');
    c.restore();
  }
  function jewel(c, x, y, scale) {
    c.save(); c.translate(x, y); c.scale(scale, scale); c.lineJoin = 'round';
    poly(c, [-20,-11,-8,-3, 0,-17,8,-3,20,-11,15,12,-15,12], '#ffce48', '#5c301d', 3);
    poly(c, [-17,-7,-7,0, 0,-14,8,0,17,-7,13,6,-13,6], '#ffed83');
    box(c, -16, 6, 32, 7, 3, '#ee9722', '#663820', 1.5);
    for (const i of [-1, 0, 1]) circle(c, i * 20, i ? -11 : -17, 3.5, '#fff4a1', '#803d22', 1.5);
    poly(c, [-5,1,0,-6,5,1,0,8], '#ed497f', '#ab315b', 1.3);
    star(c, -11, -3, 4, '#fff');
    c.restore();
  }

  modes.crown = function (g) {
    const arena = field(court), loose = { x: CX, y: CY };
    let owner = null, last = null, shield = 0, safe = 0, nextPoint = 0;
    let pickupAt = 0, returnAt = 0, nearest = 0;
    function join(p) {
      const taken = new Set(g.players.filter(q => q !== p).map(q => q.slot));
      p.slot = 0;
      while (taken.has(p.slot)) p.slot++;
      // A wider oval leaves enough vertical room for the outermost players.
      // Join in opposite pairs, so a two-player race starts equidistant.
      const n = Math.floor(p.slot / 2), i = n * 7 % 10, sign = p.slot % 2 ? -1 : 1;
      const x = [350, 383, 383, 350, 275, 165, 55, -55, -165, -275][i];
      const y = [-96, -32, 32, 96, 133, 151, 162, 162, 151, 133][i];
      const k = p.slot < 20 ? 1 : .65;
      place(p, CX + x * k * sign, CY + y * k * sign);
      p.color = ['#ffb0c7', '#a9f3ff', '#baffca', '#d3beff'][p.slot % 4];
      p.badge = ''; p.claim = 0;
    }
    function drop() {
      last = owner; owner = null; last.badge = '';
      loose.x = clamp(last.x, 68, 956); loose.y = clamp(last.y, 211, 517);
      pickupAt = g.time + .32; returnAt = g.time + 1.45;
      g.fx(loose.x, loose.y - 28, '皇冠掉了！', '#ffdf63');
    }
    function claim(p) {
      owner = p; last = null; shield = 2; safe = g.time + 2; nextPoint = g.time + 3;
      g.players.forEach(q => { q.claim = 0; });
      if (g.pose) g.pose(p, 'win');
      g.fx(p.x, p.y - 24, '加冕！', '#ffe270');
    }
    function action(p, key) {
      const hit = key === 'a';
      if (!ready(g, p, key, hit ? .92 : 1.65)) return false;
      let target = owner || loose;
      if (target === p || !hit) {
        let d = Infinity;
        for (const q of g.players) {
          if (q !== p && active(q) && dist(p, q) < d) { target = q; d = dist(p, q); }
        }
      }
      const sign = hit ? 1 : -1;
      dash(g, p, key, aim(p, (target.x - p.x) * sign, (target.y - p.y) * sign),
        hit ? 575 : 468, hit ? .19 : .22);
      return true;
    }
    function step(dt) {
      if (owner && owner.resting) drop();
      for (const p of g.players) move(g, p, dt, p === owner ? 150 : 182);
      space(g.players, dt);
      nearest = 0;
      if (owner) {
        // A second attacker hitting on this tick cannot also take the next
        // shield. A dash spent on protection never strikes again on expiry.
        for (const p of g.players) {
          if (p === owner || !p.run || p.run.key !== 'a' || dist(p, owner) > 46) continue;
          if ((owner.x - p.x) * p.run.x + (owner.y - p.y) * p.run.y < 0) continue;
          p.run = null;
          if (g.time < safe || (owner.run && owner.run.key === 'b')) continue;
          if (g.pose) g.pose(owner, 'hit');
          if (--shield === 0) { drop(); break; }
          // In a crowded court, a longer buffer lets the holder escape
          // a rolling wave of attackers instead of losing both shields.
          const crowd = g.players.filter(active).length;
          safe = g.time + 1.15 + clamp(crowd - 4, 0, 16) * .1;
          g.fx(owner.x, owner.y - 22, '破盾！', '#ffb488');
        }
        if (owner && g.time >= nextPoint) {
          g.score(owner, 1, '持冠 +1'); nextPoint += 3;
        }
      } else {
        let best = null;
        for (const p of g.players) {
          if (p.resting || g.time < pickupAt || (p === last && g.time < returnAt) || dist(p, loose) > 44) {
            p.claim = 0; continue;
          }
          p.claim += dt;
          if (!best || p.claim > best.claim || (p.claim === best.claim && dist(p, loose) < dist(best, loose))) best = p;
        }
        if (best) {
          nearest = Math.min(1, best.claim / .4);
          if (nearest >= 1) claim(best);
        }
      }
      const protection = shield > 1 ? '◆◆' : '◆◇';
      for (const p of g.players) {
        p.status = p.resting ? '休息中' : p === owner ? '持冠 ' + protection + ' · ' + Math.ceil(nextPoint - g.time) + ' 秒得分'
          : owner ? '衝撞持冠者 · ' + protection : p.claim > 0 ? '停留拾取中' : '靠近皇冠並停留';
      }
      g.hud = owner ? Array.from(owner.name || '玩家').slice(0, 8).join('') + ' 持冠 ' + protection +
        ' · ' + Math.ceil(nextPoint - g.time) + ' 秒得分' : '停在皇冠旁拾取 · 每持有 3 秒得 1 分';
    }
    function draw(c) {
      arena(c);
      const at = owner || loose, pulse = g.lowFx ? 0 : Math.sin(g.time * 4);
      glow(c, at.x, at.y, 82 + pulse * 9, '#ffc34cbf');
      if (!owner) circle(c, at.x, at.y, 44, '#f9bc432b', '#ffe9a3aa', 2);
      people(g, c, owner);
      c.save(); c.translate(at.x, at.y); c.lineCap = 'round';
      if (owner) {
        if (g.time < safe || (owner.run && owner.run.key === 'b')) {
          circle(c, 0, 0, 30, '#6edcff30', '#a4f5ff', 2);
        }
        for (let i = 0; i < 2; i++) {
          c.beginPath(); c.arc(0, 0, 33, -.81 + i * PI, .81 + i * PI);
          c.strokeStyle = '#43234b'; c.lineWidth = 8; c.stroke();
          c.strokeStyle = i < shield ? '#ffdc5d' : '#775c82'; c.lineWidth = 5; c.stroke();
        }
        jewel(c, 0, -28, .75);
      } else {
        if (nearest) {
          c.beginPath(); c.arc(0, 0, 37, -PI / 2, TAU * nearest - PI / 2);
          c.lineWidth = 5; c.strokeStyle = '#fff093'; c.stroke();
        }
        jewel(c, 0, pulse * 3, 1.2);
        for (let i = 0; i < 4; i++) {
          const a = (g.lowFx ? 0 : g.time) + i * PI / 2;
          star(c, 31 * Math.cos(a), 31 * Math.sin(a), 4 + pulse, '#fffac4');
        }
      }
      c.restore();
    }
    function gauge() {
      return { owner, shield, charge: owner ? 1 - (nextPoint - g.time) / 3 : nearest, jewel };
    }
    function capture() { return [owner?.id, loose.x, loose.y, shield, safe, nextPoint, nearest]; }
    function restore(state, players) {
      owner = players[state[0]];
      [, loose.x, loose.y, shield, safe, nextPoint, nearest] = state;
    }
    return { gauge, join, leave(p) { if (p === owner) drop(); if (p === last) last = null; }, action, step, draw, capture, restore };
  };

  /* 2. Two-team football on a striped pitch. */
  const GOAL = 34, OPEN = 79;
  const attack = p => p.team ? -1 : 1;
  function pitch(c) {
    c.fillStyle = '#145e5c'; c.fillRect(0, 152, 1024, 424);
    const line = '#e1ffedd1';
    box(c, 15, 158, 994, 412, 24, '#207359', '#83d599', 2);
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#2f996a' : '#279168';
      c.fillRect(GOAL + i * 956 / 12, 172, 956 / 12 + .5, 384);
    }
    c.strokeStyle = line; c.lineWidth = 2.5;
    c.strokeRect(GOAL, 172, 956, 384);
    c.fillStyle = line; c.fillRect(CX - 1, 172, 2, 384);
    circle(c, CX, CY, 74, '#b6ffcc10', line, 2.5);
    circle(c, CX, CY, 4, line);
    for (let i = 0; i < 2; i++) {
      const color = teams[i].color;
      c.save();
      if (i) { c.translate(1024, 0); c.scale(-1, 1); }
      c.lineWidth = 2.5; c.strokeStyle = line;
      c.strokeRect(GOAL, CY - 132, 148, 264);
      c.strokeRect(GOAL, CY - 88, 64, 176);
      c.beginPath(); c.arc(138, CY, 65, -.829, .829); c.stroke();
      circle(c, 138, CY, 4, line);
      for (const y of [172, 556]) {
        c.beginPath(); c.arc(GOAL, y, 17, y < CY ? 0 : -PI/2, y < CY ? PI/2 : 0); c.stroke();
        c.fillStyle = color; c.fillRect(GOAL + 1, y - (y < CY ? 10 : -5), 422, 5);
        poly(c, [460,y-8, 460,y+8, 481,y], color);
      }
      // Each team's home net, with contrasting posts and a woven mesh.
      box(c, 3, CY - OPEN, 31, OPEN * 2, 6, '#174b58', color, 4);
      c.fillStyle = '#dcffee7a';
      for (let x = 11; x < GOAL; x += 8) c.fillRect(x, CY - OPEN, 1.3, 158);
      for (let y = CY - OPEN + 8; y < CY + OPEN; y += 8) c.fillRect(5, y, 27, 1.3);
      circle(c, GOAL, CY - OPEN, 5, '#fff', color, 2);
      circle(c, GOAL, CY + OPEN, 5, '#fff', color, 2);
      c.restore();
    }
  }
  function football(c, ball) {
    c.save(); c.translate(ball.x, ball.y);
    circle(c, 0, 4, 13, '#113b4366');
    circle(c, 0, 0, 14, '#fff', '#173f45', 2.2);
    c.rotate(ball.spin);
    for (let i = 0; i < 5; i++) {
      c.rotate(TAU / 5);
      poly(c, [0,-4, -4.8,-1.5, 0,0, 4.8,-1.5], '#1c3654');
      poly(c, [0,-11, .5,-4, -.5,-4], '#1c3654');
      poly(c, [-4,-12,0,-14,4,-12,2,-10,-2,-10], '#1c3654');
    }
    c.restore();
  }
  modes.soccer = function (g) {
    const grass = field(pitch), goals = [0, 0];
    const ball = { x: CX, y: CY, vx: 0, vy: 0, spin: 0 };
    let owner = null, kicker = null, receiver = null, assist = null;
    let heldAt = 0, kickedAt = -10, kickoff = 0;
    function home(p) {
      const column = Math.floor((p.slot + 1) / 4) % 4;
      const row = (p.slot + 1) % 4;
      const x = 116 + column * 96;
      place(p, p.team ? 1024 - x : x, 222 + row * 91 + (column % 2) * 10);
    }
    function join(p) { slot(g.players, p, 2); home(p); }
    function leave(p) {
      if (owner === p) { owner = null; ball.vx = ball.vy = 0; }
      if (receiver === p) receiver = null;
      if (kicker === p) kicker = null;
      if (assist === p) assist = null;
      const rest = g.players.filter(q => p !== q);
      if (rest.length > 1 && rest.every(q => q.team !== p.team)) {
        const sub = rest.reverse().find(q => q !== owner);
        assign(sub, p.team); sub.slot = 0; home(sub);
      }
    }
    function teammate(p) {
      const heading = aim(p, attack(p), 0);
      let best = null, high = -Infinity;
      for (const q of g.players) {
        if (q === p || q.team !== p.team || q.resting) continue;
        const d = dist(p, q) || 1;
        const alignment = ((q.x - p.x) * heading.x + (q.y - p.y) * heading.y) / d;
        // Prefer open teammates in the intended direction, not just the
        // very nearest person in a crowd around the ball.
        const value = alignment - d / 1100 - (d < 72 ? .8 : 0);
        if (value > high) { high = value; best = q; }
      }
      return best;
    }
    function kick(p, pass) {
      receiver = pass ? teammate(p) : null;
      let d = aim(p, attack(p) * (p.team ? p.x - GOAL : 1024 - GOAL - p.x), CY - p.y);
      if (receiver) {
        const t = Math.min(.32, dist(receiver, p) / 670);
        const x = receiver.x + receiver.vx * t - p.x, y = receiver.y + receiver.vy * t - p.y;
        const length = Math.hypot(x, y);
        if (length > 1) d = { x: x / length, y: y / length };
      }
      const force = pass ? 710 : 917;
      face(g, p, d.x, .36);
      ball.x = p.x + d.x * 27; ball.y = p.y + d.y * 27;
      ball.vx = force * d.x; ball.vy = force * d.y;
      owner = null; kickedAt = g.time; kicker = p;
      g.fx(p.x, p.y - 28, pass ? '傳！' : '射！', '#fff7a0');
    }
    function action(p, key) {
      if (g.time < kickoff || !ready(g, p, key, p === owner ? .3 : key === 'a' ? .84 : 1.2)) return false;
      if (p === owner) { kick(p, key === 'b'); return true; }
      const chase = key === 'a';
      const dir = chase ? aim(p, ball.x - p.x, ball.y - p.y) :
        aim(p, attack(p) * 120, p.y < CY ? -58 : 58);
      dash(g, p, key, dir, chase ? 495 : 384, chase ? .18 : .26);
      return true;
    }
    function take(p) {
      assist = !owner && kicker && kicker.team === p.team && kicker !== p && g.time - kickedAt < 2 ? kicker : null;
      owner = p; heldAt = g.time; p.run = null;
      // A sprint onto a loose ball may be followed by an immediate shot.
      p.primaryAt = p.secondaryAt = 0;
      kicker = receiver = null;
      ball.vx = ball.vy = 0;
    }
    function goal(team) {
      goals[team]++;
      const net = teams[team].name + '隊入球！';
      g.banner(net, goals[0] + '　：　' + goals[1], 1.25, teams[team].color);
      if (kicker && !kicker.resting && kicker.team === team) {
        g.score(kicker, 2, '入球 +2');
        if (assist && !assist.resting && assist.team === team) g.score(assist, 1, '助攻 +1');
      }
      g.players.forEach(home);
      owner = kicker = receiver = assist = null;
      ball.x = CX; ball.y = CY; ball.vx = ball.vy = 0;
      kickoff = g.time + 1.25;
    }
    function looseBall(dt) {
      if (receiver && (receiver.resting || g.time - kickedAt > 2)) receiver = null;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (!g.lowFx) ball.spin += ball.vx * dt / 14;
      const friction = Math.exp(-dt * .76);
      ball.vx *= friction; ball.vy *= friction;
      if (ball.x < GOAL || ball.x > 1024 - GOAL) {
        if (Math.abs(ball.y - CY) <= OPEN - 7) { goal(ball.x < CX ? 1 : 0); return; }
        ball.x = clamp(ball.x, GOAL, 1024 - GOAL); ball.vx *= -.74;
      }
      if (ball.y < 184 || ball.y > 544) {
        ball.y = clamp(ball.y, 184, 544); ball.vy *= -.74;
      }
      let who = null, best = Infinity;
      const fast = Math.hypot(ball.vx, ball.vy) > 450;
      for (const p of g.players) {
        if (p.resting || (p === kicker && g.time - kickedAt < .3)) continue;
        const r = p === receiver ? 40 : fast && !p.run ? 18 : 33;
        const d = dist(p, ball);
        if (d <= r && d < best) { best = d; who = p; }
      }
      if (who) take(who);
    }
    function step(dt) {
      if (owner && owner.resting) { owner = assist = null; }
      if (g.time >= kickoff) {
        for (const p of g.players) move(g, p, dt, p === owner ? 151 : 190);
        space(g.players, dt, 52);
        if (owner) {
          const d = aim(owner, attack(owner), 0);
          // Only a kick can put the ball over the goal line.
          ball.x = clamp(owner.x + 29 * d.x, GOAL + 5, 1019 - GOAL);
          ball.y = clamp(owner.y + 29 * d.y, 184, 544);
          if (!g.lowFx) ball.spin += owner.vx * dt / 14;
          if (g.time - heldAt >= .5) {
            const tackler = g.players.find(p => p.team !== owner.team && p.run && p.run.key === 'a' && dist(p, ball) < 42);
            if (tackler) { take(tackler); g.fx(tackler.x, tackler.y - 25, '截球！', '#fff'); }
          }
        } else looseBall(dt);
      }
      for (const p of g.players) {
        const cue = p === owner ? '帶球 · 射門或傳球' : p === receiver ? '準備接球' :
          owner && p.team === owner.team ? '跑位接應' : '衝刺截球';
        p.status = p.resting ? '休息中' : teams[p.team].name + '隊' + (p.team ? ' ← ' : ' → ') + cue;
      }
      g.hud = '紅隊 → ' + goals[0] + '  ⚽  ' + goals[1] + ' ← 藍隊';
    }
    function draw(c) {
      grass(c);
      if (owner) circle(c, owner.x, owner.y, 29, '#fcff9066', '#fffa99', 3);
      if (!g.lowFx && !owner && g.time - kickedAt < .55) {
        for (let i = 3; i > 0; i--) circle(c, ball.x - ball.vx * .02 * i, ball.y - ball.vy * .02 * i,
          13 - i * 2, '#fffbab77');
      }
      people(g, c, owner);
      glow(c, ball.x, ball.y, 29, '#fffba997');
      football(c, ball);
    }
    function capture() { return [owner?.id, ball.x, ball.y, ball.vx, ball.vy, ball.spin, kickedAt, ...goals]; }
    function restore(state, players) {
      owner = players[state[0]];
      [, ball.x, ball.y, ball.vx, ball.vy, ball.spin, kickedAt, goals[0], goals[1]] = state;
    }
    return { join, leave, action, step, draw, capture, restore, gauge: () => ({ goals, football, teams }) };
  };

  /* 3. A tiled print studio. Colour and shape always travel together. */
  const COLS = 40, ROWS = 16, CELL = 25, LEFT = 12, TOP = 164;
  function tile(c, x, y, team) {
    c.fillStyle = team < 0 ? '#e9e1cf' : teams[team].color;
    c.fillRect(x, y, CELL, CELL);
    c.fillStyle = team < 0 ? '#fff9e9' : '#ffffff30';
    c.fillRect(x + 1, y + 1, 23, team < 0 ? 23 : 2);
    x += 12.5; y += 12.5;
    if (team < 0) { circle(c, x, y, 1.4, '#dfd5c4'); return; }
    const ink = teams[team].ink + '88';
    if (team === 0) circle(c, x, y, 4.3, ink);
    if (team === 1) poly(c, [x-5,y,x,y-5,x+5,y,x,y+5], ink);
    if (team === 2) poly(c, [x-5,y+4,x,y-5,x+5,y+4], ink);
    if (team === 3) {
      poly(c, [x-5,y-1.7,x-1.7,y-1.7,x-1.7,y-5,x+1.7,y-5,x+1.7,y-1.7,x+5,y-1.7,
        x+5,y+1.7,x+1.7,y+1.7,x+1.7,y+5,x-1.7,y+5,x-1.7,y+1.7,x-5,y+1.7], ink);
    }
  }
  modes.paint = function (g) {
    const total = COLS * ROWS, cells = new Int8Array(total).fill(-1);
    const counts = [0, 0, 0, 0], changed = new Set(), splashes = [];
    let next = g.time + 8, print;
    function teamLabel(team) { return teams[team].mark + teams[team].name + ' ' + Math.round(counts[team] * 100 / total) + '%'; }
    function join(p) {
      slot(g.players, p, 4);
      const n = p.slot;
      const x = 98 + 98 * (n % 4), y = 224 + 78 * (Math.floor(n / 4) % 2);
      place(p, p.team % 2 ? 1024 - x : x, p.team === 1 || p.team === 2 ? CY * 2 - y : y);
      p.printX = p.x; p.printY = p.y; p.painted = false;
    }
    function flip(i, team) {
      if (cells[i] === team) return;
      if (cells[i] >= 0) counts[cells[i]]--;
      if (team >= 0) counts[team]++;
      cells[i] = team; changed.add(i);
    }
    function leave(p) {
      if (!g.players.some(q => q !== p && q.team === p.team)) {
        for (let i = 0; i < total; i++) if (cells[i] === p.team) flip(i, -1);
      }
    }
    function stamp(p, x, y, r) {
      p.painted = true;
      x -= LEFT; y -= TOP;
      const x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(COLS - 1, Math.floor((x + r) / CELL));
      const y0 = Math.max(0, Math.floor((y - r) / CELL)), y1 = Math.min(ROWS - 1, Math.floor((y + r) / CELL));
      for (let row = y0; row <= y1; row++) {
        for (let col = x0; col <= x1; col++) {
          const dx = (col + .5) * CELL - x, dy = (row + .5) * CELL - y;
          if (dx * dx + dy * dy <= r * r) flip(row * COLS + col, p.team);
        }
      }
    }
    function action(p, key) {
      const spray = key === 'a';
      if (!ready(g, p, key, spray ? 1.3 : 2.2)) return false;
      const direction = aim(p, CX - p.x, CY - p.y);
      if (spray) {
        face(g, p, direction.x, .36);
        const x = clamp(p.x + 52 * direction.x, 24, 1000), y = clamp(p.y + 52 * direction.y, 176, 552);
        stamp(p, x, y, 68);
        if (!g.lowFx) splashes.push({ x, y, at: g.time, color: p.color });
      } else dash(g, p, key, direction, 535, .27);
      return true;
    }
    function tally() {
      const high = Math.max(...counts);
      const winners = teams.map((team, i) => team.name).filter((_, i) => counts[i] === high);
      if (high) {
        let won = false;
        for (const p of g.players) {
          if (p.painted && !p.resting && counts[p.team] === high) {
            g.score(p, 1, '佔地 +1'); won = true;
          }
        }
        if (won) g.banner(winners.join('、') + '隊領先！', '佔地 ' + Math.round(high * 100 / total) + '%　參與隊員 +1',
          1.2, winners.length === 1 ? teams[counts.indexOf(high)].color : null);
      }
      g.players.forEach(p => { p.painted = false; });
      next += 8;
    }
    function step(dt) {
      for (const p of g.players) move(g, p, dt, 164);
      space(g.players, dt);
      for (const p of g.players) {
        if (p.resting) continue;
        // The trail follows actual stick travel, not passive displacement
        // from a crowd. A stationary player can't keep reclaiming a tile.
        if (p.run || ((p.dx || p.dy) && Math.hypot(p.x - p.printX, p.y - p.printY) >= 8)) {
          stamp(p, p.x, p.y, p.run ? 42 : 26);
          p.printX = p.x; p.printY = p.y;
        }
      }
      while (splashes.length && g.time - splashes[0].at >= .44) splashes.shift();
      if (g.time >= next) tally();
      const remaining = Math.ceil(next - g.time);
      const present = new Set();
      for (const p of g.players) {
        present.add(p.team);
        // Avoid broadcasting a fresh phone status for every single tile.
        if (p.resting) p.status = '休息中';
        else if (p.paintSecond !== remaining || p.status === '休息中') {
          p.status = teamLabel(p.team) + ' · ' + remaining + ' 秒計分';
          p.paintSecond = remaining;
        }
      }
      g.hud = teams.map((_, i) => present.has(i) ? teamLabel(i) : '').filter(Boolean).join('  ') + ' · ' + remaining + '秒';
    }
    function draw(c) {
      c.fillStyle = '#a17e68'; c.fillRect(0, 152, 1024, 424);
      box(c, 4, 156, 1016, 416, 12, '#e7b97b', '#ffdda3', 3);
      // The 640 patterned tiles only need repainting where ink has changed.
      let target = c;
      if (typeof document !== 'undefined') {
        if (!print) {
          print = document.createElement('canvas'); print.width = 2000; print.height = 800;
          const ctx = print.getContext('2d');
          ctx.scale(2, 2); ctx.translate(-LEFT, -TOP);
          for (let i = 0; i < total; i++) changed.add(i);
        }
        target = print.getContext('2d');
      } else for (let i = 0; i < total; i++) changed.add(i);
      for (const i of changed) tile(target, LEFT + (i % COLS) * CELL, TOP + Math.floor(i / COLS) * CELL, cells[i]);
      changed.clear();
      if (print) c.drawImage(print, LEFT, TOP, 1000, 400);
      for (const s of splashes) {
        const t = (g.time - s.at) / .44;
        c.save(); c.globalAlpha *= 1 - t;
        circle(c, s.x, s.y, 15 + 61 * Math.sqrt(t), s.color + '70', '#fff8df', 3);
        for (let i = 0; i < 11; i++) {
          const a = TAU * i / 11, r = (i % 2 ? 90 : 70) * Math.sqrt(t);
          circle(c, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 5 - i % 3, s.color, '#fff9eb', 1.6);
        }
        c.restore();
      }
      people(g, c);
    }
    function capture() {
      return [next, Array.from(cells, team => team + 1).join(''), splashes.slice()];
    }
    function restore(state) {
      next = state[0];
      for (let i = 0; i < total; i++) {
        const team = Number(state[1][i]) - 1;
        if (team !== cells[i]) flip(i, team);
      }
      splashes.splice(0, splashes.length, ...state[2]);
    }
    return { join, leave, action, step, draw, capture, restore, gauge: () => ({ counts, total, teams, clock: (next - g.time) / 8 }) };
  };
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
