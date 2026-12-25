/* Adventure reactions are visual only. The TV picks each pose on its
   simulation clock; the existing pose/elapsed pair replicates it to phones.
   Equipment is layered at draw time so skins never need per-item sheets. */
(function(window){
  'use strict';
  const moods=new WeakMap();
  const clip=(action,seconds)=>({action,elapsed:Math.max(0,seconds)*1000});

  function edge(p,map,off,age){
    const floor=map.blocks[p.ground];
    if(!floor)return false;
    const side=p.facing<0?-1:1;
    const distance=side<0?p.x-floor.x:floor.x+floor.w-p.x;
    if(distance>17||distance< -12)return false;
    const x=p.x+side*20;
    // Adjacent floor tiles are seams rather than ledges. A missing bridge,
    // secret ledge or broken block cannot support the next step.
    for(let i=0;i<map.blocks.length;i++){
      const b=map.blocks[i];
      if(x<b.x||x>b.x+b.w||off.has('b'+i))continue;
      if((b.type==='secret'&&!off.has('h'+b.secret))||
          (b.type==='teamBridge'&&!off.has('bridge')))continue;
      const y=window.GNAdventure?.surface?.(b,x,age)??b.y;
      if(Math.abs(p.y-y)<28||b.type==='wall')return false;
    }
    return true;
  }
  function danger(p,map,boss,off,age){
    if(boss){
      if(boss.id===5)return boss.bait===p.id&&(boss.warning||boss.charging);
      return (boss.warning&&Math.abs(boss.x-p.x)<161)||
        (boss.wave>0&&Math.abs(Math.abs(p.x-boss.origin)-boss.wave)<59);
    }
    const world=window.GNAdventureWorld;
    for(let i=0;i<map.foes.length;i++){
      const f=map.foes[i];
      if(Math.abs(f.x-p.x)>Math.abs(f.w||0)+130||off.has('e'+i))continue;
      const enemy=world?.enemy?.(f,age,map);
      if(enemy?.phase==='rest'||enemy?.frozen)continue;
      const x=enemy?.x??window.GNAdventure?.foeX?.(f,age)??f.x;
      const dx=(x-p.x)*(p.facing<0?-1:1);
      if(dx>=-28&&dx<95&&Math.abs((enemy?.y??f.y)-p.y)<69)return true;
    }
    return false;
  }
  function pose(p,map,t,boss,off,players,age=t){
    if(p.resting||p.finished||p.bubble||p.lifted||p.rider||p.stagger>t||p.attack>t||
       p.throwAt>t||p.chargeStart!=null||p.tumble>t||p.climb>t||p.dig)return null;
    const burst=t-p.burstAt, acquired=t-p.powerAt;
    if(p.power>=6&&burst>=0&&burst<.390&&
       (burst!==acquired||!(p.power===8||p.power===13)))return clip('burst',burst);
    if((p.power>=6||p.pack>=6)&&acquired>=0&&acquired<.518&&
       (p.burstAt!==p.powerAt||p.power===8||p.power===13))return clip('transform',acquired);
    if(p.ground<0&&p.glide>t)return clip('float',p.pose==='float'?t-(p.startPose??t):0);
    // After a rescue, let the rescuing character finish reaching first.
    const team=t-Math.max(p.highfiveAt,p.rescue||-10);
    if(p.highfiveAt>=0&&team>=0&&team<.492)return clip('highfive',team);
    if(p.ground<0||p.slide>t||p.duck||p.greeting>t||p.brake>t||p.rescue>t)return null;
    const impact=t-p.land+.12;
    if(p.land>0&&p.impactVy>510&&impact>=-.0001&&impact<.192)return clip('slam',impact);
    if(p.land>t||p.cheer>t||Math.abs(p.vx)>25||Math.abs(p.dx)>.12)return null;

    let m=moods.get(p);
    if(!m||m.map!==map||t<m.last||t-m.last>.08){
      const delay=1.4+((p.phase||0)%3900)/1000;
      m={map,start:t,nextLook:t+delay,check:t,fear:-10,look:-10,edge:false,last:t};
      moods.set(p,m);
    }
    m.last=t;
    // Only grounded, idle characters inspect the surroundings. Keep the
    // scans off the per-frame path, especially with 20 players at a flag.
    if(t>=m.check){
      m.check=t+.125;
      if(t-m.fear>2&&danger(p,map,boss,off,age))m.fear=t;
      const atEdge=edge(p,map,off,age);
      if(atEdge!==m.edge){m.edge=atEdge;m.start=t;}
      if(!atEdge&&t-m.fear>.7&&(t>=m.nextLook||(p.dy<-.45&&t-m.look>1.6))){
        m.look=t;m.nextLook=t+6.5+((p.phase||0)%3100)/1000;
      }
    }
    if(t-m.fear<.518)return clip('fear',t-m.fear);
    if(m.edge)return clip('balance',t-m.start);
    if(t-m.look<.81)return clip('peek',t-m.look);
    return null;
  }

  // Keep embellishments close to the silhouette. Each item has a readable
  // shape even when movement is reduced or the field is crowded.
  const outlines=new Map(), pixels=new Map();
  const ink='#302c4a', white='#fffdeb';
  function outfit(c,id,front,step,active,low,water){
    const phase=step*Math.PI/4, wave=Math.sin(phase), lift=wave*2;
    const edge=water?'#503c54':ink;
    const weight=water?1.5:2.1;
    c.lineCap=c.lineJoin='round';
    function shape(d,fill,stroke=edge,width=weight){
      let path=outlines.get(d);
      if(!path){path=new Path2D(d);outlines.set(d,path);}
      if(fill){c.fillStyle=fill;c.fill(path);}
      if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(path);}
    }
    function oval(x,y,w,h,fill,stroke=edge,width=weight){
      c.beginPath();c.ellipse(x,y,w,h,0,0,7);
      c.fillStyle=fill;c.fill();
      if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
    }
    function gleam(x,y,r){
      c.save();c.translate(x,y);c.scale(r,r);
      shape('M0 -1L.27 -.26L1 0L.27 .26L0 1L-.27 .26L-1 0L-.27 -.26Z',white,null);
      c.restore();
    }
    c.save();
    switch(id){
    case 6:
      if(!front){
        // The three vanes follow the shoulder and open when gliding.
        c.translate(-7,0);c.rotate((active ? .26 : -.17)+wave*(active ? .14 : .08));
        shape('M3 2Q-15 0 -28 -10Q-29 -3 -25 1L-32 -2Q-32 5 -26 9L-30 10Q-20 22 -8 15L5 11Z','#1a948f');
        shape('M-1 4Q-15 5 -26 -7Q-23 2 -14 6L-29 1Q-22 10 -10 10L-24 11Q-12 17 -4 12Z','#79f3de',null);
        shape('M-4 7Q-18 7 -27 -7',null,white,1.5);
      }else{
        c.translate(-17,9+lift*.5);c.rotate(-.6);
        shape('M-1 5Q-8 1 0 -10Q8 0 2 5Z','#52ead0');
        shape('M0 -4L0 7',null,white,1.5);
      }
      break;
    case 7:
      c.translate(front?25:-22,(front?9:-2)+(front?lift:-lift));
      c.rotate(front ? .34 : -.57);
      if(!front)c.scale(.86,.86);
      shape('M0 -12L6 -4L5 5L0 10L-6 4L-5 -5Z','#7fd4ff');
      shape('M0 -10L1 -2L-4 3L-4 -5Z',white,null);
      shape('M0 8L1 -2L5 -4L4 4Z','#2486df',null);
      if(front&&!low)gleam(-4,-10-lift,3.4);
      break;
    case 8:
      if(!front){
        shape('M-26 19L-30 11L-25 13L-25 5L-17 16 M26 19L30 11L25 13L25 5L17 16','#ff856e');
      }else{
        c.translate(1,-22-lift*.36);
        shape('M-11 -7L-5 -3L0 -10L5 -3L11 -7L9 2Q0 6 -9 2Z','#ff6764');
        shape('M-8 1Q0 4 8 1',null,'#ffdf62',2.6);
        shape('M0 -8Q3 -15 9 -12Q7 -6 0 -8Z','#88d742',edge,1.5);
        gleam(0,-3,3.4);
      }
      break;
    case 9:
      c.translate(front?(active?29:25):-21,(front?11:4)+(front?-lift:lift));
      if(!front)c.scale(-.9,.9);
      c.rotate(active?1.16:.42+wave*.1);
      shape('M-5 3Q-10 1 -9 -4Q-8 -7 -5 -4Q-5 -11 1 -10Q9 -9 7 -2Q7 2 4 5Z','#517bea');
      shape('M-5 -4Q-3 -10 2 -8Q6 -8 6 -4Q2 0 -2 -3Z','#8de1ff',null);
      oval(-1,-6,2,1.2,white,null);
      shape('M-6 3L6 3L5 7L-6 7Z','#b3eeff',edge,1.7);
      if(front&&!low)oval(-7,-11,2.8,2.8,'#95daffbb',white,1);
      break;
    case 10:
      if(front){
        c.translate(-6,-20);c.rotate(wave*.22);
        shape('M0 2Q1 -10 -11 -10Q-11 -2 -1 -3Q-1 -11 9 -13Q12 -4 1 -3L2 2Z','#89d746');
        shape('M0 -3L6 -9 M-1 -3L-7 -7',null,'#ddff8e',1.25);
      }else{
        c.translate(-14,8+lift);
        shape('M0 7Q-16 7 -16 -8Q-6 -8 0 7Z','#61b339');
        shape('M0 7L-12 -4',null,'#d9ff82',1.5);
      }
      break;
    case 11:
      if(!front){
        c.translate(-14,14-lift);
        shape('M-1 1L-21 -7L-15 0L-24 0L-7 8L-11 3Z','#ffca34');
        shape('M-9 0L-16 -4L-11 1',white,null);
      }else{
        c.translate(8,19-lift);
        shape('M-8 -5L2 -4L3 -1Q11 -1 10 5L-7 5Z','#ff9a25');
        shape('M-5 3L8 3',null,'#ffea61',2.2);
        shape('M-7 -1L-13 -9Q-9 -10 -5 -6L-1 -9L-2 -3Z',white,edge,1.55);
      }
      break;
    case 12:
      if(!front){
        c.translate(0,16+lift);
        shape('M-27 -3Q-31 6 -7 7Q19 8 25 0 M-15 9Q2 13 16 9',null,'#ccbeff',2.5);
      }else{
        c.translate(1,-22);
        shape('M-11 1Q-9 -8 -1 -8Q8 -8 10 -1L16 1Q9 5 -11 1Z','#a181f1');
        shape('M0 -8L0 -12 M-6 1Q-6 -4 -1 -7',null,'#ffdc64',2.1);
        c.translate(0,-12);c.scale(.28+.72*Math.abs(Math.cos(phase)),1);
        shape('M0 0Q-14 -6 -14 -1Q-14 4 0 0Q14 -4 14 1Q14 6 0 0Z','#d3bcff',edge,1.7);
        oval(0,0,2.5,2.5,'#ffcc41',edge,1.2);
      }
      break;
    case 13:
      if(!front){
        c.translate(-9,10+lift);c.rotate(wave*.18);
        const spiral='M2 -1Q-13 14 -20 5C-29 -8 -10 -12 -13 -2Q-14 2 -18 0';
        shape(spiral,null,edge,8);shape(spiral,null,'#df5bba',4.5);
        oval(-12,6,1.2,1.2,white,null);oval(-18,4,1.2,1.2,white,null);
      }else{
        c.translate(23,14-lift);c.rotate(active ? .15 : .56);
        shape('M-6 4Q-8 0 -4 -2L-4 -6L4 -8L8 0L0 6Z','#e969bc');
        for(const [x,y] of [[-5,-5],[2,-8],[8,-2]])oval(x,y,3,3,'#ffbada',edge,1.3);
      }
      break;
    }
    c.restore();
    if(active&&front&&!low)gleam(23,-14-lift,3.5);
  }

  // A short dip follows the head through compressions, with no body scaling
  // or distortion. Feet and tails are anchored separately from the head.
  const head={
    slam:[5,13,12,4,-2,0], land:[4,11,10,4,-1,0], duck:[7,10,12,11,9,8],
    charge:[3,5,9,11,9,7], transform:[4,8,-4,-7,-2,2],
    jog:[2,0,-3,-4,-1,2,0,-3,-4,-1], sprint:[3,-1,-4,-1,3,-1,-4,-1],
    leap:[1,-1,-2,-1,0,0,-2,-1,0,1], slide:[6,9,12,12,8,6]
  };
  const headpiece=new Set([8,10,12]);
  function power(c,p,t,opts,low,still,front){
    const id=p.power;
    if(!(id>=6&&id<=13))return;
    const moving=!still&&!(p.flags&1), phase=moving?Math.floor(t*(id===12?22:10))%8:0;
    const step=low?phase-phase%2:phase;
    const active=p.pose==='float'||p.pose==='burst'||p.pose==='transform'||p.pose==='climb';
    const src=p.art?.src||'';
    const pixel=src.includes('/icons/pixel/');
    c.save();
    c.translate(opts.x,opts.y);
    const scale=opts.size/72;
    c.scale(opts.facing<0?-scale:scale,scale);
    if(front&&id===11&&/\/icons\/(?:seaside|meadow|pixel|christmas)\/(?:39|58)\.webp/.test(src)){
      // Keep the boost emblem on the trailing side of legless animals.
      c.translate(-24,-6);c.rotate(.4);
    }
    if(front&&headpiece.has(id)&&head[p.pose]){
      const frame=window.GNCharacterMotion?.frameAt(p.pose,p.anim||0,still)||0;
      c.translate(p.pose==='sprint'?6:0,head[p.pose][frame]||0);
    }
    if(pixel&&typeof document!=='undefined'){
      // Rasterize each small equipment tile once. 48px matches the pixel
      // actor's native grid; no extra character textures or network loads.
      const key=(id*8+step)*8+4*Number(front)+2*Number(active)+Number(!!low);
      let tile=pixels.get(key);
      if(!tile){
        tile=document.createElement('canvas');
        tile.width=tile.height=56;
        const pen=tile.getContext('2d');
        pen.translate(28,28);pen.scale(2/3,2/3);
        outfit(pen,id,front,step,active,low,false);
        pixels.set(key,tile);
      }
      c.imageSmoothingEnabled=false;
      c.drawImage(tile,-42,-42,84,84);
    }else outfit(c,id,front,step,active,low,src.includes('/icons/seaside/'));
    c.restore();
  }
  window.GNAdventureReactions=Object.freeze({pose,power});
})(typeof window === 'undefined' ? (globalThis.GNWarmup ||= {}) : window);
