import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../shared/components/bubble-battle/party-fields.js', import.meta.url), 'utf8');
function game(kind, count, document) {
  const window = { GNPartyModes: { existing: 1 } };
  runInNewContext(source, { window, document });
  assert.equal(window.GNPartyModes.existing, 1);
  const players = [], results = [], banners = [], fx = [], avatars = [];
  const g = {
    time: 0, players,
    score(p, n, label) { p.score += n; results.push([p.id, n, label]); },
    banner(...args) { banners.push(args); },
    fx(...args) { fx.push(args); },
    avatar(c, p, x, y, r) {
      assert.ok(x >= 45 && x <= 979 && y - r >= 152 && y + r + 19 <= 576);
      avatars.push(p.id);
    },
  };
  const mode = window.GNPartyModes[kind](g);
  let tick = 0, index = 0;
  function add() {
    const p = {
      id: String(++index), name: '小羊' + index, score: 0, active: 0,
      dx: 0, dy: 0, x: 0, y: 0, vx: 0, vy: 0, resting: false,
    };
    players.push(p); mode.join(p);
    return p;
  }
  function leave(p) {
    mode.leave(p);
    players.splice(players.indexOf(p), 1);
  }
  function step(n = 1) {
    for (let i = 0; i < n; i++) {
      g.time = ++tick / 60;
      mode.step(1 / 60);
    }
  }
  for (let i = 0; i < count; i++) add();
  return { g, players, results, banners, avatars, fx, add, leave, step, action: mode.action, draw: mode.draw };
}
function at(p, x, y = 364) {
  Object.assign(p, { x, y, dx: 0, dy: 0, vx: 0, vy: 0, run: null });
}

test('crown requires sustained proximity, then awards only full three-second holds', () => {
  const { players: [one, two], step, results, leave, g } = game('crown', 2);
  at(one, 512);
  step(15);
  assert.match(one.status, /拾取中/);
  at(one, 294); step();
  at(one, 512); step(15);
  assert.doesNotMatch(one.status, /持冠/);
  step(12);
  assert.match(one.status, /持冠 ◆◆/);
  step(172);
  assert.equal(one.score, 0);
  step(9);
  assert.deepEqual(results, [[one.id, 1, '持冠 +1']]);
  leave(one); step();
  assert.doesNotMatch(g.hud, /小羊1/);
  at(two, 512); step(60);
  assert.match(two.status, /持冠/);
  two.resting = true; step(190);
  assert.equal(two.score, 0);
});

test('crown rejects contact steals, spawn hits and simultaneous shield breaks; the drop is contestable', () => {
  const { players: [owner, a, b], step, action } = game('crown', 3);
  at(owner, 512); at(a, 100); at(b, 900); step(30);
  at(a, 485); step(2); // touch without a dash
  assert.match(owner.status, /◆◆/);
  at(a, owner.x - 71);
  assert.equal(action(a, 'a'), true);
  assert.equal(action(a, 'a'), false);
  step(10);
  assert.match(owner.status, /◆◆/);
  step(120);
  at(owner, 512); at(a, 440); at(b, 584);
  action(a, 'a'); action(b, 'a'); step(10);
  assert.match(owner.status, /◆◇/);
  step(70);
  at(owner, 512); at(a, 440); at(b, 900);
  action(a, 'a'); step(10);
  for (const p of [owner, a, b]) assert.doesNotMatch(p.status, /持冠/);
  at(owner, 512); at(a, 200); step(42);
  assert.doesNotMatch(owner.status, /持冠/);
  at(owner, 198); at(a, 512); step(27);
  assert.match(a.status, /持冠 ◆◆/);
});

test('soccer balances teams, passes to the selected teammate and credits one goal and assist', () => {
  const { players: [a, b, c, d], step, action, results, banners, g } = game('soccer', 4);
  assert.equal(a.team, c.team);
  assert.equal(b.team, d.team);
  assert.notEqual(a.team, b.team);
  at(a, 512); at(c, 760); at(b, 850, 260); at(d, 850, 472);
  step(2);
  assert.match(a.status, /帶球/);
  a.dx = 1;
  assert.equal(action(a, 'b'), true);
  a.dx = 0; step(30);
  assert.match(c.status, /帶球/);
  action(c, 'a'); step(30);
  assert.deepEqual(results, [[c.id, 2, '入球 +2'], [a.id, 1, '助攻 +1']]);
  assert.equal(banners.length, 1);
  assert.match(g.hud, /紅隊 → 1/);
  assert.equal(action(b, 'a'), false, 'short goal celebration protects the kick-off');
  step(80);
  assert.equal(banners.length, 1);
  at(a, 116, 200); at(c, 116, 500); at(b, 512); step();
  action(b, 'a'); step(60);
  assert.equal(b.score, 2);
  assert.match(g.hud, /1 ← 藍隊/);
});

test('soccer possession survives soft contact but an opposing sprint can take the ball', () => {
  const { players: [a, b], step, action, leave, add, results } = game('soccer', 2);
  at(a, 512); at(b, 575); step(36);
  assert.match(a.status, /帶球/);
  at(b, 635);
  action(b, 'a'); step(10);
  assert.match(b.status, /帶球/);
  leave(b);
  const c = add();
  assert.notEqual(a.team, c.team);
  step(180);
  assert.equal(results.length, 0);
});

test('paint marks all four teams distinctly, scores territory on a clock and excludes inactive teammates', () => {
  const { players: [a, b, c, d, e], step, action, results, leave, g } = game('paint', 5);
  assert.equal(new Set([a.badge, b.badge, c.badge, d.badge]).size, 4);
  assert.equal(a.team, e.team);
  at(a, 480); a.dx = 1;
  assert.equal(action(a, 'a'), true);
  assert.equal(action(a, 'a'), false);
  assert.equal(action(a, 'b'), true);
  step(16); a.dx = 0;
  assert.ok(a.x > 590);
  assert.doesNotMatch(a.status, /紅 0%/);
  step(463);
  assert.equal(results.length, 0);
  step();
  assert.deepEqual(results, [[a.id, 1, '佔地 +1']]);
  step(480);
  assert.equal(a.score, 1, 'no repeat awards to players who stop painting');
  leave(a); leave(e); step();
  assert.doesNotMatch(g.hud, /紅/);
  b.resting = true;
  assert.equal(action(b, 'a'), false);
  assert.equal(action(c, 'a'), true);
  step(480);
  assert.equal(c.score, 1);
});

function fakeCanvas() {
  let stack = 0;
  const c = {
    globalAlpha: 1,
    createRadialGradient() { return { addColorStop() {} }; },
    save() { stack++; },
    restore() { assert.ok(stack-- > 0); },
    balanced() { assert.equal(stack, 0); },
  };
  for (const op of ['arc', 'roundRect', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'rotate',
    'fill', 'stroke', 'translate', 'scale', 'strokeRect', 'fillRect', 'drawImage']) {
    c[op] = (...args) => {
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), op);
    };
  }
  return c;
}
for (const kind of ['crown', 'soccer', 'paint']) {
  test(kind + ': 20 simultaneous controllers can move, rest, rejoin and render in bounds', () => {
    const document = { createElement(name) {
      assert.equal(name, 'canvas');
      const c = fakeCanvas();
      return { getContext: () => c };
    } };
    const c = fakeCanvas();
    const { g, players, step, action, add, leave, draw, avatars } = game(kind, 20, document);
    for (let i = 0; i < 1200; i++) {
      if (i === 500) { leave(players[2]); add(); }
      if (i % 24 === 0) {
        for (const [j, p] of players.entries()) {
          const angle = i * .01 + j * 2;
          p.dx = Math.cos(angle); p.dy = Math.sin(angle);
          p.resting = i > 144 && i < 660 && j % 4 === 0;
          action(p, (j + i / 24) % 3 === 1 ? 'b' : 'a');
        }
      }
      step();
      if (i % 60 === 0) {
        g.lowFx = i > 600;
        avatars.length = 0;
        draw(c); c.balanced();
        assert.equal(avatars.length, 20);
        assert.equal(new Set(avatars).size, 20);
        assert.ok(g.hud.length > 0);
        for (const p of players) {
          assert.ok(p.status.length > 0 && p.status.length <= 18);
          assert.ok(Number.isSafeInteger(p.score) && p.score >= 0);
        }
      }
    }
    for (const p of players.slice()) leave(p);
    step(); draw(c); c.balanced();
  });
}

test('a full 20-player court extends the shield buffer; a dodge avoids a late dash', () => {
  const { players, step, action } = game('crown', 20);
  const [owner, a, b] = players;
  at(owner, 512); step(155);
  function hit(p) {
    at(owner, 512); at(p, 440);
    assert.ok(action(p, 'a')); step(10);
    at(p, 215);
  }
  hit(a); step(78);
  hit(b);
  assert.match(owner.status, /持冠 ◆◇/, 'protection lasts more than 1.15s in a crowd');
  step(95);
  at(owner, 512); at(b, 450);
  owner.dy = 1;
  assert.ok(action(owner, 'b'));
  assert.ok(action(b, 'a'));
  step(12);
  assert.match(owner.status, /持冠 ◆◇/);
});
