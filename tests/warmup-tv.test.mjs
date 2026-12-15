import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { setImmediate as settled } from 'node:timers/promises';

const scripts = ['platform/js/rt.js', 'shared/components/bubble-battle/engine.js',
  'shared/components/waiting/warmup-tv.js'].map(path => readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const event = (q, s = 'phone1') => ({ s, q, k: q % 2 ? 'push' : 'dodge', at: Date.now(), ts: Date.now() - 12, w: 2 });
const row = (events = [], id = 'p1') => ({ id, characterId: 'character_01', events, push: 0, dodge: 0 });

function setup(t, battle, server) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 10000 });
  const links = [], polls = [], reports = [], handlers = {};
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
    WWYF: { request(method, path, body, headers) {
      if (path === '/rt-status') { reports.push({ body, headers }); return Promise.resolve(); }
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
      preview(data, player = 'p1', at) { opt.onMessage(player, data, at); },
      send(events, game = 'g1', player = 'p1', at) { opt.onMessage(player, { v: 2, g: game, events }, at); },
    };
    links.push(link);
    return link;
  };
  let direct;
  ctx.GameGroup = { adminToken: () => 'host' };
  if (typeof battle === 'function') battle(ctx);
  else if (battle) ctx.GNBattleHost = () => battle;
  ctx.GNServerLink = server;
  ctx.GNLocalRTC = o => {
    direct = { ready: false, count: 0,
      close() { this.ready = false; this.count = 0; },
      sync(g, room) { this.ready = !!room; this.count = room ? 1 : 0; },
      send(events) { assert.ok(this.ready); o.onMessage('p1', { v: 2, g: 'g1', events }); },
      preview(data) { assert.ok(this.ready); o.onMessage('p1', data); },
    };
    return direct;
  };
  const tv = ctx.GNWarmupTV({ bubLayer: element(), shLayer: element(), fxLayer: element(), img: () => '' });
  const update = (players = [row()], extra) => tv.update({
    t: Date.now(), phase: 'lobby', gameId: 'g1', rt: true, players, ...extra,
  }, Date.now());
  function hidden(value) { document.hidden = value; handlers.visibilitychange(); }
  const queue = (id = 'p1') => Array.from(tv.engine.bubbles[id].actions, a => a.kind);
  return { ctx, tv, update, links, polls, reports, queue, hidden, direct, draw: () => frame(), tick: ms => t.mock.timers.tick(ms) };
}

test('a signed server TV draws remote frames and live rows without running physics, claiming or polling', t => {
  const claims = [], frames = [], scores = [], syncs = [], noop = () => {};
  let stream, connected = false;
  const { tv, update, links, direct, polls, reports, queue, tick, draw, hidden } = setup(t, ctx => {
    ctx.crypto = crypto;
    ctx.GNBattleStage = () => ({ settings: noop, scene: noop, top: rows => scores.push(rows[0]?.score), audible: noop, stop: noop });
    ctx.WWYF.onRoster = noop;
    const request = ctx.WWYF.request;
    ctx.WWYF.request = (method, path, ...rest) => {
      if (path !== '/admin/battle-sync') return request(method, path, ...rest);
      claims.push(path);
      return Promise.reject(new Error('no claim'));
    };
    runInContext(readFileSync(new URL('../shared/components/bubble-battle/host.js', import.meta.url), 'utf8'), ctx);
  }, callbacks => {
    stream = callbacks;
    assert.equal(callbacks.tv, true);
    return {
      sync(id, state) { syncs.push([id, state.serial]); connected = true; },
      close() { connected = false; }, isReady: () => connected,
    };
  });
  const battle = { gameId: 'g1', epoch: 1, version: 4, serial: 3, at: 10000, mode: 'play', leader: '',
    settings: { mode: 'classic', server: true }, rows: [] };
  const state = { local: 'room', battle };
  update([], state);
  assert.deepEqual(syncs, []);
  update([row([event(1)])], state);
  tv.engine.remoteFrame = data => frames.push(data.mode);
  assert.equal(tv.engine.running, false);
  assert.equal(tv.transport, 'server');
  assert.ok(tv.engine.bubbles.p1);
  assert.deepEqual(syncs, [['g1', 3]]);
  const live = { ...battle, control: true, leader: 'node', at: 10100, rows: [{ id: 'p1', score: 6 }] };
  stream.onBattle(live);
  stream.onBattle({ ...live, serial: 2, rows: [] });
  update([row([event(2)])], state);
  assert.equal(scores.at(-1), 6);
  stream.onFrame({ mode: 'classic' });
  stream.onFrame({ mode: 'crown' });
  hidden(true);
  assert.equal(connected, false);
  stream.onFrame({ mode: 'classic' });
  hidden(false);
  assert.equal(connected, true);
  draw(); tick(15000);
  assert.deepEqual(queue(), []);
  assert.deepEqual(links, []);
  assert.deepEqual([...claims, ...reports, ...polls], []);
  assert.equal(direct.ready, false);
  stream.onBattle({ ...live, mode: 'paused', version: 5 });
  update([row()], state);
  assert.equal(tv.engine.paused, true, 'late lobby data cannot undo a live pause');
  stream.onFrame({ mode: 'classic' });
  update([row()], { battle: { ...battle, settings: { mode: 'classic' }, version: 6, serial: 4 } });
  stream.onFrame({ mode: 'classic' });
  assert.deepEqual(frames, ['classic']);
  assert.equal(tv.engine.running, true);
  assert.equal(connected, false);
  assert.equal(claims.length, 1);
  assert.equal(links.length, 1);
  tv.stop();
});

function hybridTV(t, signed = true) {
  const frames = [], inputs = [], stops = [];
  let stream, ready = false;
  const api = setup(t, ctx => {
    if (!signed) ctx.GameGroup.adminToken = () => '';
    ctx.GNHybridTV = opt => {
      assert.equal(opt.mode, 'classic');
      assert.equal(opt.engine.running, false);
      assert.ok(opt.settings.hybrid);
      const seen = new Set();
      return {
        frame(f) { frames.push(f); },
        input(id, e, via, sample) {
          if (seen.has(e.hint)) return false;
          seen.add(e.hint); inputs.push([id, e.k, via, e.hint]);
          if (sample) setTimeout(() => opt.onFrame(sample), 8);
          return true;
        },
        stop() { stops.push(true); },
      };
    };
  }, options => {
    stream = options;
    return { isReady: () => ready, close() { ready = false; }, sync() { ready = true; } };
  });
  const battle = { gameId: 'g1', epoch: 1, version: 4, serial: 3, at: 10000, mode: 'play',
    leader: 'server', settings: { mode: 'classic', server: true, hybrid: true }, rows: [] };
  const start = (b = battle, rt = true) => api.update([row([event(1)])], { local: 'room', battle: b, rt });
  const packet = (q, fields = {}) => ({
    v: 2, preview: true, g: 'g1', epoch: 1, serial: 3, version: 4, leader: 'server',
    events: [{ ...event(q), hint:'phone1' + q.toString(36) }], ...fields,
  });
  return { ...api, frames, inputs, stops, stream, battle, start, packet };
}

test('hybrid races RTC and Ably only for rendering, measures the first draw and keeps the server authoritative', async t => {
  const { tv, start, packet, stream, frames, inputs, queue, direct, links, reports, polls, tick } = hybridTV(t);
  start(); links[0].connect();
  assert.equal(direct.ready, true);
  assert.equal(tv.engine.running, false);
  await settled();
  assert.equal(reports[0].headers['X-Admin-Token'], 'host');
  const { gameId,epoch,serial,local,device } = reports[0].body;
  assert.deepEqual([gameId,epoch,serial,local,device], ['g1',1,3,'room',undefined]);
  const frame = { mode:'classic', actors:[] };
  direct.preview(packet(1)); // no reference frame yet
  assert.deepEqual(inputs, []);
  stream.onFrame(frame);
  direct.preview(packet(1));
  links[0].preview(packet(1)); links[0].preview(packet(2)); direct.preview(packet(2));
  links[0].preview(packet(1));
  stream.onPreview('p1', {k:'dodge', hint:'phone12'});
  stream.onPreview('p1', {k:'push', hint:'phone13'});
  links[0].preview(packet(3));
  tick(8);
  assert.deepEqual(inputs, [['p1','push','rtc','phone11'], ['p1','dodge','rt','phone12'], ['p1','push','server','phone13']]);
  assert.deepEqual(queue(), []);
  assert.deepEqual(frames, [frame]);
  const m = tv.metrics();
  assert.equal(m.localPeers, 1);
  assert.equal(m.paths.rtc.frame50, 8);
  assert.equal(m.paths.rt.total50, 20);
  assert.equal(m.players[0].n, 2);
  tick(5100); assert.deepEqual(polls, []);
  tv.stop();
});

test('hybrid rejects malformed, replayed, stale and cross-field previews, and releases prediction on pause or disconnect', t => {
  const { tv, start, packet, battle, links, direct, frames, inputs, stream, stops, hidden } = hybridTV(t);
  start(); links[0].connect();
  const frame = { mode:'classic' };
  stream.onFrame(frame);
  const send = data => links[0].preview(data);
  for (const fields of [{ g:'g2' }, {preview:false}, {epoch:2}, {version:5}, {serial:2}, {leader:'old'}, {v:1},
    {events:[event(1),event(2)]}, {events:[{ ...event(1),hint:'wrong' }]},
    {events:[{ ...event(1),hint:'phone11',ts:Date.now()-500 }]},
    {events:[{ ...event(1),hint:'phone11',k:'a' }]}]) send(packet(1,fields));
  links[0].preview(packet(1),'unjoined');
  links[0].preview(packet(1),'p1',Date.now()-500);
  stream.onPreview('unjoined',{k:'push',hint:'unknown'});
  assert.deepEqual(inputs, []);
  send(packet(1)); assert.equal(inputs.length,1);
  stream.onBattle({...battle,control:true,mode:'paused',version:5});
  stream.onFrame(frame);
  send(packet(2)); assert.equal(inputs.length,1);
  assert.equal(stops.length,1); assert.equal(frames.length,1);
  stream.onBattle({...battle,control:true,version:6});
  stream.onFrame(frame);
  send(packet(2)); assert.equal(inputs.length,1);
  send(packet(2,{version:6})); assert.equal(inputs.length,2);
  stream.onState('down');
  send(packet(3,{version:6}));
  assert.equal(stops.length,2); assert.equal(inputs.length,2);
  start({...battle,serial:4,version:7});
  assert.equal(links[0].closed,true);assert.equal(direct.ready,false);
  links[1].connect(); stream.onFrame(frame);
  links[1].preview(packet(3,{serial:4,version:7})); assert.equal(inputs.length,3);
  hidden(true); assert.equal(direct.ready,false); assert.equal(stops.length,3);
  hidden(false); assert.equal(direct.ready,true);
  start({...battle,serial:4,version:7},false);
  assert.equal(links[1].closed,true);
  stream.onFrame(frame); stream.onPreview('p1',{k:'push',hint:'phone14'});
  assert.equal(inputs.at(-1)[2],'server');
  start({...battle,settings:{mode:'classic',server:true},serial:5,version:8});
  assert.equal(stops.length,4);assert.equal(links.length,2);
  tv.stop();
});

test('public hybrid displays receive Ably previews but cannot signal RTC or advertise diagnostics', t => {
  const { start, tv, packet, direct, stream, reports, polls, links, inputs, tick } = hybridTV(t,false);
  start(); links[0].connect(); stream.onFrame({mode:'classic'});
  links[0].preview(packet(1));tick(6000);
  assert.equal(direct.ready,false);
  assert.equal(inputs.length,1);
  assert.deepEqual([...reports,...polls],[]);
  tv.stop();
});

test('signed mirrors keep cloud input, only the visible lease holder accepts direct input and reports readiness', async t => {
  const battle = { primaryDevice: '', accepts: () => true, update() {}, stop() {}, sound() {}, event() {} };
  const { update, links, reports, direct, draw, queue, hidden, tick } = setup(t, battle);
  const state = { local: 'room', battle: { leader: 'active', settings: { mode: 'classic' }, serial: 0 } };
  update([row()], state);
  links[0].connect();
  links[0].send([event(1)]);
  assert.deepEqual(queue(), ['push']);
  assert.equal(direct.ready, false);
  assert.equal(reports.length, 0);
  battle.primaryDevice = 'new-primary-device';
  draw();
  assert.equal(direct.ready, true);
  assert.equal(reports[0].body.device, battle.primaryDevice);
  assert.equal(reports[0].headers['X-Admin-Token'], 'host');
  assert.equal(reports[0].body.local, 'room');
  await settled();
  hidden(true);
  assert.equal(direct.ready, false);
  hidden(false);
  assert.equal(direct.ready, true);
  battle.primaryDevice = '';
  draw();
  assert.equal(direct.ready, false);
  tick(5100);
  assert.equal(reports.length, 1);
});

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

// Exercise the real input merger, fixed-step adapter and platform physics.
function adventureTV(t) {
  const { ctx, tv, links, update, draw, tick, hidden } = setup(t);
  const noop = () => {};
  const canvas = { scale: noop, clearRect: noop, translate: noop, save: noop, restore: noop };
  const element = () => ({ append: noop, remove: noop, dataset: {}, classList: { add: noop, remove: noop }, getContext: () => canvas });
  Object.assign(ctx.document, { currentScript: { src: 'https://example.org/party-tv.js' }, createElement: element });
  Object.assign(ctx, { URL, Image: class {}, matchMedia: () => ({ matches: false }), cancelAnimationFrame: noop,
    GNAdventureArt: noop, GNPartyCatalog: { adventure: { title: 'Adventure' } } });
  for (const name of ['adventure', 'party-tv']) {
    runInContext(readFileSync(new URL('../shared/components/bubble-battle/' + name + '.js', import.meta.url), 'utf8'), ctx);
  }
  const adapter = ctx.GNPartyTV;
  ctx.GNPartyTV = (opts, ...args) => {
    opts.bubLayer.parentElement = element();
    return adapter(opts, ...args);
  };
  const battle = { gameId: 'g1', epoch: 1, serial: 1, settings: { mode: 'adventure', world: 'forest' } };
  const poll = events => update([row(events)], { battle });
  const move = (q, x, ago = 0) => ({ ...event(q), k: 'move', m: 'adventure', v: 1, x, y: 0, ts: Date.now() - ago });
  function step(n = 1) { for (let i = 0; i < n; i++) { tick(17); draw(); } }
  poll([]); links[0].connect(); draw(); step();
  return { tv, p: tv.engine.bubbles.p1, poll, send: events => links[0].send(events), move, step, hidden };
}

test('a complete stick tap in one poll moves the adventurer once and keeps the release acknowledged', t => {
  const { tv, p, move, step, poll, send } = adventureTV(t);
  const start = p.x, input = [move(1, 100, 83), move(2, 0)];
  poll(input); step();
  assert.ok(p.x > start);
  assert.equal(p.dx, 0);
  assert.equal(tv.engine.scene(true).ack[0][1], 2);
  step(4);
  const speed = p.vx;
  send(input); step();
  assert.ok(p.vx < speed, 'a duplicate RT delivery must not restart the tap');
  step(18);
  assert.ok(p.x > start + 10 && p.x < start + 20);
  assert.equal(p.vx, 0);
});

test('live movement brakes on release and even a delayed repair consumes at most six steps', t => {
  const { p, move, step, send } = adventureTV(t);
  send([move(1, 100)]); step();
  const speed = p.vx;
  send([move(2, 0)]); step();
  assert.ok(p.vx < speed);
  step(15);
  send([move(3, 100, 700), move(4, 0)]);
  step(6);
  const peak = p.vx;
  assert.ok(peak > speed);
  step();
  assert.ok(p.vx < peak);
});

test('new steering, a different phone session, pause and visibility loss cancel unsimulated taps', t => {
  const { tv, p, move, step, send, hidden } = adventureTV(t);
  const start = p.x;
  send([move(1, 100, 83), { ...move(2, 0), s: 'new' }]); step();
  send([move(3, 100, 83), move(4, 0)]);
  tv.engine.pause(true); tv.engine.pause(false); step(2);
  send([move(5, 100, 83), move(6, 0)]);
  hidden(true); hidden(false); step(2);
  assert.equal(p.x, start);
  send([move(7, 100, 83), move(8, 0), move(9, -100)]); step();
  assert.ok(p.x < start);
});

test('a TV lease keeps scene order across an adventure restart and stops both streams on expiry', async t => {
  const { ctx } = setup(t);
  const battle = { gameId: 'g1', epoch: 1, serial: 1, version: 1, mode: 'play', at: 10000,
    settings: { mode: 'adventure', world: 'forest' }, rows: [], ready: true, leader: 'tv' };
  const players = [row()], requests = [], ticks = [], cloud = [], direct = [];
  let time = 10000;
  const noop = () => {};
  ctx.crypto = crypto;
  ctx.performance.now = () => time;
  ctx.GNBattleStage = () => ({ settings: noop, scene: noop, top: noop, audible: noop, stop: noop });
  ctx.WWYF.onRoster = noop;
  ctx.WWYF.request = async (method, path, data) => {
    assert.deepEqual([method, path], ['POST', '/admin/battle-sync']);
    requests.push(data.device);
    return { primary: true, battle };
  };
  for (const name of ['adventure', 'host']) {
    runInContext(readFileSync(new URL('../shared/components/bubble-battle/' + name + '.js', import.meta.url), 'utf8'), ctx);
  }
  function engine() {
    const p = { id: 'p1', dx: 0, dy: 0, facing: 1, score: 0 };
    const mode = ctx.GNPartyModes.adventure({ time: 0, settings: battle.settings, players: [p], seed: 9, score: noop });
    mode.join(p);
    return { bubbles: { p1: p }, now: () => 0, configure: mode.configure, resetScores: noop,
      scene(full) { const packet = mode.snapshot(full); ticks.push(packet.q); return packet; } };
  }
  const link = { ready: true, feedback(packet) { if (packet.adventure) cloud.push(packet.q); } };
  const local = { broadcast(packet) { direct.push(packet.q); return 0; } };
  const host = ctx.GNBattleHost({}, engine(), link, { time: () => time });
  host.update({ battle, players });
  assert.equal(host.primaryDevice, '');
  await settled();
  assert.ok(requests[0]);
  assert.equal(host.primaryDevice, requests[0]);
  host.stream(local); time += 80; host.stream(local);
  host.stop();
  assert.equal(host.primaryDevice, '');
  host.bindEngine(engine());
  host.update({ battle, players });
  await settled();
  assert.equal(host.primaryDevice, requests[0]);
  host.stream(local);
  time += 5701; // Simulate a suspended tab before its renewal timer runs.
  assert.equal(host.primaryDevice, '');
  host.stream(local);
  assert.deepEqual(ticks, [1, 2, 1]);
  assert.deepEqual(cloud, [1, 2, 3]);
  assert.deepEqual(direct, cloud);
  host.stop();
});
