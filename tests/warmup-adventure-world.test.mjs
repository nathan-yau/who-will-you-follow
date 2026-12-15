import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window={};
for(const name of ['adventure-world','adventure-reactions','adventure']){
  runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/'+name+'.js',import.meta.url),'utf8'),{window});
}
const {GNAdventure:A,GNAdventureWorld:W}=window;
function setup(world='forest',count=2){
  const players=[],sounds=[];
  const g={time:0,players,seed:145,settings:{mode:'adventure',world,prank:'coop'},
    score(p,n){p.score+=n;},sound(k){sounds.push(k);}};
  const mode=window.GNPartyModes.adventure(g);
  for(let i=0;i<count;i++){
    const p={id:'p'+i,name:'小兔'+i,dx:0,dy:0,score:0,resting:false};
    players.push(p);mode.join(p);
  }
  function run(n=1){for(let i=0;i<n;i++){g.time+=1/60;mode.step(1/60);}}
  run();
  return {g,players,sounds,map:mode.scene().map,off:mode.scene().off,run,...mode};
}

test('all eight courses and their secret routes reconstruct identically on the phone',()=>{
  const all=new Set(),visitors=new Set();
  for(const name of Object.keys(A.worlds))for(const seed of [0,145,5821])for(const zone of [1,2,11]) {
    const m=A.course(seed,zone,name,1,0);
    assert.deepEqual(m,A.course(seed,zone,name,1,0));
    assert.equal(m.stars.length,3);
    assert.equal(m.secrets.length,3);
    assert.equal(m.gifts.length,5);
    assert.ok(m.gifts.some(x=>x.y>295&&x.x<870&&x.item>=6));
    assert.ok(m.gifts.some(x=>x.x>=m.sections[5].x));
    for(const f of m.foes)all.add(f.kind);
    for(const s of m.secrets)visitors.add(s.kind);
    for(const star of m.stars){
      assert.ok(!m.blocks.some(b=>Math.abs(star.y-b.y)<13&&star.x>=b.x&&star.x<b.x+b.w),
        name+' '+JSON.stringify(star));
    }
  }
  assert.equal(all.size,8);assert.equal(visitors.size,8);
});

test('a crouching visitor opens a real upper path for followers and crystals pay the whole party once',()=>{
  const {players:[p,q],map,run,off,sounds}=setup();
  const s=map.secrets[0];
  Object.assign(p,{x:s.x,y:s.y,ground:-1,dy:1});
  run(2);assert.ok(off.has('h0'));
  const first=map.blocks.find(b=>b.secret===0);
  Object.assign(q,{x:first.x+30,y:first.y-1,vy:120,ground:-1});
  run();assert.equal(q.ground,map.blocks.indexOf(first));
  const star=map.stars[0],a=q.score;
  Object.assign(p,{x:star.x,y:star.y+21,ground:-1,dy:0,vy:0});run();
  assert.ok(off.has('s0'));assert.ok(q.score>a);
  run(6);assert.equal(sounds.filter(x=>x==='crystal').length,1);
});

test('equipment creates bounded shared surfaces and expiration removes both art and collision',()=>{
  const {players,map,control,g,run,snapshot}=setup();
  const p=players[0];
  for(let i=0;i<6;i++){p.x=210+i*228;p.pack=9;assert.ok(control(p,'item'));}
  const d=snapshot(true);
  assert.equal(d.worldState.u.length,12);
  const copy=A.course(g.seed,1,'forest',1,0);
  W.unpack(copy,JSON.parse(JSON.stringify(d.worldState)),players);
  for(let i=0;i<12;i++){
    assert.equal(copy.blocks[copy.supportBase+i].x,map.blocks[map.supportBase+i].x);
  }
  run(380);const after=snapshot(true);
  W.unpack(copy,after.worldState,players);
  assert.equal(after.worldState.u,undefined);
  assert.ok(copy.blocks.slice(copy.supportBase).every(b=>b.x<0));
  assert.equal(snapshot(false).worldState,undefined);
});

test('a cloak permits a real airborne jump once and lightning gives a separate dash',()=>{
  for(const item of [6,11,12]){
    const {players:[p],control,run}=setup();
    p.pack=item;control(p,'item');
    control(p,'a');run(13);control(p,'upA');
    const before=p.vy;control(p,'a');run();
    if(item===11)assert.ok(p.vx>460);
    else assert.ok(p.vy<before-100);
    if(item===6){run(5);control(p,'upA');const lock=p.morph;control(p,'a');assert.equal(p.morph,lock);}
  }
});

test('frozen creatures are solid platforms, expire and return to the patrol',()=>{
  const {players:[p],map,off,control,run}=setup();
  const f=map.foes[0];p.x=f.x-25;p.y=f.y;p.pack=7;
  control(p,'item');assert.ok(off.has('ice0'));assert.ok(f.state);
  const a=W.enemy(f,.5),b=W.enemy(f,1);assert.equal(a.x,b.x);
  assert.ok(map.support.some(u=>u.kind==='ice'&&u.w===62));
  run(320);assert.equal(f.state,null);assert.ok(!off.has('ice0'));
});

test('all eight pursuits have warning, movement and a bounded end, replicated to the phone',()=>{
  for(const world of Object.keys(A.worlds)){
    const {players:[p],g,map,run,off,scene,snapshot}=setup(world);
    Object.assign(p,{x:map.rushX+10,y:158,ground:-1});
    run(2);
    const t=scene().time;
    assert.equal(W.special(map,t,off).phase,'warn');
    assert.equal(W.special(map,t+2,off).phase,'run');
    assert.equal(W.special(map,t+40,off).phase,'end');
    const copy=A.course(g.seed,1,world,1,0);
    W.unpack(copy,snapshot(true).worldState,[]);
    assert.ok(Math.abs(W.special(copy,t+2,off).x-W.special(map,t+2,off).x)<1);
  }
});

test('the five original box slots include a cooperative prize and a later pickup',()=>{
  const {map}=setup();
  assert.ok(map.gifts.some(g=>g.x===map.flags[1].x+296));
  assert.ok(map.gifts.some(g=>g.x>map.sections.at(-1).x));
});

test('rejoining preserves the unspent item and never renews the buff timer',()=>{
  const {players,map,g,control,join,leave,run,snapshot}=setup();
  const p=players[0],box=map.gifts.find(b=>b.x<870);
  p.x=box.x;run(2);assert.equal(p.pack,box.item);
  const rejoin=()=>{
    leave(p);players.splice(players.indexOf(p),1);
    const next={id:p.id,score:p.score,name:p.name,dx:0,dy:0,resting:false};
    players.push(next);join(next);return next;
  };
  const a=rejoin();assert.equal(a.pack,box.item);assert.ok(a.visits.has('g'+map.gifts.indexOf(box)));
  control(a,'item');run(10);
  const compact=snapshot(false);
  assert.equal(compact.actors[1].length,5);
  assert.equal(compact.power[1],box.item);assert.ok(compact.ttl[1]>0);
  leave(a);players.pop();g.time+=9;players.push(p);join(p);
  assert.equal(p.power,0);assert.equal(p.pack,0);
});

test('a rope carries idle feet at the drawing coordinates and a lift needs an upward input',()=>{
  const {players:[p],map,run,scene}=setup();
  const i=map.blocks.findIndex(b=>b.type==='rope'),b=map.blocks[i];
  const t=scene().time;
  Object.assign(p,{ground:i,x:W.xAt(b,t)+b.w/2,y:A.yOf(b,t)});
  run(10);
  assert.equal(p.ground,i);
  assert.ok(Math.abs(p.x-(W.xAt(b,scene().time)+b.w/2))<1);
  for(const name of ['stars','factory']){
    const room=setup(name),q=room.players[0];
    Object.assign(q,{x:room.map.fields[0].x,y:260,vy:30,ground:-1,dy:-1});
    room.run(8);assert.ok(q.y<251);assert.ok(q.vy<0);
  }
});

test('the warning locks to a player and the shared trajectory survives serialization',()=>{
  const {players:[p],map,run,scene,snapshot,g,players}=setup('sky');
  const bee=map.foes.find(f=>f.kind==='bee');
  Object.assign(p,{x:bee.x+72,y:bee.y-81,ground:-1});
  run(2);
  assert.ok(bee.intent);
  const copy=A.course(g.seed,1,'sky',1,0);
  W.unpack(copy,JSON.parse(JSON.stringify(snapshot(true).worldState)),players);
  const f=copy.foes[bee.index];
  const at=scene().time+.28;
  assert.equal(W.enemy(f,at).phase,'warn');
  assert.equal(W.enemy(f,at+1).phase,'active');
  assert.ok(Math.abs(W.enemy(f,at+1).x-W.enemy(bee,at+1).x)<1);
});

test('an opening power is available once to all twenty players even on the same tick',()=>{
  const {players,map,run,control}=setup('beach',20);
  const gift=map.gifts[map.starter];
  for(const p of players)Object.assign(p,{x:gift.x,y:352,ground:0});
  run(2);
  for(const p of players){assert.equal(p.pack,gift.item);assert.ok(control(p,'item'));}
  run(10);
  assert.ok(players.every(p=>!p.pack&&(p.flags&4096)));
});

test('twenty concurrent powers and their platforms stay under the direct scene limit',()=>{
  const {players,control,run,snapshot}=setup('beach',20);
  for(const [i,p] of players.entries()){p.pack=6+(i%8);control(p,'item');}
  run(3);
  const d=snapshot(true);
  assert.equal(d.worldState.u.length,12);
  assert.ok(Buffer.byteLength(JSON.stringify(d))<16384);
  assert.equal(d.cool.length,20);
});
