/* Offline only. Keys pack left to right across rows in motion.js clip order.
   [expression, yaw, pitch, roll, elevation, height, stride, tip follow-through,
    offset, leading foot, knee, tuck, shoulder, neck] in the shared rig. */
(function () {
  'use strict';
  const keys = {
    duck: [
      ['focus',15,6,6,-2,.8,6,10,1,2,1,2,4,-1],
      ['blink',19,9,9,-3,.71,9,15,2,4,4,5,7,-2],
      ['squeeze',21,11,10,-4,.68,8,7,3,6,3,7,8,-4],
      ['focus',22,8,9,-2,.71,6,-5,2,3,4,4,6,-5],
      ['soft',18,4,5,-2,.75,0,-9,0,2,3,3,3,-3],
      ['focus',14,5,4,-1,.78,-3,-1,0,0,1,2,1,-1]
    ],
    // The held charge is the anticipation. Contact coincides with release,
    // followed by extension, recoil and the back foot catching up.
    push: [
      ['focus',28,3,25,2,.93,49,-7,9,14,4,1,15,-11],
      ['squeeze',27,4,31,3,.95,56,-13,11,17,3,0,16,-14],
      ['squeeze',25,7,34,2,.89,52,-8,12,15,4,1,14,-15],
      ['focus',26,6,28,0,.87,42,4,9,13,5,2,12,-13],
      ['wow',24,0,18,1,1.01,21,10,4,7,1,0,8,-9],
      ['soft',19,-3,6,2,1.04,5,6,0,3,1,0,4,-4],
      ['blink',18,1,-4,1,.96,-11,-4,-3,1,1,0,3,2],
      ['focus',21,2,1,0,.93,-4,-7,-2,2,0,0,4,0],
      ['soft',16,1,4,0,.98,5,1,0,2,1,0,2,-2]
    ],
    carry: [
      ['focus',14,-6,-5,-2,.89,38,11,-2,6,2,2,8,4],
      ['soft',17,-11,-8,0,.96,48,-1,-3,6,1,2,12,7],
      ['wow',21,-12,-3,3,1.02,13,-9,-1,3,2,3,15,4],
      ['blink',17,-4,5,-2,.89,-31,10,2,3,5,2,8,-3],
      ['focus',15,-9,8,0,.96,-46,1,3,5,9,2,13,-7],
      ['soft',12,-13,3,3,1.02,-11,-11,1,2,5,2,16,-4]
    ],
    toss: [
      ['wow',21,-16,12,7,1.08,29,-9,6,9,5,0,16,-7],
      ['focus',28,-11,24,9,1.01,46,-13,10,16,6,1,15,-12],
      ['happy',25,-6,31,5,.92,55,-6,12,14,7,1,13,-12],
      ['wink',24,2,34,3,.84,53,6,11,13,4,0,9,-9],
      ['squeeze',20,7,23,-1,.79,36,14,7,10,4,3,5,-6],
      ['soft',17,5,12,0,.92,12,10,2,6,2,0,3,-4],
      ['wow',18,-5,2,1,1.02,-7,1,-1,2,1,0,1,-4],
      ['happy',16,-12,-5,2,1.04,-14,-8,-3,1,1,0,4,-1],
      ['soft',16,-7,0,0,.98,-5,-4,-1,1,0,0,2,0]
    ],
    carried: [
      ['wow',14,9,-12,-8,.93,14,-9,-2,6,3,4,4,-4],
      ['happy',19,11,-5,-5,.98,38,4,1,10,7,6,11,-8],
      ['wink',23,8,8,-6,.95,26,14,3,7,10,5,9,-6],
      ['soft',16,5,15,-9,.9,-12,-2,2,1,3,3,3,-2],
      ['blink',11,7,7,-10,.86,-36,-12,-3,6,1,3,7,6],
      ['wow',9,10,-6,-8,.91,-19,-14,-4,3,4,4,10,7]
    ],
    slide: [
      ['focus',20,1,-9,-1,.88,18,-8,0,6,3,0,3,6],
      ['squeeze',24,5,-18,-3,.81,37,5,2,14,5,2,7,10],
      ['focus',25,8,-29,-4,.78,51,12,5,19,5,4,9,14],
      ['wink',26,6,-34,-2,.79,47,8,7,20,3,6,9,16],
      ['happy',23,4,-24,-2,.82,41,-8,6,15,2,3,4,12],
      ['focus',21,2,-15,-1,.87,27,-10,3,9,2,0,2,8]
    ],
    drop: [
      ['wow',13,12,4,8,1.03,-8,12,0,1,4,5,4],
      ['focus',16,14,9,5,.89,8,15,1,6,7,9,6,-3],
      ['squeeze',19,15,13,2,.8,19,-7,2,9,9,11,12,-4],
      ['focus',18,11,6,-2,1,16,-14,1,5,1,0,12,2],
      ['wow',21,8,-5,-6,1.08,-7,-10,-1,1,-4,0,10,4],
      ['focus',17,9,-3,-10,1.12,-12,-6,-2,4,-6,0,9,3]
    ],
    charge: [
      ['focus',19,3,1,0,.93,14,0,-2,5,0,1,1],
      ['focus',23,6,-7,-1,.85,17,8,-5,8,3,3,3,7],
      ['squeeze',25,9,-14,-3,.74,23,12,-10,12,4,5,7,9],
      ['focus',27,8,-17,-4,.7,28,5,-12,12,5,7,11,10],
      ['squeeze',24,11,-12,-2,.73,22,-9,-8,8,4,6,9,12],
      ['focus',28,5,-16,-3,.77,13,-2,-10,5,3,4,6,13]
    ],
    bubble: [
      ['wow',10,2,-10,3,.95,6,2,-1,0,9,11,8,-5],
      ['wink',12,-6,-17,6,.99,19,9,-4,5,12,14,12,1],
      ['happy',15,-9,-6,10,1.01,32,12,-3,7,6,12,10,5],
      ['soft',14,1,9,6,.93,8,6,1,1,5,14,5,6],
      ['blink',9,7,17,1,.87,-26,-4,4,4,14,11,8,2],
      ['wow',8,10,5,0,.92,-12,-9,2,6,12,10,9,-4]
    ],
    tumble: [
      ['wow',14,6,14,0,.84,23,-5,0,4,5,7,3,8],
      ['squeeze',21,11,70,4,.75,36,12,2,7,12,14,11,8],
      ['blink',16,9,132,6,.81,8,9,2,5,7,13,13,3],
      ['dizzy',9,2,191,4,.9,-24,4,0,2,2,8,8,-6],
      ['ouch',12,7,249,2,.87,-37,-7,-2,5,6,11,4,1],
      ['focus',17,3,314,0,.93,-14,-11,-1,8,9,7,2,6]
    ],
    climb: [
      ['focus',12,-10,-9,-2,1.01,21,-6,-2,2,13,1,9,3],
      ['wow',19,-12,-12,1,1.07,42,6,-3,4,17,4,12,6],
      ['soft',16,-8,-4,5,.92,15,13,0,2,8,8,8,3],
      ['focus',15,-7,7,-2,1,-29,-3,2,3,2,3,9,-5],
      ['squeeze',12,-12,11,2,1.06,-44,-9,3,4,2,4,12,-7],
      ['soft',14,-9,3,6,.91,-16,-2,1,2,1,7,8,-4]
    ],
    land: [
      ['focus',20,10,9,-1,.83,27,-8,1,6,2,1,7,-4],
      ['squeeze',17,13,10,-3,.67,31,10,2,8,5,6,7,-3],
      ['blink',14,11,5,-4,.69,23,15,1,12,7,9,10,-1],
      ['focus',16,7,0,0,.86,4,-7,0,4,3,4,6,-4],
      ['happy',17,-4,-3,2,1.045,-6,-12,-1,0,0,1,3,-3],
      ['soft',13,1,2,0,.98,0,-2,0,0,0,0,2,-1]
    ],
    walk: [
      ['soft',18,2,5,0,.97,33,8,0,4,2,0,1,-2],
      ['focus',19,1,7,2,1,17,2,1,1,0,1,3,-3],
      ['soft',16,-3,3,4,1.02,-9,-6,1,1,3,1,4,-2],
      ['soft',16,-1,2,2,1,-23,-3,0,1,5,1,3,1],
      ['blink',18,2,1,0,.965,-31,6,0,3,5,0,2,2],
      ['soft',20,1,-2,2,.99,-18,-2,-1,2,6,1,3,3],
      ['happy',17,-2,1,4,1.02,9,-8,-1,3,3,2,4,1],
      ['soft',18,-1,4,2,1,25,-3,0,5,1,1,2,-1]
    ],
    rescue: [
      ['wow',15,2,-4,0,.95,-13,6,-3,1,2,0,1,1],
      ['focus',19,5,-16,-1,.79,-32,13,-8,0,5,3,8,5],
      ['focus',24,-4,8,4,1.02,14,-6,3,13,11,1,13,-2],
      ['squeeze',28,-8,24,8,.95,46,-13,10,20,17,2,15,-7],
      ['wink',22,-9,13,5,1.02,29,-6,5,12,11,0,9,-8],
      ['happy',16,-3,4,0,.95,4,7,1,4,3,0,6,-3]
    ],
    use: [
      ['focus',14,8,5,0,.96,-4,4,0,1,1,1,5,6],
      ['blink',9,12,9,-2,.84,-7,11,2,4,5,3,8,8],
      ['wow',14,2,-7,2,1.01,9,-6,-2,5,8,2,12,0],
      ['happy',21,-11,-13,8,1.06,28,-12,-3,9,13,5,15,-4],
      ['wink',24,-9,-5,5,1.02,24,-5,1,8,9,4,11,0],
      ['soft',18,-2,4,0,.95,5,8,2,2,4,1,4,-2]
    ],
    wave: [
      ['soft',15,-2,4,0,.97,9,8,0,3,2,0,5,2],
      ['wow',20,-6,-5,1,1.03,23,-6,-2,5,7,0,10,-2],
      ['happy',13,-4,-11,3,1.04,33,-12,-4,7,10,1,14,-3],
      ['wink',19,-1,2,0,.94,12,4,0,2,4,0,8,5],
      ['happy',15,-7,-9,2,1.02,26,-9,-3,6,8,0,13,-3],
      ['soft',20,-3,3,0,.98,12,6,0,3,3,0,5,1]
    ],
    escape: [
      ['focus',19,4,-9,-4,.88,19,13,-3,2,12,9,7,-6],
      ['squeeze',11,-10,-28,-2,.97,57,-14,-8,18,19,3,15,10],
      ['wow',24,8,-6,-7,.83,-12,4,-3,8,3,8,4,8],
      ['focus',20,6,12,-5,.87,-21,-10,4,3,4,6,8,7],
      ['squeeze',12,-9,29,-1,.98,-55,15,9,15,2,3,15,-12],
      ['wow',22,7,7,-8,.85,17,-6,3,6,6,8,5,-9]
    ],
    // Shorter ground contact than a jog, deeper counter-swing and
    // a forward lean throughout both steps.
    sprint: [
      ['focus',27,4,19,-1,.86,26,9,2,10,2,0,5,-11],
      ['focus',29,-2,26,4,.93,52,2,4,14,8,1,9,-14],
      ['happy',27,-6,23,10,1.01,63,-12,5,19,14,3,11,-13],
      ['focus',25,-3,17,6,.98,35,-7,4,12,4,1,6,-9],
      ['squeeze',27,6,22,-1,.84,-26,10,2,3,8,2,5,-9],
      ['focus',28,2,28,4,.93,-55,5,4,4,13,3,10,-15],
      ['focus',29,-4,25,10,1.01,-64,-11,5,6,17,4,13,-16],
      ['soft',26,-2,17,6,.98,-32,-8,4,4,7,1,7,-12]
    ],
    brake: [
      ['wow',21,-3,-11,-1,.91,31,-6,0,14,2,0,6,7],
      ['squeeze',23,4,-24,-3,.83,49,8,-4,18,3,0,9,10],
      ['squeeze',22,6,-28,-3,.78,46,16,-6,19,4,1,11,14],
      ['focus',21,6,-17,-2,.82,33,9,-4,11,4,2,8,8],
      ['soft',18,2,-5,0,.94,14,-6,-1,5,1,1,4,3],
      ['focus',23,-1,5,1,1.01,3,-9,1,2,0,0,2,-1]
    ],
    // Velocity clock. Extend off the trailing foot, tuck near the apex,
    // then open the arms and find the floor with both feet.
    leap: [
      ['focus',22,-6,10,0,1.06,33,12,1,6,-3,0,8,-7],
      ['wow',22,-11,7,3,1.09,45,13,2,11,7,2,12,-7],
      ['happy',19,-14,2,6,1.05,39,8,2,14,13,6,15,-5],
      ['happy',17,-11,-5,7,.98,27,2,0,11,16,10,16,0],
      ['wink',16,-6,-9,7,.93,11,-6,-1,6,14,12,14,4],
      ['happy',19,0,-4,6,.92,-8,-14,0,5,11,12,12,3],
      ['wow',21,5,3,5,.97,-23,-15,1,3,9,10,9,1],
      ['focus',23,9,9,3,1,-33,-13,2,2,6,6,8,-3],
      ['focus',22,11,7,1,1.03,-16,-9,2,4,1,3,6,-4],
      ['soft',19,9,3,0,1.04,8,-5,0,5,-4,0,4,-2]
    ],
    jog: [
      ['focus',22,3,9,0,.92,30,7,0,6,0,0,2,-5],
      ['soft',24,1,13,2,.96,44,3,1,8,5,1,5,-6],
      ['happy',24,-3,14,7,1.02,52,-5,2,12,8,2,7,-8],
      ['soft',22,-5,11,9,1.03,41,-11,1,13,6,3,8,-7],
      ['soft',20,-1,8,5,.99,10,-4,0,5,1,1,5,-4],
      ['blink',23,4,11,0,.91,-29,8,0,2,4,0,2,-5],
      ['focus',25,2,15,2,.97,-45,4,1,3,8,1,6,-7],
      ['focus',25,-2,16,7,1.01,-53,-4,2,4,11,2,8,-8],
      ['soft',23,-4,12,9,1.03,-40,-10,1,3,9,3,7,-6],
      ['soft',21,-1,8,5,.99,-8,-4,0,1,4,1,4,-4]
    ],
    // Stand on tiptoe to follow the higher route. The ears lag the gaze.
    peek: [
      ['blink',16,4,3,-1,.91,8,3,1,1,1,0,2,-2],
      ['soft',19,-5,1,0,1,13,9,2,3,2,0,5,-4],
      ['soft',29,-14,-6,3,1.06,16,2,3,6,4,1,9,-4],
      ['soft',14,-16,-12,4,1.08,9,-10,0,3,4,2,11,2],
      ['wink',22,-7,-6,2,1.03,1,-7,-1,1,2,1,6,1],
      ['soft',14,1,2,0,.98,4,2,0,1,0,0,2,-1]
    ],
    balance: [
      ['soft',25,12,16,0,.91,17,-6,4,3,2,0,6,-6],
      ['wow',29,16,29,3,.98,43,5,6,11,4,1,12,-11],
      ['squeeze',24,12,18,1,.91,37,14,3,9,1,0,9,-9],
      ['soft',21,6,-4,0,.97,-9,10,-2,3,8,2,7,4],
      ['wow',17,2,-17,3,1.01,-35,-6,-5,9,16,2,15,8],
      ['focus',22,10,3,0,.94,-5,-10,0,4,4,2,8,0]
    ],
    fear: [
      ['soft',19,1,-11,-1,.86,13,6,-3,5,1,0,9,5],
      ['soft',27,-5,-21,6,1.09,34,14,-8,11,6,2,13,9],
      ['squeeze',19,4,-12,1,.87,13,-5,-6,8,8,4,14,8],
      ['soft',22,5,-16,-2,.79,4,11,-7,3,5,4,11,9],
      ['soft',19,-3,-9,0,.88,11,-11,-4,6,3,2,10,6],
      ['focus',22,0,2,1,.97,6,1,-1,2,1,0,4,-1]
    ],
    slam: [
      ['focus',20,12,8,0,.82,30,-13,1,10,2,1,4,-3],
      ['squeeze',26,15,17,-4,.63,41,7,5,12,5,7,1,-9],
      ['ouch',24,12,13,-3,.68,37,16,4,9,6,5,4,-7],
      ['blink',18,2,4,0,.87,18,7,1,4,2,3,8,-4],
      ['wow',15,-5,-4,2,1.055,-7,-13,-2,0,0,0,9,3],
      ['soft',17,2,2,0,.97,5,-3,0,1,2,1,3,-1]
    ],
    highfive: [
      ['soft',16,6,-9,-1,.83,-21,9,-4,2,3,1,3,6],
      ['wink',20,-7,6,3,1.02,14,-4,3,7,5,1,13,-5],
      ['happy',27,-13,18,8,1.06,42,-13,8,15,11,2,16,-12],
      ['happy',21,-8,11,5,1.01,28,-3,5,9,7,2,15,-8],
      ['wink',16,-1,-6,1,.93,5,13,-1,2,1,0,6,2],
      ['soft',18,2,3,0,.99,11,3,0,1,0,0,2,-2]
    ],
    float: [
      ['soft',19,8,14,1,.96,18,2,2,5,5,4,9,-5],
      ['happy',24,4,22,4,1.01,37,11,4,8,7,6,12,-9],
      ['soft',27,1,26,7,1.04,51,4,6,12,11,8,15,-12],
      ['wink',21,2,17,5,1.02,28,-7,4,9,6,5,12,-8],
      ['soft',16,7,6,2,.98,-9,-11,0,2,9,6,8,2],
      ['focus',21,9,9,0,.94,-16,-4,0,3,8,4,7,-1]
    ],
    // Skills are already effective when this starts; lead with the cast.
    burst: [
      ['soft',27,-4,19,4,.99,47,-9,8,16,4,1,15,-10],
      ['squeeze',26,3,27,2,.89,58,-14,10,17,6,2,14,-12],
      ['focus',23,5,16,-1,.84,39,11,6,9,7,3,12,-8],
      ['soft',18,-4,1,2,.97,7,14,0,4,1,1,9,-4],
      ['wink',19,-8,-6,3,1.04,-14,-5,-3,2,0,0,5,2],
      ['focus',23,1,3,0,.98,7,-4,0,3,1,1,3,-2]
    ],
    transform: [
      ['soft',22,12,6,-1,.9,-13,2,2,3,1,2,8,3],
      ['squeeze',15,9,13,-4,.72,14,14,5,6,3,4,11,-6],
      ['soft',16,-7,-6,3,1.05,30,-6,0,8,11,4,13,-2],
      ['soft',10,-10,-11,9,1.07,39,-14,-4,11,14,5,16,4],
      ['happy',16,-6,5,4,.99,-17,-1,-1,5,9,4,11,-2],
      ['soft',19,2,2,0,.94,4,8,1,2,2,1,5,-1]
    ]
  };
  function prepare(m) {
    m.flyer=[4,12,19,29,31,42,48,49,56,58,60].includes(m.id);
    m.swimmer=[14,24,34,38,39,44,50].includes(m.id);
    m.longEars=[2,3,8,16,23,32,37,40,51].includes(m.id);
    // Local fur and outline colours for the far side of a reaching limb.
    // The near side keeps the original artwork (including held objects).
    // Four-legged stances, flippers and prop-holding paws support the load
    // through the body. Keep that silhouette instead of adding a second hand.
    const upright=m.style==='seaside' ? [4,5,12,13,19,30,31,42,49,55,56,60] :
      [1,3,4,5,7,9,10,12,13,18,19,20,22,23,26,27,28,30,31,33,34,36,40,41,42,43,46,47,49,54,55,56,60];
    m.reaching=upright.includes(m.id);
    if(!m.reaching)return;
    const sample=[],ink=[],flanks=[];
    for(let y=18;y<218;y+=3) for(let x=18;x<222;x+=3) {
      const i=(y*240+x)*4;
      if(m.rgba[i+3]<240)continue;
      const rgb=Array.from(m.rgba.subarray(i,i+3));
      if(y>m.anchors[6]*2&&y<m.floor*2-5)sample.push(rgb);
      if(m.rgba[i-5]<125||m.rgba[i+11]<125)ink.push(rgb);
    }
    const shade=(arr,fraction,fallback)=>{
      arr.sort((a,b)=>a[0]+a[1]+a[2]-b[0]-b[1]-b[2]);
      return arr.length?'rgb('+arr[Math.floor(fraction*arr.length)].join(',')+')':fallback;
    };
    // A penguin or jay has a pale breast, but its outer feathers follow
    // the colour of the mantle. Sample inside the contour, past the ink.
    m.wing=[4,12,19,31,42,49,56].includes(m.id);
    if(m.wing)for(let y=Math.round(2*m.eyeY+8);y<m.floor*2-18;y+=3){
      for(const dir of [-1,1]){
        let count=0;
        for(let j=0;j<100;j++){
          const i=(240*y+(dir===1?j:239-j))*4;
          if(m.rgba[i+3]<190)continue;
          if(++count>9)flanks.push(Array.from(m.rgba.subarray(i,i+3)));
          if(count===17)break;
        }
      }
    }
    m.fur=flanks.length?shade(flanks,.50,'#fff6cc'):shade(sample,.66,'#fff6cc');
    m.ink=shade(ink,.08,m.style==='seaside'?'#9f623e':'#431f1a');
  }

  // Paint in texture space before posing so blinking, tilting and mirroring
  // all follow the same landmarks. The source texture is never mutated.
  function express(m,p,action,f){
    const air=action==='float'||action==='leap'||action==='highfive'||action==='transform';
    if(m.flyer&&air){
      p.reach+=f%3===1?5:-2;
      p.flick+=f%3===1?4:-3;
    }
    if(m.swimmer&&(air||action==='balance')){
      p.flick*=1.25;p.step*=.54;
      p.lean+=f%3===1?-4:3;
    }
    if(m.longEars&&(air||action==='slam'||action==='balance'))p.flick*=1.18;
    const stars=action==='transform'&&(f===2||f===3);
    const startled=action==='fear'&&p.mood==='soft';
    const looking=action==='peek'&&p.mood==='soft'&&f!==5;
    const flash=action==='burst'&&f===0;
    const glow=action==='highfive'&&f>0&&f<5;
    if(!(stars||startled||looking||glow||flash))return m;
    const c=m.ctx, [lx,ly,rx,ry]=m.anchors, water=m.style==='seaside', pixel=m.style==='pixel';
    const ink=water?'#58332c':'#351727', size=rx?Math.max(4,Math.min(6,(rx-lx)*.21)):4.5;
    c.putImageData(new ImageData(m.rgba,240,240),0,0);
    c.save();c.scale(2,2);c.lineCap='round';
    function oval(x,y,w,h,colour){
      c.fillStyle=colour;c.beginPath();c.ellipse(x,y,w,h,0,0,7);c.fill();
    }
    for(const [x,y,side] of [[lx,ly,-1],[rx,ry,1]]){
      if(!x)continue;
      c.save();c.translate(x,y);c.scale(size/5,size/5);
      if(glow){
        c.globalAlpha=water?.57:.8;
        oval(4*side,7,5,2.6,'#ff7476');
        oval(3*side,6,1.5,1,'#ffdfa8');
      }else if(stars){
        oval(0,0,6.4,6.8,ink);
        c.rotate(side*(f===2?.55:.16));c.fillStyle='#ffdc55';
        c.fill(new Path2D('M0 -5.5L1.6 -1.8L5 0L1.6 1.7L0 5.5L-1.6 1.7L-5 0L-1.6 -1.8Z'));
        oval(0,-.5,2,2,'#fffbee');
      }else if(flash){
        oval(0,0,5.6,5.5,ink);oval(1.5*m.direction,0,2.4,2.5,'#eefff6');
        c.strokeStyle=ink;c.lineWidth=3;
        c.beginPath();c.moveTo(5*side,-8);c.lineTo(-4*side,-3);c.stroke();
      }else{
        const r=startled&&f===1?7:5.7;
        oval(0,0,r+.7,r+1,ink);oval(0,0,r-.65,r-.4,'#fff8e9');
        const x0=looking?(f===2?1:-1)*m.direction:0,y0=looking?-1.4:.15;
        const radius=looking?4.4:f===1?2.8:3.6;
        oval(x0,y0,radius,radius+.4,ink);oval(x0-1,y0-1,1.25,1.35,'#fff');
        c.strokeStyle=ink;c.lineWidth=pixel?2.5:1.95;
        c.beginPath();c.moveTo(-4,-r-2);c.quadraticCurveTo(0,-r-6,4,-r-2);c.stroke();
      }
      c.restore();
    }
    c.restore();
    return {...m,rgba:c.getImageData(0,0,240,240).data};
  }

  // The original hands and feet move with the rig. Draw the outward contour of
  // an upturned paw behind it when the reach extends past the original image.
  function arm(c,m,x,y,dir) {
    if(!m.reaching)return;
    const wing=m.wing;
    // Primary feathers extend past the wrist at full reach.
    if(wing)x=Math.min(Math.max(x,-49),49);
    const width=m.style==='seaside'?1.65:m.style==='pixel'?4:3.2;
    const side=Math.sign(x);
    const a=side*17,b=14;
    const lift=y<-16, thickness=lift?16:14;
    const elbow=side*(lift?15:7);
    c.save();
    const stroke=new Path2D();
    stroke.moveTo(a,b);
    stroke.bezierCurveTo(x+elbow,b-1,x+elbow*.76,y+14,x,y+4);
    c.save();c.translate(x,y);c.rotate(dir);
    const tip=new Path2D(wing?'M-7 7 Q-15 -19 -6 -10 Q-2 -21 2 -10 Q13 -19 7 6 Q1 13 -7 7Z':
      'M-7 7 Q-15 -2 -9 -5 Q-8 -11 -3 -9 Q1 -14 5 -9 Q12 -8 9 0 Q8 12 -7 7Z');

    if(!wing){
      c.fillStyle='rgba(235,137,121,.78)';c.beginPath();c.ellipse(0,0,4,3.2,0,0,7);c.fill();
    }
    c.fillStyle=m.fur;c.fill(tip);
    c.restore();
    c.lineWidth=thickness;c.strokeStyle=m.fur;c.stroke(stroke);
    c.save();c.translate(x,y);c.rotate(dir);
    c.lineWidth=width*1.7;c.strokeStyle=m.ink;c.stroke(tip);
    c.restore();
    c.lineWidth=thickness+2*width;c.strokeStyle=m.ink;c.stroke(stroke);
    c.restore();
  }
  function accents(c,action,f,m,p){
    const pulse=[.22,.62,1,.94,.61,.27][f]||0;
    const gold='#ffdf6d',light='#fffde4',ice='#9aeeff';
    c.lineCap=c.lineJoin='round';
    function line(d,color,w=3) {
      const shape=new Path2D(d);
      c.strokeStyle='#513243';c.lineWidth=w+2;c.stroke(shape);
      c.strokeStyle=color;c.lineWidth=w;c.stroke(shape);
    }
    const both=draw=>{
      for(const s of [-1,1]){c.save();c.scale(s,1);draw(s);c.restore();}
    };
    function spark(x,y,r) {
      c.beginPath();
      for(let i=0;i<8;i++){
        const d=i%2?r*.34:r;
        c.lineTo(x+Math.sin(i*Math.PI/4)*d,y+Math.cos(i*Math.PI/4)*d);
      }
      c.closePath();c.fillStyle=gold;c.fill();c.strokeStyle='#834323';c.lineWidth=1.6;c.stroke();
    }
    c.save();
    c.globalCompositeOperation='destination-over';
    // Shoulders follow a separate arc from the hips. The reach on the
    // contact frame reads immediately, even on a slow scene feed.
    function gesture(xs,ys,angles) {
      arm(c,m,xs[f],ys[f],angles[f]);
    }
    if(action==='balance'){
      gesture([43,51,48,39,42,47],[8,13,-11,-24,-30,-17],[1.8,1.9,1.2,.6,.4,.8]);
      gesture([-39,-43,-48,-45,-49,-43],[-14,-29,-18,13,17,0],[-.7,-.38,-.9,-1.7,-1.9,-1.2]);
    } else if(action==='float'){
      for(const s of [-1,1]){
        const lift=[8,16,30,20,2,-7][f];
        arm(c,m,s*(m.wing?49:46)+p.x*.4,-lift+s*p.lean*.39,s*(1.5-lift*.015));
      }
    } else if(action==='fear'){
      both(()=>arm(c,m,37,[4,-14,-9,-7,2,12][f],.45));
    } else if(action==='slam'){
      both(()=>arm(c,m,[36,47,46,38,35,32][f],[21,31,28,19,2,14][f],2.05));
    } else if(action==='highfive'){
      gesture([33,43,47,46,38,35],[4,-13,-28,-23,-8,13],[1.2,.7,.43,.6,1.1,1.4]);
    } else if(action==='burst'){
      gesture([53,52,45,43,38,35],[-8,1,9,0,3,9],[1.38,1.5,1.76,1.31,.84,1.34]);
    } else if(action==='transform'){
      both(()=>arm(c,m,[31,35,45,43,41,33][f],[8,19,-14,-29,-10,8][f],[1.23,1.8,.84,.44,1,1.41][f]));
    } else if(action==='carry'){
      for(const s of [-1,1]){
        const lift=[-28,-36,-42,-30,-35,-43][f];
        const x=[35,30,24,34,31,25][f];
        arm(c,m,x*s+p.x,lift+p.lean*s*.7,s*(.2-p.up*.11));
      }
    } else if(action==='carried'){
      gesture([40,47,42,39,46,49],[11,-12,-24,2,19,7],[.9,.7,.2,.65,1.55,1.1]);
      gesture([-48,-41,-37,-42,-50,-44],[8,23,14,-13,-24,0],[-1.4,-2,-1.8,-.8,-.2,-1.1]);
    } else if(action==='climb'){
      for(const s of [-1,1])arm(c,m,s*(34+Math.abs(p.step)*.12),-14+s*p.step*.45,s*.25);
    } else if(action==='leap'){
      gesture([39,42,40,34,32,39,44,48,46,40],[7,-17,-32,-40,-42,-31,-14,-3,6,13],
        [1.4,1,.72,.5,.23,.51,1,1.3,1.4,1.6]);
      gesture([-31,-40,-45,-43,-36,-39,-43,-44,-41,-34],[22,12,-5,-22,-31,-20,-9,-5,4,12],
        [-2,-1.9,-1.3,-.7,-.5,-.7,-1,-1.6,-1.7,-1.9]);
    } else if(action==='sprint'||action==='jog'){
      const powerful=action==='sprint';
      for(const s of [-1,1]){
        const reach=-s*p.step/64;
        arm(c,m,s*(32+10*Math.abs(reach)),12-reach*21-(powerful?8:2),s*(1.36-reach*.8));
      }
    } else if(action==='brake'){
      gesture([39,45,47,44,40,34],[15,4,-7,-5,2,14],[1.6,1.4,1.2,1.3,1.5,1.7]);
    } else if(action==='push'&&f<7){
      gesture([51,54,53,48,44,40,35],[-4,-6,-4,1,5,11,16],[1.52,1.57,1.57,1.5,1.3,1.18,1.12]);
    } else if(action==='toss'&&f<5){
      gesture([43,51,52,49,41],[-38,-26,-10,7,16],[.61,1.14,1.35,1.65,1.8]);
      if(f<3)arm(c,m,-34+p.x,-34+f*14,-.31-f*.4);
    } else if(action==='rescue'){
      gesture([38,26,46,50,46,35],[12,18,-9,-24,-13,8],[1.4,.5,.9,1.17,.82,1.1]);
    } else if(action==='use'){
      gesture([32,36,46,36,43,35],[18,12,-9,-35,-20,10],[.86,1.25,.93,.2,.5,1.12]);
    } else if(action==='wave'){
      gesture([34,49,30,47,29,43],[14,-15,-36,-12,-34,0],[1.15,.74,-.49,.88,-.62,.9]);
    } else if(action==='escape'){
      gesture([42,50,37,42,30,48],[12,-17,22,14,28,3],[1,.2,1.8,1.2,2,.86]);
      gesture([-41,-30,-51,-39,-50,-44],[-1,24,8,13,-24,9],[-.8,-2,-1.2,-1.3,-.6,-1]);
    }
    c.restore();
    if(action==='peek'&&f>0&&f<5){
      c.translate(f===3?-9:1,2-f);
      line('M38 -41L41 -48 M46 -33L54 -36',gold,3.5*pulse);
    } else if(action==='fear'&&f<5){
      c.translate(-46-f,-21-f*4);
      c.rotate(-.41);
      c.fillStyle=ice;c.strokeStyle='#41355a';c.lineWidth=2.1;
      const tear=new Path2D('M0 -11Q14 4 1 7Q-12 6 0 -11Z');
      c.fill(tear);c.stroke(tear);
      line('M-10 2L-15 0 M-7 11L-11 15',light,3);
    } else if(action==='balance'){
      c.translate(f<3?-43:43,-4);
      line('M-3 -16Q-15 -2 -4 13 M-11 -10Q-17 -4 -13 6',light,2.6);
    } else if(action==='highfive'&&f>0&&f<5){
      spark(50,-31,10*pulse);
      line('M42 -41L40 -51 M54 -38L61 -44',light,3*pulse);
    } else if(action==='slam'&&f<4){
      both(()=>{c.translate(f*4-6,4-f);line('M28 41Q42 48 51 31M45 27L47 20',light,4*pulse);});
    } else if(action==='burst'&&f<4){
      spark(53+f,-9,10-f*2);
      line('M49 -27L53 -34 M55 5L61 11',light,4-f*.7);
    } else if(action==='transform'){
      spark(40,-18-6*f,10*pulse);spark(-47,21-8*f,8*pulse);
    } else if(action==='carry'&&!m.reaching){
      both(s=>{
        c.translate(0,-p.up+s*p.lean*.42);
        line('M36 -31L36 -42 M44 -26L44 -34',gold,3);
      });
    } else if(action==='climb'&&!m.reaching){
      c.scale(p.step>0?-1:1,1);c.translate(0,-Math.abs(p.step)*.41);
      line('M49 -5L49 -20M42 -9L42 -18',ice,3);
    } else if(action==='sprint'){
      c.translate(-(f%4)*2,Math.sin(f)*5);
      line('M-56 11L-42 8M-46 21L-31 19',light,3);
    } else if(action==='brake'&&f<5){
      c.translate(2*f,1-f);
      line('M28 45Q38 49 46 40M40 38L44 32',light,4*pulse);
    } else if(action==='push'&&f<4){
      const impact=[1,.95,.72,.37][f];
      c.translate(f,2-f*2);
      line('M54 -18L61 -25 M47 -23L48 -33 M56 10L62 15',gold,4*impact);
      line('M-52 36Q-48 28 -39 32M-44 43L-30 43',light,3*impact);
    } else if(action==='toss'&&f<4){
      const impact=[1,.89,.65,.32][f];
      c.translate(f-2,1-f);
      line('M17 -51Q38 -58 54 -40',light,5*impact);
      spark(54,-41,7*impact);
    } else if(action==='rescue'&&f>=2){
      // Short burst on the contact side; the actual bubble belongs to the game.
      c.translate(44+f,-27-f*2); c.rotate(f*.35);
      const strength=[0,0,.46,1,.78,.43][f];
      c.scale(strength,strength);
      line('M-17 0L-10 0 M10 0L16 0 M0 -15L0 -10 M0 10L0 17',ice,4);
      spark(0,0,9);
    } else if(action==='use'&&f>0){
      spark([0,42,51,42,36,29][f],[0,1,-23,-50,-54,-51][f],11*pulse);
      if(f>=2&&f<=4)spark(57,-29-f*2,5*pulse);
    } else if(action==='wave'&&f>0&&f<5){
      c.translate(f%2?3:-4,f%2?6:0);
      line('M33 -50Q47 -47 51 -32 M45 -55Q54 -51 56 -43','#ffad93',3.2);
    } else if(action==='escape'){
      both(s=>{
        const stretch=(p.lean*s>0);
        c.translate(stretch?0:-6,stretch?-9:4);
        c.scale(1,stretch?1:.65);
        line('M44 -11L55 -16L50 -25L59 -31',stretch?gold:ice,3.4);
      });
    } else if(action==='slide'){
      c.translate(-f,2*Math.sin(f));
      line('M-55 43L-29 43M-44 51L-22 51',light,pulse*3.5);
      spark(-44+f,33,5*pulse);
    } else if(action==='drop'){
      both(()=>{c.translate(0,f*4);line('M52 -54L52 -34M43 -47L43 -37',ice,pulse*3);});
    } else if(action==='charge'){
      both(s=>{
        c.translate(-f*2,2*Math.sin(f+s));
        line('M52 35L45 29 M56 12L47 13 M52 -11L46 -5',gold,3*pulse);
      });
    } else if(action==='tumble') {
      c.rotate((p.lean-10)*Math.PI/180);
      line('M-49 -30Q-26 -62 13 -57',light,3.5*pulse);
    } else if(action==='land'&&f>0&&f<5) {
      both(()=>{c.translate(f*4-6,3-f);line('M35 47Q44 48 49 43M32 41L39 35',light,3*pulse);});
    }
  }
  window.GNAdventurePoses={keys,prepare,express,accents};
})();
