/* Side-scrolling warm-up. Only the TV advances physics. Phones reconstruct
   terrain from the course seed and render bounded, disposable snapshots.
   Coordinates are world pixels, player y is the sole of the foot. */
(function () {
  'use strict';
  const modes = window.GNPartyModes = window.GNPartyModes || {};
  const worlds = {forest:'精靈森林',beach:'熱帶海岸',snow:'雪山小鎮',lava:'熔岩洞穴',
    sky:'天空王國',candy:'甜品樂園',stars:'星空夢境',factory:'玩具工廠'};
  const items = ['', '護盾', '飛靴', '磁石', '愛心'];
  const chats = ['', '救命啊！','等埋我！','跟住我！','拋我上去！','一齊跳！','多謝！',
    '你做咩呀！','唔好推我！','我錯咗啦！','哈哈哈！','再嚟一次！','你等住！'];
  const bosses = ['果凍山王','貪食小熊','齒輪章魚','風暴巨鳥','滾石巨像'];
  const goals = ['跳上頭頂或靠近出擊','執起水果再帶到小熊身邊','踩亮四個開關','趁低飛跳上頭頂','引佢衝向牆邊'];
  const poses = ['idle','run','dash','dodge','jump','kick','cast','hit','win','fall','guard',
    'duck','push','carry','toss','carried','slide','drop','charge','bubble','tumble','climb','land','walk','rescue','use','wave','escape'];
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
    const blocks=[], coins=[], gifts=[], foes=[], flags=[];
    function block(x,y,w,type='land',travel=0) {
      blocks.push({x,y,w,type,travel,phase:rand(31)*.2});
    }
    const addCoin=(x,y)=>coins.push({x,y});
    if (boss) {
      block(0,352,1024);
      block(70,248,147,'ledge');block(808,248,147,'ledge');
      if (boss===4) {block(270,213,132,'lift',32);block(615,213,132,'lift',32);}
      for (let i=0;i<5;i++) gifts.push({x:88+i*212,y:315,item:boss===2?5:i%2?1:4});
      return {blocks,coins,gifts,foes,flags,end:1024,world,zone,level,boss};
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
        }
      }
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
    block(125,248,524,'ledge');block(201,144,402,'ledge');
    for(let i=0;i<3;i++)addCoin(673+i*51,264-38*Math.sin(i*Math.PI/3));
    flags.push({x:20,y:352});
    for(const [index,kind] of route.entries()){
      const first=index===0, gap=first?36:44+rand(19);
      let x;
      sections.push({kind,x:edge});
      switch(kind){
        case 'grove':
          x=road(630,344,gap);
          bell(x+105,236);shelf(x+188,236,112);
          shelf(x+355,151,157);bell(x+534,236);
          coinsOver(x+163,344,3);prize(x+427,344);
          x=road(465,311,57);enemy(x+95,311,242);
          shelf(x+117,222,170,'crumb');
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
          x=road(468,353,gap);
          shelf(x+71,263,142,'lift',28);shelf(x+278,198,155);
          x=road(339,309,64);enemy(x+78,309,165);
          shelf(x,176,141,'lift',48);shelf(x+216,133,126);prize(x+280,133);
          x=road(396,348,84);shelf(x+44,222,141,'lift',36);
          bell(x+269,239);
          break;
        case 'springs':
          x=road(590,349,gap,'spring');
          shelf(x+143,185,200);shelf(x+435,141,122,'crumb');prize(x+230,185);
          coinsOver(x+189,349,4);bell(x+413,242);
          x=road(591,327,56,'spring');
          shelf(x+158,161,170);shelf(x+405,229,130);
          enemy(x+272,327,224);
          break;
        case 'isles':
          x=road(325,326,gap);bell(x+144,210);prize(x+239,326);
          x=road(245,292,63);shelf(x+64,197,130);
          x=road(239,257,67);shelf(x+21,167,132,'crumb');
          x=road(388,326,83);coinsOver(x+22,326,3);enemy(x+189,326,131);
          break;
        case 'works':
          x=road(475,348,gap,'belt');
          shelf(x+86,263,112);bell(x+278,232);prize(x+398,348);
          x=road(320,310,64);shelf(x+86,205,164,'lift',25);
          x=road(466,345,76,'belt');
          shelf(x+44,216,192);enemy(x+164,345,208);
          break;
        case 'ridge':
          x=road(676,352,gap);
          block(x+145,285,63,'wall');
          shelf(x+255,213,114);shelf(x+435,159,153);
          coinsOver(x+310,352,4);prize(x+514,159);
          x=road(571,307,60);bell(x+131,193);
          enemy(x+255,307,227);shelf(x+333,216,139,'crumb');
          break;
      }
      if(index%2===1&&index<route.length-1){
        x=road(415,352,35);
        flags.push({x:x+101,y:352});coinsOver(x+174,352,5);
      }
    }
    const final=road(834,332,48);
    for(let i=0;i<7;i++)addCoin(final+70+i*58,300-91*Math.sin(i*Math.PI/6));
    return {blocks,coins,gifts,foes,flags,sections,end:final+618,world,zone,level,boss:0};
  }
  function yOf(b,t) { return b.y+(b.travel ? b.travel*Math.sin(t*1.55+b.phase):0); }
  function foeX(f,t) { return f.x+f.w*(.5+.47*Math.sin(t*1.55+f.phase)); }
  function levelOf(settings){return settings.difficulty==='easy'?0:settings.difficulty==='hard'?2:1;}
  const project = window.GNAdventure = {worlds,items,chats,bosses,goals,poses,course,yOf,foeX,clamp};

  modes.adventure = function (g) {
    let zone=1, map, phase, since, gate, camera, boss, show, stageSeed=g.seed>>>0, first='', lastFinish=0;
    let rules=g.settings||{}, lostAt=null, nextChat=0, checkpoint=0;
    let off=new Set(), effects=[], words=[], tick=0;
    const moving = p=>Math.abs(p.dx)>.12;
    const active = ()=>g.players.filter(p=>!p.resting);
    const time = ()=>g.time-since;
    function effect(x,y,text,tone='#ffdf62'){
      effects.push({x,y,text,tone,t:g.time});
      if(effects.length>12)effects.shift();
    }
    function reward(p,n,label){
      effect(p.x,p.y-57,label||'+'+n);
      p.cheer=g.time+.42;
    }
    function pay(p,n,label) {
      if(!p.resting) g.score(p,n,label);
    }
    function release(p){
      p.downA=false;p.buffer=0;p.chargeStart=null;p.charge=0;p.dig=false;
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
      if(support&&(support.type==='ledge'||support.type==='lift')){
        return {x:clamp(x,support.x+16,support.x+support.w-16),y:yOf(support,time()),i:ground};
      }
      let pick=null, best=Infinity;
      map.blocks.forEach((b,i)=>{
        if(!['land','belt','lift','spring','bridge'].includes(b.type))return;
        const px=clamp(x,b.x+28,b.x+b.w-28),d=Math.abs(px-x);
        if(d<best){best=d;pick={x:px,y:yOf(b,time()),i};}
      });
      return pick;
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
        // The checkpoint's 415px platform starts 74px into the viewport.
        point=landing(camera+107+(slot%20)*18);
      }
      else {
        const r=slot%20;
        point=r<8?{x:92+r*92,y:352,i:0}:r<15?{x:149+(r-8)*79,y:248,i:1}:
          {x:226+(r-15)*87,y:144,i:2};
      }
      Object.assign(p,{x:point.x,y:point.y,ground:point.i,vx:0,vy:0,facing:boss&&slot%2?-1:1,
        bubble:false,immune:g.time+1.6,coyote:g.time+.1,ready:true,locked:0,attack:0,
        throwAt:0,slide:0,kick:0,wall:0,stagger:0,land:0,cheer:0,behind:0,finished:false,
        rescue:0,useItem:0,greeting:0,struggle:0,turnLock:0,atFlag:0});
    }
    function fresh(p){
      Object.assign(p,{power:0,powerEnd:0,pack:0,nextB:0,nextC:0,talk:0,nextTalk:0,
        willing:0,lastGrab:null,grabLock:0,airBoost:0,escape:0,findTime:0});
      p.tally={coins:0,saves:0,toss:0};
    }
    function setup(next, bossId=0) {
      const entering=bossId>0;
      zone=next; phase=entering?'boss':'race'; since=g.time; gate=0; camera=0;
      show=null; first='';lostAt=null;checkpoint=0;
      off=new Set();effects=[];words=[];nextChat=0;
      // A boss belongs to the current zone, including its difficulty.
      map=course(stageSeed,zone,entering?map.world:rules.world,entering?map.level:levelOf(rules),bossId);
      if(entering){
        const count=Math.max(1,active().length);
        const max=bossId===3?4:bossId===5?3:clamp(Math.ceil(count*.75)+2+map.level,4,20);
        boss={id:bossId,x:512,y:352,hp:max,max,angle:0,wave:0,warning:false,flash:0,
          switches:0,turn:0,attackAt:2.8,dir:1,charging:false,fruitAt:[0,0,0,0,0]};
      }else boss=null;
      g.players.forEach((p,i)=>{
        if(!entering)fresh(p);
        else{p.pack=0;p.power=p.powerEnd=0;}
        p.fruit=false;p.tumble=0;p.climb=0;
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
      fresh(p); place(p,slot,true);
      p.name=p.name||p.nickname||'冒險家';
    }
    function leave(p){
      detach(p);
      words=words.filter(w=>w.p!==p);
    }
    function configure(next) {
      if((next.prank||'party')!==(rules.prank||'party') && next.prank==='coop'){
        g.players.forEach(p=>{detach(p);p.chargeStart=null;p.charge=0;});
      }
      rules=next;
    }
    function chat(p,n) {
      if(!Number.isInteger(n)||!chats[n]||g.time<p.nextTalk||g.time<nextChat)return false;
      p.greeting=g.time+.54;
      p.talk=n; p.nextTalk=g.time+1.2;nextChat=g.time+.075;
      if(n===4)p.willing=g.time+5;
      words=words.filter(w=>w.p!==p&&w.end>g.time);
      words.push({p,end:g.time+2.35});
      if(words.length>5)words.shift();
      return true;
    }
    function bubble(p) {
      if(p.bubble)return;
      detach(p);release(p);
      p.bubble=true;p.fell=g.time;p.ground=-1;p.power=0;p.powerEnd=0;p.vx=p.vy=0;
      p.y=clamp(p.y,140,391);
      p.x=clamp(p.x,camera+25,camera+992);
      p.say=0;
    }
    function save(p,friend) {
      if(friend && !friend.rider && !friend.finished && !friend.lifted){
        friend.rescue=g.time+.468;
        if(!moving(friend)&&Math.abs(p.x-friend.x)>3)friend.facing=Math.sign(p.x-friend.x);
      }
      const spot=landing(clamp(friend?friend.x:camera+265,camera+45,camera+951),friend&&friend.ground);
      place(p,0,false);
      p.x=spot.x;p.y=spot.y-24;p.ground=-1;
      if(friend){
        friend.tally.saves++;
        if(g.time>=(p.rewardSave||0)){ pay(friend,2,'救援 +2');p.rewardSave=g.time+6; }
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
      const speed=(p.airBoost>g.time?450:144)*dt;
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
    function carry(p) {
      if(boss||g.time<p.nextC)return false;
      const q=p.rider||target(p,61,true);
      if(!q){
        if(rules.prank==='coop'&&target(p,61))effect(p.x,p.y-40,'等隊友求助');
        return false;
      }
      if(!p.rider){
        q.willing=0;release(q);q.lifted=p;p.rider=q;q.ground=-1;
        q.grabbed=g.time;q.lastGrab=p.id;q.escape=0;p.nextC=g.time+.18;
      }else{
        detach(p);
        const aim=moving(p)||p.dy<-.3;
        const up=p.dy<-.48, speed=rules.prank==='chaos'?500:374;
        const safe=landing(p.x+p.facing*34,p.ground);
        q.x=aim?p.x+p.facing*26:safe.x;q.y=aim?p.y-46:safe.y-14;
        q.vx=aim?(up?140:speed)*p.facing:0;q.vy=aim?(up?-706:-390):0;
        q.ground=-1;q.grabLock=g.time+4;q.immune=g.time+2;q.takeoff=-10;
        q.locked=g.time+(aim ? .28 : 0);p.nextC=g.time+.55;
        if(aim){q.struggle=0;q.tally.toss++;p.throwAt=g.time+.36;p.turnLock=g.time+.22;q.tumble=g.time+.46;}
      }
      return true;
    }
    function foeY(f){return f.y+Math.sin(f.phase+time()*2)*3;}
    function bossHit(p,damage=1) {
      if(!boss||boss.hp<=0||p.bossDelay>g.time)return false;
      p.bossDelay=g.time+.7;boss.flash=g.time+.19;
      boss.hp=Math.max(0,boss.hp-damage);pay(p,2,'幫手 +2');
      return true;
    }
    function defeat(p,i){
      off.add('e'+i);pay(p,2,'+2');
    }
    function push(p){
      if(p.chargeStart==null)return false;
      const charge=clamp((g.time-p.chargeStart)/.8,0,1);
      p.charge=0;p.chargeStart=null;
      p.nextB=g.time+(rules.prank==='chaos' ? .34 : .56);p.attack=g.time+.32;p.turnLock=g.time+.18;
      const power=143+charge*350+(Math.abs(p.vx)>182?82:0);
      const reach=66+charge*16;
      if(boss){
        if((boss.id===1||boss.id===4)&&near(p,boss.x,boss.y,reach+50))
          bossHit(p,charge>.88?2:1);
        return true;
      }
      let hit=false;
      map.foes.forEach((f,i)=>{
        if(!off.has('e'+i)&&near(p,foeX(f,time()),foeY(f),reach)){defeat(p,i);hit=true;}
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
      if(key==='upA'){p.downA=false;return true;}
      if(phase==='show'||p.finished)return false;
      if(key==='upB'){
        if(p.chargeStart!=null&&moving(p))p.facing=Math.sign(p.dx);
        return push(p);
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
      if(p.stagger>g.time)return false;
      if(moving(p)&&p.turnLock<=g.time)p.facing=Math.sign(p.dx);
      if(key==='a'){
        if(p.downA&&g.time-p.jumpAt<.6)return false;
        p.downA=true;p.jumpAt=g.time;p.buffer=g.time+.14;
        return true;
      }
      if(key==='b' && p.chargeStart==null && g.time>=p.nextB && !p.rider) {
        p.chargeStart=g.time;return true;
      }
      if(key==='c'&&p.chargeStart==null)return carry(p);
      if(key==='item')return use(p);
      return false;
    }
    function fly(p,vy){
      p.ground=-1;p.vy=vy;p.coyote=-1;p.buffer=0;p.dig=false;
    }
    function motion(p,dt) {
      const t=g.time, oldY=p.y, oldX=p.x, was=p.ground, grounded=was>=0;
      const locked=p.locked>t;
      if(!locked&&moving(p)&&p.turnLock<=t)p.facing=Math.sign(p.dx);
      if(p.chargeStart!=null){
        p.charge=clamp((t-p.chargeStart)/.8,0,1);
        // A lost release cannot leave a character permanently charging.
        if(t-p.chargeStart>1.25)push(p);
      }
      if(grounded){
        p.coyote=t+.115;
        if(p.ground>=0 && map.blocks[was].travel)p.y=yOf(map.blocks[was],time());
      }
      if(p.buffer>t&&!locked){
        if(grounded||p.coyote>t){
          fly(p,p.rider?-485:p.power===2?-598:-546);
          p.takeoff=t;
        }else if(p.wall && p.wallUntil>t){
          p.vx=-p.wall*248;p.facing=-p.wall;
          fly(p,-540);p.locked=t+.15;p.climb=t+.3;p.takeoff=t;p.wall=0;
        }
      }
      if(p.downA&&t-p.jumpAt>.58)p.downA=false;
      const crouch=p.dy>.59;
      if(grounded&&crouch&&Math.abs(p.vx)>145&&p.slide<=t)p.slide=t+.32;
      p.duck=crouch&&grounded;
      if(!grounded&&crouch&&!locked&&t-(p.takeoff||0)>.18)p.dig=true;
      if(!locked){
        const speed=(p.rider?143:p.power===2?280:p.duck?72:215)*(p.chargeStart!=null ? .65 : 1);
        const targetVX=p.dx*speed;
        const rate=grounded&&map.world==='snow'?3.8:grounded?15:8.8;
        if(t>p.slide)p.vx+=(targetVX-p.vx)*Math.min(1,dt*rate);
        if(!grounded&&map.world==='sky')p.vx+=dt*130*Math.sin(t*1.8);
      }
      if(boss&&boss.id===4&&boss.warning)p.vx+=dt*470*Math.sign(p.x-boss.x);
      const belt=grounded&&map.blocks[was].type==='belt'?86:0;
      p.x=clamp(p.x+(p.vx+belt)*dt,17,boss?1007:map.end+125);
      const gravity=map.world==='stars'?920:1260;
      if(!p.downA && p.vy< -258 && t-p.takeoff<.27 && !(p.climb>t))p.vy=-258;
      p.vy=p.dig?738:Math.min(840,p.vy+dt*gravity);
      p.y+=dt*p.vy;
      const ceiling=p.rider?119:74;
      if(p.y<ceiling){p.y=ceiling;p.vy=Math.max(0,p.vy);}
      p.ground=-1;
      let height=Infinity, floor=-1;
      const lo=p.x-11, hi=p.x+11;
      map.blocks.forEach((b,i)=>{
        if(b.x>hi||b.x+b.w<lo||off.has('b'+i))return;
        const y=yOf(b,time());
        if(b.type==='bell'&&p.vy<0&&oldY-39>=y+40&&p.y-39<y+40&&!off.has('r'+i)){
          off.add('r'+i); p.tally.coins+=3;
          pay(p,3,'響鈴 +3');
          // A bell rings once for the whole party. It never knocks someone
          // into a gap, and stays solid as a top platform.
          effect(b.x+b.w/2,y-27,'+3','#ffe673');
        }
        if(b.type==='wall'&&oldY>y+4&&p.y-38<y+84){
          const side=oldX<b.x+b.w/2?1:-1;
          p.x=side===1?b.x-11:b.x+b.w+11;
          p.vx=0;p.wall=side;p.wallUntil=t+.12;
          return;
        }
        if(p.vy<0||oldY>y+3||p.y<y||y>=height)return;
        if((b.type==='ledge'||b.type==='crumb')&&p.dig){
          if(b.type==='crumb') { off.add('b'+i);effect(p.x,y,'碎！'); }
          return;
        }
        height=y;floor=i;
      });
      if(floor!==-1){
        const b=map.blocks[floor];
        if(was<0&&p.vy>270)p.land=t+.115;
        p.y=height;p.vy=0;p.ground=floor;p.dig=false;
        if(b.type==='spring'&&p.x>b.x+24&&p.x<b.x+98&&was!==floor){
          fly(p,-673);p.takeoff=-10;
        }
        if(b.type==='crumb'&&p.slide>t)off.add('b'+floor);
      }
      if(p.y>444 || p.x<camera-16){bubble(p);return;}
      if(!boss&&camera>0&&p.x<camera+45){
        if(!p.behind)p.behind=t;
        if(t-p.behind>1.35){bubble(p);return;}
      }else p.behind=0;
      if(p.power&&t>p.powerEnd)p.power=0;
      if(p.rider&&t-p.rider.grabbed>2.5){p.rider.grabLock=t+3;detach(p);}
    }
    function collect(p){
      const s=time();
      if(!boss){
        const reach=p.power===3?144:34;
        for(let i=0;i<map.coins.length;i++){
          const c=map.coins[i];
          if(Math.abs(c.x-p.x)>reach||off.has('c'+i)||!near(p,c.x,c.y+21,reach))continue;
          off.add('c'+i);p.tally.coins++;pay(p,1,'+1');
        }
        map.foes.forEach((f,i)=>{
          if(off.has('e'+i)||Math.abs(f.x-p.x)>f.w+31)return;
          const x=foeX(f,s), y=foeY(f);
          if(Math.abs(x-p.x)>30||p.y<y-34||p.y>y+28)return;
          if(p.vy>=0&&p.y<y-13){defeat(p,i);fly(p,-410);p.takeoff=-10;}
          else impact(p,Math.sign(p.x-x)||-1,217);
        });
      }
      if(!p.pack&&!p.fruit)map.gifts.forEach((gift,i)=>{
        if(p.pack||p.fruit||off.has('g'+i)||!near(p,gift.x,gift.y+24,33))return;
        off.add('g'+i);
        if(gift.item===5){
          p.fruit=true;boss.fruitAt[i]=s+3.2;
        }else{p.pack=gift.item;effect(p.x,p.y-51,items[p.pack]);}
      });
    }
    function battleStep(team,dt){
      const b=boss, t=time(), n=b.id, period=3.4-map.level*.31;
      b.warning=b.attackAt>t && b.attackAt-t<.77;
      if(n===5){
        if(b.charging){
          b.x+=dt*b.dir*380;
          if(b.x<=72||b.x>=952){
            b.x=clamp(b.x,72,952);b.charging=false;b.attackAt=t+1.7;
            const byWall=team.some(p=>alive(p)&&Math.abs(p.x-b.x)<210);
            if(byWall){b.hp--;b.flash=g.time+.28;effect(b.x,220,'撞中！');}
            else effect(b.x,220,'企近牆邊！');
          }
        }else if(b.attackAt<=t){
          const target=team.find(p=>alive(p)&&Math.abs(b.x-p.x)>129);
          b.dir=target?Math.sign(target.x-b.x):b.x<512?1:-1;b.charging=true;
        }
      }else{
        b.x=512+Math.sin(t*(n===4?1.2:.81))*(n===3?32:n===4?328:210);
        b.y=n===4?244+Math.sin(t*2.1)*71:n===1?351-Math.abs(Math.sin(t*2.3))*58:352;
        if(t>=b.attackAt){
          b.attackAt=t+period;b.wave=1;b.origin=b.x;
        }
        if(b.wave){b.wave+=dt*(209+map.level*32);if(b.wave>940)b.wave=0;}
      }
      if(n===2)b.fruitAt.forEach((end,i)=>{if(end&&t>end){off.delete('g'+i);b.fruitAt[i]=0;}});
      for(const p of team){
        if(!alive(p))continue;
        if(n===3){
          [110,320,704,915].forEach((x,i)=>{
            if(p.ground===0&&Math.abs(x-p.x)<32&&!(b.switches&(1<<i))&&bossHit(p))b.switches|=1<<i;
          });
        }
        const distance=Math.abs(p.x-b.x);
        if(n===2&&p.fruit&&distance<79&&Math.abs(p.y-b.y)<100&&bossHit(p))p.fruit=false;
        if((n===1||n===4)&&distance<55&&p.vy>0&&p.y>=b.y-88&&p.y<b.y-50){
          if(bossHit(p)){fly(p,-449);p.takeoff=-10;}
        }else if(n===5&&b.charging&&distance<55&&p.y>287)impact(p,b.dir,340);
        if(b.wave&&p.y>332&&Math.abs(Math.abs(p.x-b.origin)-b.wave)<16)
          impact(p,Math.sign(p.x-b.origin)||1,251);
      }
      b.hp=Math.max(0,b.hp);
      if(b.hp<=0){
        for(const p of team)pay(p,4,'合作 +4');
        celebrate(true);
      }
    }
    function celebrate(cleared){
      phase='show';lastFinish=g.time;
      let awards=[];
      for(const [field,title] of [['saves','救援'],['coins','收集'],['toss','飛得最多']]){
        let best=null;
        for(const p of g.players)if(p.tally[field]>(best?best.tally[field]:0))best=p;
        if(best)awards.push(title+' · '+best.name);
      }
      show={title:cleared?'全隊擊退'+bosses[boss.id-1]+'！':'第 '+zone+' 關完成！',
        first,awards};
    }
    function finishRace(players) {
      for(const p of players){
        if(p.bubble||p.lifted||p.finished||p.x<map.end)continue;
        p.finished=true;p.vx=p.vy=0;detach(p);
        p.ground=map.blocks.length-1;p.y=map.blocks[p.ground].y;release(p);
        if(!gate){first=p.name;gate=g.time+8;pay(p,5,'領先 +5');}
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
      if(p.bubble){
        action=t-p.fell<.44?'fall':'bubble';
        elapsed=(t-p.fell)*1000;
      }else if(p.struggle>t && (p.lifted||p.escape>=3)){
        action='escape';elapsed=360-(p.struggle-t)*1000;
      }else if(p.lifted)action='carried';
      else if(p.tumble>t)action='tumble';
      else if(p.stagger>t){action='hit';elapsed=(1-(p.stagger-t)/.3)*480;}
      else if(phase==='show'||p.finished)action='win';
      else if(p.throwAt>t){action='toss';elapsed=(1-(p.throwAt-t)/.36)*354;}
      else if(p.attack>t){action='push';elapsed=(1-(p.attack-t)/.32)*318;}
      else if(p.chargeStart!=null)action='charge';
      else if(p.rider)action='carry';
      else if(p.useItem>t){action='use';elapsed=390-(p.useItem-t)*1000;}
      else if(p.rescue>t){action='rescue';elapsed=468-(p.rescue-t)*1000;}
      else if(p.climb>t)action='climb';
      else if(p.dig)action='drop';
      else if(p.ground<0){
        action='jump';
        elapsed=clamp((p.vy+575)*.48,38,514);
      }else if(p.slide>t)action='slide';
      else if(p.duck)action='duck';
      else if(p.greeting>t){action='wave';elapsed=540-(p.greeting-t)*1000;}
      else if(p.land>t)action='land';
      else if(Math.abs(p.vx)>25)action=Math.abs(p.vx)>122?'run':'walk';
      else if(p.cheer>t)action='win';
      else if(window.GNCharacterMotion && window.GNCharacterMotion.idleAction)
        action=window.GNCharacterMotion.idleAction(elapsed,p.resting);
      if(p.pose!==action)p.startPose=t;
      if(['duck','slide','tumble','climb','drop','land','charge'].includes(action))
        elapsed=(t-p.startPose)*1000;
      p.pose=action;p.anim=Math.round(elapsed);
      p.say=words.some(w=>w.p===p)?p.talk:0;
      p.flags=(p.resting?1:0)|(p.rider?2:0)|(p.lifted?4:0)|(p.bubble?8:0)|
        (p.located>t?16:0)|(p.immune>t?32:0)|(p.fruit?64:0)|(p.behind?128:0);
      p.color='#61e2ac';
      p.status=p.resting?'休息中':p.bubble?'救援泡泡':p.lifted?'被抱起':p.rider?'抱緊隊友':
        p.fruit?'送水果畀小熊':p.pack?'拿住'+items[p.pack]:p.finished?'過關！':p.behind?'追上大隊！':
        boss?goals[boss.id-1]:'第 '+zone+' 關 · '+worlds[map.world];
    }
    function step(dt){
      const team=active(),t=g.time;
      for(const p of g.players)if(p.resting&&p.ready){detach(p);p.ready=false;p.bubble=false;}
      effects=effects.filter(f=>t-f.t<.77);
      words=words.filter(w=>t<w.end);
      if(phase==='show'){
        if(t-lastFinish>=3)setup(zone+1);
      }else if(team.length){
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
            const q=p.lifted;p.x=q.x;p.y=q.y-45;p.vx=q.vx;p.vy=q.vy;p.facing=q.facing;
          }else if(p.bubble)float(p,team,dt);
        }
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
          team.forEach(p=>{if(alive(p)&&!p.lifted)lead=Math.max(lead,p.x);});
          // Register the actual crossing, independently of camera lag.
          while(checkpoint+1<map.flags.length && lead>=map.flags[checkpoint+1].x)checkpoint++;
          const target=clamp(lead-736,camera,Math.max(camera,map.end-830));
          camera+=Math.min((target-camera)*dt*5.5,255*dt);
          finishRace(team);
        }else battleStep(team,dt);
      }
      for(const p of g.players)updatePlayer(p);
      const title='第 '+zone+' 關 · '+worlds[map.world];
      g.hud=!team.length?title+' · 加入一齊跑！':phase==='show'?title+' · 全員集合！':
        lostAt!=null?title+' · 返回安全點':boss?bosses[boss.id-1]+' '+boss.hp+' / '+boss.max+' · '+goals[boss.id-1]:
        gate?'等埋隊友 · '+Math.ceil(Math.max(0,gate-t))+' 秒':title+' · 進度 '+Math.min(100,Math.floor(Math.max(0,...team.map(p=>p.bubble?0:p.x-736))/(map.end-736)*100))+'%';
    }
    function scene(){
      return {map,phase,time:time(),t:g.time,camera,off,players:g.players,boss,show,effects,
        celebration:g.time-lastFinish,remaining:gate?Math.ceil(gate-g.time):0};
    }
    function draw(c) {
      c.save();c.translate(0,152);
      window.GNAdventureArt(c,scene(),{left:camera,width:1024,low:g.lowFx,names:rules.tvNames||'all'});
      c.restore();
    }
    // No display names, image URLs, or score authority travel on this stream.
    // Row layout is shared with the reader in adventure-view.js.
    function snapshot(full){
      const info={q:++tick,zone,world:map.world,level:map.level,phase,bid:map.boss,
        t:Math.round(g.time*1000),age:Math.round(time()*1000),seed:stageSeed,
        actors:g.players.map(p=>{
          const row=[p.id,p.flags||0,p.pack,p.say||0,Math.round(p.charge*100)];
          if(full)row.push(Math.round(p.x),Math.round(p.y),Math.round(p.vx),Math.round(p.vy),
            p.facing,poses.indexOf(p.pose),p.anim||0,p.power||0);
          return row;
        })};
      if(!full)return info;
      info.left=Math.round(camera);
      info.off=Array.from(off);
      if(boss)info.b=[Math.round(boss.x),Math.round(boss.y),boss.hp,boss.max,
        Math.round(boss.wave),Math.round(boss.origin||0),+boss.warning,+boss.charging,boss.switches,+(boss.flash>g.time),boss.dir];
      if(show){info.show=show;info.celebration=g.time-lastFinish;}
      return info;
    }
    setup(1);
    return {join,leave,step,control,draw,snapshot,scene,configure,release,reward};
  };
})();
