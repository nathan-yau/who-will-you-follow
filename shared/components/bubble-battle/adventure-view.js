/* Phone presentation only. The elected TV owns collisions, pickups, rescue,
   thresholds and scores. An out-of-order packet never rewinds the course. */
(function(){
  'use strict';
  const A=window.GNAdventure, {clamp}=A;
  window.GNAdventureView=function(canvas,avatar,onInfo){
    const c=canvas.getContext('2d'), roster=new Map(), avatars=new Map();
    let names='focus';
    function showNames(next){names=next;}
    let battle,id,enabled=false,scene,seq=0,received=0,anim=0,last=0,timeout=0;
    let me,cacheKey='',inputX=0,tap=0,tapY=0,camera=null,held=false;
    function clearScene(){
      cancelAnimationFrame(anim);anim=0;
      scene=me=camera=null;inputX=tap=last=0;held=false;
    }
    function stop(){
      clearScene();clearTimeout(timeout);timeout=0;
      battle=null;enabled=false;seq=received=0;
      cacheKey='';roster.clear();avatars.clear();
    }
    function sync(next,who,visible){
      if(!next||!who||next.settings.mode!=='adventure'){stop();return;}
      if(!battle||who!==id||next.gameId!==battle.gameId||next.serial!==battle.serial||
        next.epoch!==battle.epoch||next.leader!==battle.leader)stop();
      if(battle&&battle.version!==next.version) {
        clearScene();
        onInfo({ready:false});
      }
      battle=next;id=who;roster.clear();
      for(const row of next.rows)roster.set(row.id,row);
      for(const key of avatars.keys())if(!roster.has(key))avatars.delete(key);
      enabled=!!visible&&battle.mode==='play'&&!battle.sealing&&battle.settings.phoneView!==false;
      if(!enabled)clearScene();
    }
    function input(kind,x){
      if(!enabled||!me||!scene)return;
      if(kind!=='chat')inputX=clamp(x/100||0,-1,1);
      if(kind==='a'&&!(me.flags&12)&&Math.abs(me.vy)<20){
        tap=performance.now();tapY=me.y;held=true;
      }else if(kind==='upA')held=false;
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
      if(d.bid&&full&&(!Array.isArray(d.b)||d.b.length!==11||!d.b.every(Number.isFinite)))return;
      const self=d.actors.find(r=>r[0]===id);
      if(!self)return;
      seq=d.q;
      const flags=self[1];
      clearTimeout(timeout);
      timeout=setTimeout(()=>{
        clearScene();
        onInfo({ready:false});
      },1550);
      onInfo({ready:true,charge:self[4]/100,held:!!(flags&2),carried:!!(flags&4),bubble:!!(flags&8),
        item:A.items[self[2]]||'',chat:self[3],pose:full&&A.poses[self[10]],facing:full?self[9]:0,zone:d.zone,world:A.worlds[d.world],boss:!!d.bid});
      if(!enabled||!full)return;
      const key=[d.seed,d.zone,d.world,d.level,d.bid].join('/');
      if(!scene||cacheKey!==key){
        cacheKey=key;camera=null;tap=0;
        scene={map:A.course(d.seed,d.zone,d.world,d.level,d.bid),players:[],effects:[],camera:d.left};
      }
      const prior=new Map(scene.players.map(p=>[p.id,p]));
      const tick=performance.now(), step=clamp(tick-received,16,120);
      scene.players=d.actors.map(row=>{
        const [pid,mask,item,say,charge,x,y,vx,vy,facing,pose,ms,power]=row;
        const data=roster.get(pid), old=prior.get(pid);
        const snap=!old||Math.abs(old.x-x)>140||Math.abs(old.y-y)>110||((old.flags^mask)&12);
        return {id:pid,art:texture(data),name:data&&data.name||'',flags:mask,pack:item,say,charge:charge/100,
          facing,power,pose:A.poses[pose]||'idle',anim:ms,baseAnim:ms,resting:!!(mask&1),vx,vy,
          x:snap?x:old.x,y:snap?y:old.y,tx:x,ty:y,blend:step};
      });
      me=scene.players.find(p=>p.id===id);
      if(me.vy< -35||me.flags&12)tap=0;
      scene.off=new Set(d.off);scene.phase=d.phase;scene.left=d.left;
      scene.show=d.show&&typeof d.show.title==='string'&&Array.isArray(d.show.awards)?d.show:null;
      scene.baseCelebration=d.celebration||0;scene.baseTime=d.age/1000;scene.baseClock=d.t/1000;
      scene.boss=d.bid?{id:d.bid,x:d.b[0],y:d.b[1],hp:d.b[2],max:d.b[3],wave:d.b[4],
        origin:d.b[5],warning:d.b[6],charging:d.b[7],switches:d.b[8],flash:d.b[9]?scene.baseClock+1:0,dir:d.b[10]}:null;
      received=tick;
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
      const span=clamp(424*w/h,640,1120);
      scene.t=scene.baseClock+age*.001;
      scene.time=scene.baseTime+age*.001;
      scene.celebration=scene.baseCelebration+age*.001;
      for(const p of scene.players){
        const self=p===me, factor=Math.min(1,dt/(self?38:p.blend));
        const steering=self&&Math.abs(inputX)>.12&&!(p.flags&12)&&
          !['push','toss','hit','tumble','climb','escape','rescue'].includes(p.pose);
        const vx=steering?inputX*208:p.vx;
        if(steering)p.facing=Math.sign(inputX);
        p.anim=p.baseAnim+(p.pose==='jump' ? age*.60 : age);
        p.x+=(p.tx+vx*age*.001-p.x)*factor;
        p.y+=(p.ty+p.vy*age*.001-p.y)*factor;
        if(self&&tap){
          // Visual feedback until the first authoritative jump packet.
          const d=(t-tap)*.001;
          if(d>.15)tap=0;
          else if(d>0){p.y=Math.min(p.y,tapY-(held?365:192)*d+632*d*d);p.pose='jump';p.anim=60+1000*d;}
        }
      }
      // Keep the local actor between the thumbs, even on the first and last
      // platforms. The renderer extends the landscape past the playable edge.
      const want=me.x-span*.445;
      if(camera==null||Math.abs(camera-want)>span*.62)camera=want;
      else camera+=(want-camera)*Math.min(1,dt*.010);
      const still=!!canvas.closest('.bbp-still');
      c.setTransform(width/span,0,0,height/424,0,0);
      window.GNAdventureArt(c,scene,{id,names,left:camera,width:span,low:light||still,still});
    }
    return {sync,receive,input,stop,showNames};
  };
})();
