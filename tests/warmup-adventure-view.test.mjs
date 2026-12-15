import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function stage() {
  let clock=1000, paint, scene, state, viewport, timer;
  const ctx={document:{hidden:false}, performance:{now:()=>clock}, devicePixelRatio:1,
    requestAnimationFrame(fn){paint=fn;return 1;}, cancelAnimationFrame(){paint=null;},
    setTimeout(fn){timer=fn;return 1;},clearTimeout(){timer=null;},Image:class {},
    GNAdventureArt(_,s,v){scene=s;viewport=v;}};
  ctx.window=ctx;
  for(const file of ['adventure','adventure-view']){
    runInNewContext(readFileSync(new URL('../shared/components/bubble-battle/'+file+'.js', import.meta.url),'utf8'),ctx);
  }
  const canvas={clientWidth:844,clientHeight:390,closest:()=>null,getContext:()=>({setTransform(){}})};
  const who={id:'me',characterId:'rabbit',name:'小兔'};
  const key={gameId:'g',serial:1,version:1,leader:'tv',epoch:1};
  const battle={...key,rows:[who],mode:'play',settings:{mode:'adventure',world:'forest'}};
  const ai=ctx.GNAdventureView(canvas,()=>'/rabbit.webp',info=>{state=info;});
  const actor={...who,dx:0,dy:0,score:0,facing:1,resting:false};
  const g={time:0,seed:9,settings:battle.settings,players:[actor],score(){}};
  const engine=ctx.GNPartyModes.adventure(g);
  engine.join(actor);
  function run(frames){for(let i=0;i<frames;i++){g.time+=1/60;engine.step(1/60);}}
  run(2);
  function packet(extra){return structuredClone({...key,adventure:1,...engine.snapshot(true),...extra});}
  function draw(ms=17){
    clock+=ms;paint(clock);
    const p=scene.players[0];
    return {x:p.x,y:p.y,pose:p.pose,flags:p.flags,viewport};
  }
  ai.sync(battle,who.id,true);
  ai.receive(packet());
  const start=draw();
  function input(k,q=1,h,x=0){
    const stamp={s:'local',q,h,at:clock};
    ai.input(k,x,0,stamp);
    return {...stamp,x,y:0};
  }
  return {ai,battle,actor,g,engine,run,packet,draw,input,start,scene:()=>scene,timeout:()=>timer(),state:()=>state};
}

test('phone replays pending stick input up to a teammate, then clears them on a jump',()=>{
  const {ai,actor,g,engine,run,packet,draw,input,start}=stage();
  const other={id:'fox',dx:0,dy:0,score:0,facing:-1,resting:false};
  g.players.push(other);engine.join(other);
  other.x=actor.x+44;run(1);
  ai.receive(packet());draw();
  input('move',1,undefined,100);
  for(let i=0;i<9;i++){
    const p=draw(17);
    assert.ok(p.x<=other.x-37);
  }
  assert.equal(other.x,start.x+44);
  input('a',2,undefined,100);
  let p;
  for(let i=0;i<8;i++)p=draw(17);
  assert.ok(p.y<start.y-40&&p.x>start.x+8);
});

test('predicted carrier and passenger stay attached until the authoritative release',()=>{
  const {ai,actor,g,engine,run,packet,draw,input,scene}=stage();
  const other={id:'fox',dx:0,dy:0,score:0,facing:-1,resting:false};
  g.players.push(other);engine.join(other);
  other.x=actor.x+40;
  run(120);assert.ok(engine.control(actor,'c',{}));run(14);
  const held=packet();assert.deepEqual(held.pairs,[[0,1]]);
  ai.receive(held);draw();
  input('move',1,undefined,100);
  for(let i=0;i<7;i++){
    draw();
    const [base,rider]=scene().players;
    assert.equal(base.x,rider.x);
    assert.ok(Math.abs(base.y-rider.y-45)<.01);
  }
  actor.dx=1;assert.ok(engine.control(actor,'c',{}));run(4);
  const release=packet();assert.equal(release.pairs,undefined);
  ai.receive(release);draw();
  assert.equal(scene().players[1].pose,'tumble');
  assert.ok(scene().players[1].x>scene().players[0].x);
});

for(const delay of [3,15,18,21,30])
test('delayed joystick echoes preserve motion and stop at '+Math.round(delay*1000/30)+'ms RTT',()=>{
  const {ai,actor,run,draw,g,packet,input,start}=stage();
  const sent=new Map(),returning=new Map();
  let last=start,back=0,ack=null;
  for(let i=0;i<104;i++){
    // Same delay on each leg with 15 Hz TV snapshots. Hold for 450ms
    // with a 300ms stick refresh and then release.
    if(i===0||i===18||i===27)sent.set(i+delay,input('move',sent.size+1,undefined,i===27?0:100));
    const e=sent.get(i);
    if(e){
      actor.dx=e.x/100;
      ack=[e.s,e.q,Math.round(g.time*1000),1];
    }
    run(1);
    if(i%4===0)returning.set(i+delay,packet({ack:[ack]}));
    if(returning.has(i))ai.receive(returning.get(i));
    const pos=draw(1000/60);
    back=Math.max(back,last.x-pos.x);
    last=pos;
  }
  assert.ok(last.x>start.x+45);
  assert.ok(back<6,'largest single-frame rollback '+back);
  assert.ok(Math.abs(last.x-actor.x)<2,'must settle at the TV position');
});

test('a changed TV clears the previous view and accepts the new first frame only',()=>{
  const {ai,packet,draw,battle,state}=stage();
  ai.receive(packet({q:9000}));draw();
  ai.sync({...battle,leader:'next'},'me',true);
  assert.equal(state().ready,false);
  ai.receive(packet({q:9001}));
  assert.equal(state().ready,false);
  ai.receive(packet({q:1,leader:'next'}));
  draw();assert.equal(state().ready,true);
});

test('delayed grounded packets cannot cancel an unacknowledged long jump',()=>{
  const {ai,start,input,packet,draw,g,engine,actor,run}=stage();
  const event=input('a');
  let prior=start;
  for(let frame=1;frame<=12;frame++){
    if(frame%4===0)ai.receive(packet({ack:[['different',99,20,1]]}));
    const curr=draw();
    assert.ok(curr.y<=prior.y+1,'rewound at frame '+frame);
    prior=curr;
  }
  assert.ok(start.y-prior.y>70);
  const at=Math.round(g.time*1000);
  engine.control(actor,'a',event);
  run(3);
  const received=packet({ack:[['local',1,at,1]]});
  ai.receive(received);
  const first=draw();
  assert.ok(first.y<=prior.y+1);
  assert.equal(ai.latency().returning.n,1);
  assert.equal(ai.latency().local.n,1);
  assert.ok(ai.latency().local.p50<=20);
  assert.ok(ai.latency().returning.p50>200);
  ai.receive(received);draw();
  assert.equal(ai.latency().returning.n,1);
});

test('a targeted direct packet corrects a rejected press and ignores older cloud frames',()=>{
  const {ai,start,input,packet,draw,g}=stage();
  const stale=packet();
  input('a');
  assert.ok(draw(34).y<start.y-5);
  const now=packet();
  now.own=[0,now.motion[0],['local',1,Math.round(g.time*1000),0]];
  delete now.motion;
  ai.receive(now);ai.receive(stale);
  assert.equal(draw(40).y,start.y);
  assert.equal(ai.latency().returning.n,1);
});

test('held time controls predicted height, even before the first return packet',()=>{
  function height(hold){
    const {input,draw,start}=stage();
    input('a');
    let top=start.y;
    for(let i=1;i<=24;i++){
      if(i===hold)input('upA',2,(i-1)*17);
      top=Math.min(top,draw().y);
    }
    return start.y-top;
  }
  assert.ok(height(2)<46);
  assert.ok(height(20)>100);
});

test('rescue, version changes and disconnection cannot replay a stale jump',()=>{
  const {ai,start,input,packet,draw,timeout,state,battle}=stage();
  input('a');draw();
  const bubble=packet();bubble.actors[0][1]=8;
  ai.receive(bubble);
  assert.equal(draw().flags,8);
  ai.receive(packet());
  assert.equal(draw().y,start.y);
  input('a',2);draw();
  ai.sync({...battle,version:2},'me',true);
  ai.receive(packet({version:2}));assert.equal(draw().y,start.y);
  timeout();assert.equal(state().ready,false);
  ai.stop();
});

test('boss views show the full arena, with the goal and next checkpoint from TV',()=>{
  const {ai,packet,draw,state}=stage();
  ai.receive(packet({bid:5,b:[850,352,3,3,0,500,1,0,0,0,-1],phase:'boss',bait:'me',remaining:5}));
  const {viewport:v}=draw();
  assert.ok(v.left<=0&&v.left+v.width>=1024);
  assert.ok(state().goal);
  assert.equal(state().boss,true);
});
