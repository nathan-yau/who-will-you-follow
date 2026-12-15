import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../shared/components/bubble-battle/engine.js', import.meta.url), 'utf8');

// Run the real animation loop with a controllable TV clock. Only the sprite
// and effect elements need stubs, including the hit animation on a real pop.
function element() {
  const attrs = new Map();
  return {
    classList: { add() {}, remove() {}, toggle() {} },
    style: { setProperty() {} }, appendChild() {}, remove() {},
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k),
  };
}

function stage(count = 1) {
  let time = 100, frame, requests = 0;
  const window = {}, log = [], events = [];
  runInNewContext(source, {
    window, document: { createElement: element }, performance: { now: () => time },
    requestAnimationFrame(callback) { frame = callback; requests++; }, setTimeout() {},
  });
  const be = window.BubbleEngine({
    bubLayer: element(), shLayer: element(), fxLayer: element(), img: () => '',
    onEvent(b, kind) { events.push({ id: b.id, kind }); },
    onAction(b, kind, result, delayMs) { log.push({ id: b.id, kind, result, delayMs }); },
  });
  const players = Array.from({ length: count }, (_, i) => ({ id: String(i), characterId: 'animal' + i }));
  be.assignSlots(players);
  const balls = players.map(p => be.bubbles[p.id] = be.makeBubble(p));
  function tick(ms = 9) { time += ms; frame(time); }
  tick(0);
  function play(ms) {
    for (let n = 0; n < ms; n += 16) tick(Math.min(16, ms - n));
  }
  return { be, balls, log, tick, play, events, framesRequested: () => requests, stall(ms) { time += ms; } };
}

test('actions follow arrival order on successive simulation steps with no batch timer', () => {
  const { be, balls: [b], log, tick } = stage();
  const at = be.now();
  for (const kind of ['dodge', 'push', 'push']) assert.equal(be.queueAction(b, kind, at), true);
  tick();
  assert.equal(log.length, 1);
  assert.ok(b.kick.left > 0 && b.kick.left < 1);
  tick();
  assert.equal(log.length, 2);
  tick();
  assert.deepEqual(log.map(x => x.kind), ['dodge', 'push', 'push']);
  assert.deepEqual(log.map(x => x.delayMs), [9, 18, 27]);
  assert.ok(log.every(x => x.result === 'applied'));
  tick(38);
  assert.equal(b.kick, null);
});

test('legacy counters remain bounded with the same rolling push and dodge limits', () => {
  const { be, balls: [b], log, tick } = stage();
  be.queueInput(b, 1000, 1, be.now());
  tick(30);
  assert.deepEqual(log.map(x => x.kind), ['push', 'push', 'dodge']);
  assert.ok(log.every(x => x.result === 'applied'));
  for (const kind of ['push', 'dodge']) be.queueAction(b, kind, be.now());
  tick(18);
  assert.deepEqual(log.slice(3).map(x => x.result), ['cooldown', 'cooldown']);
  tick(900);
  be.queueAction(b, 'dodge', be.now());
  be.queueAction(b, 'push', be.now());
  tick(18);
  assert.deepEqual(log.slice(5).map(x => x.result), ['applied', 'cooldown']);
  tick(80);
  be.queueAction(b, 'push', be.now());
  tick();
  assert.equal(log.at(-1).result, 'applied');
});

test('a mode change clears queued inputs, residual kick and cooldowns', () => {
  const { be, balls: [b], log, tick } = stage();
  be.queueAction(b, 'dodge', be.now());
  tick();
  be.queueInput(b, 2, 0, be.now());
  be.clearInputs(b);
  assert.equal(b.kick, null);
  be.queueAction(b, 'dodge', be.now());
  tick(40);
  assert.deepEqual(log.map(x => x.result), ['applied', 'cleared', 'cleared', 'applied']);
  assert.equal(b.taps.length, 0);
});

test('bounded per-player input backlog expires on a stalled TV without replaying taps', () => {
  const { be, balls: [b], log, tick, stall } = stage();
  assert.equal(be.queueAction(b, 'unknown', be.now()), false);
  assert.equal(log.pop().result, 'invalid');
  const accepted = Array.from({ length: 30 }, () => be.queueAction(b, 'push', be.now())).filter(Boolean);
  assert.equal(accepted.length, 8);
  assert.equal(log.filter(x => x.result === 'overflow').length, 22);
  stall(1100);
  assert.equal(be.queueAction(b, 'push', be.now()), true, 'fresh tap before first resumed frame');
  assert.equal(log.filter(x => x.result === 'stale' && x.delayMs === 1100).length, 8);
  assert.equal(b.taps.length, 0);
  tick(18);
  assert.equal(log.at(-1).result, 'applied');
  assert.equal(b.taps.length, 1);
  be.queueAction(b, 'dodge', be.now());
  tick(1100);
  assert.equal(log.at(-1).result, 'stale');
});

test('queued and incoming taps during a pop cannot replay on the 800 ms respawn', () => {
  const { be, balls: [winner, loser], log, tick } = stage(2);
  Object.assign(winner, { x: 289, y: 305, vx: 700, safeUntil: 0, dashUntil: be.now() + 450 });
  Object.assign(loser, { x: 395, y: 305, safeUntil: 0 });
  be.queueAction(loser, 'push', be.now());
  be.queueAction(loser, 'dodge', be.now());
  tick();
  assert.ok(loser.popped);
  assert.equal(be.queueAction(loser, 'push', be.now()), false);
  be.removeBubble(winner);
  delete be.bubbles[winner.id];
  tick(785);
  assert.ok(loser.popped);
  tick(35);
  assert.equal(loser.popped, false);
  assert.equal(loser.taps.length, 0);
  assert.deepEqual(log.map(x => x.result), ['applied', 'popped', 'popped']);
  be.queueAction(loser, 'dodge', be.now());
  tick();
  assert.equal(log.at(-1).result, 'applied');
});

for (const count of [20, 30]) {
  test(count + ' players can each act on the first step of a shared TV frame', () => {
    const { be, balls, log, tick } = stage(count);
    // Start separated to measure dispatch independently of collisions.
    be.baseR = 34;
    balls.forEach((b, i) => {
      b.x = 90 + (i % 6) * 165;
      b.y = 74 + Math.floor(i / 6) * 105;
      be.queueAction(b, i % 2 ? 'push' : 'dodge', be.now());
    });
    tick();
    assert.equal(log.length, count);
    assert.equal(new Set(log.map(x => x.id)).size, count);
    assert.ok(log.every(x => x.result === 'applied' && x.delayMs === 9));
  });
}

test('stop and restart in one frame cannot spawn a second animation loop', () => {
  const { be, tick, framesRequested } = stage();
  const before = framesRequested();
  be.stopLoop();
  be.startLoop();
  assert.equal(framesRequested(), before);
  tick(16);
  assert.equal(framesRequested(), before + 1);
});

function place(b, x, y = 355) {
  Object.assign(b, { x, y, vx: 0, vy: 0, safeUntil: 0, evadeUntil: 0 });
}

test('no knockouts from drifting, protected dashes, guarded targets or ties', () => {
  for (const mode of ['drift', 'guarded dash', 'guarded target', 'tie', 'expired']) {
    const { be, balls: [a, b], play } = stage(2);
    place(a, 380); place(b, 512);
    if (mode === 'guarded dash') a.safeUntil = be.now() + 40;
    if (mode === 'guarded target') b.safeUntil = be.now() + 400;
    if (mode === 'tie') be.queueAction(b, 'push', be.now());
    if (mode === 'drift' || mode === 'expired') {
      a.vx = 600;
      if (mode === 'expired') a.dashUntil = be.now() + 20;
    } else be.queueAction(a, 'push', be.now());
    play(230);
    assert.equal(be.stats.pops, 0, mode);
    assert.equal(a.score + b.score, 0);
    assert.ok(!a.popped && !b.popped);
  }
});

test('dash targets by edge gap, keeps a close lock, ignores protected and resting players', () => {
  const { be, balls: [a, b, c, d], tick } = stage(4);
  place(a, 500); place(b, 325); place(c, 688); place(d, 505, 208);
  d.resting = true;
  c.scale = c.shown = 1.4;
  be.queueAction(a, 'push', be.now()); tick();
  assert.equal(a.target, c.id, 'the more distant center has a closer edge');
  b.x = 340;
  be.queueAction(a, 'push', be.now()); tick();
  assert.equal(a.target, c.id, 'keep a target when the new gap is only slightly smaller');
  assert.equal(a.power, 100, 'at most two powered taps in a chain');
  be.clearInputs(a);
  b.x = 370;
  be.queueAction(a, 'push', be.now()); tick();
  assert.equal(a.target, b.id);
  b.safeUntil = be.now() + 800;
  be.queueAction(a, 'push', be.now()); tick();
  assert.equal(a.target, c.id);
  assert.equal(a.vy < -100, false);
});

test('respawn chooses space away from an occupied home; a protected press never arms later', () => {
  const { be, balls: [a, b], tick } = stage(2);
  const home = be.startPos(a.id);
  place(b, home.x, home.y);
  be.respawn(a);
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= be.baseR * 2);
  assert.equal(a.safeUntil - be.now(), 1200);
  tick(1198);
  be.queueAction(a, 'push', be.now());
  tick(16);
  assert.ok(be.now() > a.safeUntil);
  assert.equal(a.dashUntil, 0);
  assert.equal(a.active, 1);
  assert.ok(Math.hypot(a.vx, a.vy) > 20, 'movement remains available during protection');
});

test('one dash can pop at most one player, preserving score and best streaks on a later defeat', () => {
  const { be, balls: [a, b, c], play, events } = stage(3);
  place(a, 300); place(b, 443); place(c, 565);
  Object.assign(a, { score: 7, combo: 4, pops: 4, best: 4, item: 'star', itemUntil: be.now() + 5000 });
  be.queueAction(a, 'push', be.now()); play(400);
  assert.equal(events.filter(e => e.kind === 'pop').length, 1);
  assert.equal(a.dashUntil, 0);
  assert.deepEqual([a.score, a.combo, a.pops, a.best, a.scale, a.item], [9, 5, 5, 5, 1.6, '']);
  assert.ok(!c.popped);
  place(c, 282); place(a, 445);
  be.queueAction(c, 'push', be.now()); play(210);
  assert.ok(a.popped);
  assert.deepEqual([a.score, a.combo, a.best, a.pops], [9, 0, 5, 0]);
  assert.ok(be.queueAction(c, 'push', be.now()));
  be.resetScores(true);
  assert.equal(c.actions.length, 0, 'a queued action cannot count towards the new score sheet');
  assert.deepEqual([a.score, a.best, c.score, c.active, c.combo, c.pops], [0, 0, 0, 0, 0, 0]);
  assert.ok(a.popped, 'score reset does not start a new game');
});

test('a genuine dodge is verified after movement, not on press or on a bounce', () => {
  for (const variant of ['clean', 'not a dash', 'redirected', 'too far', 'protected']) {
    const { be, balls: [attacker, b], tick, play, events } = stage(2);
    place(attacker, 310); place(b, variant === 'too far' ? 575 : 475);
    attacker.vx = 350;
    if (variant !== 'not a dash') attacker.dashUntil = be.now() + 450;
    if (variant === 'protected') b.safeUntil = be.now() + 900;
    be.queueAction(b, 'dodge', be.now()); tick();
    assert.equal(b.score, 0);
    assert.ok(b.evadeUntil > be.now());
    if (variant === 'redirected') be.queueAction(attacker, 'dodge', be.now());
    play(540);
    const expected = variant === 'clean' ? 1 : 0;
    assert.deepEqual([b.score, b.perfect, events.filter(e => e.kind === 'perfect').length],
      [expected, expected, expected], variant);
  }
});

test('dodge chooses an imminent impact over a closer bystander and cancels the existing attack', () => {
  const { be, balls: [threat, b, near], play } = stage(3);
  place(threat, 330); place(b, 490); place(near, 490, 240);
  Object.assign(threat, { vx: 380, dashUntil: be.now() + 450 });
  b.dashUntil = be.now() + 400;
  be.queueAction(b, 'dodge', be.now()); play(65);
  assert.equal(b.dashUntil, 0);
  assert.ok(b.vy > 250, 'dodge into the open lane below the bystander');
});

test('pause freezes elapsed gameplay, queued inputs and cooldowns through a long ceremony', () => {
  const { be, balls: [b], tick, play } = stage();
  b.item = 'speed'; b.itemUntil = be.now() + 3000;
  be.queueAction(b, 'dodge', be.now()); play(40);
  be.queueAction(b, 'push', be.now());
  be.pause(true);
  const before = [be.now(), b.x, b.y, b.safeUntil, b.itemUntil];
  tick(50000);
  assert.deepEqual([be.now(), b.x, b.y, b.safeUntil, b.itemUntil], before);
  assert.equal(be.queueAction(b, 'push', be.now()), false);
  be.pause(false); play(60);
  assert.equal(b.itemUntil - be.now(), 2900);
  assert.equal(b.active, 1);
  assert.ok(!b.resting && b.safeUntil > be.now());
});

test('idle players cannot be targeted, wake protected and keep their own stats and plain-text labels', () => {
  const { be, balls: [b], tick, log } = stage();
  b.name = '<img src=x> 阿晴';
  b.score = 12;
  tick(31000);
  assert.equal(b.label.textContent, b.name);
  assert.ok(b.resting);
  assert.ok(be.queueAction(b, 'find', be.now()));
  assert.equal(b.findUntil - be.now(), 2000);
  assert.equal(be.queueAction(b, 'find', be.now()), false);
  assert.equal(log.at(-1).result, 'cooldown');
  assert.equal(b.active, 0);
  be.queueAction(b, 'push', be.now()); tick();
  assert.ok(!b.resting && b.safeUntil > be.now());
  assert.deepEqual([b.score, b.active, b.dashUntil], [12, 1, 0]);
  tick(5000);
  assert.ok(be.queueAction(b, 'find', be.now()));
});

test('solo practice stays outside the roster and never awards a score', () => {
  const { be, balls: [b], play } = stage();
  play(16);
  assert.equal(Object.keys(be.bubbles).length, 1);
  assert.ok(be.practice);
  place(b, 345); place(be.practice, 490);
  be.queueAction(b, 'push', be.now()); play(260);
  assert.ok(be.practice.popped);
  assert.deepEqual([b.score, b.combo, b.pops], [0, 0, 0]);
  be.bubbles.second = be.makeBubble({ id: 'second', characterId: 'animal2' });
  assert.equal(be.practice, null);
});

test('a held shield blocks once and is not consumed during respawn protection', () => {
  const { be, balls: [a, b], play } = stage(2);
  b.item = 'shield'; b.itemUntil = be.now() + 5000;
  for (const guarded of [true, false]) {
    place(a, 290); place(b, 420);
    if (guarded) b.safeUntil = be.now() + 500;
    a.vx = 450; a.dashUntil = be.now() + 450;
    play(165);
    assert.equal(b.item, guarded ? 'shield' : '');
    assert.ok(!b.popped);
    assert.equal(a.score, 0);
  }
});

test('pickup collection chooses earliest contact once, skips held effects and respects host settings', () => {
  const { be, balls: [a, b], tick, events } = stage(2);
  place(a, 348); place(b, 512);
  a.vx = 510; b.vx = -720;
  be.items.push({ x: 430, y: 355, kind: 'speed', el: element() });
  tick();
  assert.equal(b.item, 'speed');
  assert.equal(a.item, '');
  assert.equal(be.items.length, 0);
  assert.equal(events.filter(e => e.kind === 'pickup').length, 1);
  be.items.push({ x: b.x, y: b.y, kind: 'star', el: element() });
  tick();
  assert.equal(b.item, 'speed');
  assert.equal(be.items.length, 1);
  be.configure({ items: 0, fx: 'low' });
  assert.equal(b.item, '');
  assert.equal(be.items.length, 0);
});

for (const [count, cap] of [[1, 1], [4, 1], [12, 3], [20, 5], [24, 5]]) {
  test(count + ' players respect the arena and pickup limits', () => {
    const { be, balls, tick } = stage(count);
    be.configure({ items: 50 });
    be.baseR = Math.max(34, Math.min(54, Math.sqrt(0.3 * 1024 * 446 / (count * Math.PI))));
    for (let i = 0; i < 14; i++) {
      tick(12001);
      assert.ok(be.items.length <= cap);
      assert.ok(balls.every(b => b.y - be.baseR * b.shown >= 152 - 1e-6));
      assert.ok(be.items.every(item => item.y > 152));
    }
    assert.ok(be.items.length > 0);
  });
}
