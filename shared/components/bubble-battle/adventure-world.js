/* Deterministic routes shared by the TV and controller. Only step/visit/use
   and enemy contacts on the TV can award anything or alter the course. */
(function(window){
  'use strict';
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const acting=p=>!p.resting&&!p.lifted&&!p.bubble&&!p.finished;
  const kinds=['snail','bee','puff','crab','frog','ghost','shell','bird'];
  // The first two sections introduce a movement on safe ground. Each later
  // section changes its use. The original lower route remains a way around.
  // [finale, reward, inhabitants, side trips, platforms]
  const themes={
    forest:['巨樹倒下，跳過樹幹！',9,[0,4,1,6,7,3],
      ['den','chest','pet'],['branch','rope','rope','branch','zip','canopy']],
    beach:['巨浪追上嚟，跳！',7,[3,2,4,7,1,6],
      ['waterfall','pet','tunnel'],['stream','raft','raft','stream','raft','raft']],
    snow:['雪崩！跑上高處',11,[0,6,7,5,4,1],
      ['wall','pet','den'],['boost','zip','boost','zip','raft','boost']],
    lava:['熔岩湧上嚟！',8,[2,0,3,6,5,1],
      ['tunnel','wall','pet'],['vent','zip','vent','zip','vent','vent']],
    sky:['暴風到，乘風跳！',6,[1,7,5,4,2,1],
      ['cloud','vine','pet'],['wind','rope','wind','zip','wind','rope']],
    candy:['大蛋糕滾落嚟！',9,[4,0,2,7,3,6],
      ['chest','cloud','pet'],['spring','raft','spring','spring','rope','spring']],
    stars:['黑洞出現，向右跑！',12,[5,1,7,2,4,5],
      ['cloud','tunnel','pet'],['zip','wind','rope','zip','wind','zip']],
    factory:['機械臂落嚟，快跳！',13,[6,3,4,7,0,2],
      ['wall','chest','pet'],['belt','zip','boost','belt','rope','belt']]
  };
  const powers=['羽毛斗篷','冰晶','巨型果實','泡泡手套','魔法種子','雷電鞋','旋風帽','變身果'];
  const hints=['空中再跳，長按滑翔','凍住敵人，踩冰過河','向前衝破障礙','踩泡泡上高處','借藤蔓登高','空中再按 A 衝刺','空中再按 A 上升','貼牆按 A 攀上去'];
  const limit=12;
  function spaceRewards(m){
    // Reserve a clear silhouette even when both floors of a detour are
    // visible. Keep the gem within one standard jump of the second step.
    for(const [i,s] of m.stars.entries()){
      const target=m.blocks.filter(b=>b.type==='secret'&&b.secret===i).at(-1);
      const x=target.x+target.w/2, y=target.y-42;
      let best=Infinity;
      for(const dx of [0,-29,29,-57,57,84,-84,-110,110]){
        for(const dy of [0,-28,-55,-85,-112,12]){
          const tx=Math.round(x+dx),ty=Math.max(77,Math.round(y+dy));
          let score=Math.abs(dx)+Math.abs(ty-y);
          if(m.blocks.some(b=>tx>=b.x-22&&tx<=b.x+b.w+22&&
            ty>=b.y-28-Math.abs(b.travel)&&ty<=b.y+51+Math.abs(b.travel)))score+=10000;
          if(m.gifts.some(g=>Math.abs(tx-g.x)<50&&Math.abs(ty-g.y)<57))score+=5000;
          if(m.secrets.some(q=>Math.abs(tx-q.x)<58&&ty>q.y-99&&ty<q.y+19))score+=5000;
          if(score<best){best=score;s.x=tx;s.y=ty;}
        }
      }
    }
    // Show the signature power before any optional detour. Keep its box on
    // the approach, clear of the visible starting characters.
    const first=m.gifts.slice().sort((a,b)=>a.x-b.x)[0];
    if(first){first.x=771;first.y=313;first.personal=true;m.starter=m.gifts.indexOf(first);}
    // Reserve the fifth section-independent slot for the final chase.
    const tail=m.gifts.slice().sort((a,b)=>b.x-a.x)[0];
    const runway=m.blocks.find(b=>b.x>=m.sections[5].x&&b.type!=='secret'&&b.y>=290&&b.w>220);
    if(runway&&tail&&tail!==first){
      tail.x=runway.x+Math.min(245,runway.w-70);
      tail.y=runway.y-39;
    }
    for(const s of m.secrets){
      const conflict=(tx)=>m.gifts.some(q=>Math.abs(q.x-tx)<71&&q.y>=s.y-96&&q.y<=s.y+12)||
        m.blocks.some(b=>(b.type==='bell'||b.type==='wall')&&b.x<tx+55&&b.x+b.w>tx-55&&b.y<s.y&&b.y+54>s.y-90);
      if(conflict(s.x)){
        const b=m.blocks.find(b=>b.type!=='secret'&&b.y===s.y&&b.x<=s.x&&s.x<=b.x+b.w);
        for(const dx of [-70,70,-115,115]){
          if(!b||s.x+dx<b.x+22||s.x+dx>b.x+b.w-22||conflict(s.x+dx))continue;
          s.x+=dx;break;
        }
      }
    }
    // Never hide the arc that signals a take-off point. Remove decorative
    // duplicates only, with the same deterministic ordering on every client.
    m.coins=m.coins.filter(o=>o.guide||o.rare||!(
      m.stars.some(s=>Math.hypot(o.x-s.x,o.y-s.y)<32)||
      m.gifts.some(g=>Math.abs(o.x-g.x)<32&&Math.abs(o.y-g.y)<31)||
      m.secrets.some(s=>Math.abs(o.x-s.x)<43&&o.y>s.y-78&&o.y<=s.y+12)));
  }
  function build(m){
    if(m.boss||!m.sections)return m;
    const [finale,gift,foes,secrets,deck]=themes[m.world];
    const variant=((m.seed>>>0)+m.zone*17)>>>0;
    m.support=[];m.stars=[];m.secrets=[];m.eventStart=null;m.finale=finale;
    m.rushX=m.sections.at(-1).x-440;
    const ledge=(type,x,y,w,travel=0,extra={})=>{
      const b={type,x:Math.round(x),y:Math.round(y),w,travel,phase:(x%57)*.09,...extra};
      m.blocks.push(b);return b;
    };
    const grounds=new Set(['land','belt','spring','wind','bridge','vent']);
    for(const [i,segment] of m.sections.entries()){
      const x=segment.x,next=m.sections[i+1]?.x||m.end-618;
      const base=m.blocks.find(b=>grounds.has(b.type)&&b.x>=x&&b.x<next);
      if(!base)continue;
      const type=deck[i], cx=Math.round(base.x+Math.min(base.w*.5,210));
      const stage=m.foes[i];
      if(stage){
        stage.kind=kinds[foes[i]];
        stage.index=i;stage.state=null;
      }
      if(type==='stream'||type==='boost'||type==='belt'||type==='vent'||type==='wind'||type==='spring'){
        if(type==='vent'){
          // A launch right beside a pit can make even a perfect landing
          // impossible. Use a short plate with a full jump of runoff.
          if(base.w>=345)ledge('vent',base.x+24,base.y-2,56);
        }else if(base.type==='land') {
          base.type=type;
          if(type==='belt')base.dir=i%2?-1:1;
        }
      }else if(type!=='canopy'&&type!=='branch'){
        // Turn a real step into the themed mechanism rather than drawing
        // another platform over an existing landing.
        const step=m.blocks.find(b=>b.type==='ledge'&&b.x>=base.x&&b.x<next&&b.y>175);
        if(step){
          step.type=type;
          step.travel=type==='rope'?25:type==='raft'?16:22;
        }else ledge(type,cx-50,base.y-84,108,18);
      }
      if(i%2===0){
        const kind=secrets[i/2], hidden=m.secrets.length;
        const end=Math.min(next,base.x+base.w-50);
        const upper=m.blocks.filter(b=>['ledge','branch','raft','rope','zip','crumb','lift'].includes(b.type)&&b.x>=base.x&&b.x<next-195)
          .sort((a,b)=>a.y-b.y)[0];
        const open=kind==='cloud'||kind==='vine'||kind==='pet';
        const sx=Math.round(open&&upper?upper.x+upper.w*.5:Math.min(cx+92,end));
        const sy=open&&upper?upper.y:base.y;
        m.secrets.push({x:sx,y:sy,w:94,kind});
        const high=clamp(sy-92,121,237);
        const offset=variant%2?141:120;
        ledge('secret',sx+24,high,118,0,{secret:hidden});
        ledge('secret',sx+171,Math.max(104,high-35),135,0,{secret:hidden});
        // Same camera, two exits. A missed bonus path always rejoins the
        // main course. A crystal can also be reached via a throw or glide.
        m.stars.push({x:sx+offset+88,y:Math.max(82,high-68)});
      }
    }
    if(m.world==='forest'){
      const tree=m.flags[1];
      // The first cooperative launch restores a crossing for the rest.
      const base=m.blocks.find(b=>b.x>tree.x&&b.y>285&&b.x-tree.x<520);
      if(base)ledge('teamBridge',tree.x+233,307,Math.ceil(base.x-tree.x-175));
    }
    // Preserve the five boxes including the designated co-op prize. The
    // village holds different abilities on later visits, even on a fixed map.
    const ordered=m.gifts.slice().sort((a,b)=>a.x-b.x);
    if(ordered[0])ordered[0].item=gift;
    if(ordered[1])ordered[1].item=6+(variant+3)%8;
    if(ordered[2])ordered[2].item=10;
    if(ordered[3])ordered[3].item=1+variant%4;
    if(ordered[4])ordered[4].item=6+(variant+6)%8;
    // A distinct optional canopy track during the pursuit. The machine/rope
    // route oscillates above the safe lanes and finishes before the gate.
    const track={forest:'branch',beach:'raft',snow:'zip',lava:'raft',sky:'wind',candy:'spring',stars:'zip',factory:'belt'}[m.world];
    for(let i=0;i<4;i++){
      const x=m.rushX+65+i*431;
      if(x>=m.end-395)break;
      const y=229-26*(i%2);
      if(m.blocks.some(b=>b.x<x+141&&b.x+b.w>x&&Math.abs(b.y-y)<54))continue;
      ledge(track,x,y,141,track==='raft'||track==='zip'?21:0,{dir:1});
      m.coins.push({x:x+65,y:y-34,rare:true});
    }
    if(m.world==='stars'||m.world==='factory'){
      m.fields=[0,2,4].map(i=>({x:m.sections[i].x+212,w:181,kind:m.world}));
    }
    spaceRewards(m);
    m.supportBase=m.blocks.length;
    for(let i=0;i<limit;i++)ledge('assist',-4096,306,0);
    return m;
  }
  function special(m,time,off){
    if(m.eventStart==null||time<m.eventStart||off?.has('finale'))return null;
    const age=time-m.eventStart, w=m.end-m.rushX+300;
    const progress=clamp((age-1.65)*((182+m.level*11)/w),0,1);
    return {x:m.rushX-270+w*progress,y:270,w,kind:m.world,progress,
      phase:age<1.65?'warn':progress<1?'run':'end'};
  }
  // One enemy chooses one target for the whole wind-up. Never chase the
  // current leader mid-flight. A newcomer sees the same tell and endpoint.
  function sense(f,c){
    if(!['bee','bird','ghost','frog'].includes(f.kind))return;
    const now=c.time;
    if(f.intent&&now<f.intent.until)return;
    const prev=f.intent;f.intent=null;
    let q, distance=300;
    const mid=f.x+f.w/2;
    for(const p of c.team){
      const d=Math.abs(p.x-mid);
      if(acting(p)&&d<distance){distance=d;q=p;}
    }
    if(!q)return;
    const start=prev?.x??Math.round(enemy(f,now).x), dir=q.x<start?-1:1;
    const target=Math.round(clamp(q.x+clamp(q.vx*.35,-75,75),f.x+9,f.x+f.w-9));
    if(f.kind==='ghost'){
      const seen=dir*q.facing<0;
      const x=Math.round(clamp(start+(seen?0:dir*11),f.x,f.x+f.w));
      f.intent={start,x,at:now,until:now+.125,mode:seen?0:1};
    }else if(f.kind==='frog'){
      if(q.hopAt>c.g.time-.32&&q.hopAt>=0&&(!prev||q.hopAt>prev.at+c.g.time-now)){
        f.intent={start,x:target,at:now,until:now+1.49,mode:2};
      }
    }else{
      f.intent={start,x:target,at:now,until:now+2.3,mode:3};
    }
  }
  function pursue(f,t){
    const r=f.intent,d=Math.max(0,t-r.at);
    const dir=r.x<r.start?-1:1,kind=f.kind;
    if(r.mode<2)return {kind,x:r.start+(r.x-r.start)*clamp(d*8,0,1),
      y:f.y-12+9*Math.sin(t*3),dir,phase:r.mode?'active':'rest'};
    const hop=r.mode===2,delay=hop?.19:.68,dt=clamp((d-delay)/(hop?.93:1.15),0,1);
    const progress=dt*dt*(3-2*dt);
    const lift=Math.sin(Math.PI*dt);
    const y=hop?f.y-119*lift:f.y-(kind==='bee'?97:75)*(1-lift);
    return {kind,x:r.start+(r.x-r.start)*progress,y,dir,phase:d<delay?'warn':dt<1?'active':'rest'};
  }
  function enemy(f,time){
    const state=f.state;
    if(state&&state.until>=time){
      const x=state.x+(state.dir||0)*333*(time-state.start);
      return {x,y:state.y,dir:state.dir||1,phase:state.dir?'active':'rest',kind:f.kind};
    }
    if(f.intent&&f.intent.until>=time)return pursue(f,time);
    const a=f.phase+time*1.55, t=(time+f.phase)%3.8;
    let x=f.x+f.w*(.5+.47*Math.sin(a)),y=f.y+2.4*Math.sin(time*2+f.phase);
    let dir=Math.cos(a)>0?1:-1,phase='idle';
    const alert=t>=1.22&&t<2.02, live=t>=2.02&&t<3.12;
    if(f.kind==='bee'||f.kind==='bird'){
      const height=f.kind==='bee'?95:69;
      y=f.y-height+5*Math.cos(a*2)+(live?(height-4)*Math.sin((t-2.02)/1.1*Math.PI):0);
      phase=alert?'warn':live?'active':'idle';
    }else if(f.kind==='puff')phase=alert?'warn':live?'active':'rest';
    else if(f.kind==='frog'){
      phase=alert?'warn':live?'active':'idle';
      if(live)y-=105*Math.sin((t-2.02)/1.1*Math.PI);
    }else if(f.kind==='ghost'){
      phase=alert?'warn':live?'active':'rest';
      y-=10+19*Math.cos(a*1.2);
    }else if(f.kind==='crab'){
      phase=live?'active':alert?'warn':'idle';
    }else if(f.kind==='snail'){
      x=f.x+f.w*(.5+.45*Math.sin(a*.55));dir=Math.cos(a*.55)>0?1:-1;
    }
    return {x,y,dir,phase,kind:f.kind};
  }
  function roll(p,f,i,q,c){
    f.state={x:q.x,y:q.y,start:c.time,until:c.time+4.6,dir:p.facing||1,owner:p};
    c.off.add('shell'+i);c.sound('stomp');c.effect(q.x,q.y-39,'滾出去！');
  }
  function attack(p,f,i,reach,c){
    if(c.off.has('e'+i)||f.state)return false;
    const q=enemy(f,c.time);
    if(Math.hypot(p.x-q.x,p.y-q.y)>reach+(p.power===8?25:0))return false;
    if(f.kind==='ghost'&&q.phase==='rest')return false;
    if(f.kind==='crab'&&(p.x-q.x)*q.dir>0&&p.power!==8){
      c.effect(q.x,q.y-49,'繞後！');return true;
    }
    if(f.kind==='shell')roll(p,f,i,q,c);
    else c.defeat(p,i);
    return true;
  }
  function contact(p,f,i,c){
    // Returning true suppresses the ordinary patrol collision path.
    if(f.state||c.off.has('e'+i)||Math.abs(p.x-f.x)>f.w+74)return true;
    const q=enemy(f,c.time),dy=p.y-q.y;
    if((f.kind==='ghost'&&q.phase==='rest')||Math.abs(q.x-p.x)>(p.power===8?51:30)||dy< -35||dy>29)return true;
    if(p.power===8||p.dashTo>c.g.time){c.defeat(p,i);c.sound('stomp');return true;}
    if(p.vy>=0&&dy< -13&&!(f.kind==='puff'&&q.phase==='active')){
      if(f.kind==='shell')roll(p,f,i,q,c);else c.defeat(p,i);
      c.sound('stomp');p.stomp=c.g.time+.24;
      c.fly(p,p.stompHeld&&c.g.time-p.jumpAt<1.4?-595:-410);p.takeoff=-10;
    }else{
      const shield=p.power===1;
      if(c.impact(p,Math.sign(p.x-q.x)||1,217)&&!shield&&f.kind==='bird'&&p.pack&&!f.loot){
        f.loot=p.pack;p.pack=0;c.effect(q.x,q.y-52,'搶返道具！');
      }
    }
    return true;
  }
  // Helpers have fixed slots in the shared terrain. Their indices survive
  // snapshot replay, even when the owner disconnects or the platform expires.
  function placeSupport(m,b,off){
    // Players leaving the same start box often activate the same skill on
    // the same tile. Share that surface so the oldest safe step stays valid.
    const match=m.support.find(u=>u.life>0&&u.kind===b.kind&&Math.abs(u.x-b.x)<56&&Math.abs(u.y-b.y)<23);
    if(match){match.life=Math.max(match.life,b.life);return;}
    const index=m.support.length<limit?m.support.length:m.support.reduce((best,u,i,arr)=>u.life<arr[best].life?i:best,0);
    m.support[index]=b;
    if(off)off.delete('b'+(m.supportBase+index));
    const tile=m.blocks[m.supportBase+index];
    Object.assign(tile,{x:b.x,y:b.y,w:b.w});
  }
  function removeSupport(m,i){
    m.support[i].life=0;
    m.blocks[m.supportBase+i].x=-4096;
  }
  function spawn(c,p,kind,dx,dy,w,life){
    const x=Math.round(clamp(p.x+(p.facing===-1?-dx-w:dx),15,c.map.end-w));
    const y=Math.round(clamp(p.y+dy,105,367));
    placeSupport(c.map,{kind,x,y,w,owner:p.id,life},c.off);
  }
  function use(p,t,c){
    const which=p.pack;
    if(which<6||which>13)return false;
    p.pack=0;p.power=which;p.powerEnd=t+8;p.specialAt=0;
    p.dashTo=p.glide=p.specialUntil=p.morph=0;
    p.useItem=t+.39;
    if(which===7){
      spawn(c,p,'ice',18,-14,192,5);
      c.map.foes.forEach((f,i)=>{
        if(c.off.has('e'+i))return;
        const q=enemy(f,c.time);
        if(Math.abs(q.x-p.x)>370)return;
        f.state={x:q.x,y:q.y,start:c.time,until:c.time+5,dir:0};
        c.off.delete('shell'+i);c.off.add('ice'+i);
        placeSupport(c.map,{kind:'ice',x:Math.round(q.x-31),y:Math.round(q.y-36),w:62,owner:p.id,life:5},c.off);
      });
    }else if(which===9){
      for(let i=0;i<3;i++)spawn(c,p,'bubble',43+104*i,-58-60*i,70,6);
    }else if(which===10){
      spawn(c,p,'vine',17,-54,80,7);spawn(c,p,'vine',84,-139,101,7);
    }else if(which===11)spawn(c,p,'trail',-140,0,156,3);
    else if(which===12)spawn(c,p,'gust',-40,0,118,5);
    c.effect(p.x,p.y-69,hints[which-6],'#aafdea');c.sound('magic');
    return true;
  }
  // Shared by local prediction and the authoritative controller.
  function input(p,key,t,c){
    if(key!=='a'||p.stagger>t||p.locked>t||p.dig)return false;
    const m=c.map, under=m.blocks[p.ground],swim=m.world==='beach'&&p.specialUntil<=t&&
      (under?.type==='stream'||(p.ground<0&&p.y>322&&m.blocks.some(b=>b.type==='stream'&&p.x>b.x-30&&p.x<b.x+b.w+30)));
    if(swim){
      c.fly(p,-445);p.takeoff=-10;p.specialUntil=t+.43;return true;
    }
    if(p.ground>=0||p.coyote>t||p.specialAt>t)return false;
    if(p.power===6&&p.morph<=t){
      c.fly(p,-438);p.takeoff=-10;p.morph=t+5;p.glide=t+.54;p.downA=true;p.jumpAt=t;p.releaseAt=t+.58;
    }else if(p.power===11){
      p.dashTo=t+.20;p.vy=0;p.dig=false;
    }else if(p.power===12){
      c.fly(p,-534);p.takeoff=-10;p.glide=t+.6;
      if(c.g)spawn(c,p,'gust',-49,28,118,3);
    }else if(p.power===13&&p.wallUntil>t){
      c.fly(p,-660);p.takeoff=-10;p.climb=t+.45;p.vx=0;
    }else return false;
    p.specialAt=t+(p.power===12?1.6:.69);
    if(c.sound)c.sound('magic');
    return true;
  }
  // The anchor is fixed. Collision, shadows and rope art sample this same
  // displacement, so standing still carries the player with the swing.
  function xAt(b,age){
    if(b.type==='rope')return b.x+46*Math.sin(age*1.55+b.phase);
    if(b.type==='raft')return b.x+15*Math.sin(age*.92+b.phase);
    return b.x;
  }
  function lane(m,x){
    return m.fields?.find(v=>Math.abs(x-v.x)<v.w/2);
  }
  function move(p,m,t,age,off,fly){
    const b=m.blocks[p.ground];
    if(p.locked>t)return;
    if(b){
      p.morph=0;
      if(b.type==='boost'&&p.dx>.15)p.vx=Math.min(344,p.vx+25);
      if(b.type==='stream')p.vx*=.90;
      if(b.type==='zip'&&p.dx>.1)p.vx=Math.min(353,p.vx+31);
      if(b.type==='rope'||b.type==='raft')p.x+=xAt(b,age)-xAt(b,age-1/60);
      if(b.type==='assist'){
        const u=m.support[p.ground-m.supportBase];
        if(u&&u.life>0){
          if(u.kind==='trail'&&p.dx>.1)p.vx=Math.min(355,p.vx+43);
          else if(u.kind==='gust'||u.kind==='bubble'){fly(p,u.kind==='gust'?-587:-456);p.takeoff=-10;}
        }
      }
    }
    if(p.dy<-.55&&lane(m,p.x)&&!p.dig){
      // A lift is opt-in. Releasing up immediately restores normal gravity.
      if(p.ground>=0){fly(p,-133);p.takeoff=-10;}
      p.vy=m.world==='stars'?Math.max(-282,p.vy-38):-228;
      p.glide=t+.12;
    }
    if(p.power===13&&p.dy<-.6&&p.ground<0&&!p.dig){
      const ceiling=m.blocks.find((b,i)=>['ledge','bridge','crumb'].includes(b.type)&&
        !off.has('b'+i)&&p.x>=b.x&&p.x<=b.x+b.w&&Math.abs(p.y-58-b.y)<10);
      if(ceiling){p.vy=-21;p.y=ceiling.y+58;p.climb=t+.12;p.coyote=t+.09;}
    }
    if(p.power===11&&p.dashTo>t){p.vx=p.facing*510;p.vy=-21;}
    if(p.power===13&&p.wallUntil>t&&p.ground<0&&p.dx*p.wall>0){p.vy=Math.min(p.vy,p.dy<-.2?-134:0);p.climb=t+.15;}
    if(p.power===8&&p.ground>=0&&p.dx>.2)p.vx=Math.max(182,p.vx);
    if(p.ground<0&&!p.dig){
      if(p.power===6&&p.stompHeld&&p.vy>45){p.glide=t+.12;p.vy=45;}
      if(m.world==='sky'&&p.stompHeld&&p.vy>78){p.glide=t+.15;p.vy=78;}
      if(m.world==='stars'&&p.stompHeld&&p.y<237&&p.vy>15){
        p.vy=Math.min(p.vy,41);p.glide=t+.12;
      }
    }
    if(m.eventStart!=null&&m.world==='stars'){
      const z=special(m,age,off);
      if(z?.phase==='run'&&p.x-z.x<310&&p.x>=z.x-50)p.vx-=9;
    }
  }
  function floor(p,m,oldY,off,age,fly){
    if(m.world==='candy'&&p.ground>=0&&m.blocks[p.ground].type==='spring'&&p.landed&&p.stompHeld&&
        m.blocks[p.ground].x+m.blocks[p.ground].w-p.x>360){
      fly(p,-674);p.takeoff=-10;
    }
    if(p.ground>=0&&m.blocks[p.ground].type==='wind'&&p.stompHeld&&p.dy<-.25){
      fly(p,-608);p.takeoff=-10;
    }
  }
  function unlock(i,s,p,c){
    const {off,map,team,g}=c;
    if(off.has('h'+i)||Math.abs(p.x-s.x)>48||Math.abs(p.y-s.y)>59)return;
    const wall=s.kind==='wall', low=['den','waterfall','tunnel'].includes(s.kind);
    if(wall&&!(p.attack>g.time||p.power===8||p.dig))return;
    if(low&&!(p.dy>.5))return;
    let partner;
    if(s.kind==='chest'){
      partner=p.rider||team.find(q=>q!==p&&acting(q)&&Math.abs(q.x-s.x)<89&&Math.abs(q.y-s.y)<76);
      if(!partner&&team.filter(acting).length>1)return;
    }
    off.add('h'+i);p.tally.explore++;p.discoveredUntil=g.time+.48;
    c.pay(p,2,s.kind==='pet'?'救出伙伴 +2':'秘道 +2');
    if(partner){c.pay(partner,2,'開寶箱 +2');partner.tally.teamwork++;p.tally.teamwork++;}
    if(map.world==='forest'&&partner)off.add('bridge');
    if(s.kind==='vine'||s.kind==='cloud'){c.fly(p,-644);p.takeoff=-10;}
    c.sound('secret');
  }
  function visit(p,c){
    if(!acting(p))return;
    const {map:m,off,time:t,g}=c;
    if(p.power===8){
      m.blocks.forEach((b,i)=>{
        if((b.type==='wall'||b.type==='crumb')&&!off.has('b'+i)&&Math.abs(p.x-b.x-b.w/2)<b.w/2+32&&Math.abs(p.y-b.y)<82){
          off.add('b'+i);c.sound('stomp');c.effect(p.x,p.y-70,'撞開！');
        }
      });
    }
    for(const [i,s] of m.secrets.entries())unlock(i,s,p,c);
    for(const [i,s] of m.stars.entries()){
      if(off.has('s'+i)||Math.hypot(p.x-s.x,p.y-21-s.y)>39)continue;
      off.add('s'+i);p.stars=(p.stars||0)+1;p.tally.explore++;p.discoveredUntil=c.g.time+.48;
      c.pay(p,3,'星晶 +3');
      const all=m.stars.every((_,j)=>off.has('s'+j));
      for(const q of c.team)if(!q.resting)c.pay(q,all?3:1,all?'星晶集齊 +3':'全隊 +1');
      c.sound(all?'finish':'crystal');
    }
    if(p.ground>=0&&m.blocks[p.ground].type==='assist'){
      const u=m.support[p.ground-m.supportBase];
      if(u&&u.owner!==p.id&&!p.visits.has('assist'+u.owner)){
        p.visits.add('assist'+u.owner);
        const helper=c.team.find(q=>q.id===u.owner);
        if(helper){helper.tally.teamwork++;c.pay(helper,1,'架橋 +1');}
      }
    }
    if(p.x>=m.rushX&&m.eventStart==null){
      m.eventStart=t;c.sound('pursuit');c.effect(p.x,p.y-81,m.finale);
    }
    const z=special(m,t,off);
    // A single bounded front, never a moving death wall. A late joiner
    // behind it cannot be struck repeatedly. The gap underneath stays real.
    if(z?.phase==='run'&&Math.abs(p.x-z.x)<39&&!p.visits.has('front')){
      p.visits.add('front');
      if(p.y<=z.y){c.pay(p,2,'避開 +2');c.sound('stomp');}
      else if(p.power!==8){
        if(m.world==='beach'||m.world==='lava'||m.world==='sky'){
          c.fly(p,m.world==='sky'?-615:-538);p.takeoff=-10;
        }else if(c.impact(p,1,318)){
          if(p.stagger>g.time){c.fly(p,-565);p.takeoff=-10;}
          p.immune=g.time+2;
        }
      }
    }
  }
  function step(c){
    const {map:m,off,time:age}=c;
    for(let i=0;i<m.support.length;i++){
      const u=m.support[i];if(u.life>0&&(u.life-=1/60)<=0)removeSupport(m,i);
    }
    m.foes.forEach((f,i)=>{
      if(!f.state){
        if(!off.has('e'+i))sense(f,c);
        else f.intent=null;
        return;
      }
      f.intent=null;
      const u=f.state;
      if(u.until<=age||off.has('e'+i)){
        off.delete('shell'+i);off.delete('ice'+i);f.state=null;
        if(u.dir&&!off.has('e'+i))c.defeat(u.owner,i);
        return;
      }
      if(!u.dir)return;
      const pos=enemy(f,age);
      m.foes.forEach((q,j)=>{
        if(i===j||off.has('e'+j)||q.state)return;
        const a=enemy(q,age);
        if(Math.abs(a.x-pos.x)<44&&Math.abs(a.y-pos.y)<95){
          c.defeat(u.owner,j);c.sound('stomp');c.effect(a.x,a.y-50,'連鎖！');
        }
      });
    });
  }
  const supportKinds=['ice','gust','bubble','trail','vine'];
  function pack(m,t,age,team){
    const data={};
    if(m.eventStart!=null)data.r=Math.round(m.eventStart*1000);
    if(m.support.some(u=>u.life>0)){
      data.u=[];m.support.forEach((u,i)=>{
        if(u.life>0)data.u.push([i,supportKinds.indexOf(u.kind),u.x,u.y,u.w,Math.ceil(u.life*10),team.findIndex(p=>p.id===u.owner)]);
      });
    }
    m.foes.forEach((f,i)=>{
      const u=f.state, intent=f.intent;
      if(intent)(data.a||=[]).push([i,intent.start,intent.x,Math.round(intent.at*1000),Math.round(intent.until*1000),intent.mode]);
      if(!u&&!f.loot)return;
      (data.e||=[]).push([i,f.loot||0,...(u?[Math.round(u.x),Math.round(u.y),u.dir,Math.round(u.start*1000),Math.round(u.until*1000)]:[])]);
    });
    if(team.some(p=>p.power))data.p=team.map(p=>p.power?Math.max(0,Math.ceil((p.powerEnd-t)*10)):0);
    return data;
  }
  function unpack(m,data,team){
    if(!m.support)return;
    const d=data||{};
    m.eventStart=Number.isFinite(d.r)?d.r/1000:null;
    for(let i=0;i<m.support.length;i++)removeSupport(m,i);
    if(Array.isArray(d.u))for(const row of d.u.slice(0,limit)){
      if(!Array.isArray(row)||row.length!==7||!row.every(Number.isFinite))continue;
      const [i,k,x,y,w,life,slot]=row;
      if(!Number.isInteger(i)||i<0||i>=limit||!supportKinds[k]||w<=0||w>240||y<70||y>380)continue;
      while(m.support.length<=i)m.support.push({life:0,x:-4096,w:0,y:0});
      m.support[i]={kind:supportKinds[k],x,y,w,life:life/10,owner:team[slot]?.id};
      Object.assign(m.blocks[m.supportBase+i],{x,y,w});
    }
    for(const f of m.foes){f.state=f.intent=null;f.loot=0;}
    if(Array.isArray(d.a))for(const row of d.a.slice(0,m.foes.length)){
      if(!Array.isArray(row)||row.length!==6||!row.every(Number.isFinite)||!m.foes[row[0]])continue;
      const [i,start,x,a,b,mode]=row;
      m.foes[i].intent={start,x,at:a/1000,until:b/1000,mode};
    }
    if(Array.isArray(d.e))for(const row of d.e.slice(0,m.foes.length)){
      if(!Array.isArray(row)||!row.every(Number.isFinite)||!m.foes[row[0]])continue;
      const [i,loot,x,y,dir,start,end]=row;
      m.foes[i].loot=loot;
      if(row.length===7)m.foes[i].state={x,y,dir,start:start/1000,until:end/1000};
    }
  }
  window.GNAdventureWorld=Object.freeze({build,step,visit,input,use,move,floor,contact,attack,
    enemy,special,pack,unpack,powers,hints,xAt});
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
