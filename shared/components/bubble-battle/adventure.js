/* Side-scrolling warm-up. The TV owns authoritative physics. A phone can
   replay its owner's motion on the same terrain, never awards or interactions.
   Coordinates are world pixels, player y is the sole of the foot. */
(function (window) {
  'use strict';
  const modes = window.GNPartyModes = window.GNPartyModes || {};
  const W = window.GNAdventureWorld;
  const worlds = {forest:'精靈森林',beach:'熱帶海岸',snow:'雪山小鎮',lava:'熔岩洞穴',
    sky:'天空王國',candy:'甜品樂園',stars:'星空夢境',factory:'玩具工廠'};
  const items = ['', '護盾', '飛靴', '磁石', '愛心', '水果', '羽毛斗篷', '冰晶', '巨型果實', '泡泡手套', '魔法種子', '雷電鞋', '旋風帽', '變身果'];
  const chats = ['', '救命啊！','等埋我！','跟住我！','拋我上去！','一齊跳！','多謝！',
    '你做咩呀！','唔好推我！','我錯咗啦！','哈哈哈！','再嚟一次！','你等住！'];
  const bosses = ['果凍山王','貪食小熊','齒輪章魚','風暴巨鳥','滾石巨像'];
  const goals = ['跳上頭頂 或 B 近身撞擊','執水果靠近小熊 或 B 拋出','踩亮四個開關 或 B 遠端開掣','跳上鳥背 或 B 向前飛石','被點名靠牆跳 · 隊友按 B 撐盾'];
  const switchesX=[110,320,704,915];
  const poses = ['idle','run','dash','dodge','jump','kick','cast','hit','win','fall','guard',
    'duck','push','carry','toss','carried','slide','drop','charge','bubble','tumble','climb','land','walk','rescue','use','wave','escape','sprint','brake','leap','jog',
    'peek','balance','fear','slam','highfive','float','burst','transform'];
  const clamp = (v,lo,hi)=>Math.max(lo,Math.min(v,hi));
  const near = (p,x,y,r)=>Math.hypot(p.x-x,p.y-y)<=r;
  const alive = p=>!p.bubble && !p.resting;
  const order = Object.keys(worlds);

  function course(seed, zone, theme, level, boss) {
    let v = (seed ^ Math.imul(zone,0x9e3779b9)) >>> 0;
    const rand = n=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return Math.floor(n*v/4294967296);};
    // Rotate every biome once per cycle. Keep terrain RNG independent so
    // phones can reconstruct from the selected world without rerolling it.
    const cycle = Math.floor((zone-1)/order.length);
    const stride = 1 + 2 * (((seed >>> 4) + cycle) & 3);
    const start = cycle ? (Math.imul(cycle, 5) + seed) >>> 0 : 0;
    const world = order.includes(theme) ? theme : order[(start+(zone-1)*stride)%order.length];
    const blocks=[], coins=[], gifts=[], foes=[], flags=[], branches=new Map();
    function block(x,y,w,type='land',travel=0) {
      blocks.push({x,y,w,type,travel,phase:rand(31)*.2});
    }
    const addCoin=(x,y)=>coins.push({x,y});
    if (boss) {
      block(0,352,1024);
      block(70,248,147,'ledge');block(808,248,147,'ledge');
      if (boss===4) {block(270,213,132,'lift',32);block(615,213,132,'lift',32);}
      for (let i=0;i<5;i++) gifts.push({x:88+i*212,y:315,item:boss===2?5:i%2?1:4});
      return {seed,blocks,coins,gifts,foes,flags,branches,end:1024,world,zone,level,boss};
    }
    // Each trail has its own rhythm. The lower route is always passable with
    // a normal jump. Longer chains of ledges reward taking the upper route.
    const trails={
      forest:  ['grove','stairs','boughs','ford','lifts','ridge'],
      beach:   ['pier','ford','lifts','grove','isles','boughs'],
      snow:    ['ridge','boughs','pier','stairs','ford','isles'],
      lava:    ['stairs','lifts','ridge','isles','pier','springs'],
      sky:     ['boughs','springs','lifts','pier','stairs','boughs'],
      candy:   ['springs','grove','stairs','boughs','isles','springs'],
      stars:   ['isles','boughs','lifts','springs','pier','ridge'],
      factory: ['works','stairs','lifts','grove','ridge','works']
    };
    const route=trails[world].slice(), sections=[];
    if(zone>1){
      const a=1+rand(4), b=1+rand(4);
      [route[a],route[b]]=[route[b],route[a]];
    }
    let edge=870, ground=352;
    const coinsOver=(x,y,n,step=41)=>{for(let i=0;i<n;i++)addCoin(x+i*step,y-32);};
    function road(w,y,gap=0,type='land'){
      // Leave a broad landing after each gap. The hanging coins trace a
      // standing-speed arc so even first-time players see when to jump.
      const gapWidth=gap?gap+level*11:0;
      const x=edge+gapWidth;
      if(gapWidth){
        for(let i=1;i<=3;i++) {
          const f=i/4;
          addCoin(edge-49+(98+gapWidth)*f,ground+(y-ground)*f-30-80*Math.sin(Math.PI*f));
          coins.at(-1).guide=true;
        }
      }
      if(world==='beach'&&gapWidth>=60)block(edge+5,346,gapWidth-10,'tide',39);
      block(x,y,w,type);
      edge=x+w;ground=y;return x;
    }
    function shelf(x,y,w,type='ledge',travel=0){
      block(x,y,w,type,travel);
      if(type!=='lift')coinsOver(x+w/2-21,y,2,42);
    }
    function bell(x,y){
      // Resonant blocks respond to jumps from underneath and remain usable
      // as stepping stones after the first player rings them.
      block(x,y,46,'bell');
    }
    function enemy(x,y,w) {foes.push({x,y,w,phase:rand(31)*.2});}
    function prize(x,y){if(gifts.length<5)gifts.push({x,y:y-39,item:1+rand(4)});}
    // Three tiers keep the initial twenty nameplates separate.
    block(0,352,870);
    block(125,world==='forest'?286:248,524,'ledge');
    block(201,world==='forest'?180:144,402,'ledge');
    if(world==='forest'){
      // Keep the coin trail away from all twenty initial footprints.
      for(let i=0;i<4;i++)addCoin(662+48*i,185-49*Math.sin(Math.PI*i/3));
    }
    for(let i=0;i<3;i++)addCoin(673+i*51,264-38*Math.sin(i*Math.PI/3));
    flags.push({x:20,y:352});
    for(const [index,kind] of route.entries()){
      const first=index===0, gap=first?36:44+rand(19);
      let x;
      sections.push({kind,x:edge});
      switch(kind){
        case 'grove':
          x=road(630,344,gap);
          bell(x+105,236);shelf(x+188,236,112,world==='forest'?'branch':'ledge');
          shelf(x+355,151,157);bell(x+534,236);
          coinsOver(x+163,344,3);prize(x+427,344);
          x=road(465,311,57);enemy(x+95,311,242);
          if(world==='forest')shelf(x+117,222,170,'lift',20);
          else shelf(x+117,222,170,'crumb');
          break;
        case 'stairs':
          x=road(561,348,gap);
          // A staggered climb leads to an elevated crossing. The wide
          // ground below lets a missed step become a second attempt.
          shelf(x+69,272,96);shelf(x+209,198,100);
          shelf(x+355,123,148);bell(x+444,240);
          x=road(530,285,62);
          shelf(x-28,151,195);shelf(x+277,202,121,'crumb');
          coinsOver(x+64,285,3);enemy(x+242,285,186);prize(x+68,151);
          break;
        case 'boughs':
          x=road(418,344,gap);
          shelf(x+55,256,109);shelf(x+243,179,164);
          coinsOver(x+229,344,3);
          x=road(381,337,71);
          shelf(x-8,174,152,'crumb');shelf(x+221,147,127);
          enemy(x+66,337,225);prize(x+288,147);
          x=road(348,304,62);
          shelf(x,196,188);bell(x+254,196);
          break;
        case 'ford':
          x=road(390,326,gap);
          shelf(x+102,238,155);prize(x+292,326);
          x=road(310,353,58,'bridge');
          x=road(282,313,54);bell(x+98,205);
          x=road(378,348,73);enemy(x+80,348,228);
          shelf(x+136,256,116,'crumb');
          break;
        case 'pier':
          x=road(362,345,gap);
          shelf(x+96,267,154);bell(x+177,162);
          x=road(594,326,52,'bridge');
          shelf(x+35,213,135);shelf(x+274,167,130,'lift',30);
          shelf(x+483,206,119);prize(x+535,206);
          coinsOver(x+52,326,4);enemy(x+320,326,186);
          x=road(300,343,50);coinsOver(x+105,343,3);
          break;
        case 'lifts':
          if(world==='sky'){x=road(268,353,gap,'wind');road(200,353);}
          else x=road(468,353,gap);
          shelf(x+71,263,142,'lift',28);shelf(x+278,198,155);
          x=road(339,309,64);enemy(x+78,309,165);
          shelf(x,176,141,'lift',48);shelf(x+216,133,126);prize(x+280,133);
          x=road(world==='forest'?480:396,348,84);shelf(x+44,222,141,'lift',36);
          // Keep a full braking distance between a bell landing and the next pit.
          bell(x+194,239);
          break;
        case 'springs':
          x=road(590,349,gap,'spring');
          shelf(x+143,185,200);shelf(x+435,141,122,'crumb');prize(x+230,185);
          coinsOver(x+189,349,4);bell(x+413,242);
          x=road(591,327,56,'spring');
          shelf(x+158,161,170);shelf(x+302,229,130);
          enemy(x+272,327,224);
          break;
        case 'isles':
          x=road(325,326,gap);bell(x+144,210);prize(x+239,326);
          x=road(245,292,63);shelf(x+64,197,130);
          x=road(239,257,67);shelf(x+21,167,132,'crumb');
          x=road(388,326,83);coinsOver(x+22,326,3);enemy(x+189,326,131);
          break;
        case 'works':
          x=road(475,348,gap,'belt');blocks.at(-1).dir=1;
          shelf(x+86,263,112);bell(x+278,232);prize(x+398,348);
          x=road(320,310,64);shelf(x+86,205,164,'lift',25);
          x=road(466,345,76,'belt');blocks.at(-1).dir=-1;
          shelf(x+44,216,192);enemy(x+164,345,208);
          break;
        case 'ridge':
          if(world==='lava'){x=road(268,352,gap);road(154,352,0,'vent');road(254,352);}
          else x=road(676,352,gap);
          if(world==='snow'){
            block(x+258,352,200,'slope');blocks.at(-1).drop=-44;
            block(x+458,308,200,'slope');blocks.at(-1).drop=44;
          }
          block(x+145,285,63,'wall');
          shelf(x+255,213,114);shelf(x+435,159,153);
          coinsOver(x+310,352,4);prize(x+514,159);
          x=road(571,307,60);bell(x+131,193);
          enemy(x+255,307,227);shelf(x+333,216,139,'crumb');
          break;
      }
      // One team prize per stretch. The ordinary trail is personal.
      coins.at(-1).rare=true;
      if(index%2===1&&index<route.length-1){
        // A full party needs room to restart side by side at a flag.
        x=road(828,352,35);
        flags.push({x:x+101,y:352});coinsOver(x+174,352,5);coinsOver(x+565,352,6);
      }
    }
    if(world==='forest'){
      // A reward route above the checkpoint, with a clear lower bypass.
      const tree=flags[1];
      shelf(tree.x+48,258,121,'branch');
      shelf(tree.x+219,113,148);
      // Catch a solo branch jump before the next gap. The higher route
      // requires the extra lift from a teammate.
      shelf(tree.x+300,277,119);
      // Reserve the fifth box even if the first five sections have prizes.
      if(gifts.length===5)gifts.pop();
      prize(tree.x+296,113);
    }
    const final=road(834,332,48);
    if(world==='forest')shelf(final+354,248,159,'canopy');
    for(let i=0;i<7;i++)addCoin(final+70+i*58,300-91*Math.sin(i*Math.PI/6));
    const map={seed,blocks,coins,gifts,foes,flags,branches,sections,end:final+618,world,zone,level,boss:0};
    return W?W.build(map):map;
  }
  function solid(b,i,off){
    return !off.has('b'+i)&&(b.type!=='secret'||off.has('h'+b.secret))&&
      (b.type!=='teamBridge'||off.has('bridge'));
  }
  function surface(b,x,t) {
    return b.type==='slope'?b.y+b.drop*clamp((x-b.x)/b.w,0,1):yOf(b,t);
  }
  const hot=(b,t)=>(t+b.phase)%2.8<.86;
  const wind=(b,t)=>Math.sin(t*2.1+b.phase)*86;
  const jumpFrame=vy=>clamp((vy+575)*.48,38,514);
  function yOf(b,t) {
    if(b.type==='rope')return b.y+Math.cos(t*3.10+2*b.phase)*8;
    return b.y+(b.travel ? b.travel*Math.sin(t*1.55+b.phase):0);
  }
  function foeX(f,t) { return f.x+f.w*(.5+.47*Math.sin(t*1.55+f.phase)); }
  function levelOf(settings){return settings.difficulty==='easy'?0:settings.difficulty==='hard'?2:1;}
  const moving=p=>Math.abs(p.dx)>.12;
  function matches(press,e) {
    return !press||!e||!press.s||(e.s===press.s&&e.q>press.q);
  }
  function hold(p,e) {
    if(!e||!p||!p.s||e.s!==p.s||!(e.q>p.q))return 0;
    const ms=Number.isFinite(e.h)?e.h:e.ts>p.ts&&p.ts>0?e.ts-p.ts:0;
    return clamp(ms,0,1300)/1000;
  }
  function jump(p,key,t,e) {
    if(key==='upA'){
      if(!matches(p.pressA,e))return false;
      const duration=hold(p.pressA,e);
      p.pressA=null;
      // A press and release may have arrived in the same ordered batch.
      // Keep the original interval, never extend it from receipt time.
      p.releaseAt=(p.jumpAt||0)+Math.min(.58,duration);
      if(p.releaseAt<=t+1e-6)p.downA=false;
      p.stompHeld=false;
      return true;
    }
    if(key!=='a'||(p.downA&&t-p.jumpAt<.6))return false;
    p.downA=p.stompHeld=true;p.pressA=e;p.jumpAt=t;
    p.buffer=t+.14;p.releaseAt=Infinity;
    return true;
  }
  // Millisecond offsets use the same simulation clock as the full snapshot.
  // Drop the unused tail for idle and ordinary running actors.
  const timers=['coyote','jumpAt','takeoff','buffer','releaseAt','locked','slide','wallUntil','turnLock','climb','brake',
    'specialAt','specialUntil','glide','dashTo','morph','powerEnd'];
  function motionState(p,t){
    const bits=(p.downA?1:0)|(p.dig?2:0)|(p.chargeStart!=null?4:0)|(p.stompHeld?8:0);
    const a=[p.ground,Math.round(p.dx*100),Math.round(p.dy*100),bits,
      Math.round((p.runup||0)*60),Math.round(p.catchup||0),p.wall||0];
    for(const k of timers){
      const v=p[k]-t;
      a.push(Number.isFinite(v)&&(v>0||(k==='specialAt'&&p.specialAt>0&&p.specialUntil>t)||((k==='jumpAt'||k==='takeoff')&&v>-.6&&p.downA))?Math.round(v*1000):0);
    }
    while(a.length>1&&!a.at(-1))a.pop();
    return a;
  }
  function restore(p,a,t){
    if(!a)return p;
    p.ground=a[0];p.dx=(a[1]||0)/100;p.dy=(a[2]||0)/100;
    p.thrown=!!(p.flags&THROWN);
    p.stompHeld=!!(a[3]&8);p.downA=!!(a[3]&1);p.dig=!!(a[3]&2);p.carrying=!!(p.flags&2);
    p.chargeStart=a[3]&4?t-(p.charge||0)*.8:null;
    p.runup=(a[4]||0)/60;p.catchup=a[5]||0;p.wall=a[6]||0;
    timers.forEach((k,i)=>{p[k]=a[7+i]?t+a[7+i]/1000:0;});
    if(p.downA&&!p.jumpAt)p.jumpAt=t;
    if(p.downA&&!p.takeoff)p.takeoff=t;
    if(p.downA&&!p.releaseAt)p.releaseAt=Infinity;
    return p;
  }
  function fly(p,vy){
    p.ground=-1;p.vy=vy;p.coyote=-1;p.buffer=0;p.dig=false;
  }
  // The same body test is used by the host and by phone input replay.
  // Limit only this runner's inward step: walking into a crowd must not
  // push another player over an edge. A jumper can land on a teammate,
  // walk off or jump again without registering a terrain pickup.
  const BODY=38, HEIGHT=40, LIFT=.18, LOWER=1<<17, THROWN=1<<18;
  function contacts(p,oldX,oldY,t,others,ahead){
    const tall=p.rider||p.carrying;
    p.onHead=false;
    for(const q of others){
      if(q===p||q.id===p.id)continue;
      const remote=ahead!=null;
      if(remote ? q.flags&(1|4|8|2048|LOWER|THROWN) :
        !q.ready||q.resting||q.lifted||q.bubble||q.finished||q.lower||q.thrown)continue;
      const x=remote?q.tx+q.vx*ahead:q.x;
      if(Math.abs(x-p.x)>=BODY)continue;
      const y=remote?q.ty+q.vy*ahead:q.y;
      const top=y-HEIGHT-((remote?q.flags&2:q.rider)?45:0);
      if(p.y<top||p.y-y>=HEIGHT+(tall?45:0))continue;
      if(oldY<=top+.5&&p.vy>=0&&p.ground<0){
        p.y=top;p.vy=0;p.dig=false;p.onHead=true;p.coyote=t+.115;p.thrown=false;
        continue;
      }
      // A throw clears the carrier and nearby runners. A descending
      // passenger can still land on a teammate instead of inside them.
      if(p.thrown)continue;
      // Also allow a just-rescued or released pair to separate normally.
      const side=Math.sign(x-oldX);
      if(side*(p.x-oldX)<=0)continue;
      p.x=side>0?Math.max(oldX,x-BODY):Math.min(oldX,x+BODY);
      p.vx=side*Math.max(0,Math.min(p.vx*side,(q.vx||0)*side));
      p.runup=0;p.sprint=false;
    }
  }
  // Shared, deterministic step. The actor is the only writable input;
  // the TV consumes terrain events after the step, the phone never scores.
  function advance(p,map,off,t,age,boss,others,ahead) {
    const dt=1/60, oldY=p.y, oldX=p.x, was=p.ground, grounded=was>=0;
    const riding=p.rider||p.carrying, under=map.blocks[was];
    p.bell=p.broken=-1;p.landed=false;
    const locked=p.locked>t;
    if(!locked&&moving(p)&&p.turnLock<=t)p.facing=Math.sign(p.dx);
    if(grounded){
      p.coyote=t+.115;
      if(under.travel)p.y=yOf(under,age);
    }
    if(p.buffer>t&&!locked){
      if(grounded||p.coyote>t){
        fly(p,riding?-485:p.power===2?-598:-546);
        p.takeoff=t;
      }else if(p.wall && p.wallUntil>t){
        p.vx=-p.wall*248;p.facing=-p.wall;
        fly(p,-540);p.locked=t+.15;p.climb=t+.3;p.takeoff=t;p.wall=0;
      }
    }
    if(p.downA&&(t-p.jumpAt>.58 || t>p.releaseAt+1e-6))p.downA=false;
    const crouch=p.dy>.59;
    if(grounded&&crouch&&Math.abs(p.vx)>145&&p.slide<=t)p.slide=t+.32;
    p.duck=crouch&&grounded;
    if(!grounded&&crouch&&!locked&&t-(p.takeoff||0)>.18)p.dig=true;
    const reverse=p.dx*p.vx<0, braking=reverse||Math.abs(p.dx)<.12;
    if(!locked&&grounded&&braking&&Math.abs(p.vx)>145&&!(p.brake>t)){
      p.brake=t+.18;
    }
    const full=Math.abs(p.dx)>=.94&&!riding&&!p.duck&&!locked&&p.chargeStart==null;
    p.runup=full&&!reverse?Math.min(.55,(p.runup||0)+dt):0;
    p.sprint=p.runup>.38;
    if(!locked){
      const drive=215+29*clamp((p.runup-.30)/.22,0,1);
      const speed=(riding?143:p.power===2?280:p.duck?72:drive)*(p.chargeStart!=null ? .65 : 1);
      const catchup=p.dx>0?(p.catchup||0):0;
      const targetVX=p.dx*speed+catchup;
      const ice=grounded&&map.world==='snow';
      const rate=!grounded?8.8:ice?(braking?6:3.8):reverse?10:braking?17:15;
      if(t>p.slide)p.vx+=(targetVX-p.vx)*Math.min(1,dt*rate);
      if(braking&&!reverse&&Math.abs(p.vx)<3)p.vx=0;
      if(under&&under.type==='slope'&&!braking)p.vx+=Math.sign(under.drop)*145*dt;
      if(!grounded&&map.world==='sky')p.vx+=dt*130*Math.sin(t*1.8);
    }
    if(boss&&boss.id===4&&boss.warning)p.vx+=dt*470*Math.sign(p.x-boss.x);
    if(W&&!boss)W.move(p,map,t,age,off,fly);
    const belt=!under?0:under.type==='belt'?86*under.dir:under.type==='wind'?wind(under,age):0;
    p.x=clamp(p.x+(p.vx+belt)*dt,17,boss?1007:map.end+125);
    const gravity=map.world==='stars'?920:1260;
    // Preserve a tiny hop for an immediate release. A deliberate 50 ms
    // tap (3 ticks) clears the 66 px tutorial ledge on either screen.
    if(!p.downA&&p.vy< -258&&t-p.takeoff<.27&&!(p.climb>t)){
      const cutoff=258+87*clamp((t-p.takeoff)*20,0,1);
      p.vy=Math.max(p.vy,-cutoff);
    }
    p.vy=p.dig?738:Math.min(840,p.vy+dt*gravity);
    p.y+=dt*p.vy;
    if(under && under.type==='slope' && p.ground>=0 && p.x>=under.x && p.x<=under.x+under.w)
      p.y=surface(under,p.x,age);
    const ceiling=riding?119:74;
    if(p.y<ceiling){p.y=ceiling;p.vy=Math.max(0,p.vy);}
    if(!boss&&others)contacts(p,oldX,oldY,t,others,ahead);
    p.ground=-1;
    let height=Infinity, floor=-1;
    const lo=p.x-11, hi=p.x+11;
    map.blocks.forEach((b,i)=>{
      const left=W&&(b.type==='rope'||b.type==='raft')?W.xAt(b,age):b.x;
      if(left>hi||left+b.w<lo||!solid(b,i,off))return;
      const y=surface(b,p.x,age);
      if(b.type==='tide'&&y>366)return;
      if(b.type==='bell'&&p.vy<0&&oldY-39>=y+40&&p.y-39<y+40&&!off.has('r'+i)){
        p.bell=i;
      }
      if(b.type==='wall'&&oldY>y+4&&p.y-38<y+84){
        const side=oldX<b.x+b.w/2?1:-1;
        p.x=side===1?b.x-11:b.x+b.w+11;
        p.vx=0;p.wall=side;p.wallUntil=t+.12;
        return;
      }
      if(p.vy<0||oldY>y+(b.type==='slope'||b.type==='tide'?5:3)||p.y<y||y>=height)return;
      if((b.type==='ledge'||b.type==='crumb')&&p.dig){
        if(b.type==='crumb')p.broken=i;
        return;
      }
      height=y;floor=i;
    });
    if(floor!==-1){
      const b=map.blocks[floor];
      if(was<0)p.impactVy=p.vy;
      if(was<0&&p.vy>270){p.land=t+(p.vy<390 ? .077 : .12);p.landed=true;}
      p.y=height;p.vy=0;p.ground=floor;p.dig=false;
      if(b.type==='spring'&&p.x>b.x+24&&p.x<b.x+98&&was!==floor){
        fly(p,-673);p.takeoff=-10;
      }
      if(b.type==='vent'&&hot(b,age)){fly(p,-615);p.takeoff=-10;}
      if(b.type==='crumb'&&p.slide>t)p.broken=floor;
    }
    if(W&&!boss)W.floor(p,map,oldY,off,age,fly);
    if(p.ground>=0)p.thrown=false;
    if(p.power&&t>p.powerEnd)p.power=0;
  }
  // The preview and the real release share the same stick thresholds, lift
  // point and launch velocities. A centred stick is a put-down, never a lob.
  function launch(p,chaos){
    if(!moving(p)&&!(p.dy<-.3))return null;
    const up=p.dy<-.48;
    return {x:p.x+p.facing*26,y:p.y-46,vx:p.facing*(up?140:chaos?500:374),vy:up?-706:-390};
  }
  // Extra state fits in the existing actor mask, including controller-only
  // packets. The TV knows about consent and the per-grabber cooldown.
  const CAN_LIFT=8192, ESCAPE_SHIFT=14, DISCOVERY=1<<16;
  window.GNAdventure = {worlds,items,chats,bosses,goals,poses,course,yOf,foeX,clamp,
    jumpFrame,advance,restore,jump,surface,wind,hot,launch,CAN_LIFT,ESCAPE_SHIFT,DISCOVERY,LOWER,THROWN};

  modes.adventure = function (g) {
    let zone=1, map, phase, since, gate, camera, boss, show, stageSeed=g.seed>>>0, first='', lastFinish=0;
    let rules=g.settings||{}, lostAt=null, checkpoint=0, announced=false;
    let off=new Set(), effects=[], words=[], tick=0;

    let liveTeam=null, frameContext, refills=new Map(), waves=new Map(), records=new Map();
    const active = ()=>liveTeam||g.players.filter(p=>!p.resting);
    function ctx(){
      if(frameContext)return frameContext;
      const value={g,map,off,time:time(),effect,pay,sound,fly,impact,save,bubble,defeat,team:active()};
      if(liveTeam)frameContext=value;
      return value;
    }
    const time = ()=>g.time-since;
    function sound(kind){if(g.sound)g.sound(kind);}
    function effect(x,y,text,tone='#ffdf62'){
      if(effects.some(f=>g.time-f.t<.17&&f.text===text&&Math.abs(f.x-x)<75&&Math.abs(f.y-y)<42))return;
      effects.push({x,y,text,tone,t:g.time});
      if(effects.length>12)effects.shift();
    }
    function reward(p,n,label){
      effect(p.x,p.y-57,label||'+'+n);
      p.cheer=g.time+.42;
    }
    function pay(p,n,label) {
      if(!p.resting&&g.players.includes(p))g.score(p,n,label);
    }
    function release(p){
      p.pressA=p.pressB=null;p.stompHeld=p.downA=false;p.buffer=0;p.chargeStart=null;p.charge=0;p.dig=false;
    }
    function detach(p) {
      const up=p.lifted, down=p.rider;
      if(up){up.rider=null;p.lifted=null;}
      if(down){down.lifted=null;p.rider=null;down.vx=0;down.vy=0;down.immune=g.time+1.5;}
    }
    function landing(x,ground){
      // A put-down or rescue on a stable upper platform should not send
      // the teammate through it to a road hundreds of pixels below.
      const support=map.blocks[ground];
      if(support&&solid(support,ground,off)&&['ledge','lift','secret','teamBridge','rope','zip','raft','stream','boost'].includes(support.type)){
        return {x:clamp(x,support.x+16,support.x+support.w-16),y:yOf(support,time()),i:ground};
      }
      let pick=null, best=Infinity;
      map.blocks.forEach((b,i)=>{
        if(!solid(b,i,off)||!['land','belt','lift','spring','bridge','boost','stream','wind'].includes(b.type))return;
        const px=clamp(x,b.x+28,b.x+b.w-28),d=Math.abs(px-x);
        if(d<best){best=d;pick={x:px,y:yOf(b,time()),i};}
      });
      return pick;
    }
    // Catch-up is not a fall or a rescue. Avoid enemies, walls, missing
    // tiles, exposed edges and moving ground, even while the leader runs.
    function regroup(slot){
      const want=camera+325+((slot%5)-2)*48;
      let pick, best=Infinity;
      map.blocks.forEach((b,i)=>{
        if(!solid(b,i,off)||!['land','bridge','spring','boost','stream'].includes(b.type)||b.x>camera+850||b.x+b.w<camera+142)return;
        for(let x=b.x+34;x<=b.x+b.w-34;x+=23){
          if(x<camera+142||x>camera+850||(b.type==='spring'&&x<b.x+110))continue;
          if(map.blocks.some(w=>w.type==='wall'&&x>w.x-32&&x<w.x+w.w+32))continue;
          if(map.foes.some((f,j)=>!off.has('e'+j)&&Math.abs((W?W.enemy(f,time(),map).x:foeX(f,time()))-x)<87))continue;
          const taken=g.players.some(q=>q.ready&&alive(q)&&Math.abs(q.x-x)<BODY&&Math.abs(q.y-b.y)<HEIGHT);
          const value=Math.abs(x-want)+(taken?1200:0);
          if(value<best){pick={x,y:b.y,i};best=value;}
        }
      });
      return pick||landing(want);
    }
    function place(p,slot,joinInProgress) {
      detach(p); release(p);
      let point;
      if(boss){
        const lane=slot%2, n=Math.floor(slot/2);
        // Start clear of the four gear switches, even with a full team.
        const x=boss.id===3?(n?116+n*33:55):78+n%9*36;
        point=landing(lane?1023-x:x);
        if(n>=6)point={x:(lane?830:92)+((n-6)%4)*35,y:248,i:lane?2:1};
      } else if(joinInProgress && camera>0){
        // Spawn the first runner in front so the group can set off at once.
        const lane=(Math.min(active().length,20)+19-slot%20)%20;
        point=lostAt!=null?landing(camera+107+lane*BODY):regroup(slot);
      }
      else {
        // The front runner still gets over a second to react to the gap.
        // Rotate lanes on the next course without moving late arrivals.
        const r=(slot+(zone-1)*7)%20;
        point=r<8?{x:99+r*69,y:352,i:0}:r<15?{x:154+(r-8)*71,y:map.blocks[1].y,i:1}:
          {x:226+(r-15)*84,y:map.blocks[2].y,i:2};
      }
      Object.assign(p,{x:point.x,y:point.y,ground:point.i,vx:0,vy:0,facing:boss&&slot%2?-1:1,
        bubble:false,immune:g.time+1.6,coyote:g.time+.1,ready:true,locked:0,attack:0,
        throwAt:0,thrown:false,lower:null,lowerUntil:0,onHead:false,slide:0,kick:0,wall:0,stagger:0,land:0,cheer:0,behind:0,finished:false,
        runup:0,brake:0,sprint:false,catchup:0,stomp:0,boostUntil:0,
        rescue:0,useItem:0,greeting:0,struggle:0,turnLock:0,discoveredUntil:0,atFlag:joinInProgress&&!boss?point.x:0});
    }
    function fresh(p){
      Object.assign(p,{power:0,powerEnd:0,pack:0,nextB:0,nextC:0,talk:0,nextTalk:0,
        willing:0,lastGrab:null,grabLock:0,airBoost:0,escape:0,findTime:0});
      p.tally={coins:0,saves:0,toss:0,explore:0,teamwork:0,hits:0,guards:0};p.visits=new Set();
      p.coins=[];p.stars=0;p.rewardSave=p.nextSave=0;p.finishSlot=-1;
      resetAbilities(p);
    }
    function resetAbilities(p){
      p.specialAt=p.specialUntil=p.glide=p.morph=p.bonus=p.dashTo=0;
      p.powerAt=p.burstAt=p.highfiveAt=-10;p.impactVy=0;
      p.fruit=false;p.participated=false;p.contributed=false;p.guardRound=-1;
      p.hopAt=p.steerAt=-1;p.bossDelay=0;
    }
    function setup(next, bossId=0) {
      const entering=bossId>0;
      zone=next; phase=entering?'boss':'race'; since=g.time; gate=0; camera=0;
      show=null; first='';lostAt=null;checkpoint=0;announced=false;
      off=new Set();effects=[];words=[];refills.clear();waves.clear();records.clear();
      // A boss belongs to the current zone, including its difficulty.
      map=course(stageSeed,zone,entering?map.world:rules.world,entering?map.level:levelOf(rules),bossId);
      if(entering){
        const count=Math.max(1,active().length);
        const max=bossId===3?4:bossId===5?3:clamp(Math.ceil(count*.75)+2+map.level,4,20);
        boss={id:bossId,x:512,y:352,hp:max,max,angle:0,wave:0,warning:false,flash:0,
          switches:0,turn:0,attackAt:2.8,dir:1,charging:false,fruitAt:[0,0,0,0,0],
          stage:1,helpers:0,needed:Math.ceil(count/5),guardUntil:0,round:0,shiftUntil:0};
      }else boss=null;
      g.players.forEach((p,i)=>{
        if(!entering)fresh(p);
        else{p.pack=0;p.power=p.powerEnd=p.nextB=0;resetAbilities(p);}
        p.tumble=0;p.climb=0;
        p.entrySlot=i;place(p,i,false);
      });
    }
    function join(p){
      // Roster indices shift after a departure. Reuse the vacated spot
      // instead of placing the next arrival on top of the last player.
      const used=new Set(g.players.filter(q=>q!==p).map(q=>q.entrySlot));
      let slot=0;
      while(used.has(slot))slot++;
      p.entrySlot=slot;
      fresh(p);place(p,slot,true);
      const saved=records.get(p.id);
      if(saved){
        Object.assign(p,saved);records.delete(p.id);
        if(g.time>=p.powerEnd)p.power=p.powerEnd=0;
        if(p.finished)assemble(p);
      }
      p.name=p.name||p.nickname||'冒險家';
    }
    function leave(p){
      detach(p);
      // Rejoining the current section cannot reset consumed rewards.
      records.set(p.id,{tally:p.tally,visits:p.visits,coins:p.coins,stars:p.stars,
        contributed:p.contributed,guardRound:p.guardRound,finished:p.finished,
        pack:p.pack,power:p.power,powerEnd:p.powerEnd,fruit:p.fruit,nextB:p.nextB,nextC:p.nextC,
        rewardSave:p.rewardSave,nextSave:p.nextSave});
      words=words.filter(w=>w.p!==p);
    }
    function configure(next) {
      if((next.prank||'party')!==(rules.prank||'party') && next.prank==='coop'){
        g.players.forEach(p=>{detach(p);p.chargeStart=null;p.charge=0;});
      }
      rules=next;
    }
    function chat(p,n) {
      if(!Number.isInteger(n)||!chats[n]||g.time<p.nextTalk)return false;
      p.greeting=g.time+.54;
      p.talk=n; p.nextTalk=g.time+1.2;
      if(n===4)p.willing=g.time+5;
      words=words.filter(w=>w.p!==p);
      const priority=n===1||n===4;
      words.push({p,priority,expires:g.time+5});
      // A burst of twenty messages is a queue, not nineteen rejected taps.
      // Distress signals can pre-empt an ordinary phrase.
      if(priority&&words.filter(w=>w.end).length>=5){
        const ordinary=words.find(w=>w.end&&!w.priority);
        if(ordinary)ordinary.end=0;
      }
      return true;
    }
    function bubble(p) {
      if(p.bubble)return;
      detach(p);release(p);
      p.lower=null;p.thrown=false;
      p.bubble=true;p.fell=g.time;p.ground=-1;p.power=0;p.powerEnd=0;p.vx=p.vy=0;
      p.y=clamp(p.y,140,391);
      p.x=clamp(p.x,camera+25,camera+992);
      p.say=0;
    }
    function save(p,friend) {
      if(friend && !friend.rider && !friend.finished && !friend.lifted){
        friend.rescue=g.time+.468;friend.highfiveAt=p.highfiveAt=g.time;
        if(!moving(friend)&&Math.abs(p.x-friend.x)>3)friend.facing=Math.sign(p.x-friend.x);
      }
      const spot=friend&&!friend.finished&&friend.x>=camera+145?
        releaseSpot(friend,p):regroup(p.entrySlot);
      place(p,0,false);
      p.x=spot.x;p.y=spot.y-24;p.ground=-1;p.boostUntil=g.time+2;sound('rescue');
      if(friend){
        if(g.time>=p.rewardSave){
          p.rewardSave=g.time+6;friend.tally.saves++;
          // A pile of bubbles reaching one runner is one rescue bonus.
          if(g.time>=friend.nextSave){
            pay(friend,2,'救援 +2');friend.nextSave=g.time+1;
          }
        }
      }
      p.cheer=g.time+.42;
    }
    function float(p,others,dt) {
      if(g.time-p.fell<.48)return;
      let closest=null, best=Infinity;
      for(const q of others){
        if(!alive(q)||q.lifted||q.y>372)continue;
        const d=Math.hypot(q.x-p.x,q.y-p.y);
        if(d<best){best=d;closest=q;}
      }
      // Even a neutral bubble has to be able to catch a sprinting teammate.
      const speed=(p.airBoost>g.time?570:clamp(282+best*.36,292,444))*dt;
      const x=closest?closest.x:camera+360, y=closest?closest.y:210;
      p.x=clamp(p.x+clamp(x-p.x,-speed,speed)+p.dx*dt*90,camera+22,camera+1000);
      p.y=clamp(p.y+clamp(y-p.y,-speed,speed)+p.dy*dt*90,87,367);
      if(closest && near(p,closest.x,closest.y,39))save(p,closest);
    }
    function impact(p,dir,power) {
      if(p.immune>g.time||p.stagger>g.time||!alive(p)||p.finished||p.lifted)return false;
      if(p.power===1){p.power=p.powerEnd=0;p.immune=g.time+1;effect(p.x,p.y-54,'擋！');return true;}
      detach(p);release(p);
      p.vx=dir*power;p.vy=-Math.min(355,135+power*.36);
      p.ground=-1;p.stagger=g.time+.3;p.locked=g.time+.18+power/2700;
      p.immune=g.time+(rules.prank==='chaos'?1.1:2.25);
      return true;
    }
    function target(p,distance,pickup=false) {
      let pick=null,best=Infinity;
      for(const q of g.players){
        if(p===q||!alive(q)||q.lifted||q.rider||q.finished||q.immune>g.time)continue;
        if(pickup && ((rules.prank==='coop' && !(q.willing>g.time)) ||
          (q.lastGrab===p.id && q.grabLock>g.time)))continue;
        const dx=(q.x-p.x)*p.facing,dy=Math.abs(q.y-p.y);
        if(dx< -9||dx>distance||dy>46)continue;
        const d=Math.abs(dx)+dy;
        if(d<best){pick=q;best=d;}
      }
      return pick;
    }
    function use(p) {
      if(!p.pack)return false;
      if(p.pack>=6){
        if(!W||boss||!W.use(p,g.time,ctx()))return false;
        p.burstAt=p.powerAt=g.time;
        return true;
      }
      p.powerAt=g.time;
      if(p.pack===4){
        let saved=0;
        for(const q of g.players)if(q.bubble&&!q.resting&&saved<3){save(q,p);saved++;}
        if(!saved){p.power=1;p.powerEnd=g.time+5;}
      }else{
        p.power=p.pack;p.powerEnd=g.time+(p.pack===1?8:6);
      }
      p.useItem=g.time+.39;
      effect(p.x,p.y-51,items[p.pack],'#92ffe8');p.pack=0;
      return true;
    }
    // Prefer the facing side, then the other side on the same platform.
    // A blocked carrier can still put someone down by the edge of a ledge.
    function releaseSpot(p,q) {
      let best;
      for(const dir of [p.facing,-p.facing]){
        const spot=landing(p.x+dir*BODY,p.ground);
        if(!best||Math.abs(spot.x-p.x)>Math.abs(best.x-p.x))best=spot;
        if(Math.abs(spot.x-p.x)<BODY-1)continue;
        if(!g.players.some(r=>r!==p&&r!==q&&alive(r)&&!r.finished&&!r.lifted&&
          Math.abs(r.x-spot.x)<BODY&&Math.abs(r.y-spot.y)<HEIGHT))return spot;
      }
      // In a full queue neither shoulder may have a free floor spot.
      // Lower onto the neighbour's head and allow a jump from there.
      for(const r of g.players){
        if(r===q||!alive(r)||r.finished||r.lifted||Math.abs(r.x-best.x)>=BODY||
          Math.abs(r.y-best.y)>=HEIGHT)continue;
        best.y=Math.min(best.y,r.y-HEIGHT-(r.rider?45:0));
      }
      return best;
    }
    function carry(p) {
      if(boss||g.time<p.nextC)return false;
      const q=p.rider||target(p,61,true);
      if(!q){
        if(rules.prank==='coop'&&target(p,61))effect(p.x,p.y-40,'等隊友求助');
        return false;
      }
      if(!p.rider){
        q.willing=0;release(q);q.lifted=p;p.rider=q;q.ground=-1;
        q.grabbed=g.time;q.lastGrab=p.id;q.escape=0;p.nextC=g.time+LIFT;
        q.gripX=q.x-p.x;q.gripY=q.y-p.y;q.thrown=false;q.onHead=false;
        p.attack=0;
      }else{
        detach(p);
        const aim=launch(p,rules.prank==='chaos');
        if(aim)Object.assign(q,aim);
        else{
          const safe=releaseSpot(p,q);
          q.lower={start:g.time,x:q.x,y:q.y,endX:safe.x,endY:safe.y-4};
          p.lowerUntil=g.time+LIFT;
        }
        q.ground=-1;q.grabLock=g.time+4;q.immune=g.time+2;q.takeoff=-10;
        q.locked=g.time+(aim ? .28 : 0);p.nextC=g.time+.55;
        if(aim){q.thrown=true;q.struggle=0;q.tally.toss++;p.throwAt=g.time+.36;p.turnLock=g.time+.22;q.tumble=g.time+.46;}
      }
      return true;
    }
    function foeY(f){return f.y+Math.sin(f.phase+time()*2)*3;}
    function bossHit(p,damage=1) {
      const b=boss;
      if(!b||b.hp<=0||p.bossDelay>g.time||b.shiftUntil>g.time)return false;
      p.bossDelay=g.time+.55;b.flash=g.time+.19;
      p.tally.teamwork++;p.tally.hits++;p.participated=p.contributed=true;sound('boss');
      b.hp=Math.max(0,b.hp-damage);pay(p,2,'命中 +2');
      // A crowd of charged hits still leaves a readable second phase.
      if(b.stage===1&&(b.hp*2<=b.max||b.id===5&&b.hp===2)){
        b.stage=2;b.shiftUntil=g.time+1.1;
        if(b.id!==5&&!b.warning)b.attackAt=Math.min(b.attackAt,time()+1.16);
        effect(b.x,b.y-103,'第二階段！','#ffafa1');
      }else if(b.id===5&&b.hp===1&&b.stage===2){
        // The last charge has two solutions: a precise solo dodge or a team counter.
        b.stage=3;b.helpers=0;b.guardUntil=0;
        effect(512,180,'合力反擊！','#ffdf88');sound('pursuit');
      }
      return true;
    }
    function activate(p,distance){
      let target=-1;
      switchesX.forEach((x,i)=>{
        const gap=Math.abs(x-p.x);
        if(!(boss.switches&(1<<i))&&gap<distance){target=i;distance=gap;}
      });
      if(target<0||!bossHit(p))return false;
      boss.switches|=1<<target;
      effect(switchesX[target],304,'開啟！');
      return true;
    }
    function guard(p){
      const b=boss;
      if(!b.warning&&!b.charging)return false;
      if(p.guardRound===b.round)return false;
      p.guardRound=b.round;p.contributed=true;
      p.immune=Math.max(p.immune,g.time+1.35);
      p.tally.teamwork++;p.tally.guards++;p.highfiveAt=g.time;
      if(p.tally.guards<=3)pay(p,1,'護援 +1');
      b.helpers++;
      if(b.helpers>=b.needed){
        const bonus=Math.min(.8,.1*(b.helpers-b.needed));
        b.guardUntil=Math.max(b.guardUntil,g.time+2.2+bonus);
        if(b.helpers===b.needed){
          effect(512,177,b.stage===3?'反擊就緒！':'全隊護盾！','#8dffff');sound('collect');
        }
      }else effect(p.x,p.y-66,'護盾 '+b.helpers+' / '+b.needed,'#8dffff');
      return true;
    }
    function bossPush(p,charge,reach){
      const b=boss, dist=Math.hypot(p.x-b.x,p.y-b.y);
      // Non-targets can protect the group during every telegraphed attack.
      if(b.id===1&&dist<=reach+50&&bossHit(p,charge>.88?2:1))return;
      if(b.id===2&&p.fruit&&dist<=200+charge*300&&bossHit(p)){
        p.fruit=false;effect(b.x,b.y-87,'接住！');return;
      }
      if(b.id===3&&p.y>204&&activate(p,100+charge*125))return;
      if(b.id===4&&dist<=300+charge*235&&(dist<=115||p.facing*(b.x-p.x)>0)&&bossHit(p,charge>.88?2:1)){
        effect(b.x,b.y-71,'飛石！');return;
      }
      if(!guard(p)&&!b.warning&&!b.charging&&b.hp>0){
        const hint=b.id===2&&p.fruit?'長按 B 拋遠啲':b.id===2?'先執水果':b.id===4?'向住巨鳥蓄力':
          b.id===5?'見到警告再按 B':b.id===3?'行近未亮嘅開關':'行近再撞';
        effect(p.x,p.y-68,hint,'#fff6ca');
      }
    }
    function defeat(p,i){
      const key='e'+i,f=map.foes[i];
      if(!f||off.has(key))return false;
      off.add(key);
      if(!p.visits.has(key)){p.visits.add(key);pay(p,2,'+2');}
      if(f.loot>0){
        if(p.pack)pay(p,2,'尋回道具 +2');
        else p.pack=f.loot;
        f.loot=0;p.powerAt=g.time;
      }
      waves.set(i,time()+1.8);
      return true;
    }
    function replenish(team){
      const s=time();
      for(const [i,at] of refills){
        if(at>s)continue;
        off.delete('g'+i);refills.delete(i);
      }
      // A later wave is for trailing runners, never drop it on a player.
      for(const [i,at] of waves){
        if(s<at)continue;
        const f=map.foes[i];
        if(f.x+f.w<camera){waves.delete(i);continue;}
        const x=W?W.enemy(f,s,map).x:foeX(f,s);
        if(!team.some(p=>alive(p)&&p.x<x-85&&!p.visits.has('e'+i)))continue;
        if(team.some(p=>alive(p)&&Math.abs(p.x-x)<76))continue;
        off.delete('e'+i);waves.delete(i);
      }
    }
    function push(p,e){
      if(p.chargeStart==null)return false;
      const charge=clamp(Math.max(g.time-p.chargeStart,hold(p.pressB,e))/.8,0,1);
      p.pressB=null;
      p.charge=0;p.chargeStart=null;
      p.nextB=g.time+(!boss&&rules.prank==='chaos' ? .34 : .56);p.attack=g.time+.32;p.turnLock=g.time+.18;
      const power=143+charge*350+(Math.abs(p.vx)>182?82:0);
      const reach=66+charge*16;
      if(boss){bossPush(p,charge,reach);return true;}
      let hit=false;
      map.foes.forEach((f,i)=>{
        if(off.has('e'+i))return;
        if(W){
          if(W.attack(p,f,i,reach,ctx()))hit=true;
          return;
        }
        if(near(p,foeX(f,time()),foeY(f),reach)){defeat(p,i);hit=true;}
      });
      if(!hit&&rules.prank!=='coop'){
        const q=target(p,reach);
        if(q)impact(q,p.facing,power*(rules.prank==='chaos'?1.22:1));
      }
      return true;
    }
    function control(p,key,e) {
      if(p.resting||!p.ready){
        if(p.resting)return false;
        place(p,p.entrySlot,true);
      }
      if(key==='move')return true;
      if(key==='chat')return chat(p,e.x);
      if(key==='upA')return jump(p,key,g.time,e);
      if(phase==='show'||p.finished)return false;
      if(key==='upB'){
        if(!matches(p.pressB,e))return false;
        if(p.chargeStart!=null&&moving(p))p.facing=Math.sign(p.dx);
        return push(p,e);
      }
      if(p.bubble){
        if(key==='a'){p.airBoost=g.time+.65;return true;}
        if(key==='b')return chat(p,1);
        return false;
      }
      if(p.lifted){
        if(key!=='a')return false;
        if(p.struggle<=g.time)p.struggle=g.time+.36;
        if(++p.escape>=3){detach(p);p.vy=-320;p.immune=g.time+2;p.grabLock=g.time+4;}
        return true;
      }
      if(p.stagger>g.time||p.lower)return false;
      if(moving(p)&&p.turnLock<=g.time)p.facing=Math.sign(p.dx);
      if(key==='a'){
        if(W&&!boss&&W.input(p,key,g.time,ctx())){
          p.burstAt=g.time;
          return true;
        }
        return jump(p,key,g.time,e);
      }
      if(key==='b' && p.chargeStart==null && g.time>=p.nextB && !p.rider) {
        p.chargeStart=g.time;p.pressB=e;p.participated=true;return true;
      }
      if(key==='c'&&p.chargeStart==null)return carry(p);
      if(key==='item')return use(p);
      return false;
    }
    function motion(p,dt) {
      const t=g.time;
      if(p.lower){
        const d=p.lower,u=clamp((t-d.start)/LIFT,0,1);
        p.x=d.x+(d.endX-d.x)*u*(2-u);
        p.y=d.y+(d.endY-d.y)*u*u;
        if(u<1)return;
        p.lower=null;p.land=t+.12;
      }
      if(p.chargeStart!=null){
        p.charge=clamp((t-p.chargeStart)/.8,0,1);
        if(t-p.chargeStart>1.25)push(p);
      }
      p.catchup=!boss&&camera>0&&p.dx>.35?Math.round(clamp((410+camera-p.x)*.44,0,86)):0;
      if(moving(p)&&p.locked<=t&&p.stagger<=t){p.steerAt=t;p.participated=true;}
      advance(p,map,off,t,time(),boss,liveTeam);
      if(p.takeoff===t){p.hopAt=t;p.participated=true;sound('jump');}
      if(!boss&&p.ground>=0&&p.y<225&&!p.visits.has(p.ground)){
        p.visits.add(p.ground);p.tally.explore++;
      }
      if(p.landed)sound('land');
      if(p.bell>=0){
        const b=map.blocks[p.bell];off.add('r'+p.bell);p.tally.coins+=3;
        pay(p,3,'響鈴 +3');sound('bell');effect(b.x+b.w/2,b.y-27,'+3','#ffe673');
      }
      if(p.broken>=0){off.add('b'+p.broken);effect(p.x,p.y,'碎！');}
      if(p.y>444){bubble(p);return;}
      if(!boss&&camera>0&&p.x<camera+95){
        if(!p.behind)p.behind=t;
        if(p.x<camera-16||(t>=p.boostUntil&&p.x<camera+38&&t-p.behind>1.35)){
          place(p,p.entrySlot,true);p.boostUntil=t+2;
          effect(p.x,p.y-54,'追上大隊！','#a6f8ff');
        }
      }else p.behind=0;
      if(W&&!boss&&!p.bubble&&!p.atFlag)W.visit(p,ctx());
      if(p.rider&&t-p.rider.grabbed>2.5){p.rider.grabLock=t+3;detach(p);}
    }
    function collect(p){
      const s=time();
      if(!boss){
        const reach=p.power===3?144:34;
        for(let i=0;i<map.coins.length;i++){
          const c=map.coins[i];
          if(Math.abs(c.x-p.x)>reach||!near(p,c.x,c.y+21,reach))continue;
          const word=i>>>5, bit=1<<(i&31);
          if(c.rare){
            if(off.has('c'+i))continue;
            off.add('c'+i);p.discoveredUntil=g.time+.48;
            for(const q of active())if(q!==p&&q.participated)pay(q,1,'彩幣接力 +1');
          }else{
            if(p.coins[word]&bit)continue;
            p.coins[word]=((p.coins[word]||0)|bit)>>>0;
          }
          const points=c.rare?3:1;
          p.tally.coins+=points;pay(p,points,c.rare?'彩幣 +3':'+1');sound('coin');
        }
        map.foes.forEach((f,i)=>{
          if(off.has('e'+i))return;
          if(W&&W.contact(p,f,i,ctx()))return;
          if(Math.abs(f.x-p.x)>f.w+31)return;
          const x=foeX(f,s), y=foeY(f);
          if(Math.abs(x-p.x)>30||p.y<y-34||p.y>y+28)return;
          if(p.vy>=0&&p.y<y-13){
            defeat(p,i);sound('stomp');p.stomp=g.time+.24;
            fly(p,p.stompHeld&&g.time-p.jumpAt<1.4?-595:-410);p.takeoff=-10;
          }
          else impact(p,Math.sign(p.x-x)||-1,217);
        });
      }
      if(!p.pack&&!p.fruit&&(!boss||p.participated))map.gifts.forEach((gift,i)=>{
        if(p.pack||p.fruit||off.has('g'+i)||(!boss&&p.visits.has('g'+i))||!near(p,gift.x,gift.y+24,33))return;
        if(!gift.personal)off.add('g'+i);sound('collect');
        if(gift.item===5){
          p.fruit=true;boss.fruitAt[i]=s+(boss.stage===2?1.9:3.2);
        }else{
          p.pack=gift.item;p.powerAt=g.time;effect(p.x,p.y-51,items[p.pack]);
          if(!boss){p.visits.add('g'+i);if(!gift.personal)refills.set(i,s+1.25);}
        }
      });
    }
    function springTeam(team){
      // A first jumper primes a branch. Two friends can trigger the higher
      // route immediately; the trailing group gets a few seconds to follow.
      const now=time(), armed=map.branches;
      for(const [i,at] of armed)if(now-at>4)armed.delete(i);
      const groups=new Map();
      for(const p of team){
        const b=map.blocks[p.ground];
        if(!b||!alive(p)||p.lifted||!['branch','canopy'].includes(b.type))continue;
        if(!groups.has(p.ground))groups.set(p.ground,[]);
        groups.get(p.ground).push(p);
      }
      for(const [i,riders] of groups){
        if(!armed.has(i))armed.set(i,now);
        const pair=riders.length>1, elapsed=now-armed.get(i);
        if(!pair&&elapsed<.34)continue;
        if(pair&&elapsed<.34)armed.set(i,now-.34);
        const tree=map.flags[1];
        if(W&&pair&&map.blocks[i].x===tree.x+48&&!off.has('bridge')){
          off.add('bridge');effect(tree.x+166,171,'木橋開咗！');sound('secret');
        }
        for(const p of riders){
          const high=map.blocks[i].type==='canopy'||pair||elapsed>.4;
          fly(p,high?-710:-519);p.takeoff=-10;
          if(pair&&!p.visits.has('team'+i)){
            p.visits.add('team'+i);p.tally.teamwork++;p.highfiveAt=g.time;
            pay(p,1,'合力 +1');
          }
        }
        const b=map.blocks[i];
        effect(b.x+b.w/2,b.y-57,pair?'一齊彈！':'彈起！');
      }
    }
    function battleStep(team,dt){
      const b=boss,t=time(),n=b.id,late=b.hp*2<=b.max;
      const period=3.55-map.level*.24-(late ? .38 : 0);
      const warning=b.attackAt>t&&b.attackAt-t<(n===5?1.08:n===4 ? .96 : .82);
      if(warning&&!b.warning){
        b.round++;b.helpers=0;
        b.needed=b.stage===3?Math.max(2,Math.ceil(team.length/4)):Math.max(1,Math.ceil(team.length/5));
        sound('warning');
        if(n===5){
          // Fix the telegraphed lane and target BEFORE charging. Select
          // someone across the arena, never a character under the boss.
          const choices=team.filter(p=>alive(p)&&Math.abs(b.x-p.x)>129);
          const recent=choices.filter(p=>Math.max(p.steerAt,p.hopAt)>=since&&g.time-Math.max(p.steerAt,p.hopAt)<7);
          const available=choices.filter(p=>p.participated);
          const pool=recent.length?recent:available.length?available:choices;
          const bait=pool.length?pool[b.turn++%pool.length]:null;
          b.bait=bait?bait.id:'';
          b.dir=bait?Math.sign(bait.x-b.x):b.x<512?1:-1;
          b.begin=g.time;b.dodged=false;
        }
      }
      b.warning=warning;
      if(n===5){
        if(b.charging){
          b.x+=dt*b.dir*(late?437:380);
          const bait=team.find(p=>p.id===b.bait&&alive(p));
          if(bait&&bait.hopAt>=b.begin&&bait.y<=287&&Math.abs(b.x-bait.x)<80&&
             (b.dir<0?bait.x<210:bait.x>814))b.dodged=true;
          if(b.x<=72||b.x>=952){
            b.x=clamp(b.x,72,952);b.charging=false;b.attackAt=t+(late?1.5:1.8);
            const relay=b.stage===3&&b.helpers>=b.needed?
              team.find(p=>alive(p)&&p.guardRound===b.round):null;
            if(relay&&!b.dodged&&bossHit(relay)){
              effect(512,183,'反擊成功！','#b0fff8');sound('crystal');
            }else if(bait&&b.dodged&&bossHit(bait)){
              b.flash=g.time+.28;effect(b.x,220,'撞中！');
            }else effect(b.x,220,'引到牆邊再跳！');
            b.bait='';b.begin=null;
          }
        }else if(b.attackAt<=t){
          if(b.begin!=null)b.charging=true;
          else b.attackAt=t+1.5; // room was idle for the whole warning
        }
      }else{
        b.x=512+Math.sin(t*(n===4?1.2:.81))*(n===3?32:n===4?328:late?263:210);
        b.y=n===4?244+Math.sin(t*2.1)*(late?92:71):n===1?351-Math.abs(Math.sin(t*2.3))*(late?83:58):352;
        if(t>=b.attackAt){
          b.attackAt=t+period;b.wave=1;b.origin=b.x;
        }
        if(b.wave){b.wave+=dt*(209+map.level*32+(late?42:0));if(b.wave>940)b.wave=0;}
      }
      if(n===2)b.fruitAt.forEach((end,i)=>{if(end&&t>end){off.delete('g'+i);b.fruitAt[i]=0;}});
      for(const p of team){
        if(!alive(p))continue;
        const deliberate=p.stagger<=g.time&&p.locked<=g.time&&
          (g.time-p.steerAt<.10||(p.landed&&p.hopAt>=since&&g.time-p.hopAt<1.5));
        if(n===3&&deliberate&&p.ground===0)activate(p,32);
        const distance=Math.abs(p.x-b.x);
        if(n===2&&p.fruit&&p.participated&&distance<79&&Math.abs(p.y-b.y)<100&&bossHit(p))p.fruit=false;
        if((n===1||n===4)&&p.hopAt>=since&&g.time-p.hopAt<1.5&&p.stagger<=g.time&&distance<55&&p.vy>0&&p.y>=b.y-88&&p.y<b.y-50){
          if(bossHit(p)){fly(p,-449);p.takeoff=-10;}
        }else if(n===5&&b.charging&&distance<55&&p.y>287&&g.time>b.guardUntil)impact(p,b.dir,340);
        if(b.wave&&g.time>b.guardUntil&&p.y>332&&Math.abs(Math.abs(p.x-b.origin)-b.wave)<16)
          impact(p,Math.sign(p.x-b.origin)||1,251);
      }
      b.hp=Math.max(0,b.hp);
      if(b.hp<=0){
        sound('finish');
        for(const p of team)if(p.contributed)pay(p,4,'合作 +4');
        celebrate(true);
      }
    }
    function celebrate(cleared){
      phase='show';lastFinish=g.time;
      const awards=[],seen=new Set();
      const categories=cleared?[['hits','關主剋星'],['guards','護盾英雄']]:[];
      categories.push(['saves','救援'],['teamwork','合作'],['explore','探索'],['coins','收集'],['toss','飛得最多']);
      for(const [field,title] of categories){
        let best=null;
        for(const p of g.players)if(!p.resting&&p.tally[field]>(best?best.tally[field]:0))best=p;
        if(!best||seen.has(best.id))continue;
        awards.push(title+' · '+best.name);seen.add(best.id);
        if(awards.length===3)break;
      }
      show={title:cleared?'全隊擊退'+bosses[boss.id-1]+'！':'第 '+zone+' 關完成！',
        first,awards};
    }
    function assemble(p){
      const runway=map.blocks.findIndex(b=>b.type==='land'&&b.x<=map.end&&b.x+b.w>=map.end);
      let slot=0;
      while(g.players.some(q=>q!==p&&q.finished&&q.finishSlot===slot))slot++;
      p.finishSlot=slot;p.x=map.end+144-(slot%20)*30;
      p.ground=runway;p.y=map.blocks[runway].y;
      p.finished=true;p.vx=p.vy=0;p.facing=-1;detach(p);release(p);
    }
    function finishRace(players) {
      const leaders=!gate;
      for(const p of players){
        if(p.bubble||p.lifted||p.finished||p.x<map.end||p.y>389)continue;
        assemble(p);
        if(!gate){sound('finish');first=p.name;gate=g.time+8;}
        // A fixed-step tie must not depend on array insertion order.
        if(leaders)pay(p,5,'領先 +5');
        else pay(p,3,'過關 +3');
      }
      if(gate&&(gate<=g.time||players.every(p=>p.finished))){
        const interval=clamp(Number(rules.bossEvery)||3,2,5);
        if(zone%interval===0){
          const winner=first;
          setup(zone,1+Math.floor(zone/interval-1)%bosses.length);first=winner;
        }else celebrate(false);
      }
    }
    function updatePlayer(p) {
      const t=g.time;
      let action='idle',elapsed=t*1000+(p.phase||0);
      const reaction=window.GNAdventureReactions?.pose(p,map,t,boss,off,g.players,time());
      if(p.bubble){
        action=t-p.fell<.44?'fall':'bubble';
        elapsed=(t-p.fell)*1000;
      }else if(p.struggle>t && (p.lifted||p.escape>=3)){
        action='escape';elapsed=360-(p.struggle-t)*1000;
      }else if(p.lifted){action='carried';elapsed=(t-p.grabbed)*1000;}
      else if(p.lower){action='carried';elapsed=(t-p.lower.start)*1000;}
      else if(p.tumble>t)action='tumble';
      else if(p.stagger>t){action='hit';elapsed=(1-(p.stagger-t)/.3)*480;}
      else if(phase==='show'||p.finished)action='win';
      else if(p.throwAt>t){action='toss';elapsed=(1-(p.throwAt-t)/.36)*354;}
      else if(p.attack>t){action='push';elapsed=(1-(p.attack-t)/.32)*318;}
      else if(p.chargeStart!=null)action='charge';
      else if(p.rider){action='carry';elapsed=(t-p.rider.grabbed)*1000;}
      else if(p.lowerUntil>t){action='land';elapsed=120*(1-(p.lowerUntil-t)/LIFT);}
      else if(p.useItem>t&&!(p.power>=6&&reaction)){action='use';elapsed=390-(p.useItem-t)*1000;}
      else if(p.rescue>t){action='rescue';elapsed=468-(p.rescue-t)*1000;}
      else if(p.climb>t)action='climb';
      else if(p.dig)action='drop';
      else if(reaction&&(p.ground>=0||['float','burst','transform','highfive'].includes(reaction.action))){
        action=reaction.action;elapsed=reaction.elapsed;
      }else if(p.ground<0&&!p.onHead){
        action='leap';
        elapsed=jumpFrame(p.vy);
      }else if(p.slide>t)action='slide';
      else if(p.duck)action='duck';
      else if(p.greeting>t){action='wave';elapsed=540-(p.greeting-t)*1000;}
      else if(p.land>t){action='land';elapsed=120-(p.land-t)*1000;}
      else if(p.brake>t){action='brake';elapsed=180-(p.brake-t)*1000;}
      else if(Math.abs(p.vx)>25)action=p.sprint?'sprint':Math.abs(p.vx)>122?'jog':'walk';
      else if(p.cheer>t)action='win';
      else if(window.GNCharacterMotion && window.GNCharacterMotion.idleAction)
        action=window.GNCharacterMotion.idleAction(elapsed,p.resting);
      if(p.pose!==action)p.startPose=t;
      if(['duck','slide','tumble','climb','drop','charge'].includes(action))
        elapsed=(t-p.startPose)*1000;
      p.pose=action;p.anim=Math.round(elapsed);
      p.say=words.some(w=>w.p===p&&w.end)?p.talk:0;
      p.flags=(p.resting?1:0)|(p.rider?2:0)|(p.lifted?4:0)|(p.bubble?8:0)|
        (p.located>t?16:0)|(p.immune>t?32:0)|(p.fruit?64:0)|(p.behind?128:0)|
        (p.brake>t?256:0)|(p.sprint?512:0)|(p.stomp>t?1024:0)|(p.finished?2048:0)|
        (map.starter!=null&&p.visits.has('g'+map.starter)?4096:0)|(p.discoveredUntil>t?DISCOVERY:0)|(p.lower?LOWER:0)|(p.thrown?THROWN:0);
      p.color='#61e2ac';
      p.status=p.resting?'休息中':p.bubble?'救援泡泡':p.lifted?'被抱起':p.rider?'抱緊隊友':
        boss&&boss.bait===p.id?'引到牆邊再跳！':
        boss&&(boss.warning||boss.charging)&&p.guardRound!==boss.round?'按 B 一齊撐盾':
        p.finished?'過關！':p.fruit?'送到小熊身邊 或 B 拋出':p.pack?'拿住'+items[p.pack]:p.behind?'追上大隊！':
        boss?goals[boss.id-1]:'第 '+zone+' 關 · '+worlds[map.world];
    }
    function step(dt){
      const team=active(),t=g.time;
      liveTeam=team;
      for(const p of g.players)if(p.resting&&p.ready&&!p.finished){detach(p);p.ready=false;p.bubble=false;}
      effects=effects.filter(f=>t-f.t<.77);
      words=words.filter(w=>!w.p.resting&&(w.end?t<w.end:t<w.expires));
      let slots=5-words.filter(w=>w.end).length;
      for(const priority of [true,false])for(const w of words){
        if(slots&&w.priority===priority&&!w.end){
          w.end=t+(words.length>5?1.05:2.35);slots--;
        }
      }
      if(!announced&&team.length){sound('region-'+(boss?'boss':map.world));announced=true;}
      if(phase==='show'){
        if(t-lastFinish>=3)setup(zone+1);
      }else if(team.length){
        if(!boss){
          replenish(team);
          if(W)W.step(ctx());
        }
        for(const p of team){
          if(!p.ready)place(p,p.entrySlot,true);
          if(p.finished||p.lifted||p.bubble)continue;
          motion(p,dt);
          // Reappearing at a flag must not cash in unclaimed coins under
          // the spawn positions. A step or jump enables pickups again.
          if(p.x===p.atFlag&&p.ground>=0)continue;
          p.atFlag=0;
          if(!p.bubble)collect(p);
        }
        for(const p of team){
          if(p.lifted){
            const q=p.lifted,u=clamp((t-p.grabbed)/LIFT,0,1);
            // The passenger rises before moving over the carrier's head.
            // Both sprites use time since the same grab, independent of slot.
            p.x=q.x+p.gripX*(1-u*u*(3-2*u));
            p.y=q.y-45+(p.gripY+45)*(1-u)*(1-u);
            p.vx=q.vx;p.vy=q.vy;p.facing=q.facing;
          }else if(p.bubble)float(p,team,dt);
        }
        if(!boss&&map.world==='forest')springTeam(team);
        if(team.every(p=>p.bubble)){
          if(lostAt==null)lostAt=t;
          if(t-lostAt>1.2){
            const flag=map.flags[checkpoint];
            camera=flag?Math.max(0,flag.x-175):0;
            team.forEach(p=>{
              place(p,p.entrySlot,true);
              if(camera>0)p.atFlag=p.x;
            });
            lostAt=null;
          }
        }else lostAt=null;
        if(phase==='race'){
          let lead=camera;
          team.forEach(p=>{if(alive(p)&&!p.lifted&&!p.atFlag)lead=Math.max(lead,p.finished?map.end:p.x);});
          // Register the actual crossing, independently of camera lag.
          while(checkpoint+1<map.flags.length && lead>=map.flags[checkpoint+1].x){
            checkpoint++;sound('checkpoint');
          }
          const runners=team.filter(p=>alive(p)&&!p.lifted&&p.dx>.12).map(p=>p.x).sort((a,b)=>a-b);
          const mid=runners.length?runners[(runners.length-1)>>1]:lead;
          // A queue behind a stationary leader must still fit on screen.
          const line=(team.length-1)*BODY+65;
          const margin=clamp(Math.max(line,736+(lead-mid-370)*.55),736,870);
          const target=clamp(lead-margin,camera,Math.max(camera,map.end-830));
          camera+=Math.min((target-camera)*dt*5.5,292*dt);
          finishRace(team);
        }else battleStep(team,dt);
      }
      liveTeam=null;frameContext=null;
      for(const p of g.players)updatePlayer(p);
      const title='第 '+zone+' 關 · '+worlds[map.world];
      g.hud=!team.length?title+' · 加入一齊跑！':phase==='show'?title+' · 全員集合！':
        lostAt!=null?title+' · 返回安全點':boss?bosses[boss.id-1]+' '+boss.hp+' / '+boss.max+' · '+goals[boss.id-1]:
        gate?'等埋隊友 · '+Math.ceil(Math.max(0,gate-t))+' 秒':title+' · 進度 '+Math.min(100,Math.floor(Math.max(0,...team.map(p=>p.bubble?0:p.x-736))/(map.end-736)*100))+'%';
    }
    function scene(){
      return {map,phase,time:time(),t:g.time,camera,off,players:g.players,boss,show,effects,
        celebration:g.time-lastFinish,nextFlag:map.flags[checkpoint+1]?.x||map.end,
        remaining:gate?Math.max(0,Math.ceil(gate-g.time)):0};
    }
    function draw(c) {
      c.save();c.translate(0,152);
      window.GNAdventureArt(c,scene(),{left:camera,width:1024,sky:152,low:g.lowFx,names:rules.tvNames||'all'});
      c.restore();
    }
    // No display names, image URLs, or score authority travel on this stream.
    // Row layout is shared with the reader in adventure-view.js.
    function snapshot(full){
      const info={q:++tick,zone,world:map.world,level:map.level,phase,bid:map.boss,
        t:Math.round(g.time*1000),age:Math.round(time()*1000),seed:stageSeed,
        actors:g.players.map(p=>{
          const canLift=!boss&&phase==='race'&&alive(p)&&!p.finished&&!p.rider&&!p.lifted&&
            p.nextC<=g.time&&p.stagger<=g.time&&p.chargeStart==null&&target(p,61,true);
          const escape=p.lifted||p.struggle>g.time?p.escape:0;
          const mask=(p.flags||0)|(canLift?CAN_LIFT:0)|((escape&3)<<ESCAPE_SHIFT);
          const row=[p.id,mask,p.pack,p.say||0,Math.round(p.charge*100)];
          if(full)row.push(Math.round(p.x),Math.round(p.y),Math.round(p.vx),Math.round(p.vy),
            p.facing,poses.indexOf(p.pose),p.anim||0,p.power||0);
          return row;
        })};
      info.cool=g.players.map(p=>Math.max(0,Math.ceil((p.nextB-g.time)*100-1e-6)));
      if(!full){
        if(boss){info.bait=boss.bait||'';info.stage=boss.stage;info.warn=+(boss.warning||boss.charging);}
        if(g.players.some(p=>p.power)){
          info.power=g.players.map(p=>p.power||0);
          info.ttl=g.players.map(p=>p.power?Math.max(0,Math.ceil((p.powerEnd-g.time)*10)):0);
        }
        return info;
      }
      if(!boss){
        info.coins=g.players.map(p=>p.coins.slice());
        if(W)info.worldState=W.pack(map,g.time,time(),g.players);
      }
      info.left=Math.round(camera);
      info.motion=g.players.map(p=>motionState(p,g.time));
      // A phone predicting its own carrier must move the passenger with it.
      for(let i=0;i<g.players.length;i++){
        const q=g.players[i].rider;
        if(q)(info.pairs??=[]).push([i,g.players.indexOf(q)]);
      }
      info.remaining=gate?Math.max(0,Math.ceil(gate-g.time)):0;
      info.nextFlag=map.flags[checkpoint+1]?.x||map.end;
      info.bait=boss?.bait||'';
      info.branches=Array.from(map.branches);
      info.off=Array.from(off);
      if(boss)info.b=[Math.round(boss.x),Math.round(boss.y),boss.hp,boss.max,
        Math.round(boss.wave),Math.round(boss.origin||0),+boss.warning,+boss.charging,boss.switches,+(boss.flash>g.time),boss.dir,
        boss.stage,boss.helpers,boss.needed,Math.round(boss.guardUntil*1000)];
      if(show){info.show=show;info.celebration=g.time-lastFinish;}
      return info;
    }
    // A TV rebuilds deterministic scenery once per course. Only mutable
    // terrain, camera, effects and boss state are sent with each actor frame.
    function capture(){
      return {seed:stageSeed,zone,world:map.world,level:map.level,phase,since,gate,camera,
        boss:boss?{...boss}:null,show,lastFinish,checkpoint,effects:effects.slice(),
        off:Array.from(off),branches:Array.from(map.branches),
        worldState:!boss&&W?W.pack(map,g.time,time(),g.players):null};
    }
    function restore(d){
      const id=d.boss?.id||0;
      if(map.seed!==d.seed||map.zone!==d.zone||map.world!==d.world||map.level!==d.level||map.boss!==id)
        map=course(d.seed,d.zone,d.world,d.level,id);
      ({seed:stageSeed,zone,phase,since,gate,camera,boss,show,lastFinish,checkpoint,effects}=d);
      off=new Set(d.off);map.branches=new Map(d.branches);
      if(!boss&&W)W.unpack(map,d.worldState,g.players);
    }
    setup(1);
    return {join,leave,step,control,draw,snapshot,scene,configure,release,reward,capture,restore};
  };
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
