import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../shared/components/bubble-battle/party-survival.js', import.meta.url), 'utf8');
const window = {};
runInNewContext(source, { window });
const dt = 1 / 60;
function makeGame(name, count, fixed = false) {
  let seed = 57801;
  const banners = [], awards = [], players = [];
  const g = {
    time: 0, players,
    random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return fixed ? 0.5 : seed / 4294967296;
    },
    banner(title, text, seconds) { banners.push({ title, text, seconds }); },
    score(p, points, label) {
      assert.ok(!p.resting);
      p.score += points;
      awards.push({ id: p.id, points, label });
    },
    fx() {},
    avatar(c, p, x, y, r) { assert.ok(Number.isFinite(x + y + r) && r > 0); },
    sky() { g.skies = (g.skies || 0) + 1; },
  };
  const mode = window.GNPartyModes[name](g);
  let id = 0;
  function join() {
    const p = { id: String(++id), cid: 'c' + id, name: '玩家' + id, score: 0, active: 0,
      x: 0, y: 0, vx: 0, vy: 0, dx: 0, dy: 0, resting: false, color: '', badge: '', status: '' };
    players.push(p);
    mode.join(p);
    return p;
  }
  function leave(p) {
    mode.leave(p);
    players.splice(players.indexOf(p), 1);
  }
  function step(seconds = dt) {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      g.time += dt;
      mode.step(dt);
    }
  }
  for (let i = 0; i < count; i++) join();
  step();
  return { g, players, banners, awards, join, leave, action: mode.action, draw: mode.draw, advance: step };
}

function at(p, x, y, dx = 0, dy = 0) {
  Object.assign(p, { x, y, dx, dy, vx: 0, vy: 0 });
}

test('tiles warn before collapsing, jumping crosses a hole and dash has an independent cooldown', () => {
  const { players, advance, action } = makeGame('tiles', 20, true);
  assert.equal(new Set(players.map(p => p.x + ',' + p.y)).size, 20);
  const [p] = players;
  at(p, 72, 205);
  advance(3.2);
  assert.match(p.status, /快跳/);
  p.dx = 1;
  assert.equal(action(p, 'a'), true);
  assert.equal(action(p, 'a'), false);
  advance(0.7);
  assert.equal(p.out, false);
  assert.ok(p.x > 145);
  assert.equal(action(p, 'b'), true);
  assert.equal(action(p, 'b'), false);
});

test('tiles award exactly one point, hold a three-second celebration, then admit everyone', () => {
  const { players, awards, banners, join, advance, action } = makeGame('tiles', 3, true);
  const [winner, a, b] = players;
  at(winner, 512, 350);
  at(a, 72, 205);
  at(b, 72, 205);
  advance(2.2);
  const late = join();
  assert.equal(action(late, 'a'), false);
  advance(1.3);
  assert.equal(awards.length, 1);
  assert.equal(winner.score, 1);
  assert.equal(banners[0].seconds, 3);
  assert.equal(action(winner, 'b'), false);
  advance(2.8);
  assert.equal(action(late, 'a'), false);
  advance(0.3);
  assert.equal(awards.length, 1);
  assert.ok(players.every(p => !p.out && !p.waiting));
  assert.equal(action(late, 'a'), true);
});

test('tiles simultaneous losses, practice and rest never create a free victory', () => {
  for (const n of [1, 2]) {
    const { players, awards, banners, advance } = makeGame('tiles', n, true);
    players.forEach(p => at(p, 72, 205));
    advance(3.6);
    assert.equal(awards.length, 0);
    assert.match(banners[0].title, n === 1 ? /再跳/ : /平手/);
  }
  const { players, awards, advance, action } = makeGame('tiles', 2);
  players[0].resting = players[1].resting = true;
  advance(1);
  assert.equal(action(players[0], 'b'), false);
  assert.equal(awards.length, 0);
});

test('giant credits an intentional charge once and a shock wave at most once per crowd', () => {
  const { players, advance, action } = makeGame('giant', 20);
  const [king, hitter, left, right, protectedPlayer] = players;
  advance(1);
  at(hitter, king.x + 100, king.y, -1);
  assert.equal(action(hitter, 'a'), true);
  advance(0.16);
  assert.equal(hitter.score, 1);
  assert.equal(action(hitter, 'a'), false);
  advance(0.3);
  assert.equal(hitter.score, 1);
  at(left, king.x - 128, king.y);
  at(right, king.x + 128, king.y);
  at(protectedPlayer, king.x, king.y + 128);
  assert.equal(action(protectedPlayer, 'b'), true);
  assert.equal(action(king, 'b'), true);
  assert.equal(action(king, 'b'), false);
  advance(0.75);
  assert.ok(left.x < king.x - 150 && right.x > king.x + 150);
  assert.equal(protectedPlayer.y, king.y + 128);
  assert.equal(king.score, 1);
});

test('giant health scales for a duel, rotates after a defeat or timeout and handles departures', () => {
  const { players, advance, action, banners, leave } = makeGame('giant', 2);
  const [king, opponent] = players;
  for (let n = 0; n < 5; n++) {
    at(opponent, king.x - 90, king.y, 1);
    assert.ok(action(opponent, 'a'));
    advance(1.2);
  }
  assert.equal(opponent.score, 5);
  assert.match(banners[0].title, /挑戰成功/);
  advance(2.2);
  assert.equal(opponent.badge, '♛');
  advance(25);
  assert.equal(opponent.score, 7);
  advance(3.1);
  assert.equal(king.badge, '♛');
  leave(king);
  advance(30);
  assert.equal(opponent.score, 7);
});

test('infection delays chain tags, protects a cured player and never farms repeated infections', () => {
  const { players, advance, action } = makeGame('infection', 4);
  const [seed, target, behind] = players;
  advance(2);
  at(seed, 500, 350); at(target, 532, 350); at(behind, 564, 350);
  advance();
  assert.equal(seed.score, 1);
  assert.equal(target.carrier, true);
  assert.equal(behind.carrier, false);
  at(target, 183, 269);
  advance(1.6);
  assert.ok(action(target, 'b'));
  assert.equal(target.carrier, false);
  at(seed, 183, 269);
  assert.equal(action(seed, 'b'), false);
  advance(1.8);
  assert.equal(target.carrier, false);
  advance(0.3);
  assert.equal(target.carrier, true);
  assert.equal(seed.score, 1);
});

test('infection rounds reward spread and survival, exclude last-second arrivals and rotate the initial carrier', () => {
  const round = makeGame('infection', 3);
  round.advance(2);
  round.players.forEach(p => at(p, 512, 350));
  round.advance();
  assert.match(round.banners[0].title, /全場感染/);
  assert.equal(round.players[0].score, 3);
  round.advance(3.1);
  assert.equal(round.players[1].carrier, true);
  const survival = makeGame('infection', 3);
  survival.advance(26);
  const late = survival.join();
  survival.advance(2.2);
  assert.equal(late.score, 0);
  assert.equal(survival.players[1].score, 2);
  assert.equal(survival.players[2].score, 2);
  survival.leave(survival.players[0]);
  survival.advance(3);
  assert.equal(survival.players.filter(p => p.carrier).length, 1);
});

const ctx = new Proxy({}, { get(target, key) {
  if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
  return (...args) => assert.ok(args.every(n => typeof n !== 'number' || Number.isFinite(n)), String(key));
} });
for (const name of ['tiles', 'giant', 'infection']) {
  test(name + ' sustains 20 moving players across multiple rounds, rest and wake', () => {
    const { g, players, advance, action, draw, banners } = makeGame(name, 20);
    for (let i = 0; i < 850; i++) {
      players[7].resting = i >= 210 && i < 230;
      for (const p of players) {
        const angle = g.random() * Math.PI * 2;
        p.dx = Math.cos(angle); p.dy = Math.sin(angle);
        if (g.random() < 0.16) {
          const applied = action(p, g.random() > 0.4 ? 'a' : 'b');
          assert.equal(typeof applied, 'boolean');
          if (p.resting) assert.equal(applied, false);
        }
      }
      advance(0.1);
      if (i % 10 === 0) draw(ctx);
      assert.ok(players.every(p => p.x >= 0 && p.x <= 1024 && p.y >= 152 && p.y <= 576));
    }
    assert.ok(banners.length >= 2);
    if (name === 'tiles') assert.ok(g.skies > 0);
  });
}
