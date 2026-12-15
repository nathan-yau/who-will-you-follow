import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { createEngine } from '../netlify/lib/warmup-engine.mjs';

const modes = ['classic', 'crown', 'soccer', 'paint', 'tiles', 'giant', 'infection', 'adventure'];
const players = Array.from({ length: 20 }, (_, i) => ({
  id: 'p' + i, characterId: 'c' + i, nickname: '動物 ' + i
}));
const battle = mode => ({ gameId: 'g1', serial: 4, epoch: 3, version: 2, mode: 'play',
  rows: [{ ...players[0], score: 12, active: 1, worst: 4 }],
  settings: { mode, world: 'forest', difficulty: 'normal', prank: 'party', items: 3 } });
const action = (k, q, x = 100) => ({ k, q, s: 'phone', x, y: 0, ts: 10000 + q * 100, w: 0 });
const wire = value => JSON.parse(JSON.stringify(value));

// Browser receiver with real engine and canvas adapter. The context only
// supplies drawing primitives, no animation frames or physics callbacks.
function display(state, roster) {
  const noop = () => {};
  const pen = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: () => ({ width: 35 })
  }, { get: (target, name) => target[name] ?? noop });
  const node = () => ({
    dataset: {}, style: { setProperty: noop }, classList: { add: noop, remove: noop, toggle: noop },
    append: noop, appendChild: noop, setAttribute: noop, getAttribute: noop, remove: noop, getContext: () => pen
  });
  let scene;
  const ctx = createContext({
    URL, Image: class {}, matchMedia: () => ({ matches: false }), setTimeout: noop, performance,
    document: { createElement: node, currentScript: { src: 'https://example.org/party-tv.js' } },
    requestAnimationFrame: noop, cancelAnimationFrame: noop,
    GNAdventureArt(c, data) { scene = data; }
  });
  ctx.window = ctx;
  for (const file of ['catalog', 'adventure-world', 'adventure-reactions', 'adventure',
    'party-fields', 'party-survival', 'party-tv', 'engine', 'hybrid-tv']) {
    runInContext(readFileSync(new URL('../shared/components/bubble-battle/' + file + '.js', import.meta.url), 'utf8'), ctx);
  }
  const sounds = [];
  const options = { bubLayer: { ...node(), parentElement: node() }, shLayer: node(), fxLayer: node(), img: () => '',
    onSound(kind) { sounds.push(kind); } };
  const mode = state.settings.mode;
  const tv = mode === 'classic' ? ctx.BubbleEngine(options) : ctx.GNPartyTV(options, mode, state);
  tv.stopLoop();
  tv.configure(state.settings);
  tv.assignSlots(roster);
  for (const p of roster) tv.bubbles[p.id] = tv.makeBubble(p);
  return { tv, ctx, adventure: () => scene, sounds };
}

for (const mode of modes) {
  test(mode + ' runs 20 players headlessly and displays serialized state without advancing local physics', () => {
    const state = battle(mode);
    const engine = createEngine(state);
    const { tv, adventure } = display(state, players);
    engine.update(state, players);
    assert.equal(engine.rows()[0].score, 12);
    assert.equal(engine.rows()[0].worst, 4);
    engine.step(.1);
    const before = wire(engine.frame());
    for (let i = 1; i <= 45; i++) {
      for (const { id } of players) {
        const key = mode === 'classic' ? i % 2 ? 'push' : 'dodge' : i % 8 ? 'move' : 'a';
        engine.input(id, action(key, i, i % 20 < 10 ? 100 : -100));
      }
      engine.step(.1);
      if (i % 10 === 0) engine.update({ ...state, version: state.version + i }, players);
    }
    const frame = wire(engine.frame());
    assert.equal(frame.t, 4600);
    assert.equal(frame.mode, mode);
    assert.equal(frame.actors.length, 20);
    assert.ok(JSON.stringify(frame).length < 16000);
    assert.ok(frame.actors.some(([id, x, y], i) => x !== before.actors[i][1] || y !== before.actors[i][2]));
    const rows = engine.rows();
    assert.equal(rows.length, 20);
    assert.ok(rows.find(r => r.id === 'p0').score >= 12);
    assert.ok(rows.some(r => r.active > 1));
    assert.ok(rows.every(r => r.name && Number.isFinite(r.rank)));
    assert.ok(tv.remoteFrame(before));
    assert.ok(tv.remoteFrame(frame));
    assert.equal(tv.running, false);
    for (const [id, x, y] of frame.actors) {
      assert.equal(tv.bubbles[id].x, x);
      assert.equal(tv.bubbles[id].y, y);
    }
    if (mode === 'adventure') {
      const scene = wire(engine.scene(true));
      assert.equal(scene.actors[0].length, 13);
      assert.equal(scene.ack[0][1], 45);
      assert.equal(scene.world, adventure().map.world);
      assert.equal(scene.zone, adventure().map.zone);
      assert.equal(scene.t, Math.round(adventure().t * 1000));
      assert.equal(engine.scene(false).actors[0].length, 5);
    } else assert.equal(engine.scene(true), null);
    engine.update({ ...state, mode: 'paused' }, players);
    assert.equal(engine.input('p0', action('find', 46)), false);
    engine.step(3);
    assert.equal(engine.frame().t, frame.t);
    engine.update({ ...state, version: 49 }, players.slice(1));
    assert.equal(engine.input('p0', action('find', 47)), false);
    assert.equal(engine.input('p1', action('find', 47)), true);
    engine.step(.5);
    assert.equal(engine.frame().t, frame.t + 500);
    assert.equal(engine.rows().length, 19);
    engine.stop(); tv.stopLoop();
  });
}

test('classic practice opponent never enters rankings or survives a second player joining', () => {
  const state = battle('classic'), engine = createEngine(state);
  engine.update(state, players.slice(0, 1));
  engine.step(13);
  assert.equal(engine.rows().length, 1);
  const frame = wire(engine.frame());
  assert.ok(frame.actors.some(r => r[0] === '@practice'));
  const { tv } = display(state, players.slice(0, 1));
  assert.ok(tv.remoteFrame(frame));
  assert.ok(tv.practice);
  engine.update(state, players.slice(0, 2));
  assert.ok(engine.frame().actors.every(r => r[0] !== '@practice'));
  engine.update(state, []);
  assert.deepEqual(engine.frame().actors, []);
  engine.stop();
});

test('adventure preserves movement and pending jump across a same-serial refresh and isolates simultaneous rooms', () => {
  const state = battle('adventure');
  const a = createEngine(state), b = createEngine(state);
  const [p] = players;
  for (const room of [a, b]) { room.update(state, [p]); room.step(.05); }
  a.input(p.id, action('move', 1)); a.step(.1);
  a.input(p.id, action('a', 2));
  a.update({ ...state, version: state.version + 1 }, [p]);
  a.step(.15); b.step(.25);
  const active = wire(a.scene(true)), idle = wire(b.scene(true));
  assert.ok(active.actors[0][5] > idle.actors[0][5]);
  assert.ok(active.actors[0][6] < idle.actors[0][6]);
  assert.equal(active.ack[0][1], 2);
  assert.equal(idle.ack[0], null);
  assert.equal(active.t, idle.t);
  a.stop(); b.stop();
});

test('TV sound cues coalesce, expire and select the current region for a late join', () => {
  for (const mode of ['classic', 'adventure']) {
    const state = battle(mode), engine = createEngine(state), roster = players.slice(0, 3);
    const { tv, sounds } = display(state, roster);
    const key = mode === 'classic' ? 'push' : 'a', cue = mode === 'classic' ? 'push' : 'jump';
    engine.update(state, roster);
    engine.step(.3);
    roster.forEach(p => engine.input(p.id, action(key, 1)));
    engine.step(.05);
    tv.remoteFrame(wire(engine.frame()));
    tv.remoteFrame(wire(engine.frame()));
    assert.equal(sounds.filter(s => s === cue).length, 1);
    if (mode === 'adventure') assert.equal(sounds.filter(s => s === 'region-forest').length, 1);
    engine.step(1.1);
    engine.input(roster[0].id, action(key, 2));
    engine.step(.35);
    assert.ok(!engine.frame().sounds?.includes(cue));
    engine.stop(); tv.stopLoop();
  }
});

// Drive the real remote renderer at a controlled display rate between two
// slower network snapshots. This test has no real timers or network calls.
function hybridFixture(mode, count=20) {
  const state = battle(mode);
  state.settings.server = state.settings.hybrid = true;
  const roster = players.slice(0,count), authority = createEngine(state);
  authority.update(state,roster);
  authority.step(.1);
  const displayState = display(state,roster);
  const {tv,ctx} = displayState;
  let clock=1000, pending=null;
  const samples=[];
  ctx.performance={now:()=>clock};
  ctx.requestAnimationFrame=fn=>{assert.equal(pending,null);pending=fn;return 1;};
  ctx.cancelAnimationFrame=()=>{pending=null;};
  const preview=ctx.GNHybridTV({mode,engine:tv,onFrame:s=>{if(s)samples.push(s);}});
  function paint(ms=17, stamp) {
    const fn=pending; pending=null; clock+=ms;
    if (fn) fn(stamp);
    return !!fn;
  }
  const send=()=>wire(authority.frame());
  return {...displayState,authority,preview,paint,send,samples};
}

for(const mode of modes){
  test('hybrid '+mode+' paints preview frames while 20-player simulation stays server-only',()=>{
    const {preview,tv,paint,send,samples,sounds,authority}=hybridFixture(mode);
    const data=send(), before=JSON.stringify(data);
    data.sounds=['example'];
    const committed=authority.rows().map(p=>p.score);
    preview.frame(data);paint();
    const p=tv.bubbles.p0, start=p.y;
    const e={hint:'tap1',k:mode==='classic'?'push':'a',x:0,y:0};
    assert.ok(preview.input('p0',e,'rtc',{id:1}));
    assert.equal(preview.input('p0',e,'rt',{id:2}),false);
    assert.equal(preview.input('p0',e,'server'),false);
    assert.equal(preview.input('absent',e,'rtc'),false);
    assert.equal(preview.input('p0',{...e,hint:'tap2',x:Infinity},'rt'),false);
    paint();paint();
    assert.deepEqual(samples,[{id:1}]);
    assert.equal(sounds.filter(s=>s==='example').length,1);
    if(mode==='adventure')assert.ok(p.y<start-5,'jump before next server snapshot');
    else if(mode==='classic')assert.ok(p.dashUntil>data.t);
    else assert.ok(p.motion);
    assert.equal(tv.stats.frames,3);
    assert.equal(tv.running,false);
    assert.equal(JSON.stringify(send()),before);
    assert.deepEqual(authority.rows().map(p=>p.score),committed);
    // Even a rejected prediction is retired by the server echo.
    const fresh=send();fresh.hints=[['p0',['tap1','late1']]];
    preview.frame(fresh);paint();
    assert.equal(preview.input('p0',{...e,hint:'late1'},'rtc'),false);
    paint(200);
    assert.equal(p.y,fresh.actors.find(row=>row[0]==='p0')[2]);
    assert.equal(paint(),false,'no infinite simulation on a stalled socket');
    assert.equal(preview.input('p0',{...e,hint:'tap3'},'rtc'),false);
    preview.frame(send());preview.stop();
    assert.equal(paint(),false);
    assert.equal(preview.input('p0',e,'server'),false);
    authority.stop();
  });
}
test('hybrid keeps consecutive display refreshes after a late paint and bounds faster screens',()=>{
  const {preview,tv,paint,send,authority}=hybridFixture('adventure',2);
  preview.frame(send());
  paint(26,1016);
  paint(7,1033); // A busy first callback ran late, but this is the next frame.
  assert.equal(tv.stats.frames,2);
  paint(8,1041);
  assert.equal(tv.stats.frames,2);
  paint(9,1050);
  assert.equal(tv.stats.frames,3);
  preview.stop();authority.stop();
});

test('hybrid projects contact and keeps passengers on their carrier without committing a throw',()=>{
  const {preview,tv,paint,send,authority}=hybridFixture('adventure',2);
  const data=send();
  data.actors[1][1]=data.actors[0][1]+38;
  preview.frame(data);paint();
  const p=tv.bubbles.p0,q=tv.bubbles.p1;
  assert.ok(preview.input('p0',{k:'move',hint:'run1',x:100,y:0},'rt'));
  for (let i=0;i<5;i++){paint();assert.ok(q.x-p.x>=37.99);}
  authority.step(.1);
  const carry=send();
  carry.pairs=[['p0','p1']];
  carry.actors[0][10]|=2; carry.actors[1][10]|=4;
  carry.actors[1][1]=carry.actors[0][1];
  carry.actors[1][2]=carry.actors[0][2]-45;
  preview.frame(carry);paint();
  assert.ok(preview.input('p0',{k:'c',hint:'toss1',x:100,y:0},'rtc'));
  for(let i=0;i<4;i++){paint();assert.equal(q.x,p.x);assert.equal(q.y,p.y-45);}
  assert.ok(q.flags&4);
  preview.stop();authority.stop();
});
