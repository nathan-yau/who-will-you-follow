/* Offline choreography. All costumes share the same contact frames.
   Each key is [expression, yaw, pitch, roll, elevation, height, stride,
   tail/ear follow-through, horizontal offset, foot extension, knee,
   tuck, shoulder lift, nod]. Positive yaw looks along the running direction. */
(function () {
  'use strict';
  const keys = {
    idle: [
      ['soft',0,0,0,0,1],
      ['soft',5,-3,-2,0,1.035,0,-5],
      ['wink',10,-5,-4,1,1.055,0,-8,0,0,0,0,4],
      ['blink',5,1,-1,0,.955,0,2],
      ['soft',-6,3,3,0,.96,0,7],
      ['soft',-4,1,2,0,.99,0,4]
    ],
    run: [
      ['focus',23,3,10,-1,.90,16,8],
      ['soft',25,-2,13,4,1.02,47,-6,0,0,3],
      ['wink',21,-5,8,10,1.01,54,-11,0,0,2,2],
      ['blink',24,3,13,0,.90,-8,3],
      ['focus',26,1,16,4,1,-44,8],
      ['soft',22,-4,11,9,1.02,-55,-9,0,0,0,2]
    ],
    dash: [
      ['focus',12,7,-7,0,.91,-11,7,-4],
      ['squeeze',23,10,-10,0,.78,-24,12,-10],
      ['focus',25,1,23,4,.88,32,-7,0,0,0,4],
      ['focus',28,-3,31,7,.87,56,-12,9,0,0,5,4,-4],
      ['squeeze',24,-5,30,5,.83,43,-5,10,0,0,3],
      ['soft',19,4,13,0,.95,14,6,4]
    ],
    dodge: [
      ['wow',16,-3,6,0,.96,7,5,3],
      ['squeeze',11,4,-16,0,.84,-12,-5,-5],
      ['blink',-8,7,-30,6,.87,-34,-10,-10,0,0,4,4],
      ['wink',-17,-6,-38,9,.86,-44,7,-8,0,0,4],
      ['happy',-11,-5,-25,5,.9,-20,10,-6],
      ['soft',4,2,4,0,.96,4,3]
    ],
    jump: [
      ['squeeze',3,9,1,0,.75,0,11],
      ['wow',10,-7,4,3,1.09,6,9],
      ['soft',14,-13,9,10,1.04,18,4,0,0,4,2,6],
      ['happy',12,-12,6,15,.97,34,-11,0,0,4,6,9],
      ['wow',11,8,-8,6,.98,18,-7,0,0,2,3],
      ['squeeze',6,6,-1,0,.82,0,6]
    ],
    kick: [
      ['focus',12,5,4,0,.97,0,6],
      ['squeeze',16,8,16,0,.88,-28,7,-5,0,6],
      ['focus',20,2,-8,2,.97,20,-5,0,4,6],
      ['focus',23,-3,-21,5,.95,37,-10,3,10,12,0,4,7],
      ['wink',21,3,-13,2,.97,25,-6,4,6,8],
      ['soft',10,2,1,0,.95,-4,6]
    ],
    cast: [
      ['blink',-7,4,-9,0,.92,0,-4,-4],
      ['squeeze',-11,9,-16,0,.88,0,6,-7],
      ['wow',16,-7,-5,5,1.04,0,-8,-3,0,0,2,7],
      ['happy',24,-9,17,8,1,14,-10,5,0,0,3,9],
      ['wink',20,-6,11,4,.99,10,5,5,0,0,2,5],
      ['soft',14,-1,6,0,.98,0,4,2]
    ],
    hit: [
      ['wow',4,-3,4,0,1.04,0,6],
      ['squeeze',-9,5,-12,2,.76,-10,9,-4],
      ['ouch',-14,-6,-27,9,.9,-15,-11,-6,0,3,5],
      ['dizzy',-9,-4,-16,5,.94,12,-10,-8,0,4,4],
      ['ouch',-6,8,10,-2,.83,0,6,-4],
      ['blink',3,6,-4,0,.94,0,3]
    ],
    win: [
      ['blink',0,5,1,0,.81,0,7],
      ['wow',-8,-6,-6,5,1.06,8,4,0,0,0,1,6],
      ['happy',0,-7,-7,12,1,22,-7,0,0,2,4,8],
      ['wink',9,-9,8,13,.95,16,-9,0,0,0,6,9],
      ['happy',6,-5,5,5,1.02,8,-2,0,0,0,2,4],
      ['happy',0,4,1,0,.92,0,5]
    ],
    fall: [
      ['wow',4,9,8,0,.95,0,5],
      ['wow',-8,11,-9,3,1.02,18,-9,0,0,4,2,7],
      ['ouch',-16,6,-17,7,.97,34,4,0,0,3,5,9],
      ['wow',11,11,12,3,1.04,-16,9,0,0,2,0,6],
      ['squeeze',15,9,21,-3,.93,-30,-9,0,0,0,4,8],
      ['dizzy',0,8,5,-8,.87,5,-5]
    ],
    guard: [
      ['focus',10,2,-3,0,.97,0,-3],
      ['focus',12,7,-9,0,.91,0,6,-4],
      ['squeeze',10,11,-6,0,.79,0,7,-5],
      ['blink',9,9,-4,0,.81,0,3,-3],
      ['wink',6,5,-5,0,.87,0,-6,-1],
      ['soft',8,3,-3,0,.94,0,2]
    ]
  };
  function pose(action,f,table=keys) {
    const [mood,yaw,pitch,lean,up,height,step=0,flick=0,x=0,kick=0,knee=0,tuck=0,reach=0,nod=0]=table[action][f];
    return {mood,yaw,pitch,lean,up,height,step,flick,x,kick,knee,tuck,reach,nod};
  }
  // Original artists provided additional drawings for the first twenty.
  // Use their actual stride, hands, facial expressions and landing poses.
  function drawing(id,action,f) {
    if(id>20) return 0;
    if(action==='run') return [2,3,3,2,2,3][f];
    // The dinosaur's original hit1 has an incomplete silhouette.
    if(action==='hit') return [0,0,id===5?5:4,0,5,5][f];
    if(action==='dash') return [0,0,2,3,3,2][f];
    if(action==='kick') return [0,0,2,3,3,0][f];
    if(action==='jump') return [0,2,2,3,3,0][f];
    if(action==='win') return [0,1,1,1,1,0][f];
    return 0;
  }

  // Directional accents are drawn in model space. They do not change the
  // silhouette or colour of the source illustration.
  function cues(c,action,f,style) {
    const ink=style==='seaside'?'#995231':'#6a311c';
    const pulse=[0,.35,.8,1,.76,.24][f];
    c.lineCap=c.lineJoin='round';
    function paint(fill,stroke=ink,w=2.2){
      if(fill){c.fillStyle=fill;c.fill();}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke();}
    }
    function mote(x,y,r,color) {
      c.beginPath();
      for(let k=0;k<8;k++){
        const d=k%2?r*.37:r;
        c.lineTo(x+Math.sin(k*Math.PI/4)*d,y-Math.cos(k*Math.PI/4)*d);
      }
      c.closePath();paint(color,ink,1.75);
    }
    function stroke(path,color,width) {
      const p=new Path2D(path);
      c.strokeStyle=ink;c.lineWidth=width+2.8;c.stroke(p);
      c.strokeStyle=color;c.lineWidth=width;c.stroke(p);
    }
    if(action==='idle'||!f)return;
    if(action==='dash'||action==='dodge'){
      if(action==='dodge') c.scale(-1,1);
      c.translate(-f*1.3,0);
      c.scale(.5+pulse*.5,1);
      const t=action==='dash'?'#ffd55c':'#9addff';
      stroke('M-56 -12L-40 -12 M-60 3L-43 3 M-52 21L-34 21',t,4*pulse);
    } else if(action==='kick'){
      c.translate(0,4-f);
      stroke('M-8 50Q45 59 56 12','#fff7bd',5*pulse);
      if(f>=2&&f<=4)mote(54,14,10*pulse,'#ffcd49');
    } else if(action==='cast'){
      for(let i=0;i<3;i++)mote(39+f*4+i*2,22-i*23-f*3, (i===1?9:6)*pulse,'#99fff3');
    } else if(action==='hit'){
      for(let i=0;i<3;i++)mote(-40+i*36,-49-7*Math.sin(i*1.2+f*1.2),8*pulse,'#ffbf34');
    } else if(action==='win'){
      for(const dir of [-1,1]){
        mote(dir*(37+f*4),-17-5*f,9*pulse,'#ffe044');
        mote(dir*(38+f*2),26-5*f,5*pulse,'#ff8c8f');
      }
    } else if(action==='jump'){
      for(const dir of [-1,1]){
        c.save();c.scale(dir,1);c.translate(0,2*f);
        stroke('M24 46L27 37 M34 41L39 32','#fffbeb',3*pulse);c.restore();
      }
    } else if(action==='guard'){
      c.translate(24,45-21*pulse);c.scale(.42+pulse*.65,.42+pulse*.65);
      c.beginPath();c.moveTo(0,-21);c.lineTo(19,-15);c.quadraticCurveTo(19,11,0,20);
      c.quadraticCurveTo(-19,11,-19,-15);c.closePath();paint('#59c6f7',ink,3.3);
      stroke('M-9 -3L-2 4 9 -8','#fffcdb',4);
    } else if(action==='fall') {
      for(const dir of [-1,1]){
        c.save();c.scale(dir,1);c.translate(-f,5*f);
        stroke('M54 -40L56 -55 M45 -47L46 -61','#85ebff',3*pulse);c.restore();
      }
    }
  }

  function models(id,style,images){
    const anchors = {meadow:window.GNRigMeadow, seaside:window.GNRigSeaside, pixel:window.GNRigPixel, christmas:window.GNRigChristmas}[style][id];
    if (anchors.length!==13 || !anchors.every(Number.isFinite)) throw Error('Missing landmarks '+style+'/'+id);
    return images.map((image,index)=>GNCharacterRig.model(image,anchors,style,id,index));
  }

  window.GNBuildSheet = (id,style,images,extra=null) => {
    const table=extra?extra.keys:keys;
    // 32 rows of 64px keep the expanded sheet at most 2048px tall.
    // Pixel costumes retain their own grid; common sprites keep 96px.
    const cell = style==='pixel'?48:extra?64:96;
    const list=models(id,style,images);
    if(extra)extra.prepare(list[0]);
    const out=document.createElement('canvas'), tile=document.createElement('canvas');
    const dim=192;
    // Pack clips consecutively. A long stride can cross a row boundary
    // without widening every other clip or requiring another texture.
    const count=Object.values(table).reduce((n,keys)=>n+keys.length,0);
    out.width=6*cell;out.height=Math.ceil(count/6)*cell;
    tile.width=tile.height=dim;
    const c=tile.getContext('2d'), brush=out.getContext('2d',{willReadFrequently:true});
    const frame=c.createImageData(dim,dim), depth=new Float32Array(dim*dim);
    let slot=0;
    Object.keys(table).forEach(action=>{
      table[action].forEach((_,f)=>{
        const m=!extra&&list.length>1?list[drawing(id,action,f)]:list[0];
        const p=pose(action,f,table);
        const model=extra&&extra.express?extra.express(m,p,action,f):m;
        GNCharacterRig.raster(model,p,frame,dim,depth);
        c.putImageData(frame,0,0);
        c.save();c.translate(dim/2,dim/2);c.scale(dim/144,dim/144);
        if(extra)extra.accents(c,action,f,m,p);
        else cues(c,action,f,style);
        c.restore();
        brush.drawImage(tile,0,0,dim,dim,slot%6*cell,Math.floor(slot/6)*cell,cell,cell);
        slot++;
      });
    });
    if(extra && style==='seaside'){
      // A dry-ink rim underneath the translucent watercolour edge. Read
      // from a separate alpha copy so the outline cannot propagate.
      const w=out.width, pixels=brush.getImageData(0,0,w,out.height), a=pixels.data;
      const alpha=new Uint8Array(w*out.height);
      for(let i=0;i<alpha.length;i++)alpha[i]=a[i*4+3];
      for(let i=w;i<alpha.length-w;i++){
        if(alpha[i]===255)continue;
        const edge=Math.max(alpha[i-1],alpha[i+1],alpha[i-w],alpha[i+w]);
        const opacity=(edge-alpha[i])*.68*(1-alpha[i]/255);
        if(opacity<1)continue;
        const n=i*4, total=alpha[i]+opacity;
        a[n]=(a[n]*alpha[i]+67*opacity)/total;
        a[n+1]=(a[n+1]*alpha[i]+43*opacity)/total;
        a[n+2]=(a[n+2]*alpha[i]+56*opacity)/total;
        a[n+3]=total;
      }
      brush.putImageData(pixels,0,0);
    }
    if(style==='pixel'){
      const pixels=brush.getImageData(0,0,out.width,out.height), a=pixels.data;
      for(let i=3;i<a.length;i+=4)a[i]=a[i]>=88?255:0;
      brush.putImageData(pixels,0,0);
    }
    return out;
  };
  // QA samples the same facial features after posing instead of assuming
  // that every bird, whale, or hat has two centred eyes.
  window.GNWarmupFace = (id,style,im,action,f) => {
    const m=models(id,style,[im])[0], p=pose(action,f);
    const [lx,ly,rx,ry,mx,my]=m.anchors;
    return [[lx,ly],[rx,ry],[mx,my]].filter(([x])=>x).map(([x,y])=>{
      const index=Math.round(y/3)*41+Math.round(x/3);
      return GNCharacterRig.project(m,p,{...m.nodes[index],x,y});
    });
  };
})();
