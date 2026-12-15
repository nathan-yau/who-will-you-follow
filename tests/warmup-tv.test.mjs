import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { setImmediate as settled } from 'node:timers/promises';

const scripts = ['platform/js/rt.js', 'shared/components/bubble-battle/engine.js',
  'shared/components/waiting/warmup-tv.js'].map(path => readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const event = (q, s = 'phone1') => ({ s, q, k: q % 2 ? 'push' : 'dodge', at: Date.now(), ts: Date.now() - 12, w: 2 });
const row = (events = [], id = 'p1') => ({ id, characterId: 'character_01', events, push: 0, dodge: 0 });

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 10000 });
  const links = [], polls = [], handlers = {};
  let frame;
  function listen(type, fn) { handlers[type] = fn; }
  function element() {
    const attrs = new Map();
    return { style: { setProperty() {} }, appendChild() {}, remove() {}, classList: { remove() {}, add() {}, toggle() {} },
      setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k) };
  }
  const document = { hidden: false, createElement: element, addEventListener: listen };
  // Freeze rendering and inspect the real per-bubble queues before physics runs.
  const ctx = createContext({
    document, addEventListener: listen, setTimeout, clearTimeout, setInterval, clearInterval,
    performance: { now: Date.now }, requestAnimationFrame(callback) { frame = callback; },
    WWYF: { request(method, path) {
      if (path === '/rt-status') return Promise.resolve();
      assert.deepEqual([method, path], ['GET', '/mini/inputs']);
      const poll = Promise.withResolvers();
      polls.push(poll);
      return poll.promise;
    } },
  });
  ctx.window = ctx;
  scripts.forEach(source => runInContext(source, ctx));
  ctx.WWYF_RT.connect = opt => {
    assert.ok(opt.tv);
    const link = {
      closed: false, isReady() { return this.ready && !this.closed; },
      close() { this.closed = true; },
      connect() { this.ready = true; opt.onState('ready'); },
      send(events, game = 'g1', player = 'p1', at) { opt.onMessage(player, { v: 2, g: game, events }, at); },
    };
    links.push(link);
    return link;
  };
  let direct;
  ctx.GameGroup = { adminToken: () => 'host' };
  ctx.GNLocalRTC = o => {
    direct = { ready: false, count: 0,
      close() { this.ready = false; this.count = 0; },
      sync(g, room) { this.ready = !!room; this.count = room ? 1 : 0; },
      send(events) { assert.ok(this.ready); o.onMessage('p1', { v: 2, g: 'g1', events }); },
    };
    return direct;
  };
  const tv = ctx.GNWarmupTV({ bubLayer: element(), shLayer: element(), fxLayer: element(), img: () => '' });
  const update = (players = [row()], extra) => tv.update({
    t: Date.now(), phase: 'lobby', gameId: 'g1', rt: true, players, ...extra,
  }, Date.now());
  function hidden(value) { document.hidden = value; handlers.visibilitychange(); }
  const queue = (id = 'p1') => Array.from(tv.engine.bubbles[id].actions, a => a.kind);
  return { ctx, tv, update, links, polls, queue, hidden, direct, draw: () => frame(), tick: ms => t.mock.timers.tick(ms) };
}

test('directional inputs deduplicate across RTC, RT and HTTP and cannot cross a ruleset or a score reset', t => {
  const { ctx, update, links, direct, tv, queue } = setup(t);
  const actions = [];
  ctx.GNPartyTV = opts => {
    const engine = ctx.BubbleEngine(opts);
    engine.queueAction = (p, key, at, sample, e) => actions.push([key, e.x, e.y]);
    return engine;
  };
  const use = (mode, serial, events = []) => update([row(events)], {
    local: 'room', battle: { settings: { mode }, serial },
  });
  use('classic', 0);
  links[0].connect();
  use('soccer', 1);
  const move = { ...event(1), k: 'move', x: 86, y: -50, m: 'soccer', v: 1 };
  const tap = { ...move, q: 2, k: 'a' };
  direct.send([move]);
  links[0].send([move, tap]);
  use('soccer', 1, [move, tap]);
  assert.deepEqual(actions, [['move', 86, -50], ['a', 86, -50]]);
  use('soccer', 2);
  links[0].send([move, tap, { ...tap, q: 3, v: 2, x: 111 }]);
  use('tiles', 3, [move, tap]);
  links[0].send([{ ...move, q: 4, v: 3 }, { ...move, q: 5, v: 3, m: 'tiles', x: 0, y: 0 }]);
  assert.deepEqual(actions.slice(2), [['move', 0, 0]]);
  use('classic', 4);
  links[0].send([move, tap, event(6)]);
  assert.deepEqual(queue(), ['dodge']);
  assert.equal(links.length, 1, 'swapping the simulation keeps the existing realtime connection');
  tv.stop();
});

test('ordered repair history, late RT packets and HTTP recovery apply each action only once', async t => {
  const { tv, update, links, polls, queue, tick } = setup(t);
  update([row([event(1)])]); // TV opened after this action
  links[0].connect();
  links[0].send([event(1), event(2), event(3)]);
  links[0].send([event(1), event(2)]);
  assert.deepEqual(queue(), ['dodge', 'push']);
  tick(125);
  polls[0].resolve({ t: Date.now(), gameId: 'g1', players: [row([event(2), event(3), event(4)])] });
  await settled();
  links[0].send([event(3), event(4)]);
  update([row([event(1), event(2), event(3), event(4)])]);
  assert.deepEqual(queue(), ['dodge', 'push', 'dodge']);
  const metrics = tv.metrics().players[0];
  assert.deepEqual([metrics.n, metrics.via], [3, 'both']);
  links[0].send([event(1, 'phone2')]);
  assert.deepEqual(queue(), ['dodge', 'push', 'dodge', 'push']);
});

test('game switch discards pending actions, old callbacks and late sparse polls', async t => {
  const { update, links, polls, queue, tick } = setup(t);
  update();
  links[0].connect();
  links[0].send([event(1)]);
  tick(125);
  update([row()], { gameId: 'g2' });
  assert.ok(links[0].closed);
  links[1].connect();
  links[0].send([event(2)], 'g2');
  links[1].send([event(2)], 'g1');
  polls[0].resolve({ t: Date.now(), gameId: 'g1', players: [row([event(2)])] });
  await settled();
  assert.deepEqual(queue(), []);
  links[1].send([event(1)], 'g2');
  assert.deepEqual(queue(), ['push']);
});

test('an RT message can precede roster admission but cannot create a TV player', t => {
  const { tv, update, links, queue } = setup(t);
  update();
  links[0].connect();
  links[0].send([event(1)], 'g1', 'p2');
  assert.equal(tv.engine.bubbles.p2, undefined);
  update([row(), row([event(1)], 'p2')]);
  assert.deepEqual(queue('p2'), ['push']);
  assert.deepEqual(queue(), []);
  update([row([{ ...event(1), at: Date.now() - 1001 }])]);
  assert.equal(tv.engine.bubbles.p2, undefined);
  assert.deepEqual(queue(), []);
});

test('sparse polls stay single-flight and slow down only when all players have realtime', async t => {
  const { update, links, polls, tick } = setup(t);
  update([row(), row([], 'p2')]);
  links[0].connect();
  links[0].send([event(1)]);
  tick(125);
  assert.equal(polls.length, 1);
  tick(500);
  assert.equal(polls.length, 1);
  const respond = async () => {
    polls.at(-1).resolve({ t: Date.now(), gameId: 'g1', players: [] });
    await settled();
  };
  await respond();
  tick(20);
  await respond();
  tick(125);
  assert.equal(polls.length, 3);
  links[0].send([event(1)], 'g1', 'p2');
  await respond();
  tick(399);
  assert.equal(polls.length, 3);
  tick(1);
  assert.equal(polls.length, 4);
});

test('visibility loss clears actions and suspends polling; how-to stops the warm-up', t => {
  const { tv, update, links, polls, queue, hidden, tick } = setup(t);
  update();
  links[0].connect();
  links[0].send([event(1)]);
  hidden(true);
  links[0].send([event(2)]);
  tick(600);
  assert.equal(polls.length, 0);
  assert.deepEqual(queue(), []);
  hidden(false);
  tick(1);
  assert.equal(polls.length, 1);
  update([row()], { screen: 'howto' });
  assert.ok(links[0].closed);
  assert.equal(tv.engine.running, false);
  assert.equal(tv.engine.bubbles.p1, undefined);
});

test('the TV drains the prior subscription while phones switch to HTTP, then closes it', t => {
  const { tv, update, links, queue, tick } = setup(t);
  update();
  links[0].connect();
  links[0].send([event(1)], 'g1', 'p1', Date.now() - 1500);
  assert.deepEqual(queue(), [], 'expired replay ignored');
  update([row()], { rt: false });
  assert.equal(tv.transport, 'off');
  tick(3000);
  links[0].send([event(2)]);
  update([row([event(2)])], { rt: false });
  assert.deepEqual(queue(), ['dodge']);
  tick(2100);
  assert.ok(links[0].closed);
  links[0].send([event(3)]);
  assert.deepEqual(queue(), ['dodge']);
  update([row()], { rt: true });
  links[1].connect();
  update([row()], { rt: false });
  tv.stop();
  assert.ok(links[1].closed, 'stop cancels drain immediately');
});

test('the first arriving path owns one first-frame sample even across LAN, Ably and HTTP copies', t => {
  const { update, tv, links, direct, draw, tick } = setup(t);
  const room = { local: 'local1' };
  update([row()], room);
  links[0].connect();
  draw();
  const one = event(1);
  direct.send([one]);
  links[0].send([one]);
  update([row([one])], room);
  assert.equal(tv.metrics().paths.rtc.frameN, 0);
  tick(17); draw();
  let m = tv.metrics();
  assert.equal(m.localPeers, 1);
  assert.deepEqual([m.paths.rtc.n, m.paths.rt.n, m.paths.http.n], [1, 0, 0]);
  assert.equal(m.players[0].via, 'rtc');
  assert.deepEqual([m.paths.rtc.p95, m.paths.rtc.frame95, m.paths.rtc.total95], [12, 17, 29]);
  const two = { ...event(2), ts: 0 };
  links[0].send([two]);
  direct.send([two]);
  tick(17); draw();
  m = tv.metrics();
  assert.equal(m.paths.rt.timed, 0);
  assert.equal(m.paths.rt.frameN, 1);
  assert.equal(m.paths.rt.total95, null);
  assert.equal(m.players[0].via, 'both');
  update([row([event(3)])]);
  assert.equal(tv.metrics().localPeers, 0);
  tick(17); draw();
  assert.equal(tv.metrics().paths.http.totalN, 1);
  tick(15001);
  assert.equal(tv.metrics().paths.rtc.n, 0);
});

test('skips have reasons rather than being counted as rendered actions', t => {
  const { update, tv, links, draw, tick } = setup(t);
  update(); links[0].connect(); draw();
  links[0].send([event(1), event(3), event(5)]);
  tick(34); draw();
  assert.equal(tv.metrics().paths.rt.frameN, 2);
  assert.equal(tv.metrics().skips.cooldown, 1);
  tv.engine.bubbles.p1.popped = true;
  links[0].send([event(6)]);
  update([row([{ ...event(7), at: Date.now() - 1001 }])]);
  assert.equal(tv.metrics().skips.popped, 1);
  assert.equal(tv.metrics().skips.stale, 1);
  assert.equal(tv.metrics().players[0].skipped, 3);
});
