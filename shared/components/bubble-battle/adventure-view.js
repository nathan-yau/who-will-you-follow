/* Phone presentation only. The TV or server owns collisions, pickups, rescue,
   thresholds and scores. An out-of-order packet never rewinds the course. */
(function(){
  'use strict';
  const A=window.GNAdventure, W=window.GNAdventureWorld, {clamp}=A;
  const task=['','撞擊','拋果','開掣','飛石','護盾'];
  const fly=(p,vy)=>{p.ground=-1;p.vy=vy;p.coyote=-1;p.buffer=0;p.dig=false;};
  // A private aiming guide. Simulate a neutral passenger up to the first
  // contact using real gravity, moving terrain and the release lock. The
  // passenger can steer once the lock ends, so this is an estimate.
  window.GNAdventureTrajectory=function(c,s,v,rows){
    if(!v.id||s.phase!=='race')return;
    const hero=rows.find(r=>r.p.id===v.id);
    if(!hero||!(hero.p.flags&2))return;
    const p=A.launch(hero.p,s.chaos);
    if(!p)return;
    Object.assign(p,{ground:-1,facing:hero.p.facing,dx:0,dy:0,takeoff:-10,
      turnLock:0,locked:s.t+.28,slide:0});
    c.save();
    c.translate(-v.left,0);
    c.beginPath();
    let lastX=p.x,lastY=p.y;
    for(let i=1;i<=96;i++){
      A.advance(p,s.map,s.off,s.t+i/60,s.time+i/60,null);
      if(p.ground>=0||p.landed||p.y>430)break;
      // Space the beads by distance so they stay separate near the apex.
      if((p.x-lastX)**2+(p.y-lastY)**2<(v.low?400:196))continue;
      lastX=p.x;lastY=p.y;
      c.moveTo(p.x+3,p.y-16);
      c.arc(p.x,p.y-16,3,0,2*Math.PI);
    }
    c.strokeStyle='#103152bb';c.lineWidth=3;c.stroke();
    c.fillStyle='#fff8bd';c.fill();
    if(p.ground>=0||p.landed){
      c.beginPath();c.ellipse(p.x,p.y-1,16,5,0,0,2*Math.PI);
      c.fillStyle='#fff0a655';c.fill();
      c.lineWidth=5;c.stroke();
      c.strokeStyle='#ffe774';c.lineWidth=2.5;c.stroke();
    }
    c.restore();
  };
  window.GNAdventureView=function(canvas,avatar,onInfo){
    const c=canvas.getContext('2d'), roster=new Map(), avatars=new Map();
    let names='focus';
    function showNames(next){names=next;}
    let battle,id,enabled=false,scene,seq=0,received=0,anim=0,last=0,timeout=0;
    let me,cacheKey='',camera=null;
    function clearScene(){
      cancelAnimationFrame(anim);anim=0;
      scene=me=camera=null;last=0;forget();
    }
    function stop(){
      clearScene();clearTimeout(timeout);timeout=0;
      battle=null;enabled=false;seq=received=0;samples.local.length=samples.returning.length=0;
      cacheKey='';roster.clear();avatars.clear();
    }
    function sync(next,who,visible){
      if(!next||!who||next.settings.mode!=='adventure'){stop();return;}
      if(!battle||who!==id||next.gameId!==battle.gameId||next.serial!==battle.serial||
        next.epoch!==battle.epoch||next.leader!==battle.leader){
        const previous=battle;
        stop();
        if(previous)onInfo({ready:false});
      }
      if(battle&&battle.version!==next.version) {
        clearScene();
        seq=0;
        clearTimeout(timeout);timeout=0;
        onInfo({ready:false});
      }
      battle=next;id=who;roster.clear();
      for(const row of next.rows)roster.set(row.id,row);
      for(const key of avatars.keys())if(!roster.has(key))avatars.delete(key);
      enabled=!!visible&&battle.mode==='play'&&!battle.sealing&&battle.settings.phoneView!==false;
      if(!enabled)clearScene();
    }
    // Reconstruct only the owner's movement. The TV retains sole authority
    // over scores, other actors, interactions, hazards and map changes.
    const STEP=1000/60, horizon=460, ackWindow=1200;
    let pending=[], session='', lead=0, source=null, snapNow=false;
    let firstPaint=null,matched=null,flight=null,lastAck=0;
    const samples={local:[],returning:[]};
    function forget(){
      pending=[];source=null;lead=lastAck=0;session='';
      firstPaint=matched=flight=null;
    }
    function record(key,ms){
      if(ms<0||ms>1600)return;
      const arr=samples[key];arr.push(Math.round(ms));if(arr.length>60)arr.shift();
    }
    function latency(){
      function stats(arr){
        const v=arr.slice().sort((a,b)=>a-b);
        return {n:v.length,p50:v[Math.ceil(v.length*.5)-1],p95:v[Math.ceil(v.length*.95)-1]};
      }
      return {local:stats(samples.local),returning:stats(samples.returning)};
    }
    function input(kind,x,y,stamp){
      if(!enabled||!me||!scene||kind==='chat'||kind==='find'||!stamp)return;
      if(session&&session!==stamp.s){pending=[];lastAck=0;flight=null;}
      session=stamp.s;
      const entry={...stamp,k:kind,x,y};
      pending.push(entry);
      if(pending.length>32)pending.shift();
      if(kind==='a'&&!(me.flags&12)){
        firstPaint={at:stamp.at,y:me.y};
        flight=null;
      }
    }
    function reconcile(packet,slot,now,newCourse){
      const own=Array.isArray(packet.own)&&packet.own[0]===slot?packet.own:null;
      const meta=own?own[1]:packet.motion?.[slot], ack=own?own[2]:packet.ack?.[slot];
      if(newCourse)forget();
      if(!Array.isArray(meta)||!meta.length||meta.length>32||!meta.every(Number.isFinite)||
          !Number.isInteger(meta[0])||meta[0]<-1||meta[0]>=scene.map.blocks.length){source=null;return;}
      const clock=packet.t/1000;
      pending=pending.filter(e=>e.at>=now-ackWindow);
      const valid=Array.isArray(ack)&&ack[0]===session&&Number.isSafeInteger(ack[1])&&
        ack[1]>lastAck&&Number.isFinite(ack[2])&&ack[2]<=packet.t+1;
      if(valid){
        const last=pending.find(e=>e.q===ack[1]);
        if(last){
          // For the stick, use the full bounded replay budget even on the
          // arrival frame, so the first ACK cannot shorten a held direction.
          const lag=clamp(now-last.at-(packet.t-ack[2]),0,last.k==='move'?horizon+150:horizon);
          lead=last.k==='a'||!lastAck?lag:lead*.7+lag*.3;
          const pressed=pending.find(e=>e.q<=ack[1]&&e.k==='a');
          if(pressed){
            matched=pressed.at;
            if(pressed!==last||ack[3])flight={at:pressed.at,offset:clamp(now-pressed.at-(packet.t-ack[2]),0,horizon)};
          }
        }
        lastAck=ack[1];pending=pending.filter(e=>e.q>lastAck);
      }
      // Never wind an input across a grab, hit, hole, level boundary or warp.
      if((me.flags&(12|2048|A.LOWER))||['hit','tumble','escape','rescue','fall','bubble'].includes(me.pose)||
          packet.phase==='show'||snapNow||me.tx>=scene.map.end&&!scene.boss){
        pending=[];source=flight=firstPaint=null;lead=0;return;
      }
      source={x:me.tx,y:me.ty,vx:me.vx,vy:me.vy,power:me.power,flags:me.flags,pose:me.pose,
        facing:me.facing,charge:me.charge};
      A.restore(source,meta,clock);
      source.stompHeld=!!(source.stompHeld||source.downA);
      if(flight&&now-flight.at>1150)flight=null;
    }
    function predict(now,dt){
      if(!source)return false;
      // Anchor the extrapolation to the input's application tick. Old
      // grounded snapshots still have to replay the unacknowledged press.
      // A release or reversal can take longer than the prediction horizon
      // to be acknowledged. Keep its order, but cap the simulated distance.
      const recent=pending.filter(e=>now-e.at<=ackWindow);
      const age=clamp(now-received,0,150);
      const jump=recent.find(e=>e.k==='a');
      const ahead=clamp(Math.max((flight?flight.offset:lead)+age,
        recent.length?now-recent[0].at:0),0,horizon+150);
      const p={...source,id:me.id}, t0=scene.baseClock, age0=scene.baseTime;
      let queue=0;
      const frames=Math.ceil(ahead/STEP);
      for(let i=0;i<frames;i++){
        const time=t0+i/60;
        while(queue<recent.length&&recent[queue].at<=now-(frames-i-1)*STEP+.001){
          const e=recent[queue++],norm=Math.max(100,Math.hypot(e.x,e.y));
          p.dx=e.x/norm;p.dy=e.y/norm;
          if(e.k==='a'&&W&&!scene.boss&&W.input(p,'a',time,{map:scene.map,fly}))continue;
          if(e.k==='a'||e.k==='upA')A.jump(p,e.k,time,e);
        }
        A.advance(p,scene.map,scene.off,time+1/60,age0+(i+1)/60,scene.boss,scene.players,Math.min(.10,(i+1)/60));
      }
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return false;
      const hard=snapNow||Math.abs(p.x-me.x)>110||Math.abs(p.y-me.y)>105;
      const weight=hard?1:Math.min(1,dt/26);
      me.x+=(p.x-me.x)*weight;
      let target=p.y;
      // Suppress small backwards corrections while still rising. Never
      // hide a real cancellation, collision, hit or downward movement.
      if(!hard&&(flight||jump)&&p.vy<0&&target>me.y&&target-me.y<28)target=me.y;
      me.y+=(target-me.y)*weight;
      me.facing=p.facing;
      me.dx=p.dx;me.dy=p.dy;
      if(!['carry','charge','toss','push','use','climb','drop','carried','wave','peek','balance','fear','slam','highfive','float','burst','transform'].includes(me.pose)){
        if(p.ground<0&&!p.onHead){
          me.pose=p.dig?'drop':'leap';me.anim=A.jumpFrame(p.vy);
        }else{
          const tick=t0+frames/60;
          if(p.land>tick){me.pose='land';me.anim=120-(p.land-tick)*1000;}
          else if(p.brake>tick){me.pose='brake';me.anim=180-(p.brake-tick)*1000;}
          else if(p.slide>tick)me.pose='slide';
          else if(p.duck)me.pose='duck';
          else if(Math.abs(p.vx)>25){
            me.pose=p.sprint?'sprint':Math.abs(p.vx)>122?'jog':'walk';
            me.anim=tick*1000;
          }else if(['leap','jump','jog','walk','brake','sprint'].includes(me.pose))me.pose='idle';
        }
      }
      return true;
    }
    function texture(row) {
      if(!row)return null;
      let value=avatars.get(row.id);
      // An event theme or icon reassignment need not change the battle
      // version. Resolve the current URL on a snapshot, never per draw.
      const src=avatar(row.characterId,'stale1');
      if(!value||value.src!==src){
        const art=new Image();art.src=src;
        const motion=window.GNCharacterMotion;
        if(motion)motion.prepare(art).then(ok=>{
          if(ok&&enabled&&avatars.get(row.id)?.art===art)motion.prepare(art,true);
        });
        value={art,src};avatars.set(row.id,value);
      }
      return value.art;
    }
    function receive(d){
      if(!battle||battle.mode!=='play'||battle.sealing||!battle.leader||!d||d.adventure!==1||
        d.gameId!==battle.gameId||d.leader!==battle.leader||d.epoch!==battle.epoch||
        d.serial!==battle.serial||d.version!==battle.version||!Number.isSafeInteger(d.q)||d.q<=seq||
        !Array.isArray(d.actors)||d.actors.length>100||!Number.isFinite(d.t)||!Number.isFinite(d.age)||
        !Object.hasOwn(A.worlds,d.world)||!Number.isSafeInteger(d.zone)||d.zone<1||!Number.isInteger(d.seed))return;
      const full=Number.isFinite(d.left)&&Array.isArray(d.off);
      if(enabled&&!full)return;
      if(d.actors.some(row=>!Array.isArray(row)||row.length!==(full?13:5)||
          typeof row[0]!=='string'||!row.slice(1).every(Number.isFinite)))return;
      if(d.bid&&full&&(!Array.isArray(d.b)||![11,15].includes(d.b.length)||!d.b.every(Number.isFinite)))return;
      const self=d.actors.find(r=>r[0]===id);
      if(!self)return;
      seq=d.q;
      const flags=self[1],slot=d.actors.indexOf(self);
      const baseCool=!d.bid&&battle.settings.prank==='chaos'?340:560;
      const wait=Array.isArray(d.cool)&&Number.isFinite(d.cool[slot])?clamp(d.cool[slot]*10,0,baseCool):0;
      const warning=!!(d.bid&&(full?(d.b[6]||d.b[7]):d.warn));
      const support=!!(warning&&(d.bid===5||d.bid===2&&!(flags&64)||
        (d.bid===1||d.bid===4)&&(!full||Math.abs(self[5]-d.b[0])>(d.bid===1?130:350))));
      const finale=d.bid===5&&(full?d.b[11]:d.stage)===3;
      const action=finale?'反擊':support?'護盾':task[d.bid]||'';
      const ready=!!(flags&A.CAN_LIFT),escape=(flags>>A.ESCAPE_SHIFT)&3;
      const power=full?self[12]:(d.power?.[slot]||0),ttl=full?d.worldState?.p?.[slot]:d.ttl?.[slot];
      const powerLeft=Number.isFinite(ttl)?clamp(Math.ceil(ttl/10),0,8):0;
      const bossTip=finale&&d.bait!==id?(warning?'按 B 合力反擊！':'等警告再按 B'):d.bid===5&&d.bait===id?'引到紅線，跳！':
        support?'按 B 撐護盾':d.bid===2&&flags&64?'按 B 送水果':d.bid?A.goals[d.bid-1]:'';
      const canJump=power===6?'滑翔':power===11?'衝刺':power===12?'升空':power===13?'攀牆':'';
      clearTimeout(timeout);
      timeout=setTimeout(()=>{
        clearScene();
        onInfo({ready:false});
      },1550);
      onInfo({ready:true,action,warning,wait,baseCool,canLift:ready,escape,power,powerLeft,
        powerTenths:Number.isFinite(ttl)?clamp(ttl,0,80):0,
        jump:canJump&&self[8]?'再按'+canJump:'',fruit:!!(flags&64),finished:!!(flags&2048),charge:self[4]/100,held:!!(flags&2),carried:!!(flags&4),bubble:!!(flags&8),
        item:A.items[self[2]]||'',chat:self[3],pose:full&&A.poses[self[10]],facing:full?self[9]:0,zone:d.zone,world:A.worlds[d.world],boss:!!d.bid,goal:bossTip,stomp:!!(flags&1024)});
      if(!enabled||!full)return;
      const key=[d.seed,d.zone,d.world,d.level,d.bid].join('/');
      const fresh=!scene||cacheKey!==key||d.t<Math.round(scene.baseClock*1000);
      if(fresh){
        cacheKey=key;camera=null;
        scene={map:A.course(d.seed,d.zone,d.world,d.level,d.bid),players:[],effects:[],camera:d.left};
      }
      const prior=new Map(scene.players.map(p=>[p.id,p]));
      const tick=performance.now(), step=clamp(tick-received,16,120);
      scene.players=d.actors.map(row=>{
        const [pid,mask,item,say,charge,x,y,vx,vy,facing,pose,ms,power]=row;
        const data=roster.get(pid), old=prior.get(pid);
        // Detect teleports from successive TV positions. A predicted sprint
        // can legitimately run well ahead of the latest confirmed frame.
        const predicted=pid===id&&source;
        const snap=!old||Math.abs((predicted?old.tx:old.x)-x)>140||
          Math.abs((predicted?old.ty:old.y)-y)>(pid===id?168:110)||((old.flags^mask)&12);
        if(pid===id)snapNow=!!old&&!!snap;
        return {id:pid,art:texture(data),name:data&&data.name||'',flags:mask,pack:item,say,charge:charge/100,
          facing,power,pose:A.poses[pose]||'idle',anim:ms,baseAnim:ms,resting:!!(mask&1),vx,vy,
          x:snap?x:old.x,y:snap?y:old.y,tx:x,ty:y,blend:step};
      });
      me=scene.players[slot];
      scene.pairs=Array.isArray(d.pairs)?d.pairs:[];
      scene.chaos=battle.settings.prank==='chaos';
      const mine=Array.isArray(d.own)&&d.own[0]===slot?d.own[3]:null;
      const coins=mine||d.coins?.[slot];
      me.coins=Array.isArray(coins)?coins.slice(0,16):[];
      if(!d.bid&&W)W.unpack(scene.map,d.worldState,scene.players);
      scene.nextFlag=d.nextFlag;
      scene.remaining=d.remaining||0;
      scene.map.branches=new Map(Array.isArray(d.branches)?d.branches.filter(r=>
        Array.isArray(r)&&Number.isInteger(r[0])&&Number.isFinite(r[1])):[]);
      scene.off=new Set(d.off);scene.phase=d.phase;scene.left=d.left;
      scene.show=d.show&&typeof d.show.title==='string'&&Array.isArray(d.show.awards)?d.show:null;
      scene.baseCelebration=d.celebration||0;scene.baseTime=d.age/1000;scene.baseClock=d.t/1000;
      scene.boss=d.bid?{id:d.bid,x:d.b[0],y:d.b[1],hp:d.b[2],max:d.b[3],wave:d.b[4],
        origin:d.b[5],warning:d.b[6],charging:d.b[7],switches:d.b[8],flash:d.b[9]?scene.baseClock+1:0,dir:d.b[10],bait:d.bait||'',stage:d.b[11]||1,helpers:d.b[12]||0,needed:d.b[13]||1,guardUntil:(d.b[14]||0)/1000}:null;
      received=tick;
      reconcile(d,slot,tick,fresh);
      if(!anim)anim=requestAnimationFrame(draw);
    }
    function draw(t){
      anim=0;
      if(!enabled||!scene||!me||!battle)return;
      anim=requestAnimationFrame(draw);
      const light=battle.settings.fx==='low', min=light?31:15;
      if(t-last<min||document.hidden)return;
      const dt=clamp(t-last,1,66), age=clamp(t-received,0,120);last=t;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      const ratio=Math.min(1.7,devicePixelRatio||1,1450/w);
      const width=Math.round(w*ratio),height=Math.round(h*ratio);
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      const span=scene.boss?clamp(424*w/h,1024,1630):clamp(424*w/h,640,1120), now=performance.now();
      scene.t=scene.baseClock+age*.001;
      scene.time=scene.baseTime+age*.001;
      scene.celebration=scene.baseCelebration+age*.001;
      for(const p of scene.players){
        const self=p===me, factor=Math.min(1,dt/(self?38:p.blend));
        p.anim=p.baseAnim+(['jump','leap'].includes(p.pose)?age*.60:age);
        if(self&&predict(now,dt))continue;
        p.x+=(p.tx+p.vx*age*.001-p.x)*factor;
        p.y+=(p.ty+p.vy*age*.001-p.y)*factor;
      }
      // Use the carrier's displayed position, including prediction. Drawing
      // two independently smoothed paths leaves the rider trailing behind.
      for(const pair of scene.pairs){
        if(!Array.isArray(pair))continue;
        const base=scene.players[pair[0]],rider=scene.players[pair[1]];
        if(!(base?.flags&2)||!(rider?.flags&4))continue;
        rider.x=base.x+(rider.tx-base.tx);
        rider.y=base.y+(rider.ty-base.ty);
        rider.facing=base.facing;
      }
      snapNow=false;
      // Look where the runner is going. Keep the camera calm at rest and in tight crowds.
      const look=clamp((me.vx||0)/260,-1,1);
      const want=me.x-span*(.445-look*.067);
      const margin=span*.044;
      if(scene.boss)camera=(1024-span)/2;
      else if(camera==null||Math.abs(camera-want)>span*.62)camera=want;
      else camera+=(want-clamp(want,camera-margin,camera+margin))*Math.min(1,dt*.013);
      const still=!!canvas.closest('.bbp-still');
      // Keep the whole boss arena and its warning lanes above the thumbs.
      const sy=height/424;
      c.setTransform(width/span,0,0,sy,0,0);
      window.GNAdventureArt(c,scene,{id,names,left:camera,width:span,low:light||still,still});
      if(firstPaint&&(me.y<firstPaint.y-1||now-firstPaint.at>600)){
        if(me.y<firstPaint.y-1)record('local',performance.now()-firstPaint.at);
        firstPaint=null;
      }
      if(matched!=null){record('returning',performance.now()-matched);matched=null;}
    }
    return {sync,receive,input,stop,showNames,latency};
  };
})();
