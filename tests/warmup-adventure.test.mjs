import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/adventure.js', import.meta.url), 'utf8'), { window });
const { course, worlds, bosses, chats, items, foeX } = window.GNAdventure;
const dt = 1 / 60;

// Advance the same public simulation as the TV, without a renderer or a clock.
// Place actors at features of the generated course to isolate each challenge.
function game(count = 2, settings = {}, seed = 5821, host = window) {
  const players = [], awards = [];
  const g = {
    time: 0, seed, players, settings: { mode: 'adventure', ...settings },
    score(p, points, label) {
      assert.ok(!p.resting);
      p.score += points;
      awards.push({ id: p.id, points, label });
    },
  };
  const mode = host.GNPartyModes.adventure(g);
  let seq = 0;
  function join() {
    const id = ++seq;
    const p = { id: 'id' + id, name: '玩家' + id, dx: 0, dy: 0, score: 0, resting: false };
    players.push(p);
    mode.join(p);
    return p;
  }
  function leave(p) {
    mode.leave(p);
    players.splice(players.indexOf(p), 1);
  }
  function advance(seconds = dt) {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      g.time += dt;
      mode.step(dt);
    }
  }
  function act(p, key, x = 0) { return mode.control(p, key, { x, y: 0 }); }
  for (let i = 0; i < count; i++) join();
  advance();
  function rejoin(p) { players.push(p);mode.join(p); }
  return { ...mode, join, leave, rejoin, advance, act, players, awards, g };
}

function at(p, x, y, ground = -1) {
  Object.assign(p, { x, y, ground, dx: 0, dy: 0, vx: 0, vy: 0 });
}

function finish(p, { scene }) {
  const { blocks, end } = scene().map;
  at(p, end + 10, blocks.at(-1).y, blocks.length - 1);
}

test('the phone can reconstruct each world and its moving terrain from the full TV snapshot', () => {
  for (const world of Object.keys(worlds)) {
    const { players, scene, snapshot, advance } = game(20, { world, difficulty: 'hard' });
    assert.equal(new Set(players.map(p => p.x + '/' + p.y)).size, 20);
    const full = snapshot(true), compact = snapshot(false);
    assert.equal(full.world, world);
    assert.deepEqual(course(full.seed, full.zone, full.world, full.level, full.bid), scene().map);
    assert.ok(compact.q > full.q);
    assert.equal(compact.actors.length, players.length);
    compact.actors.forEach((row, i) => assert.deepEqual(row, full.actors[i].slice(0, row.length)));
    assert.ok(JSON.stringify(compact).length < JSON.stringify(full).length);
    assert.doesNotMatch(JSON.stringify(full), /玩家/);
    advance(.8);
    assert.ok(players.every(p => Number.isFinite(p.x + p.y) && !p.bubble));
    assert.ok(players.every(p => p.score === 0), 'no free coins on spawn');
  }
  assert.notDeepEqual(course(13, 1, 'forest', 1), course(42, 1, 'forest', 1));
});

test('random biome rotation visits every world per cycle without changing phone terrain', () => {
  for(const seed of [0, 64, 515, 13245]) {
    const visited = new Set();
    for(let zone=1; zone<=16; zone++) {
      const level = course(seed, zone, 'random', 1, 0);
      assert.deepEqual(level, course(seed, zone, level.world, 1, 0));
      visited.add(level.world);
      if(zone%8===0) { assert.equal(visited.size, 8); visited.clear(); }
    }
  }
});

test('TV name visibility follows live configuration without changing the course', () => {
  const { draw, configure, scene } = game();
  const camera = scene().camera, map = scene().map;
  const options = [];
  window.GNAdventureArt = (_, state, config) => {
    assert.equal(state.map, map);
    assert.equal(config.left, camera);
    options.push(config.names);
  };
  try {
    const c = { save() {}, translate() {}, restore() {} };
    draw(c);
    configure({ tvNames: 'off' });
    draw(c);
    assert.deepEqual(options, ['all', 'off']);
  } finally { delete window.GNAdventureArt; }
});

test('Adventure draws ordinary TV names in full, and fits only overlong names within their badges', () => {
  const noop = () => {}, fill = [], outline = [];
  const width = text => Array.from(text).reduce((total, ch) => total + (ch === 'i' ? 3 : ch.charCodeAt(0) > 255 ? 12 : 7), 0);
  const c = new Proxy({
    measureText: text => ({ width: width(text) }),
    fillText: (...args) => fill.push(args), strokeText: (...args) => outline.push(args),
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop })
  }, { get: (target, key) => target[key] ?? noop });
  const host = { matchMedia: () => ({ matches: true }), GNAdventureBackdrop: noop };
  const document = { documentElement: { dataset: {} }, createElement: () => ({ getContext: () => c }) };
  for (const file of ['adventure', 'adventure-art']) {
    runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/' + file + '.js', import.meta.url), 'utf8'),
      { window: host, document, Path2D: class {} });
  }
  const { players, draw, configure } = game(1, { world: 'forest' }, 5821, host);
  const p = players[0];
  function render(name) {
    fill.length = outline.length = 0;
    p.name = name;
    draw(c);
    assert.deepEqual(fill, outline, 'the name and its outline must match');
    return fill[0];
  }
  for (const name of ['Chelsea', 'chelsea', 'Christopher', 'iiiiiiiiiiiiiii', '草原上的小動物']) {
    const [text, , , available] = render(name);
    assert.equal(text, name);
    assert.ok(available <= 68);
  }
  const [text, , , available] = render('超級無敵宇宙第一可愛的森林小動物');
  assert.ok(text.length > 1 && width(text) * .7 <= available, 'never squeeze a long name until unreadable');
  const [emoji] = render('家人👩‍👩‍👧‍👧一齊去森林玩');
  assert.equal(emoji, '家人…', 'do not split a joined emoji');
  configure({ tvNames: 'off' });
  assert.equal(render('Chelsea'), undefined);
});

test('staggered arrivals, a replacement and a returning player keep distinct starting spots', () => {
  const { advance, players, join, leave, act } = game(1);
  const spots = () => new Set(players.map(p => Math.round(p.x) + '/' + Math.round(p.y))).size;
  while (players.length < 20) { join(); advance(.5); }
  assert.equal(spots(), 20);
  const original = [players[1].x, players[1].y];
  leave(players[1]);
  const replacement = join();
  advance();
  assert.deepEqual([replacement.x, replacement.y], original);
  assert.equal(spots(), 20);
  replacement.resting = true;
  advance();
  replacement.resting = false;
  act(replacement, 'move');
  advance();
  assert.equal(spots(), 20);
});

test('a solo player cannot fall behind the camera on solid ground at the start', () => {
  const { advance, players: [p], scene } = game(1);
  p.dx = -1;
  advance(2);
  assert.equal(scene().camera, 0);
  assert.equal(p.ground, 0);
  assert.ok(!p.behind && !p.bubble);
});

test('a long A press jumps higher than a tap; a lost release cannot latch a later jump', () => {
  function jump(tap) {
    const { players: [p], act, advance } = game(1);
    const start = p.y;
    assert.ok(act(p, 'a'));
    if (tap) act(p, 'upA');
    let top = p.y;
    for (let i = 0; i < 75; i++) {
      advance();
      top = Math.min(top, p.y);
    }
    assert.equal(p.y, start);
    assert.ok(!p.downA);
    assert.ok(act(p, 'a'));
    advance();
    assert.ok(p.vy < 0);
    return start - top;
  }
  const low = jump(true), high = jump(false);
  assert.ok(low > 0 && high > low);
});

test('one complete hard course is traversable from spawn with ordinary run, jump and attack inputs', () => {
  const { players: [p], act, scene, advance } = game(1, { world: 'forest', difficulty: 'hard' }, 0);
  const { map } = scene();
  const walls = map.blocks.filter(b => b.type === 'wall');
  for (let frame = 0; frame < 90 * 60 && scene().phase === 'race'; frame++) {
    p.dx = 1;
    const ground = map.blocks[p.ground];
    const edge = ground && ['land', 'lift', 'belt', 'spring', 'bridge'].includes(ground.type) &&
      ground.x + ground.w - p.x <= 13;
    const wall = walls.some(b => b.x > p.x && b.x - p.x < 75 && p.y > b.y);
    if (ground && !p.bubble && (edge || wall)) {
      act(p, 'upA');
      act(p, 'a');
    }
    if (frame % 45 === 0 && act(p, 'b')) act(p, 'upB');
    advance();
    assert.ok(Number.isFinite(p.x + p.y));
  }
  assert.equal(scene().phase, 'show', 'stalled at x=' + Math.round(p.x));
  assert.equal(scene().show.first, p.name);
});

function neighbours(prank = 'party') {
  const stage = game(2, { prank });
  stage.advance(2); // wait out spawn protection
  const [p, q] = stage.players;
  at(p, 200, 352, 0);
  at(q, 240, 352, 0);
  return { ...stage, p, q };
}

test('walking into a stationary teammate stops at their side without pushing them', () => {
  for (const dir of [-1, 1]) {
    const { p, q, advance } = neighbours();
    at(p, 340 - dir * 110, 352, 0);
    at(q, 340, 352, 0);
    p.dx = dir;
    advance(1.2);
    const gap = (q.x - p.x) * dir;
    assert.ok(gap >= 36 && gap <= 40, 'contact gap ' + gap);
    assert.equal(q.x, 340);
    assert.equal(q.vx, 0);
    const stopped = p.x;
    p.dx = -dir;
    advance(.3);
    assert.ok((stopped - p.x) * dir > 15, 'the runner can back away');
  }
});

test('a runner can jump over a blocking teammate once their feet clear the other player', () => {
  const { p, q, advance, act } = neighbours();
  p.dx = 1;
  advance(.4);
  assert.ok(p.x < q.x);
  assert.ok(act(p, 'a'));
  let clearance = null;
  for (let i = 0; i < 60; i++) {
    advance();
    if (clearance === null && p.x >= q.x) clearance = q.y - p.y;
  }
  assert.ok(clearance >= 35, 'vertical clearance at crossing ' + clearance);
  assert.ok(p.x > q.x + 40);
  assert.equal(q.x, 240);
});

test('head-on runners stay in order in either roster order', () => {
  for (const reverse of [false, true]) {
    const { p, q, advance } = neighbours();
    const [left, right] = reverse ? [q, p] : [p, q];
    at(left, 180, 352, 0);
    at(right, 420, 352, 0);
    left.dx = 1;
    right.dx = -1;
    for (let i = 0; i < 90; i++) {
      advance();
      assert.ok(right.x - left.x >= 36, 'overlap on tick ' + i);
    }
    assert.ok(right.x - left.x <= 40);
    assert.ok(Math.abs((right.x + left.x) / 2 - 300) < 6);
  }
});

test('twenty runners queue without squeezing through each other or moving the idle leader', () => {
  const { players, advance } = game(20, { world: 'forest' });
  advance(2);
  players.forEach((p, i) => {
    at(p, 42 + i * 41, 352, 0);
    if (i < players.length - 1) p.dx = 1;
  });
  const lead = players.at(-1).x;
  advance(1.5);
  assert.equal(players.at(-1).x, lead);
  assert.ok(players[0].x > 42);
  for (let i = 1; i < players.length; i++) {
    assert.ok(players[i].x - players[i-1].x >= 36, 'overlap at slot ' + i);
    assert.equal(players[i].ground, 0);
  }
});

test('rescue bubbles, resting players and finishers do not block an active runner', () => {
  for (const state of ['bubble', 'resting', 'finished']) {
    const { players: [p, q], advance, g } = game(2, { world: 'forest' });
    advance(2);
    at(p, 200, 352, 0);
    at(q, 240, 352, 0);
    q[state] = true;
    q.fell = g.time; // Cross before a bubble begins homing towards a rescuer.
    p.dx = 1;
    advance(.43);
    assert.ok(p.x > 255, state);
  }
});

test('C can lift at side contact and throw forward past the carrier', () => {
  const { p, q, advance, act, snapshot } = neighbours();
  p.dx = 1;
  advance(.4);
  assert.ok(q.x - p.x >= 36 && q.x - p.x <= 40);
  assert.ok(snapshot(false).actors[0][1] & window.GNAdventure.CAN_LIFT);
  assert.ok(act(p, 'c'));
  advance(.25);
  assert.ok(p.rider === q && q.lifted === p);
  assert.ok(act(p, 'c'));
  assert.ok(!p.rider && !q.lifted);
  assert.ok(q.vx > 0 && q.vy < 0);
  advance(.2);
  assert.ok(q.x > p.x + 45 && q.y < p.y - 45);
});

test('lifting and a neutral put-down visibly move the passenger between ground and overhead', () => {
  const { p, q, advance, act } = neighbours();
  assert.ok(act(p, 'c'));
  advance(4 * dt);
  assert.ok(q.x > p.x + 3 && q.x < p.x + 37, 'passenger moves towards carrier');
  assert.ok(q.y < p.y - 3 && q.y > p.y - 44, 'passenger is still rising');
  advance(8 * dt);
  assert.equal(q.x, p.x);
  assert.ok(Math.abs(q.y - (p.y - 45)) < 1);
  assert.ok(act(p, 'c'));
  assert.ok(Math.abs(q.x - p.x) < 2 && q.y < p.y - 40, 'no teleport on release');
  advance(4 * dt);
  assert.ok(q.x > p.x && q.x < p.x + 36);
  assert.ok(q.y > p.y - 45 && q.y < p.y - 3, 'passenger is still descending');
  advance(26 * dt);
  assert.ok(!p.rider && !q.lifted);
  assert.equal(q.ground, p.ground);
  assert.equal(q.y, p.y);
  assert.ok(q.x - p.x >= 36);
});

test('a crowded put-down lands on a teammate and allows a second jump',()=>{
  const {p,q,join,advance,act}=neighbours();
  const left=join(),right=join();
  at(left,p.x-38,352,0);at(right,p.x+80,352,0);
  assert.ok(act(p,'c'));
  advance(.25);at(right,p.x+38,352,0);
  assert.ok(act(p,'c'));
  advance(.45);
  assert.equal(q.x,right.x);
  assert.equal(q.y,right.y-40);
  assert.ok(q.onHead);
  assert.ok(act(q,'a'));
  advance(.10);
  assert.ok(q.y<right.y-70);
});

test('a thrown player can land on a teammate without phasing through them',()=>{
  const {p,q,join,act,advance,scene}=neighbours();
  const friend=join(),y=scene().map.blocks[2].y;
  at(p,295,y,2);at(q,335,y,2);at(friend,430,y,2);
  assert.ok(act(p,'c'));advance(.3);p.dx=1;
  assert.ok(act(p,'c'));p.dx=0;
  advance(.7);
  assert.ok(q.onHead&&!q.thrown);
  assert.equal(q.y,friend.y-40);
});

test('each world has its own six-section path and a reachable finish across all three difficulties', () => {
  const routes = new Set();
  for (const world of Object.keys(worlds)) {
    for (const difficulty of ['easy','normal','hard']) {
      // Two playing styles: stay low when possible, or jump off every
      // platform. A fixed seed makes the challenge reproducible.
      const reachable = [false, true].some(high => {
        const { players:[p], act, scene, advance } = game(1, {world, difficulty}, 0);
        const m = scene().map;
        assert.equal(m.sections.length, 6);
        routes.add(m.sections.map(s => s.kind).join('/'));
        assert.equal(m.flags.length, 3);
        assert.ok(m.gifts.length<=5);
        const walls = m.blocks.filter(b => b.type==='wall');
        for (let f=0; f<60*100 && scene().phase==='race'; f++) {
          p.dx=1;
          const b=m.blocks[p.ground];
          const wall=walls.some(b=>b.x>p.x && b.x-p.x<75 && p.y>b.y);
          if (b && !p.bubble && (high || ['land','belt','bridge','spring'].includes(b.type)) &&
            (b.x+b.w-p.x<16 || wall)) {
            act(p,'upA');act(p,'a');
          }
          if (f%30===0 && act(p,'b')) act(p,'upB');
          advance();
        }
        return scene().phase==='show';
      });
      assert.ok(reachable, world+' '+difficulty);
    }
  }
  assert.equal(routes.size, Object.keys(worlds).length);
});

test('hitting a hanging bell from below spends it once on both screens', () => {
  const {players:[p],act,scene,snapshot,advance,awards} = game(1, {world:'forest'});
  const {blocks} = scene().map;
  const i=blocks.findIndex(b=>b.type==='bell'), b=blocks[i];
  const ground=blocks.findIndex(g=>g.type==='land' && g.x<b.x && g.x+g.w>b.x+b.w);
  for(let attempt=0;attempt<2;attempt++){
    at(p,b.x+23,blocks[ground].y,ground);
    act(p,'upA');act(p,'a');advance(1.1);
    assert.ok(snapshot(true).off.includes('r'+i));
  }
  assert.equal(awards.filter(a=>a.label==='響鈴 +3').length,1);
});

test('game events select the same new poses on TV and in the phone snapshot', () => {
  const {p,q,act,advance,snapshot,g}=neighbours();
  function check(player,action){
    advance();
    const row=snapshot(true).actors.find(r=>r[0]===player.id);
    assert.equal(row[9],player.facing);
    assert.equal(window.GNAdventure.poses[row[10]],action);
    assert.equal(player.pose,action);
    assert.ok(Number.isFinite(row[11]));
  }
  assert.ok(act(p,'chat',3));check(p,'wave');
  p.pack=2;assert.ok(act(p,'item'));check(p,'use');
  advance(.65);assert.ok(act(p,'c'));check(p,'carry');check(q,'carried');
  assert.ok(act(q,'a'));check(q,'escape');
  act(q,'a');act(q,'a');advance(.8);
  at(q,p.x+14,352);q.bubble=true;q.fell=g.time-1;
  check(p,'rescue');assert.equal(q.bubble,false);
  advance(.6);p.dx=1;assert.ok(act(p,'b'));check(p,'charge');
  p.dx=-1;assert.ok(act(p,'upB'));p.dx=1;check(p,'push');assert.equal(p.facing,-1);
});

test('B charges before release, auto-releases if interrupted and respects cooperative play', () => {
  function push(duration, prank) {
    const { act, advance, p, q } = neighbours(prank);
    assert.ok(act(p, 'b'));
    advance(duration);
    assert.equal(q.vx, 0);
    assert.ok(act(p, 'upB'));
    assert.equal(act(p, 'upB'), false);
    return q.vx;
  }
  const tap = push(.05), held = push(.85);
  assert.ok(tap > 0 && held > tap);
  assert.equal(push(.85, 'coop'), 0);
  assert.ok(push(.85, 'chaos') > held);
  const { act, advance, p, q } = neighbours();
  act(p, 'b');
  advance(1.5);
  assert.ok(q.x > 240);
  assert.equal(act(p, 'upB'), false);
});

test('C puts a rider down safely without direction, or throws in the aimed direction', () => {
  for (const dx of [0, -1, 1]) {
    const { act, p, q, advance } = neighbours();
    assert.ok(act(p, 'c'));
    advance(.3);
    assert.ok(q.lifted === p && p.rider === q && q.y < p.y);
    assert.equal(act(q, 'b'), false);
    p.dx = dx;
    assert.ok(act(p, 'c'));
    assert.ok(!p.rider && !q.lifted);
    assert.equal(Math.sign(q.vx), dx);
    if (dx) assert.ok(q.vy < 0);
    else {
      advance(.5);
      assert.ok(q.ground >= 0 && !q.bubble);
    }
  }
});

test('the lift cue follows real consent and escape progress with or without phone scenery', () => {
  const {p,q,act,snapshot,advance}=neighbours('coop');
  const {CAN_LIFT,ESCAPE_SHIFT}=window.GNAdventure;
  function check(lift,escape){
    for(const full of [true,false]){
      const [a,b]=snapshot(full).actors;
      assert.equal(!!(a[1]&CAN_LIFT),lift);
      assert.equal((b[1]>>ESCAPE_SHIFT)&3,escape);
      assert.equal(a.length,full?13:5);
    }
  }
  check(false,0);
  assert.ok(act(q,'chat',chats.indexOf('拋我上去！')));
  advance(.08);check(true,0);
  assert.ok(act(p,'c'));advance(.2);check(false,0);
  for(let taps=1;taps<=3;taps++){
    assert.ok(act(q,'a'));advance(.05);check(false,taps);
  }
  assert.equal(q.lifted,null);
  advance(.5);check(false,0);
});

test('only the aiming phone draws the throw path and its landing ring agrees with a neutral rider', () => {
  const scope={window:{GNAdventure:window.GNAdventure}};
  runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/adventure-view.js', import.meta.url),'utf8'),scope);
  for(const [dx,dy,prank] of [[1,0,'party'],[-1,0,'chaos'],[0,-1,'party']]){
    const {scene,p,q,advance,act}=neighbours(prank);
    assert.ok(act(p,'c'));advance(.25);
    const dots=[],rings=[];
    const ctx=new Proxy({ellipse:(x,y)=>rings.push([x,y+1]),arc:x=>dots.push(x)}, {
      get:(obj,key)=>obj[key]||(()=>{}),
    });
    const preview=id=>scope.window.GNAdventureTrajectory(ctx,{...scene(),chaos:prank==='chaos'},{id,left:0},[{p}]);
    preview(p.id);
    p.dx=dx;p.dy=dy;advance();
    preview(null);preview(q.id);
    assert.equal(dots.length+rings.length,0);
    preview(p.id);
    assert.ok(dots.length>0);
    assert.equal(rings.length,1);
    assert.ok(act(p,'c'));
    for(let i=0;i<96&&q.ground<0;i++)advance();
    assert.ok(Math.abs(rings[0][0]-q.x)<.1);
    assert.equal(rings[0][1],q.y);
  }
});

test('a neutral put-down and a rescue on an upper ledge keep teammates together', () => {
  const { p, q, advance, act, scene } = neighbours();
  const ledge = scene().map.blocks[2];
  at(p, ledge.x + 60, ledge.y, 2);
  at(q, p.x + 40, ledge.y, 2);
  assert.ok(act(p, 'c'));
  advance(.3);
  assert.ok(act(p, 'c'));
  advance(.4);
  assert.equal(q.ground, p.ground);
  assert.equal(q.y, ledge.y);

  at(q, p.x, 500);
  advance();
  assert.ok(q.bubble);
  assert.ok(act(q, 'a'));
  advance(2.5);
  assert.ok(!q.bubble);
  assert.equal(q.ground, p.ground);
  assert.equal(q.y, ledge.y);
});

test('three A presses, leaving, resting, timeout and switching to cooperative rules free both actors', () => {
  for (const reason of ['escape', 'leave', 'rest', 'timeout', 'configure']) {
    const { act, p, q, advance, leave, configure } = neighbours();
    assert.ok(act(p, 'c'));
    advance(.3);
    if (reason === 'escape') {
      for (let i = 0; i < 3; i++) {
        act(q, 'a'); act(q, 'upA');
        if (i < 2) assert.ok(q.lifted);
      }
    } else if (reason === 'leave') leave(q);
    else if (reason === 'rest') p.resting = true;
    else if (reason === 'timeout') advance(3);
    else configure({ prank: 'coop' });
    advance();
    assert.ok(!p.rider && !q.lifted, reason);
  }
});

test('only the opt-in chat allows cooperative carrying, and consent expires', () => {
  for (const wait of [.25, 6]) {
    const { act, advance, p, q, snapshot } = neighbours('coop');
    assert.equal(act(p, 'c'), false);
    assert.equal(act(q, 'chat', 0), false);
    assert.equal(act(q, 'chat', chats.length), false);
    assert.ok(act(q, 'chat', chats.indexOf('拋我上去！')));
    assert.equal(act(q, 'chat', 1), false);
    advance(.1);
    assert.equal(snapshot(false).actors[1][3], 4);
    advance(wait);
    assert.equal(act(p, 'c'), wait < 1);
    advance(3);
    assert.equal(snapshot(false).actors[1][3], 0);
  }
});

test('a bystander cannot block a willing teammate in a crowd', () => {
  const { p, q, act, join, advance } = neighbours('coop');
  const bystander = join();
  advance(2);
  at(bystander, 210, 352, 0);
  assert.ok(act(q, 'chat', 4));
  assert.ok(act(p, 'c'));
  assert.equal(p.rider, q);
  assert.ok(!bystander.lifted);
});

test('falling becomes a rescue bubble; A and B help it return and the rescuer earns credit', () => {
  const { players: [p, friend], act, advance, snapshot } = game();
  at(p, 458, 480);
  advance();
  assert.ok(p.bubble);
  assert.ok(act(p, 'b'));
  assert.ok(act(p, 'a'));
  advance();
  assert.equal(snapshot(false).actors[0][3], 1);
  advance(2);
  assert.ok(!p.bubble && p.ground >= 0);
  assert.ok(friend.score > 0 && p.score === 0);
});

test('a team wipe returns everyone to safe ground without free scores, even after a late join', () => {
  const { players, advance, join, awards } = game(19);
  join();
  const before = awards.length;
  players.forEach((p, i) => at(p, 100 + 17 * i, 500));
  advance();
  assert.ok(players.every(p => p.bubble));
  advance(2);
  assert.ok(players.every(p => !p.bubble && p.ground >= 0));
  assert.equal(awards.length, before);
});

test('the furthest flag reached survives a wipe even before the camera catches up', () => {
  for (const world of Object.keys(worlds)) {
    const { scene, advance, players, awards } = game(20, { world });
    const { flags, blocks } = scene().map;
    for (const flag of flags.slice(1)) {
      const floor = blocks.findIndex(b => b.x <= flag.x && flag.x < b.x + b.w && b.y === flag.y);
      assert.ok(floor >= 0);
      for (const p of players) at(p, flag.x, flag.y, floor);
      advance();
      for (const p of players) at(p, flag.x, 500);
      advance(2);
      assert.ok(players.every(p => !p.bubble && p.ground === floor), world + ' flag at ' + flag.x);
      assert.equal(new Set(players.map(p => p.x)).size, 20, 'players stacked on ' + world);
      assert.equal(awards.length, 0, 'checkpoint granted points in ' + world);
    }
    const runner = players[0];
    runner.dx = 1;
    advance(1);
    assert.ok(runner.score > 0, 'can still collect coins after moving');
  }
});

test('each gift is collected once; a heart can rescue teammates, other powers expire', () => {
  for (let kind = 1; kind <= 4; kind++) {
    const stage = Array.from({ length: 8 }, (_, seed) => game(2, {}, seed))
      .find(s => s.scene().map.gifts.some(gift => gift.item === kind));
    assert.ok(stage);
    const { scene, players: [p, q], advance, act, snapshot } = stage;
    const gift = scene().map.gifts.find(g => g.item === kind);
    at(p, gift.x, gift.y + 24);
    advance();
    assert.equal(snapshot(false).actors[0][2], kind);
    if (items[kind] === '愛心') { at(q, 200, 500); advance(); }
    assert.ok(act(p, 'item'));
    assert.equal(act(p, 'item'), false);
    advance();
    assert.ok(!p.pack && !q.bubble);
    if (items[kind] !== '愛心') {
      assert.equal(p.power, kind);
      advance(9);
      assert.equal(p.power, 0);
    }
  }
});

test('defeated enemies and collected coins cannot pay twice', () => {
  const { players: [p], scene, advance, act } = game(1);
  const { map } = scene();
  const c = map.coins[0];
  at(p, c.x, c.y + 21);
  advance();
  const first = p.score;
  assert.ok(first > 0);
  advance();
  assert.equal(p.score, first);
  const foe = map.foes[0];
  at(p, foeX(foe, scene().time), foe.y);
  assert.ok(act(p, 'b') && act(p, 'upB'));
  assert.ok(p.score > first);
  const defeated = p.score;
  advance(.8);
  const before = p.score;
  assert.ok(before >= defeated);
  at(p, foeX(foe, scene().time), foe.y);
  assert.ok(act(p, 'b') && act(p, 'upB'));
  assert.equal(p.score, before);
});

test('crossing the finish rewards the leader once, waits for teammates then advances together', () => {
  const stage = game(3);
  const { players: [p, q, rest], act, advance, scene } = stage;
  rest.resting = true;
  finish(p, stage);
  advance();
  assert.ok(p.score > 0 && scene().remaining > 0);
  const first = p.score;
  assert.equal(act(p, 'a'), false);
  advance(.5);
  assert.equal(p.score, first);
  finish(q, stage);
  advance();
  assert.ok(q.score > 0 && q.score < first && !rest.score);
  assert.equal(scene().phase, 'show');
  assert.equal(scene().show.first, p.name);
  advance(3.5);
  assert.equal(scene().phase, 'race');
  assert.equal(scene().map.zone, 2);
  assert.equal(p.score, first);
  assert.ok(act(p, 'a'));
});

test('the finish gate will not wait forever for a teammate who stayed behind', () => {
  const stage = game();
  const { players: [p, q], advance, scene } = stage;
  finish(p, stage);
  advance();
  const wait = scene().remaining;
  assert.ok(wait > 0);
  advance(wait + .5);
  assert.equal(scene().phase, 'show');
  assert.equal(scene().show.first, p.name);
  assert.equal(q.score, 0);
});

function beatBoss(stage) {
  const { players: [p], act, advance, scene } = stage;
  const { map, boss } = scene();
  const consoleX = [110, 320, 704, 915];
  // One person operates the mechanic. Others can shield the group but
  // simply nudging the stick does not qualify for the victory bonus.
  for (const player of stage.players) player.dx = .5;
  advance();
  for (const player of stage.players) player.dx = 0;
  for (let frame = 0; frame < 60 * 30 && scene().phase === 'boss'; frame++) {
    if(boss.warning)for(const teammate of stage.players.slice(1)){
      if(teammate.id!==boss.bait&&act(teammate,'b'))act(teammate,'upB');
    }
    if (boss.id === 1 || boss.id === 4) {
      // Approach the boss and strike as it moves past.
      at(p, boss.x, boss.y);
      if (act(p, 'b')) act(p, 'upB');
    } else if (boss.id === 2) {
      // Pick a fresh fruit and deliver it. Never edit the item inventory or HP.
      const i = map.gifts.findIndex((_, j) => !scene().off.has('g' + j));
      if (p.fruit) at(p, boss.x, boss.y);
      else if (i >= 0) at(p, map.gifts[i].x, map.gifts[i].y + 24);
    } else if (boss.id === 3) {
      const x = consoleX.find((_, j) => !(boss.switches & (1 << j)));
      at(p, x, map.blocks[0].y, 0);
      p.dx = .5;
    } else if (boss.id === 5) {
      const bait = stage.players.find(q => q.id === boss.bait);
      if (bait && boss.warning) at(bait, boss.dir < 0 ? 130 : 894, map.blocks[0].y, 0);
      if (bait && boss.charging && Math.abs(bait.x - boss.x) < 180 && bait.ground >= 0) {
        act(bait, 'upA'); act(bait, 'a');
      }
    }
    advance();
  }
  assert.equal(scene().phase, 'show', 'stalled at ' + bosses[boss.id - 1]);
  p.dx = 0;
  assert.equal(boss.hp, 0);
  assert.ok(scene().show.title.includes(bosses[boss.id - 1]));
}

test('the boss cycle includes all five mechanics, rewards contributors and starts again', () => {
  const stage = game(2, { bossEvery: 2, prank: 'chaos' });
  const { scene, players, advance, act, snapshot } = stage;
  for (let zone = 1; zone <= (bosses.length + 1) * 2; zone++) {
    assert.equal(scene().phase, 'race');
    assert.equal(scene().map.zone, zone);
    players.forEach(p => finish(p, stage));
    advance();
    if (zone % 2 === 0) {
      assert.equal(scene().phase, 'boss');
      assert.equal(scene().boss.id, 1 + (zone / 2 - 1) % bosses.length);
      assert.equal(snapshot(true).b[2], scene().boss.max);
      assert.equal(act(players[0], 'c'), false);
      const scores = players.map(p => p.score);
      beatBoss(stage);
      assert.ok(players.some(p=>p.contributed));
      players.forEach((p,i)=>assert.equal(p.score>scores[i],p.contributed));
      assert.equal(scene().boss.stage,scene().boss.id===5?3:2);
    }
    assert.equal(scene().phase, 'show');
    advance(3.2);
  }
});

test('world and difficulty changes wait for the next zone, including a pending boss fight', () => {
  const stage = game(1, { world: 'forest', difficulty: 'easy', bossEvery: 2 });
  const { players: [p], scene, advance, configure } = stage;
  finish(p, stage); advance(3.5);
  assert.equal(scene().map.zone, 2);
  configure({ world: 'snow', difficulty: 'hard', bossEvery: 2 });
  finish(p, stage); advance();
  assert.equal(scene().phase, 'boss');
  assert.equal(scene().map.world, 'forest');
  assert.equal(scene().map.level, 0);
  beatBoss(stage); advance(3.5);
  assert.equal(scene().map.zone, 3);
  assert.equal(scene().map.world, 'snow');
  assert.equal(scene().map.level, 2);
});

test('boss attacks are signalled before they start, and a 20-player party can damage the boss', () => {
  const stage = game(20, { bossEvery: 2 });
  const { scene, players, advance, act } = stage;
  for (let zone = 1; zone <= 2; zone++) {
    players.forEach(p => finish(p, stage));
    advance();
    if (zone === 1) advance(3.1);
  }
  const { boss } = scene();
  let warned = false;
  for (let i = 0; i < 5 * 60 && !boss.wave; i++) {
    advance();
    if (boss.warning) warned = true;
  }
  assert.ok(warned && boss.wave);
  assert.ok(new Set(players.map(p => p.x + '/' + p.y)).size > 1);
  const [p] = players;
  at(p, boss.x, boss.y);
  assert.ok(act(p, 'b'));
  assert.ok(act(p, 'upB'));
  assert.ok(boss.hp < boss.max);
});

test('a 20-player team has to move to trigger the gear boss switches', () => {
  const stage = game(20, { bossEvery: 2 });
  const { players, scene, advance, awards } = stage;
  for (let zone = 1; zone <= 6; zone++) {
    players.forEach(p => finish(p, stage));
    advance();
    if (zone === 6) break;
    if (scene().boss) beatBoss(stage);
    advance(3.2);
  }
  const { boss } = scene(), before = awards.length;
  assert.equal(boss.id, 3);
  advance(.5);
  assert.equal(boss.switches, 0);
  assert.equal(boss.hp, 4);
  assert.equal(awards.length, before);
  players[0].dx = 1;
  advance(.3);
  assert.equal(boss.switches, 1);
  assert.equal(boss.hp, 3);
});

test('batched A edges reproduce a 200 ms long jump, without accepting a different session', () => {
  function height(batch, duration) {
    const { players:[p], advance, control, scene } = game(1, {world:'forest'});
    at(p, 290, 352, 0);
    assert.ok(control(p,'a',{s:'page',q:1,ts:1000}));
    assert.equal(control(p,'upA',{s:'other',q:2,ts:1100}),false);
    if (!batch) advance(duration/1000);
    assert.ok(control(p,'upA',{s:'page',q:2,ts:1000+duration,h:duration}));
    advance(1.3);
    assert.equal(p.y,scene().map.blocks[p.ground].y);
    return p.ground;
  }
  assert.equal(height(true,0),0);
  assert.equal(height(true,50),1);
  assert.equal(height(false,50),1);
  assert.equal(height(true,100),1);
  assert.equal(height(true,200),1);
  assert.equal(height(false,200),1);
  const sample = frames => {
    const { players:[p], control, advance }=game(1);
    control(p,'a',{s:'phone',q:91,ts:4000});
    advance(frames*dt);
    control(p,'upA',{s:'phone',q:92,ts:4200});
    advance((24-frames)*dt);
    return p.y;
  };
  assert.equal(sample(0),sample(12));
});

test('phone and TV agree for a jump from a live full snapshot in every world', () => {
  const A=window.GNAdventure;
  for(const world of Object.keys(worlds)){
    const { players:[p], advance, snapshot, act }=game(1,{world});
    const packet=snapshot(true), row=packet.actors[0];
    const copy=A.restore({x:row[5],y:row[6],vx:row[7],vy:row[8],facing:row[9],flags:row[1]},
      packet.motion[0],packet.t/1000);
    const map=A.course(packet.seed,packet.zone,packet.world,packet.level,0);
    const off=new Set(packet.off);
    assert.ok(A.jump(copy,'a',packet.t/1000));
    assert.ok(act(p,'a'));
    for(let i=1;i<=75;i++){
      advance();
      A.advance(copy,map,off,packet.t/1000+i*dt,packet.age/1000+i*dt,null);
      assert.equal(copy.y,p.y,world+' tick '+i);
    }
    assert.equal(off.size,0);
  }
});

test('sprint, reverse braking and holding A for the higher stomp', () => {
  const {players:[p],advance}=game(1);
  p.dx=1;advance(.75);
  assert.ok(p.vx>235&&p.sprint&&p.pose==='sprint');
  p.dx=-1;advance();
  assert.ok(p.vx>0&&!p.sprint&&p.pose==='brake');
  advance(.25);
  assert.ok(p.vx<0);
  function stomp(held) {
    const {players:[q],advance,scene,act}=game(1);
    const foe=scene().map.foes[0];
    if(held)act(q,'a');
    advance(.35);
    at(q,foeX(foe,scene().time),foe.y-23);
    advance();
    assert.ok(q.flags&1024);
    return -q.vy;
  }
  assert.ok(stomp(true)>stomp(false));
});

test('world mechanisms have distinct terrain and a cooperative branch opens a higher route', () => {
  const A=window.GNAdventure;
  const blocks=(world,type)=>course(1,1,world,1).blocks.filter(b=>b.type===type);
  const [tide]=blocks('beach','tide'), [vent]=blocks('lava','vent'), [wind]=blocks('sky','wind');
  const times=Array.from({length:100},(_,i)=>i/10);
  assert.ok(times.some(t=>A.yOf(tide,t)>366)&&times.some(t=>A.yOf(tide,t)<330));
  assert.ok(times.some(t=>A.hot(vent,t))&&times.some(t=>!A.hot(vent,t)));
  assert.ok(times.some(t=>A.wind(wind,t)>0)&&times.some(t=>A.wind(wind,t)<0));
  assert.equal(new Set(blocks('factory','belt').map(b=>b.dir)).size,2);
  assert.equal(new Set(blocks('snow','slope').map(b=>b.drop)).size,2);
  assert.ok(blocks('candy','spring').length);
  const speeds=[];
  for(const n of [1,2]){
    const {players,advance,scene,snapshot}=game(n,{world:'forest'});
    const blocks=scene().map.blocks,i=blocks.findIndex(b=>b.type==='branch');
    players.forEach((p,j)=>at(p,blocks[i].x+28+j*20,blocks[i].y,i));
    advance();
    if(n===1){
      assert.equal(players[0].ground,i);
      advance(.35);
    }
    assert.ok(snapshot(true).branches.length);
    speeds.push(players[0].vy);
  }
  assert.ok(speeds[1]<speeds[0]&&speeds[0]<0);
});

test('20 concurrent chats queue, with priority for rescue and individual throttling', () => {
  const { players, act, advance }=game(20);
  players.forEach((p,i)=>assert.ok(act(p,'chat',i===19?1:2)));
  assert.equal(act(players[0],'chat',1),false);
  advance();
  assert.equal(players[19].say,1);
  const seen=new Set();
  for(let i=0;i<10;i++){
    const speaking=players.filter(p=>p.say);
    assert.ok(speaking.length<=5);
    for(const p of speaking)seen.add(p.id);
    advance(.45);
  }
  assert.equal(seen.size,20);
});

test('camera catch-up is separate from actual falls and never pays a rescue', () => {
  const {players,advance,scene,awards,snapshot}=game(20);
  const leader=players.at(-1), flag=scene().map.flags[1];
  at(leader,flag.x,flag.y);
  const lagger=players[0];
  let recoveries=0;
  for(let i=0;i<120;i++){
    const oldX=lagger.x;
    advance();
    assert.ok(!lagger.bubble&&lagger.x>=scene().camera-22);
    if(lagger.x>oldX+100){
      assert.ok(lagger.x>scene().camera+95&&lagger.ground>=0);
      recoveries++;
    }
  }
  assert.ok(recoveries>=1);
  assert.ok(awards.every(a=>a.label!=='救援 +2'));
  assert.equal(snapshot(true).nextFlag,scene().map.flags[2].x);
});

test('zero controls cannot advance any boss in a 2 or 20 player room, even after knockback', () => {
  for(const count of [2,20]){
    const stage=game(count,{world:'forest',bossEvery:2});
    const { players, advance, scene, awards, snapshot }=stage;
    for(let i=1;i<=10;i++){
      players.forEach(p=>finish(p,stage));advance();
      if(i%2===0){
        const {boss}=scene(), before=awards.length;
        let lane;
        for(let frame=0;frame<60*30;frame++){
          advance();
          if(boss.id===5){
            if(boss.warning){
              if(lane==null)lane=boss.dir;
              assert.equal(lane,boss.dir);
              assert.equal(snapshot(true).bait,boss.bait);
            }else if(boss.charging)assert.equal(boss.dir,lane);
            else lane=null;
          }
        }
        assert.equal(boss.hp,boss.max,'boss '+boss.id);
        assert.equal(awards.length,before);
        beatBoss(stage);
      }
      advance(3.2);
    }
  }
});

test('personal coins stay spent per runner, shared prizes pay once even after a recovery', () => {
  const { players, advance, scene, snapshot, leave, rejoin, awards }=game(20,{world:'forest'});
  const {coins}=scene().map;
  const i=coins.findIndex((c,j)=>j>=31&&!c.rare);
  const placeAll=c=>{for(const p of players)at(p,c.x,c.y+21);advance();};
  placeAll(coins[i]);
  const full=snapshot(true);
  assert.ok(full.coins.every(bits=>bits[i>>>5]&(1<<(i&31))));
  assert.ok(players.every(p=>p.tally.coins>0));
  const scores=players.map(p=>p.score);
  placeAll(coins[i]);
  assert.deepEqual(players.map(p=>p.score),scores);
  const rare=coins.findIndex(c=>c.rare);
  placeAll(coins[rare]);
  assert.ok(scene().off.has('c'+rare));
  assert.equal(awards.filter(a=>a.label==='彩幣 +3').length,1);
  const gone=players.at(-1);
  const before=gone.score;
  leave(gone);
  rejoin(gone);
  at(gone,coins[i].x,coins[i].y+21);advance();
  assert.equal(gone.score,before);
});

test('a replenished box and a later enemy wave can reward a follower without repeated farming', () => {
  const {players:[p,q],act,advance,scene}=game(2,{world:'forest'});
  const {map,off}=scene();
  assert.ok(map.gifts.some(box=>box.x===map.flags[1].x+296));
  const box=map.gifts[0];
  at(p,box.x,box.y+24);advance();assert.ok(act(p,'item'));
  assert.ok(off.has('g0'));advance(1.4);
  at(p,box.x,box.y+24);advance();
  assert.equal(p.pack,0);
  at(q,box.x,box.y+24);advance();assert.equal(q.pack,box.item);
  const f=map.foes[0];
  const attack=hero=>{
    at(hero,foeX(f,scene().time),f.y);
    assert.ok(act(hero,'b')&&act(hero,'upB'));
  };
  attack(p);assert.ok(off.has('e0'));
  at(p,f.x+f.w+98,f.y);
  at(q,f.x-68,f.y);
  advance(2);
  assert.ok(!off.has('e0'));attack(q);assert.ok(q.visits.has('e0'));
});

test('B cooldown is synchronized in centiseconds on both scene channels', () => {
  for(const prank of ['chaos','party','coop']){
    const {players:[p],act,advance,snapshot}=game(1,{prank});
    assert.ok(act(p,'b')&&act(p,'upB'));
    for(const full of [true,false])assert.equal(snapshot(full).cool[0],prank==='chaos'?34:56);
    assert.equal(act(p,'b'),false);
    advance(.6);assert.equal(snapshot(false).cool[0],0);assert.ok(act(p,'b'));
  }
});

test('all bosses accept timed shield support and never pay for a stick nudge alone', () => {
  const stage=game(3,{world:'forest',bossEvery:2});
  const {players,advance,scene,act,snapshot,awards}=stage;
  for(let i=1;i<=10;i++){
    for(const p of players)finish(p,stage);
    advance();
    if(i%2===0){
      const {boss}=scene();
      const lone=players[2];
      lone.dx=.2;advance();lone.dx=0;
      for(let n=0;n<180&&!boss.warning;n++)advance();
      assert.ok(boss.warning);
      const guard=players.find(p=>p!==lone&&p.id!==boss.bait);
      at(guard,boss.id===3?512:34,352,0);
      if(boss.id===2)guard.fruit=false;
      guard.facing=-1;
      assert.ok(act(guard,'b')&&act(guard,'upB'));
      assert.equal(snapshot(true).b[12],1,'boss '+boss.id);
      assert.ok(boss.guardUntil>stage.g.time&&guard.contributed);
      const cut=awards.length;
      // Keep the third runner live, without addressing any more input to it.
      beatBoss({...stage,players:players.slice(0,2)});
      assert.ok(awards.slice(cut).some(a=>a.id===guard.id&&a.label==='合作 +4'));
      assert.equal(lone.contributed,false);
      assert.ok(!awards.slice(cut).some(a=>a.id===lone.id));
    }
    advance(3.1);
  }
});

test('B attacks across the five boss stages use proximity, fruit, switches, aim and shielding', () => {
  const stage=game(1,{world:'forest',bossEvery:2});
  const {players:[p],advance,scene,act}=stage;
  for(let i=1;i<=10;i++){
    finish(p,stage);advance();
    if(i%2===0){
      const {boss,map}=scene();
      if(boss.id===1)at(p,boss.x-59,352,0);
      if(boss.id===2){
        at(p,map.gifts[0].x,352,0);p.dx=.5;advance();
        assert.ok(p.fruit);
        at(p,boss.x-172,352,0);
      }
      if(boss.id===3)at(p,181,352,0);
      if(boss.id===4){at(p,boss.x-235,352,0);p.facing=1;}
      if(boss.id===5)advance(2);
      assert.ok(act(p,'b')&&act(p,'upB'));
      if(boss.id===5){
        assert.equal(boss.hp,boss.max);
        assert.ok(boss.guardUntil>stage.g.time);
      }else assert.ok(boss.hp<boss.max,'boss '+boss.id);
      if(boss.id===2)assert.ok(!p.fruit);
      if(boss.id===3)assert.equal(boss.switches,1);
      beatBoss(stage);
    }
    advance(3.1);
  }
});

test('20 runners finish together on the live forest course with individual collection points', () => {
  const host={};
  for(const file of ['adventure-world','adventure']){
    runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/'+file+'.js',import.meta.url),'utf8'),{window:host});
  }
  const {players,act,advance,scene}=game(20,{world:'forest',prank:'coop'},0,host);
  const m=scene().map;
  const walls=m.blocks.filter(b=>b.type==='wall');
  assert.ok(players.every(p=>m.blocks[0].w-p.x>244));
  for(let frame=0;frame<60*75&&scene().phase==='race';frame++){
    for(const [i,p] of players.entries()){
      p.dx=i===7?1:.8;
      const b=m.blocks[p.ground];
      if(!b||p.bubble)continue;
      if((['land','lift','belt','spring','bridge'].includes(b.type)&&b.x+b.w-p.x<13)||
        walls.some(w=>w.x>p.x&&w.x-p.x<75&&p.y>w.y)){
        act(p,'upA');act(p,'a');
      }
      if(frame%45===0&&act(p,'b'))act(p,'upB');
    }
    advance();
  }
  assert.equal(scene().phase,'show');
  assert.ok(players.every(p=>p.finished&&p.tally.coins>0&&p.flags&2048));
  assert.equal(new Set(players.map(p=>p.x)).size,20);
  assert.ok(players.every(p=>m.blocks[p.ground].type==='land'&&m.blocks[p.ground].y===p.y));
});

test('the last stone charge can be countered by a timed party shield without another dodge',()=>{
  const stage=game(3,{bossEvery:2,world:'forest'});
  const {players,advance,act,scene}=stage;
  for(let zone=1;zone<=10;zone++){
    players.forEach(p=>finish(p,stage));advance();
    if(zone===10)break;
    if(zone%2===0)beatBoss(stage);
    advance(3.1);
  }
  const {boss}=scene();
  assert.equal(boss.id,5);
  for(let frame=0;frame<60*28&&scene().phase==='boss';frame++){
    if(boss.stage===3){
      if(boss.warning)for(const p of players)if(act(p,'b'))act(p,'upB');
    }else{
      const bait=players.find(p=>p.id===boss.bait);
      if(bait&&boss.warning)at(bait,boss.dir<0?130:894,352,0);
      if(bait&&boss.charging&&Math.abs(bait.x-boss.x)<180&&bait.ground>=0){
        act(bait,'upA');act(bait,'a');
      }
    }
    advance();
  }
  assert.equal(boss.stage,3);assert.equal(boss.dodged,false);
  assert.equal(boss.hp,0);assert.ok(boss.helpers>=2);
  assert.equal(scene().phase,'show');
});
