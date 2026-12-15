/* Offline only. The order is the row contract for adventure-v1.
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
    push: [
      ['focus',18,3,4,0,.95,-18,-4,-6,3,2,0,3,-2],
      ['squeeze',24,9,11,-1,.8,-42,12,-9,4,8,2,7,-5],
      ['focus',27,9,24,1,.86,41,9,4,12,6,1,12,-9],
      ['squeeze',26,4,30,3,.94,55,-5,9,17,3,0,15,-14],
      ['wow',24,0,18,1,1.01,21,-12,4,7,1,0,8,-9],
      ['focus',21,2,8,0,.94,-4,-3,-2,2,0,0,5,-2]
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
      ['focus',17,-9,-6,0,.93,5,3,-3,2,2,1,12,2],
      ['squeeze',14,-12,-23,-2,.73,-33,14,-10,0,5,3,10,9],
      ['wow',20,-15,-11,6,1.09,12,-11,-2,7,4,2,16,6],
      ['focus',28,-7,24,9,1.01,46,-11,10,16,6,1,14,-8],
      ['happy',25,2,34,3,.84,55,6,12,13,4,0,8,-8],
      ['soft',17,5,12,0,.92,12,10,2,6,2,0,3,-4]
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
      ['wow',19,7,9,3,1.03,24,-8,1,5,-3,1,8],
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
      ['blink',18,2,1,0,.965,-31,6,0,3,5,0,2,2],
      ['soft',20,1,-2,2,.99,-18,-2,-1,2,6,1,3,3],
      ['happy',17,-2,1,4,1.02,9,-8,-1,3,3,2,4,1]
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
    ]
  };
  function prepare(m) {
    // Local fur and outline colours for the far side of a reaching limb.
    // The near side keeps the original artwork (including held objects).
    // Four-legged stances, flippers and prop-holding paws support the load
    // through the body. Keep that silhouette instead of adding a second hand.
    const upright=m.style==='seaside' ? [4,5,12,13,19,30,31,42,49,55,56,60] :
      [1,3,4,5,7,9,10,12,13,18,19,20,22,23,26,27,28,30,31,33,34,36,40,41,42,43,46,47,49,54,55,56,60];
    m.reaching=upright.includes(m.id);
    if(!m.reaching)return;
    const sample=[],ink=[];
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
    m.fur=shade(sample,.66,'#fff6cc');
    m.ink=shade(ink,.08,m.style==='seaside'?'#9f623e':'#431f1a');
  }

  // The original hands and feet move with the rig. Draw the outward contour of
  // an upturned paw behind it when the reach extends past the original image.
  function arm(c,m,x,y,dir) {
    if(!m.reaching)return;
    const wing=[4,12,19,31,42,49,56].includes(m.id);
    // Primary feathers extend past the wrist at full reach.
    if(wing&&x>49)x=49;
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
    const pulse=[.22,.62,1,.94,.61,.27][f];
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
    // Shoulders follow a separate arc from the hips. Bracing and tossing
    // culminate in column four, while carries alternate support on each step.
    function gesture(xs,ys,angles) {
      arm(c,m,xs[f],ys[f],angles[f]);
    }
    if(action==='carry'){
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
    } else if(action==='push'){
      gesture([31,29,46,52,43,35],[17,19,2,-5,4,16],[1.1,.78,1.4,1.57,1.42,1.12]);
    } else if(action==='toss'&&f<5){
      gesture([35,14,33,51,48],[-32,-34,-47,-24,7],[.15,-.46,.6,1.14,1.65]);
      if(f<3)arm(c,m,-33+p.x,-31-p.up,-.31);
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
    if(action==='carry'&&!m.reaching){
      both(s=>{
        c.translate(0,-p.up+s*p.lean*.42);
        line('M36 -31L36 -42 M44 -26L44 -34',gold,3);
      });
    } else if(action==='climb'&&!m.reaching){
      c.scale(p.step>0?-1:1,1);c.translate(0,-Math.abs(p.step)*.41);
      line('M49 -5L49 -20M42 -9L42 -18',ice,3);
    } else if(action==='push'&&f>0&&f<5){
      c.translate(0,6-f*2);
      line('M54 -18L61 -25 M47 -23L48 -33 M56 10L62 15',gold,4*pulse);
      if(f===2||f===3)line('M-52 36Q-48 28 -39 32M-44 43L-30 43',light,3*pulse);
    } else if(action==='toss'&&f>1){
      c.translate(f-3,2-f);
      line('M17 -51Q38 -58 54 -40',light,5*pulse);
      spark(54,-41,7*pulse);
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
  window.GNAdventurePoses={keys,prepare,accents};
})();
