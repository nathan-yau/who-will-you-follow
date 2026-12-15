import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const rtSource = read('platform/js/rt.js');
const padSource = read('shared/components/bubble-battle/pad.js');

function button() {
  const handlers = {}, classes = new Set();
  return {
    addEventListener(type, fn) { handlers[type] = fn; },
    fire(type, props) { handlers[type]({ preventDefault() {}, ...props }); },
    classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
  };
}

// Use the production link, server-clock estimate and pad. Only the Ably
// connection and HTTP boundary are fakes, with independently controlled ACKs.
function phone(needsTurn, controls = {}) {
  let time = 0, id = 0;
  const timers = new Map(), links = [], hellos = [], sends = [], posts = [], events = {};
  const dash = button(), dodge = button(), find = button(), renders = [];
  const actionA = button(), actionB = button(), stick = button(), directions = [];
  const document = { hidden: false, addEventListener(type, fn) { events[type] = fn; } };
  stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 });
  stick.setPointerCapture = id => { stick.captured = id; };
  function pending(list, data) {
    const ack = Promise.withResolvers();
    list.push({ time, data: structuredClone(data), ...ack });
    return ack.promise;
  }
  function advance(ms) {
    const end = time + ms;
    while (timers.size) {
      const [key, job] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (job.at > end) break;
      timers.delete(key); time = job.at; job.fn();
    }
    time = end;
  }
  const ctx = createContext({
    document, navigator: {}, performance: { now: () => time },
    GNLocalRTC: controls.local, GNServerLink: controls.server,
    addEventListener(type, fn) { events[type] = fn; },
    setTimeout(fn, ms) { timers.set(++id, { at: time + ms, fn }); return id; },
    clearTimeout(key) { timers.delete(key); },
    WWYF: {
      playerHeaders: () => ({ player: 'test' }),
      request(method, path, body, headers) {
        assert.deepEqual([method, path, headers.player], ['POST', '/mini/act', 'test']);
        return pending(posts, body);
      },
    },
  });
  ctx.window = ctx;
  runInContext(rtSource, ctx);
  ctx.WWYF_RT.connect = options => {
    assert.equal(options.tv, false);
    const link = {
      ready: false, closed: false,
      isReady() { return this.ready && !this.closed; },
      close() { this.closed = true; },
      state(name, reason) { this.ready = name === 'ready'; options.onState(name, reason); },
      battle(data) { options.onBattle(data); },
      publish(data) { return pending(data.hello ? hellos : sends, data); },
    };
    links.push(link);
    return link;
  };
  runInContext(padSource, ctx);
  const pad = ctx.GNPad({ dash, dodge, find, actionA, actionB, stick, needsTurn,
    ...controls,
    direction(x, y) { directions.push([x, y]); }, render(view) { renders.push(structuredClone(view)); } });
  function update(overrides) {
    pad.update({ gameId: 'game1', phase: 'lobby', screen: 'lobby', t: 10000 + time, rt: { active: true }, ...overrides }, time);
  }
  return { pad, update, dash, dodge, find, renders, document, events, advance, links, hellos, sends, posts,
    actionA, actionB, stick, directions, ctx };
}

function battle(changes = {}, row = {}) {
  return { gameId: 'game1', version: 1, epoch: 2, at: 10000, mode: 'play', leader: 'tv',
    rows: [{ id: 'other', score: 999 }, { id: 'me', score: 5, ...row }], ...changes };
}

function party(mode, serial = 1, options = {}) {
  return { player: { id: 'me' }, rt: { active: true, battle: battle({
    settings: { mode }, serial, version: serial, ...options
  }) } };
}

function commands(result) {
  return result.map(entry => {
    const { k, x, y, m, v } = entry.data.events.at(-1);
    return [entry.time, k, x, y, m, v];
  });
}

test('server warm-ups exclusively publish v2 inputs while connected, preserving prediction and live scores', async () => {
  const sent = [], predicted = [], scenes = [], syncs = [];
  let server, ready = false;
  const { update, pad, links, posts, advance, renders, actionA } = phone(null, {
    server(callbacks) {
      assert.equal(callbacks.tv, false);
      server = callbacks;
      return {
        isReady: () => ready, close() { ready = false; },
        sync(id, state) { syncs.push([id, state.serial]); },
        publish(data) { sent.push({ data: structuredClone(data) }); return Promise.reject(new Error('offline')); },
      };
    },
    predict: (...args) => predicted.push(args), onScene: data => scenes.push(data),
  });
  const remote = (mode, serial) => party(mode, serial, { settings: { mode, server: true }, leader: '' });
  const connection = state => { ready = state === 'ready'; server.onState(state); };
  const adventure = remote('adventure', 3);
  update(adventure);
  assert.equal(pad.act('a'), false);
  assert.equal(actionA.disabled, true);
  assert.deepEqual(syncs, [['game1', 3]]);
  connection('ready');
  assert.equal(pad.transport, 'server');
  const live = { ...adventure.rt.battle, at: 10080, leader: 'node', control: true, rows: [{ id: 'me', score: 11 }] };
  server.onBattle(live);
  update(adventure);
  assert.equal(renders.at(-1).row.score, 11);
  assert.equal(renders.at(-1).battle.leader, 'node');
  const scene = { adventure: 1, leader: 'node', q: 1 };
  server.onBattle(scene);
  assert.deepEqual(scenes, [scene]);
  assert.ok(pad.act('a'));
  assert.ok(pad.act('upA'));
  assert.deepEqual(predicted.map(a => a[0]), ['a', 'upA']);
  assert.deepEqual(commands(sent).map(c => c.slice(1)), [['a', 0, 0, 'adventure', 3], ['upA', 0, 0, 'adventure', 3]]);
  server.onBattle({ ...live, mode: 'paused', version: 4 });
  update(adventure);
  assert.equal(pad.act('b'), false, 'poll cannot undo a live pause');
  server.onBattle({ ...live, version: 5 });
  assert.equal(actionA.disabled, false);
  connection('down');
  assert.equal(pad.act('b'), false);
  assert.equal(actionA.disabled, true);
  assert.equal(renders.at(-1).serverState, 'down');
  connection('ready');
  assert.ok(pad.act('b'));
  assert.equal(sent.at(-1).data.events.length, 1, 'no stale tail after reconnect');
  let serial = 5;
  for (const mode of ['classic', 'crown', 'soccer', 'paint', 'tiles', 'giant', 'infection']) {
    update(remote(mode, ++serial));
    assert.ok(pad.act(mode === 'classic' ? 'push' : 'a'), mode);
    assert.equal(sent.at(-1).data.v, 2);
    assert.equal(sent.at(-1).data.g, 'game1');
    assert.equal(sent.at(-1).data.events.length, 1);
  }
  await settle();
  advance(5000);
  assert.deepEqual(posts, []);
  assert.deepEqual(links, []);
  update(party('adventure', ++serial));
  links[0].state('ready');
  server.onBattle(scene);
  assert.deepEqual(scenes, [scene]);
  assert.equal(pad.transport, 'rt');
  assert.equal(ready, false);
});

test('hybrid sends one input tail to WS and races only the newest preview on Ably and RTC', async () => {
  const ws = [], rtc = [], scenes = [], held = [];
  let stream, local, ready = false, fail = false;
  const { pad, update, advance, sends, links, posts, renders, hellos } = phone(null, {
    server(callbacks) {
      stream = callbacks;
      return {
        isReady: () => ready, close() { ready = false; }, sync() {},
        async publish(data) {
          if (fail) throw Error('offline');
          ws.push(structuredClone(data));
        }
      };
    },
    local(callbacks) {
      local = { ready: false, close() { this.ready = false; },
        sync(game, room) { this.ready = !!room; }, send(data) { rtc.push(structuredClone(data)); },
        onScene: callbacks.onScene };
      return local;
    },
    predict: (...args) => held.push(args), onScene: data => scenes.push(data),
  });
  const hybrid = (serial, enabled = true) => ({ player: { id: 'me' }, rt: {
    active: enabled, local: 'room', battle: battle({ serial, version: serial, leader: 'node',
      settings: { mode: 'adventure', server: true, hybrid: true } }) } });
  update(hybrid(1)); links[0].state('ready');
  assert.equal(pad.act('a'), false, 'the fast path must not enable a disconnected controller');
  ready = true; stream.onState('ready');
  assert.ok(pad.act('a')); advance(45); assert.ok(pad.act('upA'));
  await settle();
  assert.equal(ws.length, 2);
  assert.deepEqual(ws.map(m => m.events.length), [1, 2]);
  assert.equal(ws[0].events[0].hint, ws[1].events[0].hint);
  assert.match(ws[0].events[0].hint, /^[a-z0-9]{1,22}$/i);
  assert.notEqual(ws[0].events[0].hint, ws[1].events[1].hint);
  assert.deepEqual(sends.map(s => s.data), rtc);
  assert.deepEqual(rtc.map(m => m.events.length), [1, 1]);
  for (const [i, m] of rtc.entries()) {
    const e = m.events[0], input = ws[i].events.at(-1);
    assert.deepEqual([m.preview,m.g,m.epoch,m.serial,m.version,m.leader], [true,'game1',2,1,1,'node']);
    assert.notEqual(e.s, input.s);
    assert.deepEqual({ ...e, s: input.s }, input);
  }
  assert.equal(hellos.length, 0);
  assert.deepEqual(held.map(x => x[0]), ['a','upA']);
  const frame = { adventure: 1 };
  links[0].battle(frame); local.onScene(frame);
  assert.deepEqual(scenes, []);
  stream.onBattle(frame); assert.deepEqual(scenes, [frame]);
  sends[0].reject(Error('unavailable')); links[0].state('down');
  await settle(); advance(600);
  assert.equal(local.ready, false);
  assert.equal(renders.at(-1).serverState, 'ready');
  assert.ok(pad.act('b')); await settle();
  assert.equal(ws.length, 3);
  assert.equal(rtc.length, 2);
  assert.deepEqual(posts, []);
  update(hybrid(2)); links[1].state('ready');
  fail = true; assert.ok(pad.act('a')); await settle(); advance(500);
  assert.equal(sends.length, 2, 'a failed WS enqueue must not animate on TV');
  fail = false; update(hybrid(2, false));
  assert.equal(local.ready, false);
  assert.equal(links[1].closed, true);
  assert.ok(pad.act('upA')); await settle();
  assert.equal(ws.length, 4); assert.equal(sends.length, 2);
  assert.deepEqual(posts, []);
  pad.stop();
});

test('hybrid preview connections and pending promises stop at field boundaries', async () => {
  const inflight = [], rooms = [];
  const { update, pad, sends, links, posts } = phone(null, {
    server: () => ({ isReady: () => true, close() {}, sync() {},
      publish() { const p = Promise.withResolvers(); inflight.push(p); return p.promise; } }),
    local: () => ({ sync(id, room) { if (room) rooms.push(room); }, close() {} }),
  });
  const field = (serial, hybrid = true) => party('classic', serial, {
    settings: { mode: 'classic', server: true, hybrid }, leader: 'server',
  });
  update(field(1)); links[0].state('ready');
  assert.ok(pad.act('push'));
  update(field(2)); assert.equal(links[0].closed, true);
  links[1].state('ready');
  inflight[0].resolve(); await settle();
  assert.equal(sends.length, 0);
  assert.ok(pad.act('push'));
  inflight[1].resolve(); await settle();
  assert.equal(sends[0].data.events.length, 1);
  assert.equal(sends[0].data.serial, 2);
  update(field(3, false));
  assert.equal(links[1].closed, true);
  assert.ok(pad.act('push'));
  inflight[2].resolve(); await settle();
  assert.equal(sends.length, 1); assert.deepEqual(posts, []);
  assert.deepEqual(rooms, []);
  pad.stop();
});

test('switching from Ably cancels HTTP repairs even on late publish failure', async () => {
  const { update, pad, links, posts, sends, advance } = phone(null, {
    server: () => ({ isReady: () => false, sync() {}, close() {} }),
  });
  update(party('crown'));
  links[0].state('ready');
  assert.ok(pad.act('a'));
  update(party('crown', 2, { settings: { mode: 'crown', server: true } }));
  assert.equal(links[0].closed, true);
  sends[0].reject();
  await settle();
  advance(1000);
  assert.deepEqual(posts, []);
});

test('adventure keeps jump and push owned by different fingers and releases once, with live aim', () => {
  const held = [], preview = [];
  const { update, links, stick, actionA, actionB, sends, events, advance, pad } = phone(null, {
    onHold: (...args) => held.push(args), onInput: (...args) => preview.push(args),
  });
  update(party('adventure', 5));
  links[0].state('ready');
  stick.fire('pointerdown', { pointerId: 1, button: 0, clientX: 180, clientY: 100 });
  actionA.fire('pointerdown', { pointerId: 2, button: 0 });
  actionB.fire('pointerdown', { pointerId: 3, button: 0 });
  actionB.fire('pointerup', { pointerId: 2 });
  assert.equal(pad.act('upB'), false);
  advance(45);
  stick.fire('pointermove', { pointerId: 1, clientX: 100, clientY: 20 });
  actionA.fire('pointercancel', { pointerId: 2 });
  actionA.fire('lostpointercapture', { pointerId: 2 });
  advance(200);
  actionB.fire('pointerdown', { pointerId: 4, button: 0 });
  events.pointerup({ pointerId: 4 });
  events.pointerup({ pointerId: 3 });
  events.blur();
  assert.deepEqual(held, [['a', true], ['b', true], ['a', false], ['b', false]]);
  assert.deepEqual(preview, [
    ['move', 100, 0], ['a', 100, 0], ['b', 100, 0], ['upA', 0, -100], ['upB', 0, -100], ['move', 0, 0],
  ]);
  assert.deepEqual(commands(sends).map(e => e.slice(1)), preview.map(e => [...e, 'adventure', 5]));
});

test('adventure sends starts and reversals immediately, including the original button duration',()=>{
  const tracked=[];
  const {update,links,pad,sends,advance}=phone(null,{
    predict(kind,x,y,stamp){tracked.push({kind,x,y,...stamp});}
  });
  update(party('adventure'));links[0].state('ready');
  pad.act('move',{x:80,y:0});advance(10);
  pad.act('move',{x:85,y:0});advance(10);
  pad.act('move',{x:-80,y:0});advance(10);
  pad.act('move',{x:0,y:0});advance(10);
  pad.act('move',{x:100,y:0});
  assert.deepEqual(commands(sends).map(([at,,x])=>[at,x]),[[0,80],[20,-80],[30,0],[40,100]]);
  pad.act('a');advance(201);pad.act('upA');
  const e=sends.at(-1).data.events.at(-1);
  assert.equal(e.h,201);
  assert.deepEqual([tracked.at(-1).s,tracked.at(-1).q,tracked.at(-1).h],[e.s,e.q,e.h]);
});

test('adventure carries, uses an item and chats without steering with the phrase number', () => {
  const item = button(), actionC = button(), chat = button();
  let say;
  const { pad, update, posts, advance, events, document } = phone(null, {
    item, actionC, chat, setChatHandler: fn => { say = fn; },
  });
  update(party('adventure'));
  function key(type, code) { events[type]({ type, code, preventDefault() {} }); }
  key('keydown', 'KeyD');
  for (const value of [null, 0, 1.5, 13, '4']) assert.equal(say(value), false);
  assert.equal(say(4), true);
  assert.equal(say(5), false);
  key('keydown', 'KeyL');
  item.hidden = true;
  assert.equal(pad.act('item'), false);
  item.hidden = false;
  key('keydown', 'KeyI');
  key('keydown', 'KeyJ');
  key('keyup', 'KeyJ');
  key('keydown', 'KeyK');
  document.hidden = true; events.visibilitychange();
  assert.deepEqual(commands(posts).map(e => e.slice(1, 4)), [
    ['move', 100, 0], ['chat', 4, 0], ['c', 100, 0], ['item', 100, 0],
    ['a', 100, 0], ['upA', 100, 0], ['b', 100, 0], ['upB', 100, 0], ['move', 0, 0],
  ]);
  assert.deepEqual(posts.at(-1).data.events.map(e => e.k), ['upB', 'move']);
  document.hidden = false; advance(850);
  assert.equal(say(12), false);
  advance(400);
  assert.equal(say(12), true);
  assert.equal(pad.act('b'), true);
  update(party('crown', 2));
  for (const k of ['c', 'chat', 'upA', 'upB', 'item']) assert.equal(pad.act(k, { x: 4 }), false);
  assert.ok(item.disabled && chat.disabled && actionC.disabled);
  pad.act('b');
  assert.deepEqual(posts.at(-1).data.events.map(e => e.k), ['b']);
});

test('adventure scene packets from Ably and local peers bypass score updates and stop on exit', () => {
  const scenes = [];
  let local;
  const { update, links, pad, renders } = phone(null, {
    local(options) { local = options; return { sync() {}, close() {} }; },
    onScene: packet => scenes.push(packet),
  });
  const scene = { adventure: 1, gameId: 'game1', serial: 1 };
  update(party('adventure'));
  links[0].state('ready');
  const before = renders.length;
  links[0].battle(scene); local.onScene(scene);
  assert.deepEqual(scenes, [scene, scene]);
  assert.equal(renders.length, before);
  update(party('soccer', 2));
  links[0].battle(scene); local.onScene(scene);
  pad.stop(); local.onScene(scene);
  assert.equal(scenes.length, 2);
});

test('party stick supports a second thumb, buttons carry unsent aim and release sends neutral immediately', () => {
  const { update, links, stick, actionA, actionB, advance, sends, pad, directions } = phone();
  update(party('soccer', 3));
  links[0].state('ready');
  stick.fire('pointerdown', { button: 0, pointerId: 9, clientX: 200, clientY: 100, isPrimary: false });
  assert.equal(stick.captured, 9);
  advance(25);
  stick.fire('pointermove', { pointerId: 9, clientX: 100, clientY: -50 });
  actionA.fire('pointerdown', { button: 0, pointerId: 10 });
  stick.fire('lostpointercapture', { pointerId: 10 });
  actionB.fire('click', { detail: 0 });
  assert.equal(pad.act('find'), true);
  assert.equal(pad.act('push'), false);
  assert.equal(pad.act('a'), false);
  advance(40);
  stick.fire('pointercancel', { pointerId: 9 });
  stick.fire('lostpointercapture', { pointerId: 9 });
  advance(500);
  assert.deepEqual(directions, [[100, 0], [0, -100], [0, 0]]);
  assert.deepEqual(commands(sends), [
    [0, 'move', 100, 0, 'soccer', 3], [25, 'a', 0, -100, 'soccer', 3],
    [25, 'b', 0, -100, 'soccer', 3], [25, 'find', 0, -100, 'soccer', 3],
    [65, 'move', 0, 0, 'soccer', 3],
  ]);
});

test('movement coalesces to 10 Hz on Ably and 5 Hz on HTTP with a held heartbeat and a single blur stop', () => {
  for (const realtime of [true, false]) {
    const { update, pad, advance, links, sends, posts, events } = phone();
    update(party('crown'));
    if (realtime) links[0].state('ready');
    for (let i = 0; i < 20; i++) {
      pad.act('move', { x: 1 + i, y: 0 });
      advance(20);
    }
    advance(600);
    events.blur();
    advance(900);
    const sent = commands(realtime ? sends : posts).map(([at, , x]) => [at, x]);
    assert.deepEqual(sent, [
      [0, 1], ...(realtime ? [[100, 5]] : []), [200, 10], ...(realtime ? [[300, 15]] : []),
      [400, 20], [700, 20], [1000, 20], [1000, 0],
    ]);
  }
});

test('a serial reset, mode switch, pause and return to classic cannot replay movement or old repair timers', () => {
  const { update, links, pad, posts, sends, advance, actionA, dash, directions } = phone();
  update(party('tiles'));
  links[0].state('ready');
  pad.act('move', { x: -100, y: 0 });
  advance(15);
  update(party('tiles', 2));
  assert.deepEqual(directions.at(-1), [0, 0]);
  pad.act('a');
  advance(30);
  update(party('paint', 3));
  links[0].battle(party('tiles', 2).rt.battle);
  assert.equal(pad.act('a'), true);
  assert.deepEqual(commands(sends).at(-1), [45, 'a', 0, 0, 'paint', 3]);
  assert.equal(sends.at(-1).data.events.length, 1);
  update(party('paint', 3, { version: 4, mode: 'paused' }));
  assert.equal(pad.act('move', { x: 100, y: 0 }), false);
  assert.equal(actionA.disabled, true);
  advance(900);
  assert.equal(posts.length, 0);
  update(party('classic', 4, { version: 5 }));
  assert.equal(pad.act('b'), false);
  assert.equal(actionA.disabled, true);
  assert.equal(dash.disabled, false);
  assert.equal(pad.act('push'), true);
  assert.deepEqual(sends.at(-1).data.events.map(e => [e.k, e.m]), [['push', undefined]]);
});

test('soccer gates portrait touch input, supports keyboard diagonals and stops on rotation and backgrounding', () => {
  const p = phone(mode => mode === 'soccer' && p.ctx.innerWidth <= p.ctx.innerHeight);
  const { pad, events, update, ctx, posts, stick, actionB, find, document } = p;
  function orient(w, h) { ctx.innerWidth = w; ctx.innerHeight = h; events.resize(); }
  function key(type, code) { events[type]({ type, code, preventDefault() {} }); }
  orient(320, 640);
  update(party('soccer'));
  assert.ok(actionB.disabled && find.disabled && stick.disabled);
  assert.equal(pad.act('move', { x: 40, y: 0 }), false);
  key('keydown', 'KeyJ');
  assert.equal(posts.length, 0);
  orient(640, 320);
  assert.ok(!actionB.disabled && !find.disabled && !stick.disabled);
  key('keydown', 'KeyD'); key('keydown', 'ArrowUp'); key('keydown', 'KeyK');
  assert.deepEqual(commands(posts).at(-1), [0, 'b', 71, -71, 'soccer', 1]);
  orient(320, 640);
  assert.deepEqual(commands(posts).at(-1), [0, 'move', 0, 0, 'soccer', 1]);
  update(party('infection', 2));
  key('keydown', 'ArrowUp');
  assert.deepEqual(commands(posts).at(-1), [0, 'move', 0, -100, 'infection', 2]);
  document.hidden = true; events.visibilitychange();
  assert.deepEqual(commands(posts).at(-1), [0, 'move', 0, 0, 'infection', 2]);
  assert.equal(posts.at(-1).data.events.length, 1);
});

test('two independent dash charges, dodge and a five-second avatar cooldown', () => {
  const { update, pad, advance, find, renders, posts } = phone();
  update({ rt: { active: false } });
  find.fire('pointerdown', { button: 0 });
  assert.ok(find.disabled);
  assert.equal(posts[0].data.events[0].k, 'find');
  pad.act('dash');
  advance(400);
  pad.act('dash');
  assert.deepEqual(renders.at(-1).charges, [false, false]);
  assert.equal(pad.act('dodge'), true);
  advance(600);
  assert.deepEqual(renders.at(-1).charges, [true, false]);
  advance(400);
  assert.deepEqual(renders.at(-1).charges, [true, true]);
  advance(3599);
  assert.equal(pad.act('find'), false);
  advance(1);
  assert.ok(!find.disabled);
  assert.equal(pad.act('find'), true);
});

test('a ceremony freezes dash, dodge and locate cooldowns until play resumes', () => {
  const { update, pad, advance, renders } = phone();
  const state = (mode, version) => update({ rt: { active: false, battle: battle({ mode, version }) } });
  state('play', 1);
  for (const kind of ['dash', 'dash', 'dodge', 'find']) assert.equal(pad.act(kind), true);
  advance(250);
  state('paused', 2);
  advance(2000);
  state('show', 3);
  advance(9000);
  state('play', 4);
  assert.deepEqual(renders.at(-1).charges, [false, false]);
  assert.equal(pad.act('dodge'), false);
  assert.equal(pad.act('find'), false);
  advance(650);
  assert.equal(pad.act('dodge'), true);
  advance(100);
  assert.deepEqual(renders.at(-1).charges, [true, true]);
  advance(4000);
  assert.equal(pad.act('find'), true);
});

test('a TV pop drops pending inputs, restores movement charges, and leaves locate independent', () => {
  const { update, pad, advance, links, dash, dodge, find, sends, posts, renders } = phone();
  update({ player: { id: 'me' }, rt: { active: true, battle: battle() } });
  links[0].state('ready');
  for (const kind of ['push', 'push', 'dodge', 'find']) pad.act(kind);
  advance(50);
  links[0].battle(battle({ at: 10050 }, { popUntil: 10850, safeUntil: 12050 }));
  assert.ok(dash.disabled && dodge.disabled && find.disabled);
  assert.equal(pad.act('push'), false);
  advance(799);
  assert.equal(posts.length, 0, 'no HTTP replay after a pop');
  assert.ok(dash.disabled);
  advance(1);
  assert.ok(!dash.disabled && !dodge.disabled && find.disabled);
  assert.deepEqual(renders.at(-1).charges, [true, true]);
  assert.equal(renders.at(-1).row.score, 5);
  assert.equal(pad.act('dodge'), true);
  assert.deepEqual(sends.at(-1).data.events.map(e => e.k), ['dodge']);
});

test('only the elected TV updates play, including after a change of leader or epoch', () => {
  const { update, links, renders, pad } = phone();
  const poll = b => update({ player: { id: 'me' }, rt: { active: true, battle: b } });
  poll(battle());
  links[0].state('ready');
  links[0].battle(battle({ at: 10200 }, { score: 7 }));
  for (const wrong of [{ gameId: 'wrong' }, { leader: 'other' }, { epoch: 1 }, { version: 0 }, { at: 10050 }]) {
    links[0].battle(battle({ at: 10300, ...wrong }));
  }
  poll(battle({ leader: 'other', at: 10100 }));
  poll(battle({ leader: 'other', version: 0, at: 10400 }));
  poll(battle({ leader: 'other', epoch: 1, at: 10500 }));
  assert.equal(renders.at(-1).row.score, 7);
  assert.equal(renders.at(-1).battle.leader, 'other');
  links[0].battle(battle({ at: 12000 }, { score: 55 }));
  assert.equal(renders.at(-1).row.score, 7);
  links[0].battle(battle({ leader: 'other', at: 10300 }, { score: 9 }));
  assert.equal(renders.at(-1).row.score, 9);
  poll(battle({ epoch: 3, version: 0, leader: 'new', at: 0 }));
  links[0].battle(battle({ at: 20000 }));
  assert.equal(renders.at(-1).row.score, 5);
  poll(battle({ epoch: 3, version: 1, mode: 'paused', leader: 'new' }));
  links[0].battle(battle({ epoch: 3, version: 1, leader: 'new', at: 11000 }));
  assert.equal(pad.act('dash'), false);
});

test('finding yourself never consumes a queued analogue change', () => {
  const { update, pad, sends, advance, links } = phone();
  update(party('adventure'));
  links[0].state('ready');
  pad.act('move', { x: 100, y: 0 });
  advance(20);
  pad.act('move', { x: 47, y: 0 });
  pad.act('find');
  advance(81);
  assert.deepEqual(commands(sends).map(e => e.slice(1, 3)), [['move', 100], ['find', 47], ['move', 47]]);
});

test('only confirmed cues from the elected TV can advance a ceremony between polls', () => {
  const { update, links, renders, dash } = phone();
  const poll = b => update({ player: { id: 'me' }, rt: { active: true, battle: b } });
  poll(battle());
  links[0].state('ready');
  const send = changes => links[0].battle(battle({ mode: 'show', control: true, version: 2, ...changes }));
  send({ leader: 'other' });
  send({ control: false });
  assert.equal(dash.disabled, false);
  send({ sealing: true });
  assert.equal(dash.disabled, true);
  send({ show: { step: 0 } });
  send({ show: { step: 1 } });
  send({ show: { step: 0 } });
  send({ mode: 'play' });
  poll(battle());
  assert.equal(renders.at(-1).battle.show.step, 1);
  send({ mode: 'play', version: 3 });
  assert.equal(dash.disabled, false);
});

test('HTTP-only sealing, show and paused modes disable all actions, and older steps never rewind the show', () => {
  const { update, renders, dash, dodge, find, pad } = phone();
  const poll = b => update({ player: { id: 'me' }, rt: { active: false, battle: battle(b) } });
  poll({ sealing: true });
  assert.ok(dash.disabled && dodge.disabled && find.disabled);
  const show = { mode: 'show', version: 2, show: { step: 0 } };
  poll(show);
  poll({ ...show, show: { step: 1 } });
  poll({ ...show, leader: 'other' });
  assert.equal(renders.at(-1).battle.show.step, 1);
  for (const kind of ['dash', 'dodge', 'find']) assert.equal(pad.act(kind), false);
  poll({ mode: 'paused', version: 3 });
  assert.ok(dash.disabled && dodge.disabled && find.disabled);
  poll({ version: 4 });
  assert.equal(pad.act('dash'), true);
});

test('the pad immediately publishes ordered actions at 0/100/150 ms without waiting for an ACK', async () => {
  const { update, links, dash, dodge, sends, posts, advance } = phone();
  update();
  links[0].state('ready');
  dash.fire('pointerdown', { button: 0 });
  dash.fire('click', { detail: 1 }); // follow-up click from the same pointer
  advance(100);
  dodge.fire('click', { detail: 0 }); // keyboard or assistive activation
  advance(50);
  dash.fire('pointerdown', { button: 0 });
  assert.deepEqual(sends.map(x => x.time), [0, 100, 150]);
  assert.deepEqual(sends.map(x => x.data.events.at(-1).q), [1, 2, 3]);
  const { v, g, events } = sends.at(-1).data;
  assert.deepEqual([v, g], [2, 'game1']);
  assert.ok(events[0].s && events.every(e => e.s === events[0].s));
  assert.deepEqual(events.map(e => [e.q, e.k, e.ts, e.w]), [
    [1, 'push', 10000, 150], [2, 'dodge', 10100, 50], [3, 'push', 10150, 0],
  ]);
  sends.forEach(x => x.resolve());
  await Promise.resolve();
  advance(500);
  assert.equal(posts.length, 0);
});

test('no realtime key uses immediate HTTP, with one action per activation and local cooldowns', () => {
  const { pad, update, dash, dodge, links, posts, advance } = phone();
  assert.equal(pad.act('push'), false);
  update({ rt: { active: false, reason: 'no_key' } });
  assert.equal(links.length, 0);
  assert.equal(pad.transport, 'http');
  dash.fire('pointerdown', { button: 2 });
  assert.equal(posts.length, 0);
  for (const kind of ['dash', 'push', 'dodge']) assert.equal(pad.act(kind), true);
  assert.ok(dodge.classList.contains('is-cooling'));
  advance(899);
  assert.equal(pad.act('dodge'), false);
  advance(1);
  assert.equal(dodge.classList.contains('is-cooling'), false);
  assert.equal(pad.act('dodge'), true);
  advance(99);
  assert.equal(pad.act('push'), false);
  advance(1);
  assert.equal(pad.act('push'), true);
  assert.deepEqual(posts.map(x => x.time), [0, 0, 0, 900, 1000]);
  assert.deepEqual(posts.at(-1).data.events.map(e => e.q), [4, 5], 'expired taps left the repair tail');
});

test('a rejected publish falls back once with the original session and sequence', async () => {
  const { pad, update, links, sends, posts, advance } = phone();
  update(); links[0].state('ready');
  pad.act('dodge');
  sends[0].reject(new Error('offline'));
  await Promise.resolve();
  assert.deepEqual(posts[0].data, { gameId: 'game1', events: sends[0].data.events });
  advance(500);
  assert.equal(posts.length, 1);
});

test('a cold 250 ms timeout repairs each event once despite late ACKs or rejections', async () => {
  const { pad, update, links, sends, posts, advance } = phone();
  update(); links[0].state('ready');
  pad.act('push');
  advance(249);
  assert.equal(posts.length, 0);
  advance(1);
  assert.deepEqual(posts[0].data.events, [{ ...sends[0].data.events[0], w: 250 }]);
  sends[0].resolve();
  pad.act('dodge');
  advance(250);
  sends[1].reject(new Error('late'));
  await Promise.resolve();
  advance(500);
  assert.deepEqual(posts.map(x => [x.time, x.data.events.at(-1).q]), [[250, 1], [500, 2]]);
});

for (const [ack, delay] of [[20, 120], [100, 180], [300, 400]]) {
  test('a ' + ack + ' ms hello ACK sets the first action recovery delay to ' + delay + ' ms', async () => {
    const { pad, update, links, hellos, posts, advance } = phone();
    update(); links[0].state('ready');
    advance(ack);
    hellos[0].resolve();
    await Promise.resolve();
    pad.act('push');
    advance(delay - 1);
    assert.equal(posts.length, 0);
    advance(1);
    assert.equal(posts[0].time, ack + delay);
    assert.equal(posts[0].data.events[0].w, delay);
  });
}

test('recent action ACKs adapt recovery, age out and never carry across a reconnect', async () => {
  const { pad, update, links, hellos, sends, posts, advance } = phone();
  update(); links[0].state('ready');
  pad.act('push');
  advance(80);
  sends[0].resolve();
  await Promise.resolve();
  pad.act('dodge');
  advance(150);
  assert.equal(posts[0].time, 230);
  advance(30000);
  pad.act('push');
  advance(250);
  assert.equal(posts[1].time, 30480);
  update();
  advance(20);
  hellos.at(-1).resolve();
  await Promise.resolve();
  links[0].state('retrying', 'drop');
  links[0].state('ready');
  pad.act('dodge');
  advance(250);
  assert.equal(posts[2].time, 30750);
});

test('a dropped link immediately repairs all pending actions in one HTTP packet', async () => {
  const { pad, update, links, sends, posts, advance } = phone();
  update(); links[0].state('ready');
  pad.act('push');
  advance(100);
  pad.act('dodge');
  links[0].state('down', 'drop');
  assert.equal(posts[0].time, 100);
  assert.deepEqual(posts[0].data.events, sends[1].data.events);
  sends[0].reject(new Error('disconnected'));
  sends[1].resolve();
  await Promise.resolve();
  advance(500);
  assert.equal(posts.length, 1);
});

test('a newer tail ACK or rejection settles older timers without duplicate HTTP repairs', async () => {
  for (const failed of [false, true]) {
    const { pad, update, links, sends, posts, advance } = phone();
    update(); links[0].state('ready');
    pad.act('push');
    advance(60);
    pad.act('dodge');
    if (failed) sends[1].reject(new Error('offline'));
    else sends[1].resolve();
    await Promise.resolve();
    if (failed) assert.deepEqual(posts[0].data.events, sends[1].data.events);
    sends[0].reject(new Error('late'));
    await Promise.resolve();
    advance(500);
    assert.equal(posts.length, failed ? 1 : 0);
  }
});

test('a dropped connection uses HTTP immediately and reconnects on a later lobby refresh', () => {
  const { pad, update, links, sends, posts, advance } = phone();
  update(); links[0].state('ready');
  links[0].state('down', 'drop');
  assert.equal(pad.transport, 'http');
  pad.act('push');
  assert.equal(posts.length, 1);
  advance(14999); update();
  assert.equal(links.length, 1);
  advance(1); update();
  links[1].state('ready');
  pad.act('push');
  assert.equal(pad.transport, 'rt');
  assert.deepEqual(sends[0].data.events.map(e => e.q), [2]);
  assert.equal(sends[0].data.events[0].s, posts[0].data.events[0].s);
});

test('switching game invalidates old publishes, HTTP responses, callbacks and cooldowns', async () => {
  const { pad, update, links, sends, posts, advance } = phone();
  update();
  pad.act('push'); // HTTP while connecting
  links[0].state('ready');
  pad.act('dodge');
  update({ gameId: 'game2' });
  assert.ok(links[0].closed);
  links[1].state('ready');
  links[0].state('down', 'quota');
  posts[0].reject({ status: 409, code: 'started' });
  sends[0].reject(new Error('old game'));
  await Promise.resolve();
  assert.equal(pad.transport, 'rt');
  assert.equal(pad.act('dodge'), true);
  assert.equal(sends[1].data.g, 'game2');
  assert.deepEqual(sends[1].data.events.map(e => e.q), [1]);
  assert.notEqual(sends[1].data.events[0].s, sends[0].data.events[0].s);
  sends[1].resolve();
  await Promise.resolve();
  advance(500);
  assert.equal(posts.length, 1);
});

test('a hidden phone suppresses inputs and fallback; leaving the lobby closes the link', () => {
  const { pad, update, links, sends, posts, advance, document, events, dash, dodge } = phone();
  update(); links[0].state('ready');
  pad.act('push');
  document.hidden = true;
  assert.equal(pad.act('dodge'), false);
  advance(450);
  assert.equal(posts.length, 0);
  assert.equal(sends.length, 1);
  document.hidden = false;
  for (const state of [{ screen: 'howto' }, { phase: 'started' }, { revealed: true }]) {
    update(state);
    assert.ok(links.at(-1).closed && dash.disabled && dodge.disabled);
    assert.equal(pad.act('push'), false);
    update();
  }
  events.pagehide();
  assert.ok(links.at(-1).closed && dash.disabled && dodge.disabled);
});

test('server work is removed from the clock estimate before estimating network travel', () => {
  const ctx = createContext({ performance: { now: () => 100 } });
  ctx.window = ctx;
  runInContext(rtSource, ctx);
  const clock = ctx.WWYF_RT.clock();
  // 10 ms each way, 80 ms in the server. Server clock = local time + 5000 ms.
  clock.sample(5090, 0, 80);
  assert.equal(clock.time(100), 5100);
  clock.sample(8010, 10, 10);
  assert.equal(clock.time(100), 5100, 'the lowest network RTT wins');
});

// Ably registers a listener before its asynchronous attachment completes.
// Exercise that boundary rather than replacing WWYF_RT.connect with a stub.
async function resultTransport(t, { initialFailure, tv = false, signed = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const channels = [], battles = [], states = [], requests = [], modes = [], listeners = new Set();
  const events = {}, doc = {
    hidden: false, addEventListener(k, fn) { events[k] = fn; }, removeEventListener(k) { delete events[k]; },
  };
  let client, failure = initialFailure, transient = false, changed = false;
  const ctx = createContext({
    document: doc, performance: { now: () => 100 }, setTimeout, clearTimeout,
    GameGroup: { adminToken: () => signed ? 'host-token' : '' },
    WWYF: {
      playerHeaders: () => ({ player: 'phone' }),
      async request(method, path, body, headers) {
        requests.push([method, path, structuredClone(headers)]);
        if (transient) { transient = false; throw { status: 503 }; }
        const channel = changed ? 'other' : 'input';
        return { channel, results: tv && !signed ? undefined : channel + ':battle',
          tokenRequest: { clientId: tv ? undefined : 'phone', nonce: requests.length } };
      },
    },
    Ably: { Realtime: class {
      constructor(options) {
        client = this;
        const handlers = {};
        this.connection = { state: 'connected', on(fn) { this.notify = fn; } };
        this.input = { async attach() {}, async subscribe() {}, async publish() {} };
        this.results = {
          state: 'initialized', on(k, fn) { handlers[k] = fn; },
          fail(reason) { this.state = 'failed'; handlers.failed({ reason }); },
          async attach() { this.state = 'attached'; },
          async subscribe(event, fn) {
            listeners.add(fn);
            if (failure) { const e = failure; failure = null; throw e; }
            await this.attach();
          },
          unsubscribe(event, fn) { listeners.delete(fn); },
          async publish(event, data) {
            if (failure) { const e = failure; failure = null; throw e; }
            battles.push(data);
          },
        };
        this.channels = { get: (name, opts) => {
          channels.push(name);
          modes.push([name, ...opts.modes]);
          return name === 'input' ? this.input : this.results;
        } };
        this.auth = { authorize: () => new Promise((resolve, reject) =>
          options.authCallback({}, (error, grant) => error ? reject(error) : resolve(grant))) };
        this.auth.authorize().then(() => this.connection.notify({ current: 'connected' }));
      }
      close() { this.connection.state = 'closed'; }
    } },
  });
  ctx.window = ctx;
  runInContext(rtSource, ctx);
  const connection = ctx.WWYF_RT.connect({ tv, onBattle: data => battles.push(data), onState: state => states.push(state) });
  await settle();
  return { client, connection, doc, events, requests, listeners, channels, modes, battles, states,
    transient() { transient = true; }, change() { changed = true; },
    async tick(ms) { t.mock.timers.tick(ms); await settle(); } };
}

test('failed result subscribe leaves input live and resumes with one listener on return', async t => {
  const r = await resultTransport(t, { initialFailure: { statusCode: 500 } });
  assert.ok(r.connection.isReady());
  assert.equal(r.listeners.size, 0);
  r.doc.hidden = true;
  await r.tick(500);
  assert.equal(r.listeners.size, 0);
  r.doc.hidden = false;
  await r.events.visibilitychange();
  assert.equal(r.listeners.size, 1);
  assert.deepEqual(r.modes.sort(), [['input', 'PUBLISH'], ['input:battle', 'SUBSCRIBE']]);
  r.client.connection.notify({ current: 'connected' });
  const stale = [...r.listeners][0];
  stale({ data: 'scene' });
  assert.deepEqual(r.battles, ['scene']);
  r.connection.close();
  stale({ data: 'old' });
  assert.equal(r.listeners.size, 0);
  assert.deepEqual(r.battles, ['scene']);
});

test('failed result capability renews through the phone endpoint, retries transient auth and rejects a changed game', async t => {
  const r = await resultTransport(t);
  r.transient();
  r.client.results.fail({ code: 40160 });
  await r.tick(500);
  assert.ok(r.connection.isReady());
  await r.tick(1000);
  assert.equal(r.client.results.state, 'attached');
  assert.equal(r.listeners.size, 1);
  assert.equal(r.requests.length, 3);
  for (const request of r.requests) assert.deepEqual(request, ['GET', '/rt-token?battle=1', { player: 'phone' }]);
  r.change();
  r.client.results.fail({ code: 40160 });
  await r.tick(500);
  assert.equal(r.connection.isReady(), false);
  assert.equal(r.states.at(-1), 'down');
  await r.tick(20000);
  assert.equal(r.requests.length, 4);
});

test('a signed TV refreshes its publish grant without replaying old frames', async t => {
  const signed = await resultTransport(t, { tv: true, initialFailure: { statusCode: 403 } });
  await assert.rejects(signed.connection.feedback('old'));
  await signed.connection.feedback('dropped');
  await signed.tick(500);
  await signed.connection.feedback('fresh');
  assert.deepEqual(signed.battles, ['fresh']);
  assert.deepEqual(signed.modes.sort(), [['input', 'SUBSCRIBE'], ['input:battle', 'PUBLISH']]);
  assert.equal(signed.requests.length, 2);
  for (const request of signed.requests) assert.deepEqual(request, ['GET', '/rt-token?as=tv&battle=1', { 'X-Admin-Token': 'host-token' }]);
  signed.connection.close();
});

test('a public TV stays input-only and cannot send result frames', async t => {
  const guest = await resultTransport(t, { tv: true, signed: false });
  await guest.connection.feedback('unauthorized');
  assert.deepEqual(guest.channels, ['input']);
  assert.deepEqual(guest.battles, []);
  guest.connection.close();
});

test('closing a lobby cancels any pending result retry', async t => {
  const r = await resultTransport(t, { initialFailure: { code: 40160 } });
  r.connection.close();
  await r.tick(20000);
  assert.equal(r.requests.length, 1);
  assert.equal(r.events.visibilitychange, undefined);
  assert.equal(r.listeners.size, 0);
});

test('a phone joining alongside the TV makes one early readiness check, cancelled when switching games', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const replies = [], connections = [];
  const ctx = createContext({
    Ably: { Realtime() {} }, document: { hidden: false }, performance: { now: () => 100 },
    setTimeout, clearTimeout, WWYF: { request(method, path) {
      assert.deepEqual([method, path], ['GET', '/rt-ready']);
      const reply = Promise.withResolvers();
      replies.push(reply);
      return reply.promise;
    } },
  });
  ctx.window = ctx;
  runInContext(rtSource, ctx);
  ctx.WWYF_RT.connect = opts => {
    connections.push(opts);
    return { isReady: () => true, close() {} };
  };
  const link = ctx.WWYF_RT.link({ tv: false });
  link.sync('one', false, true);
  t.mock.timers.tick(750);
  assert.equal(replies.length, 1);
  link.sync('one', false, true);
  t.mock.timers.tick(1000);
  assert.equal(replies.length, 1);
  link.sync('two', false, true);
  replies[0].resolve({ active: true, gameId: 'one' });
  await Promise.resolve();
  assert.equal(connections.length, 0);
  t.mock.timers.tick(750);
  replies[1].resolve({ active: true, gameId: 'two' });
  await Promise.resolve();
  assert.equal(connections.length, 1);
  link.close();
  link.sync('no-key', false, false);
  t.mock.timers.tick(1000);
  assert.equal(replies.length, 2);
});
