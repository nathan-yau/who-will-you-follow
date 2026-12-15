/* Hand-drawn landscape layers for the side-scrolling adventure.
   The simulation supplies both the camera and the clock. No independent timers. */
(function () {
  'use strict';

  const W = 1024, H = 424, PERIOD = 1536, TAU = Math.PI * 2;
  const { sin, cos, PI, floor } = Math;
  const far = .15, near = .39;
  const skies = {
    forest: ['#5bc8ea', '#ffeeb5', '#ffd083'],
    beach: ['#56cde9', '#fff0bc', '#ffb18b'],
    snow: ['#939bdf', '#fce1e3', '#ffc59d'],
    lava: ['#512d60', '#e5705a', '#ffd463'],
    sky: ['#639ded', '#b0eeff', '#ffe5bd'],
    candy: ['#faacbe', '#ffe0bb', '#fff5a9'],
    stars: ['#14204c', '#644d9d', '#e58abd'],
    factory: ['#3d7084', '#ffbf76', '#f78549']
  };
  let c, seed, cache;
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const pick = a => a[floor(rand() * a.length)];
  const wrap = x => (x % PERIOD + PERIOD) % PERIOD;
  function group(x,y,s,paint,rotation=0) {
    c.save(); c.translate(x,y); if(rotation)c.rotate(rotation);
    if(s!==1)c.scale(s,s); paint(); c.restore();
  }
  function gradient(y0,y1,...colors) {
    const g=c.createLinearGradient(0,y0,0,y1);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function rect(x,y,w,h,fill) { c.fillStyle=fill; c.fillRect(x,y,w,h); }
  function oval(x,y,w,h,fill,a=0) {
    c.beginPath(); c.ellipse(x,y,w,h,a,0,TAU); c.fillStyle=fill; c.fill();
  }
  const dot=(x,y,r,fill)=>oval(x,y,r,r,fill);
  function glow(x,y,r,color) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
    dot(x,y,r,g);
  }
  function path(d,fill,edge,thickness=1) {
    const p=new Path2D(d);
    if(fill){c.fillStyle=fill; c.fill(p);}
    if(edge){c.strokeStyle=edge; c.lineWidth=thickness; c.stroke(p);}
  }
  function poly(points,color) {
    c.beginPath(); c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function star(x,y,r,color,n=4) {
    c.fillStyle=color; c.beginPath();
    for(let i=0;i<n*2;i++){
      const a=PI*i/n, d=i%2 ? r*(n===4 ? .26 : .51) : r;
      c.lineTo(x+d*sin(a),y-d*cos(a));
    }
    c.closePath(); c.fill();
  }
  // Paint across a cyclic seam with the exact same distribution of detail.
  function repeat(x,draw,r=240) {
    const start=seed; draw(x);
    if(x<r || x>PERIOD-r){seed=start;draw(x+(x<r?PERIOD:-PERIOD));}
  }
  function ground(top,fill) {
    c.fillStyle=fill;c.beginPath();c.moveTo(0,H);
    for(let x=0;x<=PERIOD;x+=4)c.lineTo(x,top(x));
    c.lineTo(PERIOD,H);c.closePath();c.fill();
  }
  function hill(y,a,b,n=3) {
    return x=>y+a*sin(TAU*x*n/PERIOD-.6)+b*sin(TAU*x*(n+2)/PERIOD+.2);
  }
  function cloud(x,y,s,light,shadow) {
    group(x,y,s,()=>{
      path('M-125 3Q-122 -10 -89 -10Q-83 -29 -60 -25Q-41 -72 5 -53Q20 -47 27 -29Q67 -42 76 -15Q107 -17 115 1Q20 10 -125 3',shadow);
      path('M-125 3Q-122 -12 -95 -12Q-77 -38 -59 -28Q-36 -78 11 -53Q25 -46 29 -31Q55 -43 70 -23Q31 -32 20 -9Q10 -20 -17 -12Q-25 -30 -49 -19Q-68 -7 -71 -3Z',light);
      oval(22,4,143,3,shadow);oval(-74,14,37,1.5,light);
    });
  }
  function sky(world) {
    rect(0,0,W,H,gradient(0,254,...skies[world]));
    if(world==='stars'){spaceSky();return;}
    const hot=world==='lava', sweet=world==='candy', dim=hot||world==='factory';
    const x=hot?781:world==='snow'?412:659, y=hot?109:91;
    glow(x,y,215,hot?'#ffb53b95':'#fffab1cc');glow(x,y,100,'#fffdb7b0');
    dot(x,y,hot?51:32,hot?'#ffd583':'#fffee0');
    if(sweet){
      for(let i=0;i<5;i++){
        c.beginPath();c.arc(630,327,278-12*i,PI,TAU);
        c.strokeStyle=['#ff769580','#ffbf7eae','#fff9a5be','#88e9d3a1','#9eceffa7'][i];
        c.lineWidth=12.5;c.stroke();
      }
    }
    if(!dim&&!sweet){
      for(let i=0;i<12;i++){
        const left=rand()*1500-260;
        poly([x,y,left,368,left+rand()*90+12,368],'#fffece24');
      }
    }
    for(let i=0;i<29;i++)oval(rand()*W,42+rand()*135,rand()*65+12,rand()*2+.5,dim?'#ffe2a522':'#fffbd346');
    [[46,91,.79],[280,153,.6],[422,104,1],[780,122,.66],[1002,80,.89],[120,169,1.3],[900,169,1.4]].forEach(([a,b,s])=>{
      cloud(a,b,s,dim?'#ffcc8166':'#fffefaad',dim?'#bd535733':'#fffce476');
    });
    if(!dim)glow(x,y,58,'#fffcda98');
  }
  function peaks(y,amplitude,fill,lit,ice) {
    const step=PERIOD/8;
    for(let i=0;i<8;i++){
      repeat(step*(i+.5),x=>{
        const t=y-amplitude*(.48+.48*rand()), h=y-t, w=step*(.86+.44*rand());
        const d=(rand()-.5)*72;
        group(x+d,t,1,()=>{
          c.scale(w/160,h/115);
          poly([-170,117,-80,49,-62,42,-34,26,-28,24,0,0,12,4,53,45,82,58,165,117],fill);
          poly([0,0,12,4,53,45,82,58,165,117,60,117,7,52,23,57,-5,26,5,28],lit);
          poly([-122,87,-60,43,-36,31,-70,66,-63,54],lit);
          if(ice){
            poly([-52,36,-34,26,-28,24,0,0,12,4,51,43,27,32,26,39,6,21,-1,34,-9,18,-34,34,-28,26],ice);
            poly([5,20,12,5,51,43,27,32,26,39],'#ffffff97');
          }
        });
      },270);
    }
    rect(0,y-1,PERIOD,H-y+1,fill);
  }
  function pine(x,y,s,dark,light,snow) {
    group(x,y,s,()=>{
      rect(-2,-40,4,40,dark);
      for(let i=0;i<4;i++){
        group(0,-7-i*16,1-i*.145,()=>{
          path('M0 -52 Q-10 -19 -28 -3 Q-22 -2 -18 -4 L-21 1 Q-9 4 0 2 Q14 4 28 -2 Q10 -21 0 -52',dark);
          if(light)path('M0 -52 Q10 -21 28 -2 Q16 -6 11 -9 L14 -4 Q6 -9 2 -18 L-5 -13 Q2 -26 0 -52',light);
          if(snow)path('M0 -52 Q-12 -20 -26 -9 Q-30 -4 -20 -6 Q-13 -6 -10 -13 Q-6 -5 1 -19 Q15 -3 15 -12 Q32 -3 18 -19 Q5 -35 0 -52',snow);
        });
      }
    });
  }
  function woods(y,color,scale=1) {
    const top=hill(y,13,9);
    ground(top,color);
    for(let x=0;x<PERIOD;x+=7)repeat(x,a=>pine(a,top(a)+7,scale*(.15+rand()*.51),color),24);
  }
  function water(y,colors,foam) {
    rect(0,y,PERIOD,H-y,gradient(y,H,...colors));
    rect(0,y,PERIOD,2,foam);
    for(let i=0;i<410;i++){
      const a=rand();
      oval(rand()*PERIOD,y+(H-y)*a,(rand()*29+3)*(.48+a),(.6+a)*rand()+.24,foam);
    }
  }
  function house(x,y,s,snow=false) {
    group(x,y,s,()=>{
      const beam=snow?'#745575':'#965847';
      rect(19,-73,10,39,beam);rect(17,-75,14,5,'#ffe2b2');
      poly([-44,0,-44,-36,-20,-60,5,-36,5,0],snow?'#e09c91':'#ffd48f');
      rect(4,-39,42,39,beam);
      for(let i=0;i<5;i++)rect(5,-32+i*7,40,2,'#fff2cf34');
      rect(-34,-25,16,25,beam);
      for(const a of [-12,14,31]){
        rect(a-2,-24,12,16,beam);rect(a,-22,8,12,'#ffed97');rect(a+3,-22,2,12,beam);
        rect(a,-17,8,2,beam);
      }
      dot(-21,-41,5,beam);dot(-21,-41,3,'#ffefaa');
      path('M-53 -33L-20 -68L32 -68L57 -32L5 -32L-20 -58L-47 -29Z',snow?'#6b6390':'#c65f3e');
      for(let i=0;i<4;i++)poly([-15+i*12,-65,-11+i*12,-65,11+i*12,-35,8+i*12,-35],'#ffd69466');
      path('M-53 -33L-21 -69L31 -69L56 -33',null,snow?'#f5f5ff':'#ffce78',snow?9:3);
      if(snow)path('M-21 -68L4 -34L55 -34',null,'#e1efff',7);
    });
  }
  function stone(x,y,s,body,highlight) {
    group(x,y,s,()=>{
      poly([-25,0,-19,-13,-6,-21,10,-20,21,-13,25,0,13,3,-20,3],body);
      poly([-20,-11,-6,-21,10,-20,20,-13,3,-15,-7,-11],highlight);
      poly([21,-13,25,0,13,3,11,-10],'#1a234225');
    });
  }
  // Dappled woodland canopy. Several overlapping crowns leave a bright gap
  // between trees, where the silhouettes of the players read most clearly.
  function crown(x,y,s) {
    group(x,y,s,()=>{
      const colors=pick([
        ['#287d69','#64ae57','#91c953','#c9e65c'],
        ['#34805b','#82b947','#acd548','#e7e963'],
        ['#267f69','#4ba665','#87c655','#b7df53']
      ]);
      for(let i=0;i<10;i++){
        const a=TAU*i/10;
        dot(37*cos(a),20*sin(a),18+rand()*11,colors[0]);
      }
      oval(0,-5,57,36,colors[1]);
      for(let i=0;i<12;i++){
        const a=TAU*i/12,x=37*cos(a),y=18*sin(a)-8;
        dot(x,y,14+rand()*10,colors[y>2?1:2]);
        if(y<0)oval(x-6,y-13,12,7,colors[3],a*.2-.8);
      }
      for(let i=0;i<47;i++){
        const x=rand()*103-51,y=rand()*57-36;
        oval(x,y,1.8+rand()*4,1.5+rand()*1.7,pick([colors[1],colors[3],'#fffba166']),rand()*2-1);
      }
    });
  }
  function oak(x,y,s,flip) {
    group(x,y,s,()=>{
      if(flip)c.scale(-1,1);
      path('M-69 10 Q-9 -5 -26 -114 Q-33 -144 -79 -183 Q-52 -174 -26 -152 Q-38 -177 -45 -220 L-25 -211 Q-16 -170 2 -155 Q32 -185 27 -212 L43 -211 Q39 -164 25 -146 Q66 -160 93 -198 Q81 -158 34 -131 Q10 -117 15 -68 Q22 -3 56 5Z','#714344');
      path('M-34 2Q-2 -29 -19 -128Q-20 -146 -51 -167Q-28 -155 -16 -139L-10 -157L-12 -125Q5 -148 53 -154Q8 -137 3 -100Q-1 -58 14 -20L30 0L1 -10L-2 -66Q-5 -10 -34 2','#af6e46');
      path('M9 -48Q-4 -91 7 -125Q16 -139 57 -155Q18 -130 16 -113Q8 -80 19 -39Z','#e6a654');
      for(let i=0;i<7;i++){
        const x=rand()*22-15,y=rand()*96-120;
        oval(x,y,2,rand()*14+3,'#522e3b55',rand()*.28-.1);
      }
      crown(34,-169,1.13);crown(-66,-187,1.28);crown(99,-201,.94);
      crown(-6,-223,1.36);crown(53,-229,.79);
      for(let i=0;i<3;i++){
        const ax=32+i*37,b=rand()*23-97;
        path('M'+ax+' -165q-8 25 0 '+(165+b),null,'#517c4e',1.8);
        for(let v=-137;v<b;v+=9)oval(ax+(v%2?3:-3),v,5,2.5,'#65ac49',v%2?.8:-.8);
      }
    });
  }
  function valley(snow) {
    if(snow) {
      peaks(236,183,'#989ccc','#cbc9eb','#fffafd');
      peaks(254,129,'#898db9','#bbbfe2','#fff5fd');
      woods(222,'#8096b8',1.18); woods(250,'#547899',1.25);
    } else {
      peaks(236,167,'#77b3be','#afd6c7','#fff5d3');
      peaks(248,132,'#5dabab','#83bda6');
      woods(222,'#56a293',1.22); woods(250,'#377f73',1.27);
    }
    const high=hill(241,5,5,4);
    ground(high,snow?'#daeaff':'#79be62');
    for(const [x,s] of [[251,.64],[305,.49],[822,.89],[1215,.75],[1269,.52]]) {
      house(x,high(x)+4,s,snow);
      pine(x-47*s,high(x)+7,s*.88,snow?'#567891':'#286e65',snow?'#6099aa':'#76b445',snow?'#f5f7ff':null);
    }
    water(269,snow?['#88bddd','#b5dbf9','#628ccc']:['#61c7ba','#2ba9b1','#176071'],'#ffffee70');
    if(!snow){
      const edge=hill(252,5,5,4);
      for(let x=0;x<PERIOD;x+=16)repeat(x,a=>stone(a,273,.6+rand()*.79,'#408175','#95ba70'),45);
      for(const x of [418,1098]){
        group(x,0,1,()=>{
          path('M-6 233 Q12 244 -28 250 L23 250 Q2 246 4 233','#a8ece0');
          path('M-28 250Q-19 252 -35 275L31 275Q22 268 23 250',gradient(248,278,'#e5fff7','#6ccfdd'));
          for(let j=0;j<9;j++)rect(j*5-18,251,1+rand()*2,rand()*22,'#ffffffab');
          for(let j=0;j<15;j++)dot(rand()*69-36,275,rand()*5+2,'#d5fff6');
          oval(0,280,46,1.6,'#fffde0');
        });
      }
    } else {
      for(let i=0;i<57;i++){
        const x=rand()*PERIOD,y=273+rand()*110;
        poly([x,y,x+86,y-4,x+38,y+1,x+42,y+5],'#ebfffd98');
      }
    }
    rect(0,70,PERIOD,245,gradient(70,318,'#fffcd600','#fff4cf38','#effffd28'));
  }
  function meadow(world,theme) {
    const bank=hill(339,-39,-13,3);
    for(const [x,s,flip] of [[71,1.04,false],[954,.88,true],[1289,.86,false]]){
      repeat(x,a=>{
        for(let i=0;i<6;i++)pine(a+rand()*250-132,bank(a)+5,rand()*.7+.65,'#267e66','#75b947');
        oak(a,bank(a)+12,s,flip);
      });
    }
    for(let x=0;x<PERIOD;x+=32){
      if(bank(x)<329) repeat(x,a=>crown(a,bank(a)+6,rand()*.36+.35),60);
    }
    ground(bank,gradient(290,H,'#c6e257','#65b647','#2c8561'));
    ground(x=>bank(x)+32+8*sin(x*TAU*9/PERIOD),gradient(310,H,'#50ad52','#17685d'));
    for(let x=0;x<PERIOD;x+=4){
      const gx=x+rand()*4,y=bank(x)+rand()*24-1;
      oval(gx,y,rand()*7+3,1.6,pick(['#fff797','#77ba36','#c4ed78']),rand()*2-1);
      if(rand()<.11){
        const color=pick(['#fffbea','#ffad5d','#ff91a9']);
        for(let j=0;j<5;j++)dot(gx+3*cos(j*TAU/5),y+3*sin(j*TAU/5),2.8,color);
        dot(gx,y,2,'#ffcc3b');
      }
    }
    for(let i=0;i<53;i++){
      const x=rand()*PERIOD,y=bank(x)+44+rand()*39;
      if(i%4===0)stone(x,y,rand()*.86+.6,'#39796b','#8bc570');
      for(let j=0;j<5;j++){
        const a=(j-2)*.56;
        oval(x+8*sin(a),y-8*cos(a),4+rand()*4,14+rand()*7,pick(['#247058','#398856','#72b443','#add85a']),a);
      }
      if(i%9===0)group(x,y-22,.64+rand()*.38,()=>{
        rect(-4,-12,8,16,'#ffedaf');
        path('M-14 -10Q-5 -37 8 -23Q14 -15 15 -10Q0 -5 -14 -10','#f47b52');
        dot(-5,-16,3,'#fff2cc');dot(5,-20,2,'#fff2cc');
      });
    }
    if(theme==='pixel')return; // translucent rays would become opaque at the hard alpha cutoff
    for(let i=0;i<14;i++){
      const x=rand()*PERIOD;
      repeat(x,a=>poly([a,0,a+30+rand()*80,0,a-80,383,a-180,383],gradient(0,382,'#fff9af50','#ffffbf00')));
    }
  }
  function winter() {
    const bank=hill(351,-34,-17);
    for(const [x,s] of [[28,2.9],[98,1.91],[162,1.26],[332,.71],[823,1],[893,1.56],[983,2.71],[1230,.86],[1310,1.6],[1403,1.06]]){
      repeat(x,a=>pine(a,bank(a)+13,s,'#37587c','#6288ac','#eff7ff'),112);
    }
    ground(bank,gradient(298,422,'#fffaff','#9ecaf0'));
    for(let x=0;x<PERIOD;x+=51){
      repeat(x,a=>{
        oval(a,bank(a)+14,34+rand()*19,18,'#f3f8ff');
        if(rand()<.47){
          const y=bank(a)+24;
          stone(a,y,1.3,'#698eb0','#bfd4ec');oval(a-2,y-21,24,9,'#ffffff');
        }
      },80);
    }
    ground(x=>bank(x)+57+12*sin(x*TAU*8/PERIOD),gradient(340,424,'#ebf4ff','#82a6da'));
  }
  function palm(x,y,s,dir=1) {
    group(x,y,s,()=>{
      c.scale(dir,1);
      path('M-17 3 Q-25 -113 41 -185 L47 -183 Q-9 -105 16 2Z','#945646');
      path('M2 0Q-16 -94 44 -184 Q-6 -99 16 2Z','#e6924e');
      for(let i=0;i<10;i++){
        const a=i/10,b=41*a*a;
        poly([b-16+13*a,-180*a,b+10-4*a,-180*a-7,b+8-4*a,-180*a-3,b-15+13*a,-180*a+4],'#763e455e');
      }
      group(42,-178,1,()=>{
        for(const [a,s] of [[-.58,.96],[3.49,1.22],[.48,1.13],[2.4,.95],[1.13,.87],[2.93,1.32],[.02,1.15]]){
          group(0,0,s,()=>{
            if(a>2)c.scale(1,-1);
            path('M0 0 Q39 -54 100 9 Q79 -2 69 4 L61 -6 L63 7 L53 6 L39 -8 L43 8 L32 8 L22 -4 L23 12 Q8 9 0 0',pick(['#178672','#007b75','#349753']));
            path('M0 0 Q39 -54 100 9 Q57 -21 0 0',pick(['#92cd45','#67c761','#bcdd59']));
          },a);
        }
        for(let i=0;i<3;i++)dot(12*i-15,i===1?17:7,9,'#a65c35');
      });
    });
  }
  function coast() {
    water(213,['#56bdd8','#29cdd2','#7fe9d7','#166f91'],'#eefff978');
    for(const [x,s] of [[97,.62],[805,1],[1270,.73]]) repeat(x,a=>{
      group(a,223,s,()=>{
        for(let j=0;j<4;j++){
          const xx=rand()*80-40;
          stone(xx,0,j+.92,'#519893','#8eba6a');
          palm(xx,-j*11,rand()*.22+.16,j%2?1:-1);
        }
        path('M-135 -1 Q-32 -45 151 -1 Q36 9 -135 -1','#ffdc89');
        oval(20,3,125,2,'#fffbea');
      });
    });
    group(838,190,1,()=>{
      path('M-14 0L-8 -65L8 -65L14 0Z','#fff6dc');
      path('M-12 -18L-10 -33L10 -33L12 -18ZM-9 -46L-8 -58L8 -58L9 -46Z','#ec6458');
      rect(-9,-77,18,12,'#375b78');rect(-6,-76,12,9,'#ffeb80');
      rect(-14,-67,28,4,'#334e64');poly([-14,-77,0,-89,14,-77],'#eb6957');
      glow(0,-72,17,'#fff397e5');
    });
    for(let x=0;x<PERIOD;x+=59)oval(x,245+rand()*75,40,1.6,'#ffffffb5');
  }
  function shore() {
    const beach=hill(354,-32,-19);
    ground(x=>beach(x)-15,'#affff1');ground(x=>beach(x)-7,'#fffcdf');
    ground(beach,gradient(288,424,'#ffd587','#ffedad','#efa461'));
    for(const [x,s,dir] of [[47,1.23,1],[126,.74,1],[939,1,-1],[1018,.7,-1],[1317,1.15,-1]]) {
      repeat(x,a=>{palm(a,beach(a)+35,s,dir);stone(a,beach(a)+36,1,'#bb7970','#fbb883');});
    }
    for(let i=0;i<165;i++){
      const x=rand()*PERIOD,y=beach(x)+rand()*95+16;
      if(i%14===0){star(x,y,12,'#fe897a',5);dot(x,y,3,'#ffb38d');}
      else oval(x,y,rand()*6+1,2,i%4?'#f7bd72':'#ffffd0');
    }
  }
  function basalt(x,y,s,colors) {
    group(x,y,s,()=>{
      poly([-31,116,-28,-4,-9,-22,10,-20,26,-13,32,116],colors[0]);
      poly([-31,116,-28,-4,-3,-11,-5,116],colors[1]);
      poly([-28,-4,-9,-22,10,-20,26,-13,-3,-9],colors[2]);
      poly([-19,6,-15,44,-18,71,-23,48],colors[0]);
    });
  }
  function caldera() {
    peaks(243,127,'#ab485a','#d85e4c');
    for(const [x,s] of [[312,1],[958,.68],[1264,.91]]){
      repeat(x,a=>group(a,241,s,()=>{
        for(let i=0;i<16;i++) {
          const k=i/15;
          dot(k*133+rand()*45-15,-124-64*k,rand()*18+29,'#64405848');
        }
        path('M-232 6Q-74 -45 -30 -141L28 -139Q65 -60 240 5Z',gradient(-147,6,'#703450','#5a3151'));
        path('M4 -137L32 -135L59 -103L90 -72L128 -53L237 1L117 -13L94 -30L74 -30L20 -118L33 -80L-9 -129Z','#944057');
        path('M-108 -54L-70 -95L-56 -100L-30 -141L28 -139L59 -95L34 -117L39 -100L18 -123L4 -127L-32 -70L-17 -119L-51 -90L-52 -99Z','#ff753c');
        path('M-72 -87L-45 -110L-28 -141L25 -139L49 -109L22 -132L-1 -129L-28 -91L-11 -132L-32 -120Z','#ffdb57');
        glow(0,-143,79,'#ff9f29b0');oval(0,-141,30,4,'#fff889');
      }),260);
    }
    const edge=hill(243,12,8);
    for(let x=0;x<PERIOD;x+=28)repeat(x,a=>basalt(a,edge(a)-rand()*39,rand()+.7,['#452c50','#753553','#d85249']),66);
    water(268,['#ffe878','#ff9029','#ed4733','#8c2d50'],'#fffa876e');
    for(let i=0;i<74;i++)oval(rand()*PERIOD,274+rand()*128,rand()*44,rand()*3,'#b62c474c');
  }
  function rockBank() {
    const edge=hill(346,-57,-18);
    for(let x=0;x<PERIOD;x+=47){
      repeat(x,a=>{
        const y=edge(a)+(rand()-.5)*48,s=.98+rand()*.7;
        basalt(a,y,s,['#382243','#5d2951','#9d3c50']);
        path('M'+a+' '+y+'l-9 26 14 -5 -4 30',null,'#ee6239',2);
        glow(a,y+31,19,'#ff722177');
      },68);
    }
    ground(x=>edge(x)+56,'#2f2241');
    for(let x=0;x<PERIOD;x+=33)repeat(x,a=>stone(a,edge(a)+61,rand()*1.3+.5,'#291e3c','#74314c'),56);
  }
  const mills=[[202,177,.74],[779,164,1.08],[1293,201,.61]];
  function cloudSea() {
    for(let i=0;i<9;i++)repeat(i*PERIOD/9,x=>cloud(x,236+rand()*27,.84+rand()*.82,'#fffdf7bf','#d5ddfaab'),265);
    for(const [x,y,s] of mills) {
      group(x,y,s,()=>{
        for(let j=0;j<11;j++) {
          const a=rand()*178-89;
          poly([a-28,40,a+30,35,a+9,66+rand()*72-0.56*Math.abs(a)],pick(['#809cca','#837eb7','#7795c2']));
        }
        poly([-113,44,120,44,83,59,57,72,34,64,-3,97,-43,67,-87,64],'#778ec0');
        const cascade=gradient(42,202,'#fffce4','#c8ffffaa','#e9fcff00');
        path('M-81 43L-44 43L-35 202L-96 202Z',cascade);
        rect(-72,44,4,110,cascade);
        oval(0,43,120,16,'#5db8a8');oval(0,39,119,12,'#c0e886');
        for(let j=0;j<5;j++)pine(42+j*12,39,rand()*.29+.26,'#5596a0','#94c476');
        poly([-22,39,-15,-10,15,-10,23,39],'#fff7cf');
        poly([15,-10,23,39,3,39,10,-10],'#e3beab');
        poly([-22,-9,-3,-31,21,-9],'#db6381');
        rect(-5,28,10,11,'#946388');
      });
    }
    for(let i=0;i<12;i++)repeat(i*128,x=>cloud(x,319+rand()*50,1.46,'#fff9eb','#c9e7f6'));
    rect(0,352,PERIOD,72,'#cbe5fb');
  }
  function clouds() {
    const floor=hill(357,-25,-28);
    ground(floor,gradient(303,424,'#f3fbff','#b7ccfa'));
    for(let x=0;x<PERIOD;x+=58)repeat(x,a=>{
      const r=24+rand()*58,y=floor(a)+14;
      dot(a,y,r,gradient(y-r,y+r,'#fffdec','#fff8f3','#d7d8f8'));
    },86);
    for(let x=0;x<PERIOD;x+=147)repeat(x,a=>cloud(a,floor(a)+73,1.25,'#fffdf2','#d4ddff'));
  }
  const icing=['#ef749f','#ea9f68','#b288cc','#74c8bd','#ed8682'];
  function cake(x,y,s) {
    group(x,y,s,()=>{
      const color=pick(icing);
      path('M-81 8L-74 -77Q-70 -172 -4 -167 Q64 -175 72 -81 L82 8Z',color);
      path('M-66 -9Q-61 -136 -33 -140Q-52 -112 -41 1Z','#ffffff33');
      path('M-72 -105Q-54 -178 -4 -172Q57 -178 70 -110Q58 -83 45 -110Q33 -130 23 -101Q4 -67 -6 -101Q-16 -123 -28 -98Q-42 -76 -48 -101Q-55 -117 -72 -105','#fff2e1');
      for(let i=0;i<22;i++){
        const x=rand()*97-48;
        oval(x,rand()*34-152+Math.abs(x)*.36,5,2,pick(icing),rand()*PI);
      }
      dot(0,-171,13,'#ef5478');dot(-4,-177,3,'#ffe4d5');
    });
  }
  function bakery() {
    for(let x=0;x<PERIOD;x+=84)repeat(x,a=>cake(a,255,rand()*.62+.42),115);
    const hills=hill(237,25,8);
    ground(hills,'#fff6d1');
    for(let x=0;x<PERIOD;x+=48)repeat(x,a=>dot(a,hills(a)+16,17+rand()*16,'#fff4df'),40);
    water(272,['#ffe1d7','#ffabba','#c780ae'],'#fff7d6b0');
    for(let x=0;x<PERIOD;x+=140)group(x+60,285+rand()*47,.57+rand()*.58,()=>{
      oval(0,0,29,4,'#f9d8c6');oval(0,-6,20,7,'#ca7685');
      rect(-20,-10,40,5,'#fff5dd');oval(0,-11,20,7,pick(icing));
    });
  }
  function confections() {
    const bank=hill(341,-43,-15);
    for(const [x,s] of [[65,1.02],[143,.66],[856,.64],[958,1.15],[1280,.75],[1327,1.12]]){
      repeat(x,a=>group(a,bank(a)+21,s,()=>{
        path('M0 3L0 -154',null,'#e58581',13);
        path('M-2 3L-2 -154',null,'#ffefcf',6);
        dot(0,-145,56,'#fff7dc');dot(0,-145,52,pick(icing));
        c.beginPath();
        for(let j=0;j<=135;j++){
          const t=j*.13;
          c.lineTo(sin(t)*t*2.84,-145+cos(t)*t*2.84);
        }
        c.strokeStyle='#fffbec';c.lineWidth=9;c.stroke();
        oval(-19,-171,15,6,'#ffffffad',-.8);
      },(rand()-.5)*.52),131);
    }
    ground(bank,'#bf6672');
    ground(x=>bank(x)+26,'#df8a65');
    for(let x=0;x<PERIOD;x+=24)repeat(x,a=>dot(a,bank(a)+6,12+rand()*10,'#fff2e5'),25);
    for(let i=0;i<194;i++){
      const x=rand()*PERIOD;
      oval(x,bank(x)+rand()*16,5,2.4,pick(icing),rand()*PI);
    }
    for(let i=0;i<84;i++){
      const x=rand()*PERIOD,y=bank(x)+60+rand()*45;
      repeat(x,a=>{dot(a,y,20,pick(icing));oval(a-7,y-11,6,3,'#ffffffa1',-.79);},28);
    }
  }
  function spaceSky() {
    glow(201,146,292,'#546cff9a');glow(800,154,274,'#e368e175');
    for(let i=0;i<60;i++){
      const x=rand()*W;
      glow(x,152-59*sin(x/182)+rand()*50,rand()*32+14,'#f2b6ff20');
    }
    for(let i=0;i<330;i++)dot(rand()*W,rand()*293,rand()*1.25+.17,pick(['#ddd7ff','#e3fbffb0','#ffcec9af']));
    for(let i=0;i<12;i++)star(rand()*W,rand()*180+33,rand()*3+3,'#fff7d7');
    group(730,132,1,()=>{
      glow(0,0,132,'#fee0ec73');
      oval(0,0,122,24,'#ffdace65');oval(0,0,109,20,'#7c4b9e');
      dot(0,0,66,gradient(-66,66,'#ffeb9c','#ee8abb','#884da1'));
      c.save();c.beginPath();c.arc(0,0,66,0,TAU);c.clip();
      for(let i=0;i<14;i++)rect(-66,rand()*112-55,132,rand()*6+1,'#ffc7b343');
      c.restore();
      path('M-122 0C-122 35 122 35 122 0C108 19 -109 19 -122 0','#ffcc9c');
      path('M-135 0C-135 45 135 45 135 0',null,'#ffcdde96',2);
    },-.32);
    dot(231,103,36,'#a1eafa');dot(238,98,34,'#5656a6');
    glow(208,111,75,'#bbedff54');
  }
  function lunar() {
    peaks(269,117,'#664080','#915793');
    const ridge=hill(247,22,12);
    ground(ridge,'#473770');
    for(let x=0;x<PERIOD;x+=27)repeat(x,a=>basalt(a,ridge(a),.82+rand(),['#433673','#62488d','#bf8ecd']),60);
    for(const x of [440,1254])group(x,ridge(x),1,()=>{
      rect(-42,-39,84,59,'#443573');
      dot(0,-39,39,gradient(-78,-39,'#ecb7f3','#7e66b2'));
      rect(-5,-78,11,40,'#473065');rect(-42,-42,84,8,'#ffcdee');
      path('M0 -61L-48 -98',null,'#342b5e',14);
      path('M-55 -91L-41 -105',null,'#c8cbff',7);
      for(let j=0;j<5;j++)rect(-31+j*14,-28,8,13,'#ffd8a0');
    });
    water(279,['#ae81e0','#6550aa','#382f69'],'#fcc7fb74');
  }
  function crystals() {
    const bank=hill(362,-40,-16);
    for(let i=0;i<48;i++){
      const x=rand()*PERIOD,y=bank(x),h=rand()*106+21;
      repeat(x,a=>group(a,y,.6+rand()*.77,()=>{
        poly([-16,3,-15,-h*.76,0,-h,18,-h*.76,14,15],gradient(-h,0,'#65f7ff','#5164db','#452b79'));
        poly([0,-h,18,-h*.76,14,15,1,10],'#f0a6fe6e');
        poly([-16,-h*.76,0,-h,18,-h*.76,2,-h*.62],'#bdfbff97');
      },rand()-.5),117);
    }
    ground(bank,gradient(290,H,'#6853ac','#261d4e'));
    for(let x=0;x<PERIOD;x+=31)repeat(x,a=>stone(a,bank(a)+7,rand()+.38,'#43326d','#946fd0'),42);
  }
  const chimneys=[[125,136],[287,176],[856,105],[925,146],[1237,117]];
  function steelworks() {
    for(let x=0;x<PERIOD;x+=42){
      const h=99+rand()*172;
      rect(x,h,49,H-h,'#6748605d');
      if(rand()>.48)rect(x+10,h-34,11,34,'#644a6549');
    }
    for(const [x,y] of chimneys){
      group(x,y,1,()=>{
        for(let j=0;j<7;j++)dot(j*15,-10-Math.sqrt(j)*17,j*4+8,'#ffedbe24');
        poly([-28,219,-14,0,14,0,28,219],'#77495a');
        rect(-10,0,6,224,'#ffa66a71'); rect(-18,0,36,7,'#453a51');
        rect(-16,20,32,9,'#ef9463'); rect(-17,38,34,9,'#ef9463');
        for(let j=0;j<10;j++)rect(13,j*16+8,10,2,'#563e56');
      });
    }
    for(let n=0;n<8;n++){
      const x=n*192;
      path('M'+x+' 140q108 88 192 0',null,'#483956a0',2);
      path('M'+x+' 147q84 68 192 0',null,'#483956a0',1);
      rect(x,121,6,172,'#68506a');rect(x-7,137,20,4,'#68506a');
    }
    for(let x=0;x<PERIOD;x+=96){
      const y=205+rand()*57;
      rect(x,y,96,H-y,'#354758');
      poly([x,y,x,y-27,x+96,y],'#69465a');
      for(let i=0;i<4;i++){
        rect(x+9+i*21,y+8,15,24,rand()>.21?'#ffbd69':'#9d6863');
        rect(x+9+i*21,y+16,15,2,'#684a53');
      }
      rect(x,y+40,96,5,'#b96948');
    }
    rect(0,50,PERIOD,H,gradient(50,337,'#ffac5a00','#f884474d'));
    rect(0,318,PERIOD,106,gradient(318,424,'#703c4c','#e88445'));
  }
  function iron() {
    for(const x of [74,951,1231]){
      group(x,0,1,()=>{
        for(let i=0;i<6;i++){
          const y=95+i*51;
          path('M-27 '+y+'l54 51h-54l54 -51',null,'#40344a',6);
        }
        rect(-32,87,10,280,'#333344');rect(22,87,10,280,'#333344');
        rect(-35,87,4,280,'#ac6b52');rect(31,87,4,280,'#ac6b52');
        rect(-38,78,76,12,'#413746');rect(-38,78,76,3,'#ffb462');
      });
    }
    for(let i=0;i<4;i++){
      const d='M0 '+(310+i*29)+'h114q18 0 18 18v24q0 17 19 17h571q27 0 27 -27v-22q0 -10 10 -10h777';
      path(d,null,'#302d43',23);path(d,null,'#8d4d43',17);
      path(d,null,'#ca7950',11);c.save();c.translate(0,-4);path(d,null,'#ffbd62',3);c.restore();
    }
    rect(0,394,PERIOD,30,'#243143');
    for(let x=0;x<PERIOD;x+=64){
      rect(x,359,9,33,'#443846');rect(x+1,358,2,33,'#fb9768');
      rect(x,397,60,3,'#6f575c');dot(x+5,408,3,'#99715d');
    }
  }
  function gear(x,y,s,t) {
    group(x,y,s,()=>{
      for(let j=0;j<12;j++){
        c.rotate(TAU/12);rect(-7,-52,14,17,'#483645');
      }
      dot(0,0,43,'#513e4e');dot(0,0,40,'#b17550');dot(0,0,35,'#323347');
      for(let j=0;j<6;j++){
        c.rotate(TAU/6); rect(-4,-37,8,36,'#ae7353');dot(0,-31,2,'#edb973');
      }
      dot(0,0,15,'#dd9860');dot(0,0,10,'#604453');dot(-2,-2,5,'#eead6a');
    },t);
  }
  function sails(x,y,s,t) {
    group(x,y,s,()=>{
      for(let i=0;i<4;i++){
        c.rotate(PI/2);rect(-1,-48,3,50,'#845781');
        poly([1,-47,12,-45,8,-15,1,-14],'#fffbe5');
        poly([1,-47,12,-45,11,-40,1,-41],'#d36d85');
      }
      dot(0,0,5,'#865577');dot(0,0,3,'#ffcd82');
    },t);
  }
  function balloon(x,y,s) {
    group(x,y,s,()=>{
      rect(-6,9,12,9,'#956180');
      path('M-5 9L-9 -5L9 -5L5 9',null,'#7f5671',1.5);
      path('M-7 0Q-31 -26 -22 -45C-14 -64 15 -64 23 -45Q31 -26 7 0Z','#ee7b7b');
      path('M-4 0C-16 -24 -19 -58 0 -58Q19 -58 4 0Z','#fff1ab');
    });
  }
  // Each setting has its own sky ramp, pigment wash, and an indexed palette
  // for the terrain. The meadow renderer uses the original artwork untouched.
  const editions = {
    forest: {
      paper:['#84cbce','#e2efe0','#ffdfa7'],ink:'#458e81',craft:'sloop',
      sky:'4695c6 5cb1d1 78cbd3 9ddfd1 c1edca f9e9ad ffd588',
      paint:'21455d 1b675c 31865e 55af51 85ce4b c7e95f 6baaaa 8cc9bc 41b6c0 a0dbbb 8c4b3c d27342'
    },
    beach: {
      paper:['#59bdcf','#c4ecde','#ffe5ae'],ink:'#168498',craft:'schooner',
      sky:'378bcc 3baada 59c7e2 88e1e3 aaf0df ffefb6 ffd18f',
      paint:'204e6c 227273 28a272 7dd64c cbe963 3d90bf 47bdd5 47d8d0 8cebdd 95524b d98256 ffba66'
    },
    snow: {
      paper:['#89adcc','#dbe4ed','#ffe1b8'],ink:'#6986ae',craft:'cutter',
      sky:'736bb5 817fce 979dde b6b8e6 dad1ea f5d8de ffcbad',
      paint:'34436c 4a6187 507c9c 729cb8 7981b9 979fcd b4b4de bdd6eb ddeafa 75c5e1 a1ddee 9d6369'
    },
    lava: {
      paper:['#775272','#ef9078','#ffca77'],ink:'#934967',craft:'beacon',
      sky:'3f2854 633055 853855 ad4757 dd554f ff844a ffbc51',
      paint:'24193d 402049 592458 772957 983159 ad4454 de4847 f96039 ff9443 ffc250 fffe83 765073'
    },
    sky: {
      paper:['#78b4db','#d4edee','#ffe8c6'],ink:'#728ab8',craft:'airship',
      sky:'5269c9 648be6 64ace9 7cd0ef a5e7f5 e3fbef ffe8bf',
      paint:'5d5a96 787ac1 739ccc 93bade 9ae8ee c0eaf8 dadbfa fce5ed 53ada3 9cdb83 df6696 ff9b85'
    },
    candy: {
      paper:['#ebacc1','#ffe7d4','#fff0bc'],ink:'#c5668f',craft:'dinghy',
      sky:'cf6caa ea87b0 f8a1b8 ffc1bd ffd7b8 ffe6c5 fff4bf',
      paint:'833f60 a64c6d cf5983 f9759d ff96b1 ffc3cd a877c0 d49fdf 4db6bd 78e7cb faac6a ffda92'
    },
    stars: {
      paper:['#293564','#6a639f','#d7aac9'],ink:'#8b85c6',craft:'airship',
      sky:'171334 232053 302369 443184 64419a 9b5caf d08dc3',
      paint:'1f1a4b 302264 45327c 574097 704fa8 9170c6 be87de da92df 5587d9 61d7ee 93f7ff f196ba'
    },
    factory: {
      paper:['#577e8e','#e6bf99','#f89e69'],ink:'#915f64',craft:'tug',
      sky:'26526e 42647e 726c7e b17876 e69669 ffb767 ffe68c',
      paint:'242444 363250 3e4860 535271 735069 974e52 b26442 d38454 ffaa50 8b676c 96697b c18b78'
    }
  };
  const pixels=4;
  function pixelDisc(x,y,r,fill){
    for(let j=-r;j<=r;j++){
      const half=floor(Math.sqrt(r*r-j*j));
      rect(x-half,y+j,2*half+1,1,fill);
    }
  }
  function plus(x,y,r,color){
    rect(x-r,y,2*r+1,1,color);rect(x,y-r,1,2*r+1,color);
    if(r>2)rect(x-1,y-1,3,3,color);
  }
  function pixelCloud(x,y,s,light,shade){
    // Stair-stepped silhouette, bands of reflected colour and detached wisps.
    const stamp=[
      '       +++++         ',
      '     ++#####++       ',
      '    +#########+      ',
      '  ++#######-##+  ++  ',
      ' +########---#++###+ ',
      ' +####--#-----###-#+ ',
      '+###---+-----+-----++',
      '---------------------'
    ];
    const colors={'+':light,'#':light.slice(0,7)+'ef','-':shade};
    stamp.forEach((line,j)=>{
      for(let i=0;i<line.length;i++)if(colors[line[i]])
        rect(x+i*s,y+(j-8)*s, s,s, colors[line[i]]);
    });
    rect(x-3*s,y,28*s,1,shade);rect(x+15*s,y+3,6*s,1,light);
    rect(x+2*s,y+2,4*s,1,light);
  }
  function pixelSky(world) {
    const ramp=editions[world].sky.split(' ').map(hex=>'#'+hex);
    const night=world==='stars',dusk=world==='lava'||world==='factory';
    // Work in actual pixels on the small canvas. Both the colour transitions
    // and their stippling line up with every other layer's grid.
    c.save();c.setTransform(1,0,0,1,0,0);
    const w=W/pixels,h=H/pixels;
    for(let j=0;j<ramp.length;j++){
      const y=j*10;rect(0,y,w,h-y,ramp[j]);
      if(!j)continue;
      for(let k=0;k<4;k++){
        for(let i=(k&1)*2;i<w;i+=4){
          rect(i,y-4+k,1,1,ramp[j]);
          if(k>1)rect(i+1,y-4+k,1,1,ramp[j]);
          if(k>2)rect(i+2,y-4+k,1,1,ramp[j]);
        }
      }
    }
    if(night){
      for(let i=0;i<157;i++)rect(floor(rand()*w),floor(rand()*60),1,1,pick(['#9fc6ff','#f6ade9','#fcf8bf']));
      for(let i=0;i<13;i++)plus(floor(rand()*w),8+floor(rand()*44),1+floor(rand()*2),'#fffbd7');
      pixelDisc(55,27,9,'#92e4fb');pixelDisc(58,25,8,ramp[2]);
      const bands=['#ffed98','#ffc680','#ff9084','#ee7497','#b45295','#933a88'];
      for(let j=-16;j<=16;j++){
        const n=floor(Math.sqrt(16*16-j*j));
        for(let i=-n;i<=n;i++){
          const band=Math.min(5,floor((j+i*.25+18)/6));
          rect(182+i,32+j,1,1,bands[band]);
        }
      }
      for(let i=-33;i<=33;i++){
        const j=floor(Math.sqrt(1-i*i/1089)*6-i*.29);
        rect(182+i,32+j,1,2,'#fff6cf');rect(182+i,35+j,1,1,'#ffbeac');
        if(Math.abs(i)>15)rect(182+i,32-floor(j+i*.58),1,1,'#ffa2ad');
      }
    } else {
      const x=world==='snow'?99:world==='lava'?203:161, y=dusk?28:23;
      const sun=world==='lava'?14:10;
      pixelDisc(x,y,sun+4,'#ffce6559');pixelDisc(x,y,sun+2,'#ffe692a8');
      pixelDisc(x,y,sun,dusk?'#ffdb71':'#fff8aa');
      pixelDisc(x,y-1,sun-2,dusk?'#ffed89':'#ffffda');
      for(let i=0;i<4;i++)rect(x-sun-2,y+i*3+1,sun*2+4,1,(dusk?'#f89359':'#ffca65')+'c2');
      if(world==='candy'){
        const bow=['#ff6591','#ffb270','#fffb93','#87e8bb','#74b4ee','#ad83dc'];
        for(let i=-70;i<=70;i++){
          const y=floor(81-Math.sqrt(4900-i*i));
          bow.forEach((color,j)=>rect(152+i,y+3*j,1,3,color));
        }
      }
      for(const [a,b,s] of [[-18,21,2],[33,31,1],[72,26,2],[127,35,1],[192,26,1],[230,31,2],[10,45,2],[163,42,2]]){
        pixelCloud(a,b,s,dusk?'#ffb96a82':'#fffbe6ce',dusk?'#ba5b658a':'#f9dada9c');
      }
      for(let i=0;i<22;i++)rect(floor(rand()*w),10+floor(rand()*30),4+floor(rand()*21),1,'#fff4c049');
    }
    c.restore();
  }

  // Bake the static silhouettes to a fixed palette once. No pixel readback or
  // filter work during gameplay. A subtle checker gives wider flats a texture.
  function indexed(world,canvas,nearLayer){
    const palette=(editions[world].paint+' fff9e5 ffffff ffd278 f7a58a').split(' ').map(hex=>parseInt(hex,16));
    const w=PERIOD/pixels,h=canvas.height;
    const data=c.getImageData(0,0,w,h), a=data.data;
    const lut=new Int32Array(4096);
    for(let i=0;i<a.length;i+=4){
      if(a[i+3]<125){a[i+3]=0;continue;}
      const k=i>>2;
      const delta=((k^floor(k/w))&1)?3:-3;
      const r=Math.min(255,Math.max(0,a[i]+delta));
      const g=Math.min(255,Math.max(0,a[i+1]+delta));
      const b=Math.min(255,Math.max(0,a[i+2]+delta));
      const key=((r>>4)<<8)|((g>>4)<<4)|(b>>4);
      let match=lut[key];
      if(!match){
        let distance=Infinity;
        for(const color of palette){
          const dr=(color>>16)-r,dg=(color>>8&255)-g,db=(color&255)-b;
          const error=3*dr*dr+4*dg*dg+2*db*db;
          if(error<distance){distance=error;match=color;}
        }
        lut[key]=match;
      }
      const edge=nearLayer&&k>=w&&!a[i-w*4+3] ? .8 : 1;
      a[i]=(match>>16)*edge;a[i+1]=(match>>8&255)*edge;
      a[i+2]=(match&255)*edge;a[i+3]=255;
    }
    c.putImageData(data,0,0);
  }

  // A flecked, warm paper surface. Mix fine tooth and coarser fibres on a
  // repeat tile so a brush wash never needs a full-screen image readback.
  let paper;
  function paperGrain() {
    const size=192, tile=document.createElement('canvas');
    tile.width=tile.height=size;
    const p=tile.getContext('2d'), pixels=p.createImageData(size,size);
    const dots=pixels.data;
    for(let i=0;i<dots.length;i+=4){
      const val=rand()-.52;
      dots[i]=val>0?255:78; dots[i+1]=val>0?250:60; dots[i+2]=val>0?212:55;
      dots[i+3]=Math.abs(val)*46;
    }
    p.putImageData(pixels,0,0);
    for(let i=0;i<920;i++){
      p.fillStyle=i%2?'#fff9d43a':'#74545315';
      p.fillRect(rand()*size,rand()*size,1+rand()*6,.38+rand()*.5);
    }
    return tile;
  }
  function stain(x,y,rx,ry,pigment,edge) {
    c.beginPath();
    for(let i=0;i<36;i++){
      const a=i*TAU/36,d=.89+rand()*.17;
      c.lineTo(x+rx*cos(a)*d,y+ry*sin(a)*d);
    }
    c.closePath();c.fillStyle=pigment;c.fill();
    if(edge){c.lineWidth=.9;c.strokeStyle=edge;c.stroke();}
  }
  function washCloud(x,y,s,dark){
    const pigment=dark?'#ffd698':'#fffef2';
    group(x,y,s,()=>{
      stain(0,-8,140,10,pigment+'75');
      for(const [u,r] of [[-82,19],[-54,29],[-12,39],[31,25],[56,14]]){
        stain(u,-r*.73,r*1.4,r,pigment+'8a',pigment+'be');
        stain(u+5,-r*.6,r*1.53,r*.88,pigment+'33');
      }
      path('M-123 -2Q-92 -13 -83 -18Q-70 -44 -45 -39Q-12 -82 26 -39Q40 -49 72 -26',null,pigment+'d0',1.7);
      for(let i=0;i<10;i++)oval(rand()*140-70,rand()*11,rand()*44+9,.8,pigment+'88');
    });
  }
  function watercolorSky(world) {
    const {paper:colors,ink}=editions[world];
    const night=world==='stars',warm=world==='lava'||world==='factory';
    rect(0,0,W,H,gradient(0,285,...colors));
    for(let i=0;i<72;i++){
      const x=rand()*W,y=rand()*220;
      stain(x,y,72+rand()*118,14+rand()*43,i%3?'#fffbdf10':ink+'0e',ink+'0a');
    }
    if(night) {
      spaceSky();
      // Thin navigation lines between a small group of fixed stars.
      for(const loc of [36,351,852]){
        let a=loc,b=103;
        for(let j=0;j<6;j++){
          const x=a+rand()*29+14,y=b+rand()*52-26;
          path('M'+a+' '+b+'L'+x+' '+y,null,'#fffde389',1);
          star(x,y,rand()*4+3,'#fffbe6');a=x;b=y;
        }
      }
    } else {
      const x=warm?686:world==='snow'?360:604, y=warm?112:83;
      glow(x,y,194,warm?'#ffc073c0':'#fff8beed');
      stain(x,y,55,52,'#fff1a5a9','#fffae0da');
      dot(x,y,44,warm?'#ffe195':'#fffbc9');
      if(world==='candy'){
        for(let i=0;i<6;i++){
          const tint=['#f185a5','#ffbe7f','#fff6a5','#86d5a5','#80beeb','#a495ed'][i];
          c.beginPath();c.arc(640,338,286-10*i,PI,TAU);
          c.strokeStyle=tint+'88';c.lineWidth=14;c.stroke();
        }
      }
      for(const [a,b,s] of [[22,89,.9],[230,131,.81],[450,72,.61],[688,125,.63],[953,113,1.43],[87,183,1.28]]){
        washCloud(a,b,s,warm);
      }
      for(let i=0;i<31;i++){
        const a=rand()*W,b=rand()*120+40;
        oval(a,b,rand()*74+9,rand()*1.4+.4,'#fffbde78');
      }
    }
  }
  function texture(world,wide,nearLayer){
    const ink=editions[world].ink;
    const width=wide?PERIOD:W;
    const dark=world==='stars'||world==='lava';
    c.save();c.globalCompositeOperation='source-atop';
    // A pair of thin glazes sits under the scumbled edges and dry brush marks.
    if(wide){
      rect(0,0,width,H,gradient(15,H,ink+'24',dark?'#eed5cb32':'#fffae650',ink+'19'));
      if(!dark)rect(0,0,width,H,nearLayer?'#fff6e51a':'#fffbe518');
    }
    for(let i=0;i<(wide?220:55);i++){
      const x=rand()*width,y=rand()*H;
      stain(x,y,11+rand()*70,4+rand()*26,i%3?'#fff5d715':ink+'14',ink+'12');
    }
    for(let i=0;i<(wide?780:185);i++){
      oval(rand()*width,rand()*H,rand()*9+1,rand()*.8+.4,pick([ink+'37','#fffde948','#ffefc041']),rand()*.64-.32);
    }
    rect(0,0,width,H,c.createPattern(paper,'repeat'));
    c.restore();
  }
  function flags(x,y,width,sag,n,tint) {
    const curve=(t)=>y+4*sag*t*(1-t);
    path('M'+x+' '+y+'q'+width/2+' '+sag*2+' '+width+' 0',null,'#67474791',1.6);
    const colors=['#f48160','#fed06f',tint,'#78bbad','#fff8da'];
    for(let i=0;i<n;i++){
      const t=(i+.5)/n;
      group(x+width*t,curve(t),Math.min(1,width/n/22),()=>{
        path('M-8 0L8 0L-2 19Z',colors[i%5],'#76443983',1.1);
        path('M-4 2L3 2L-1 10Z','#fff6c675');
      },Math.atan2(4*sag*(1-2*t),width));
    }
  }
  function deck(x,y,s,kind) {
    group(x,y,s,()=>{
      const wood='#8a4e3d',ink='#694540',cloth='#fffae7',blue='#347a91',red='#dd684c';
      path('M-56 -13Q-3 -4 53 -17L40 0Q9 7 -39 2Z',wood,ink,1.7);
      path('M-50 -11Q-2 -4 47 -14L43 -8Q12 -2 -44 -5Z',blue);
      path('M-54 -13Q-3 -4 52 -17',null,cloth,2.8);
      for(let i=-3;i<=3;i++)dot(i*10,-4-.0009*i*i*280,1.6,'#ffd785');
      if(kind==='tug'){
        rect(-29,-31,47,18,'#f2e5c2');rect(-34,-34,55,5,red);
        for(let i=-24;i<=8;i+=12)rect(i,-27,8,8,blue);
        rect(-19,-55,14,21,'#455d6e');rect(-20,-54,16,6,red);
        rect(-19,-46,14,3,'#f2efd5');
        for(let i=0;i<5;i++)dot(-11-12*i,-62-i*6,6+i*3,'#fff9ea69');
      } else {
        const flying=kind==='airship';
        if(flying){
          path('M-27 -14L-50 -61 M24 -14L51 -61M0 -15V-57',null,ink,1.5);
          path('M-64 -87L-96 -107L-92 -72L-61 -65Z',blue,ink,1.8);
          oval(0,-81,78,35,cloth);oval(0,-81,78,35,'#f6c7687a');
          path('M-78 -81Q-58 -116 0 -116T78 -81 Q62 -103 0 -101T-78 -81',red,ink,1.1);
          path('M-78 -81 Q-48 -94 0 -93T78 -81Q57 -68 0 -68T-78 -81',red);
          path('M-74 -77Q-29 -58 73 -79 M-59 -63Q-13 -53 61 -65',null,ink,1.2);
          for(let i=-2;i<=2;i++){
            const a=i*25;
            path('M'+a+' -108q-12 37 0 55',null,'#865134ac',1.5);
          }
          oval(0,-81,14,13,cloth);star(0,-81,11,blue,5);
        } else {
          const tall=kind==='schooner'||kind==='cutter';
          const stripe=kind==='dinghy'?'#da6a91':kind==='cutter'?blue:red;
          group(tall?7:-3,-12,1,()=>{
            path('M0 1V-85 M-40 0H40',null,wood,3);
            path('M-2 -78Q-26 -41 -39 -6Q-24 -9 -2 -6Z',cloth,ink,1.4);
            path('M5 -64Q17 -30 40 -8Q15 -12 5 -6Z',stripe,ink,1.4);
            path('M5 -54Q13 -29 27 -19L5 -20Z',cloth);
            path('M-6 -63Q-13 -41 -26 -15L-8 -16Z','#f9d1969c');
            path('M0 -85Q-14 -88 -24 -80L-3 -74Z',red,ink,1.2);
            if(tall){
              path('M-40 -3L-40 -60',null,wood,2);
              path('M-42 -57Q-59 -33 -57 -14L-42 -12Z',stripe,ink,1);
              flags(-39,-56,39,12,5,blue);
            }
          });
        }
      }
      if(kind!=='airship'){
        oval(1,4,54,2.6,'#fffeebce');
        oval(-26,10,23,1.5,'#fffeebbd');
        oval(18,12,16,1.2,'#fffeebaa');
      }
    });
  }
  function beacon(x,y,s) {
    group(x,y,s,()=>{
      stone(1,0,2,'#76575f','#ee9264');
      path('M-20 -18L-12 -89L12 -89L19 -18Z','#f9ead2','#75494b',2);
      path('M-17 -46L-15 -64L15 -64L17 -46Z','#a64f46');
      rect(-12,-109,24,20,'#455364');rect(-9,-107,18,15,'#ffe597');
      rect(-18,-92,36,7,'#524b65');
      path('M-18 -110L0 -129L18 -110Z','#cf604a','#774b46',1.4);
      glow(0,-99,38,'#ffd954d0');
      path('M0 -98L105 -118L105 -84Z','#ffed8938');
    });
  }
  // Background landmarks follow their own waterline or flight path. Draw
  // between the horizon and the nearer shore, never on top of players.
  const moorings={
    forest:[604,285,.64], beach:[327,246,.86], snow:[550,291,.61],
    lava:[693,255,.91], sky:[599,211,.66], candy:[456,302,.67],
    stars:[344,187,.64], factory:[567,326,.86]
  };
  function ship(world){
    const image=document.createElement('canvas');
    image.width=220;image.height=172;
    c=image.getContext('2d');c.lineCap='round';c.lineJoin='round';
    const kind=editions[world].craft;
    const randomSeed=seed;
    group(105,137,1,()=>{
      if(kind==='beacon')beacon(0,0,1);
      else deck(0,0,1,kind);
    });
    // Matching the paper layer avoids an overly crisp outline on the boat.
    c.globalCompositeOperation='source-atop';
    rect(0,0,image.width,image.height,'#fff4cd2d');
    rect(0,0,image.width,image.height,c.createPattern(paper,'repeat'));
    seed=randomSeed;
    return image;
  }
  function voyage(world,offset,t,sprite){
    const [x,y,s]=moorings[world];
    const kind=editions[world].craft;
    const floating=kind==='airship', anchored=kind==='beacon';
    const a=anchor(x+(anchored?0:(floating?16:7)*sin(t*.33)),offset);
    const b=y+(anchored?0:(floating?6:1.7)*sin(t*1.2));
    for(const u of [a,anchor(a+777,0)]){
      if(u<-100||u>W+100)continue;
      group(u,b,s,()=>c.drawImage(sprite,-105,-137),anchored?0:.035*sin(t*1.4));
    }
  }
  function promenade(world) {
    const hue=editions[world].ink;
    for(const [x,y] of [[75,68],[920,84],[1325,59]]){
      repeat(x,a=>{
        flags(a-105,y,210,32,9,hue);
        // Little signal balloons carry the pennant line between them.
        for(const side of [-1,1])group(a+105*side,y,.76,()=>{
          path('M0 -18Q1 -9 0 0',null,'#594a497b',1.65);
          path('M0 -15L-4 -10L5 -10Z','#955856');
          oval(0,-31,13,17,side===1?'#ec947e':'#eecc77');
          oval(-5,-36,3,6,'#fff7cd9b',.49);
          path('M-12 -28Q0 -21 12 -28',null,'#fff2c6',3);
        },side*.23);
      });
    }
    if(world==='beach'||world==='forest'||world==='candy'){
      const bank=world==='beach'?hill(354,-32,-19):world==='forest'?hill(339,-39,-13,3):hill(341,-43,-15);
      for(let x=0;x<PERIOD;x+=73){
        group(x+14,bank(x+14)+35+rand()*42,.5+rand()*.66,()=>{
          for(let i=-2;i<=2;i++){
            oval(i*7,-9,4,15,pick(['#599386','#86b99b','#f3c783']),i*.43);
          }
          for(let i=0;i<5;i++){
            const a=i*TAU/5;
            oval(sin(a)*7,-14-cos(a)*7,4,7,'#ffdcc4',a);
          }
          dot(0,-14,4,'#df8662');
        });
      }
    }
  }

  const layers = {
    forest:[()=>valley(false),meadow], beach:[coast,shore],
    snow:[()=>valley(true),winter], lava:[caldera,rockBank],
    sky:[cloudSea,clouds], candy:[bakery,confections],
    stars:[lunar,crystals], factory:[steelworks,iron]
  };
  // Request CPU-backed storage for the small pixel layers. Their single
  // palette pass should not flush pending GPU work on the game canvas.
  // Preserve the transparency of cut-out trees and buildings. The far layer
  // gets more atmospheric colour, especially around the playable horizon.
  // Bake it before duplicating the wrap margin, never per animation frame.
  function atmosphere(world,theme,plane){
    const wash=theme==='seaside',retro=theme==='pixel';
    const tint={forest:'#d8f6d4',beach:'#fff1c9',snow:'#eeeaff',lava:'#ffb388',
      sky:'#ffeedc',candy:'#ffedd7',stars:'#a28bdc',factory:'#efaf93'}[world];
    const density=(plane===1?.23:.105)*(wash?.83:1);
    c.save();
    c.globalCompositeOperation='source-atop';
    if(retro){
      // Distinct bands avoid smooth gradients across the indexed pixel sky.
      c.globalAlpha=density*.66;
      rect(0,40,PERIOD,152,tint);
      c.globalAlpha=density;
      rect(0,192,PERIOD,172,tint);
    }else{
      const veil=c.createLinearGradient(0,32,0,H);
      veil.addColorStop(0,tint+'4f');veil.addColorStop(.61,tint);veil.addColorStop(1,tint+'12');
      c.globalAlpha=density;rect(0,0,PERIOD,H,veil);
    }
    c.restore();
  }
  function sheet(paint,world,theme,plane) {
    const pixel=theme==='pixel',wash=theme==='seaside',wide=plane!==0;
    const grid=pixel?pixels:1;
    const canvas=document.createElement('canvas');
    canvas.width=(wide?PERIOD+W:W)/grid;canvas.height=H/grid;
    c=canvas.getContext('2d',{willReadFrequently:pixel});c.lineCap='round';c.lineJoin='round';
    c.scale(1/grid,1/grid);
    paint(world,theme);
    if(wash){
      if(plane===2)promenade(world);
      texture(world,wide,plane===2);
    }
    if(pixel&&wide)indexed(world,canvas,plane===2);
    if(wide)atmosphere(world,theme,plane);
    // A duplicated margin lets the camera cross the wrap in a single blit,
    // including fractional scroll positions at non-native display scales.
    if(wide)c.drawImage(canvas,0,0,W/grid,H/grid,PERIOD,0,W,H);
    return canvas;
  }
  // A very near strip seen through the gaps between platforms. These shapes
  // have no flat upper edges that could be mistaken for walkable surfaces.
  function undergrowth(world,theme){
    const color={forest:'#185653',beach:'#147885',snow:'#5775a3',lava:'#551c45',
      sky:'#716ba9',candy:'#923f69',stars:'#262064',factory:'#293242'}[world];
    c.globalAlpha=theme==='seaside'?.44:.64;
    for(let i=0;i<PERIOD;i+=48){
      const h=13+(i*17)%29;
      if(world==='forest'||world==='candy'){
        path('M'+i+' 424q-22 -'+h+' 0 -'+h+'q27 0 44 '+h+'Z',color);
        oval(i+30,415,8,29,color,-.48);
      }else if(world==='sky'||world==='beach'){
        dot(i+20,434,h,color);
      }else{
        poly([i-9,424,i+10,424-h,i+54,424],color);
      }
    }
    c.globalAlpha=1;
  }
  function build(world,theme){
    if(theme==='seaside'&&!paper){seed=427;paper=paperGrain();}
    const [distance,foreground]=layers[world];
    const top=theme==='pixel'?pixelSky:theme==='seaside'?watercolorSky:sky;
    seed=193;
    const skyLayer=sheet(top,world,theme,0);
    if(theme!=='meadow')seed=theme==='pixel'?420:185;
    const scene={
      sky:skyLayer,
      distance:sheet(distance,world,theme,1),
      foreground:sheet(foreground,world,theme,2)
    };
    const strip=document.createElement('canvas');
    const stride=theme==='pixel'?pixels:1;
    strip.width=(PERIOD+W)/stride;strip.height=48/stride;
    c=strip.getContext('2d');c.scale(1/stride,1/stride);c.translate(0,48-H);
    undergrowth(world,theme);
    c.drawImage(strip,0,0,W/stride,48/stride,PERIOD,H-48,W,48);
    scene.strip=strip;
    if(theme==='seaside')scene.ship=ship(world);
    if(theme==='pixel'){
      const stage=document.createElement('canvas');
      stage.width=W/pixels;stage.height=H/pixels;
      scene.stage=stage.getContext('2d');
      scene.stage.imageSmoothingEnabled=false;
    }
    return scene;
  }
  // Relative position of an ornament attached to a landmark in a tiled layer.
  const anchor=(x,offset)=>wrap(x-offset+220)-220;
  function between(world,offset,t,low) {
    if(world==='sky') {
      for(const [x,y,s] of mills)sails(anchor(x,offset),y,s,t*.64+.36);
      balloon(anchor(442+16*sin(t*.21),offset),126+6*sin(t*.65),1.03);
      balloon(anchor(934+9*sin(t*.17),offset),159+5*cos(t*.53),.62);
    }
    if(world==='beach'){
      group(anchor(499+t*7,offset),246+sin(t*1.6)*2,.8,()=>{
        poly([-38,0,37,0,26,10,-21,10],'#a15e58');rect(-3,-58,3,57,'#886167');
        poly([-6,-53,-6,-5,-34,-5],'#fffce5');poly([2,-62,3,-5,38,-5],'#ff8658');
        poly([6,-48,18,-30,6,-30],'#ffeb93');
      },sin(t*1.3)*.035);
    }
    if(low)return;
    if(world==='forest'||world==='snow'||world==='factory'){
      const chimneysHere=world==='factory'?chimneys:[[265,199],[840,175],[1232,181]];
      for(const [x,y] of chimneysHere){
        const a=anchor(x,offset);
        if(a<-90||a>W+35)continue;
        for(let j=0;j<5;j++){
          const f=(t*.23+j*.2)%1;
          c.globalAlpha=.32*(1-f);
          dot(a+f*42+4*sin(f*7),y-f*59,3+f*15,'#fff8de');
        }
      }
      c.globalAlpha=1;
    }
    if(['forest','beach','lava','snow','candy','stars'].includes(world)){
      const y=world==='beach'?235:281;
      const hot=world==='lava';
      for(let i=0;i<39;i++){
        const x=(i*173+12*sin(t+i))%W;
        const v=.5+.5*cos(t*2+i*1.7);
        oval(x,y+(i*53)%100,2+v*12,.4+v,hot?'#ffea71ac':'#fffde6ac');
      }
      for(let i=0;i<14;i++){
        const v=sin(i*13+t*1.68);
        if(v>0)star((39+i*113)%W,y+(i*89)%59,5*v,hot?'#fff694':'#ffffff');
      }
    }
    if(world==='forest'||world==='beach'||world==='sky'){
      const x=wrap(520+t*19+160-offset*.33)-160;
      for(let i=0;i<5;i++){
        const y=78+sin(t*.52+i)*6+i*5,w=4+2*(i%3),a=x-20*i;
        const h=sin(t*4.5+i)*4-3;
        path('M'+(a-w)+' '+(y+h)+'Q'+(a-2)+' '+(y-2)+' '+a+' '+y+'Q'+(a+2)+' '+(y-2)+' '+(a+w)+' '+(y+h),null,'#46667a9a',1.75);
      }
    }
  }
  function weather(world,t,offset,pixel) {
    if(world==='sky'||world==='beach')return;
    const snow=world==='snow', hot=world==='lava'||world==='factory';
    const n=snow?77:hot?41:27;
    for(let i=0;i<n;i++){
      const x=wrap(147*i+sin(i+t*.71)*16+t*(4+i%7)-offset*(1+i%3*.08)+8)-8;
      if(x>W+7)continue;
      const a=.5+.5*sin(i*39+t*1.64);
      const spark=world==='stars'||world==='candy';
      const y=spark?41+i*73%272:(i*73+t*(snow?21+i%21:hot?32+i%28:7+i%11))%(H+18)-9;
      if(pixel){
        const px=floor(x/pixels),py=floor((hot?H-y:y)/pixels);
        if(spark){
          if(a>.24)plus(px,py,a>.9?1:0,'#fffacd');
        }else if(snow){
          plus(px,py,i%9?0:1,'#ffffff');
        }else if(hot){
          rect(px,py,1,a>.67?2:1,i%2?'#ffd658':'#ff8847');
        }else if(i%5===0){
          rect(px,py,2,1,'#bfde44');rect(px+(a>.5?1:0),py+1,1,1,'#8bbf35');
        }else if(a>.54)rect(px,py,1,1,'#ffffae');
        continue;
      }
      if(spark){star(x,y,4.7*a,'#fffcd7cd');continue;}
      if(snow)dot(x,y,1+i%4*.59,'#fffdf1ce');
      else if(hot)oval(x,H-y,1+a,1.2+3*a,i%2?'#ffd87bc0':'#ff813cbc',sin(i+t)*.41);
      else if(i%5===0)oval(x,y,4.3,1+sin(i+t)*.8,'#d9df59c9',t+i);
      else dot(x,y,2.25*a,'#fffcabc9');
    }
  }
  // The near terrain follows the physics surface exactly. Irregular seams
  // are baked into individual slabs and never perturb the course RNG.
  const terrainTiles=new Map();
  function slab(b,h,world,colors,theme){
    const w=Math.ceil(b.w),height=Math.ceil(h),key=[w,height,b.x%7,theme,world].join('/');
    if(terrainTiles.has(key))return terrainTiles.get(key);
    if(terrainTiles.size>=36)terrainTiles.delete(terrainTiles.keys().next().value);
    const canvas=document.createElement('canvas');
    canvas.width=w+8;canvas.height=height+8;
    const saved=c,held=seed;
    c=canvas.getContext('2d');c.translate(4,4);c.lineJoin=c.lineCap='round';
    seed=(w*5987+(b.x%7)*673)|0;
    const [rim,grass,edge,top,bottom,line]=colors,pix=theme==='pixel',sea=theme==='seaside';
    const fill=gradient(0,h,top,bottom);
    c.beginPath();c.roundRect(1,4,w-2,h,pix?1:10);
    c.fillStyle=fill;c.fill();c.strokeStyle=line;c.lineWidth=3;c.stroke();c.clip();
    if(world==='factory'){
      for(let x=-12;x<w;x+=101){
        rect(x,12,97,h,'#fcf3cb18');rect(x+1,21,3,h,'#24304c48');
        for(let j=0;j<3;j++)rect(x+30+j*14,32,8,24,'#24304c8b');
        for(const a of [x+10,x+86]){dot(a,27,4,line);dot(a-1,26,2,creamTone);}
      }
      for(const y of [64,94]){
        rect(0,y,w,16,line);rect(0,y+2,w,10,'#c97242');rect(0,y+2,w,3,'#fcb269');
      }
    }else if(world==='lava'||world==='stars'||world==='snow'){
      // Tilted crystalline facets, then hairline cracks between layers.
      for(let x=-40;x<w;x+=43){
        const a=x+rand()*28,y=32+rand()*42;
        poly([x-21,0,x+29,0,a+17,y,a+5,y+30],world==='lava'?'#281e4288':'#f1fbff38');
        poly([a+5,y+30,a+17,y,x+29,0,x+52,0],'#29174334');
        if(rand()<.6)path('M'+(x+16)+' 10l8 21l-9 13l7 19',null,
          world==='lava'?'#ff94578c':'#e0faff87',pix?3:1.5);
      }
      if(world==='stars')for(let i=6;i<w;i+=16)dot(i,20+rand()*57,1+rand()*1.6,'#bde7ff');
    }else if(world==='sky'){
      for(let j=0;j<3;j++)for(let x=-15;x<w+50;x+=54){
        dot(x-(j%2)*30,18+j*42,31+rand()*10,j%2?'#64279926':'#fcf2fb3c');
      }
    }else if(world==='candy'){
      for(let x=-h;x<w;x+=26)poly([x,0,x+13,0,x+h+13,h,x+h,h],'#fff4c949');
      for(let y=42;y<h;y+=46){
        rect(0,y,w,6,'#824259');rect(0,y+6,w,8,'#ffe5d3');
      }
    }else{
      const sand=world==='beach';
      for(let j=0;j<4;j++){
        let d='M-12 '+(19+j*25);
        for(let x=0;x<w+20;x+=92)d+='q35 '+(rand()*40-14)+' 92 '+(rand()*12-5);
        d+='V'+(h+5)+'H-12Z';
        path(d,j%2?'#fff2af1c':'#6a31332e');
      }
      if(!sand)for(let x=10;x<w-20;x+=70+rand()*66){
        const a=x+rand()*32,y=22+rand()*22;
        path('M'+a+' 9q11 12 3 '+y+'l17 20m-17 -20l-15 1l-5 9',null,'#682c3255',4);
        path('M'+a+' 9q11 12 3 '+y+'l17 20',null,'#ffd89952',1.5);
      }
      for(let x=7;x<w-5;x+=11+rand()*13){
        const y=23+rand()*(h-23),r=sand?1+rand()*4:3+rand()*7;
        oval(x,y,r,r*.58,'#65293d52',rand()-.5);
        oval(x,y-2,r*.83,r*.44,'#ffcd8c8c',.1);
      }
    }
    // A watercolour rendition uses the same layers with a light mineral wash.
    if(sea){
      rect(0,0,w,h,'#ffeed035');
      for(let x=8;x<w;x+=34)path('M'+x+' 36q11 8 18 0',null,'#fff0c86e',2);
    }
    if(!pix){
      const drip=world==='forest'||world==='candy'||world==='snow';
      const d=drip?12:22;
      for(let x=5;x<w-4;x+=d){
        const length=drip?11+rand()*14:11+rand()*4;
        oval(x,length,d*.9,drip?9:7,line);oval(x,length-2,d*.9,drip?9:7,edge);
        oval(x,length-5,d*.9,drip?10:6,grass);
        if(world==='candy')oval(x,length-5,4,1.5,pick(['#7954b5','#fff69c','#4ac8be']),rand()*3);
      }
    }
    c=saved;seed=held;
    terrainTiles.set(key,canvas);return canvas;
  }
  // Tufts lean away from passing paws. A tiny local creature lifts off
  // toward the safest side when a runner gets close to the edge.
  const creamTone='#ffefca';
  function inhabitant(world,x,h,t,nearby,pix,sea){
    const flight=nearby*nearby,flap=Math.sin(11*t+x);
    group(x,h,1,()=>{
      if(world==='forest'||world==='beach'){
        c.rotate(-.42*nearby+.08*Math.sin(t*4+x));
        if(pix){
          rect(-2,-14,4,15,'#26564f');rect(-7,-9,14,4,'#56ad50');
          rect(-5,-17,10,7,sea?'#ffbe73':'#fe7694');rect(-2,-18,4,5,creamTone);
        }else{
          path('M0 3Q-17 -2 -17 -13Q-5 -12 1 0Q5 -21 16 -15Q15 -3 0 3Z','#69b648','#2d6344',1.6);
          path('M0 0Q7 -9 3 -18',null,'#2a6745',2.3);
          for(let j=0;j<5;j++)dot(3+5*cos(j*TAU/5),-18+5*sin(j*TAU/5),3.7,j%2?'#fff8db':'#ffd1ad');
          dot(3,-18,3.6,'#ec8040');
        }
        if(t!==0){
          c.translate(-17-20*flight,-20-46*flight+3*Math.sin(t*3));
          const tint=sea?'#198c9a':'#bc543f';
          for(const d of [-1,1]){
            oval(d*(3+2*flap),-4,3.8,5,tint,d*.5);
            dot(d*(3+2*flap),-5,2,'#ffd76d');
          }
          oval(0,0,1,4,'#43304a');
        }
      }else if(world==='snow'||world==='stars'||world==='lava'){
        for(let j=0;j<3;j++){
          const tint=world==='lava'?'#ff7c4f':world==='snow'?'#fff9fa':'#87e9fa';
          const x=11*j-10,y=j===1?-21:-11;
          poly([x-6,0,x-4,y+6,x,y,x+5,y+5,x+6,0],tint);
          poly([x-6,0,x-4,y+6,x,y,x+2,0],'#49266861');
        }
      }else if(world==='factory'){
        rect(-4,-14,8,15,'#33374c');rect(-7,-22,14,12,'#473e4e');
        dot(0,-16,5,nearby>.2?'#79ffd4':'#ffb14e');
      }else if(world==='candy'){
        rect(-2,-24,4,24,'#9b5572');dot(0,-22,12,'#a64d71');dot(0,-22,10,'#fdeaca');
        path('M1 -22q-3 -4 -5 0q0 7 8 4q7 -10 -6 -11',null,'#e56a94',2.8);
      }
    });
  }
  window.GNAdventureTerrain=function(ctx,b,h,world,colors,theme,clock,players){
    const pix=theme==='pixel';
    if(!pix)ctx.drawImage(slab(b,h,world,colors,theme),-4,-4);
    if(b.w<104||!['land','slope'].includes(b.type))return;
    const saved=c;c=ctx;
    for(let x=b.w-34;x>16;x-=117+(Math.round(x)+b.x)%107){
      let near=0;
      if(clock)for(const p of players||[]){
        if(p.flags&9)continue;
        const dx=p.x-b.x-x,dy=p.y-b.y;
        near=Math.max(near,1-(dx*dx+dy*dy)/6600);
      }
      const species=Math.abs(Math.floor(x*1.7+b.x))%5;
      if(species>=3&&world==='forest'){
        c.save();c.translate(x,0);c.rotate(-.16*near);
        if(species===3){
          path('M-15 0Q-15 -6 -12 -8L-3 -3L2 -15L6 -11L6 -4L16 -10L13 0Z','#88cf52','#346435',1.5);
        }else{
          rect(-4,-12,8,13,'#8d534c');rect(-2,-12,4,13,'#ffedb8');
          oval(0,-12,11,6,'#9e4239');oval(0,-14,10,5,'#fd6340');
          dot(-4,-14,2.3,creamTone);dot(3,-16,1.7,creamTone);
        }
        c.restore();
      }else inhabitant(world,x,-1,clock+species*.83*(clock?1:0),near,pix,theme==='seaside');
    }
    c=saved;
  };
  // A transparent wake links the approaching event to the rest of the
  // landscape. It always trails the hit zone and never hides collectibles.
  function wake(world,z,t,low,pix,view,offset){
    const x=(z.x-offset)*W/view;
    if(z.phase==='end'||x< -530||x>W+140)return;
    const [hue,spark]={
      forest:['#235c42','#ebec6e'],beach:['#2f74aa','#c2fff8'],snow:['#638abf','#fdfdff'],
      lava:['#c5252e','#fff08e'],sky:['#595992','#c8eaff'],candy:['#c85e94','#fff4da'],
      stars:['#201149','#f9b5fa'],factory:['#8e423c','#ffce6a']
    }[world];
    const pos=Math.max(x,0);
    c.save();
    const fog=c.createLinearGradient(pos-225,0,pos+270,0);
    fog.addColorStop(0,hue+'00');fog.addColorStop(.46,hue+'63');fog.addColorStop(1,hue+'00');
    rect(0,0,W,H,fog);
    if(low){c.restore();return;}
    const slope=world==='stars'?1:world==='snow'?-.6:-1;
    for(let i=0;i<32;i++){
      const f=(i*.287+t*.88)%1;
      const px=x-32-f*(185+i%6*21),py=327+slope*f*(40+i%9*24)+sin(f*7+i)*20;
      c.globalAlpha=1-f;
      if(pix)rect(px,py,4+i%4*3,4,spark);
      else if(world==='forest')oval(px,py,8,3,i%2?spark:'#649733',i+t*5);
      else if(world==='beach'||world==='snow')dot(px,py,2+6*f,spark);
      else if(world==='stars'||world==='sky')star(px,py,3+4*f,spark);
      else oval(px,py,2+i%3*4,2,spark,f*5);
    }
    for(let j=0;j<7;j++){
      const p=(t*.25+j*.383)%1,py=43+j*37;
      c.globalAlpha=.06+.23*sin(p*PI);
      rect((x+1550-j*29-p*W)%W,py,60+18*j,pix?4:2,spark);
    }
    c.restore();
  }
  // Tiny wildlife in selected gaps between trees or structures. A runner
  // passing beneath scatters the group, which settles again behind them.
  function wildlife(world,theme,front,t,actors,offset,span){
    if(!actors||!actors.length)return;
    const pair=world==='forest'||world==='beach'||world==='snow';
    if(!pair&&world!=='factory'&&world!=='sky')return;
    for(const spot of [311,1090]){
      const x=anchor(spot,front);
      if(x< -70||x>W+70)continue;
      let startled=0;
      for(const p of actors){
        if(p.flags&9||p.y>405)continue;
        const gap=Math.abs((p.x-offset)*W/span-x);
        if(gap<150)startled=Math.max(startled,1-gap/150);
      }
      const run=startled*startled;
      for(let i=0;i<3;i++){
        const px=x+24*i+Math.sin(t*1.7+i)*8+run*(i-1)*68;
        const py=154+Math.sin(i*7+t*2)*8+20*i-run*(76-i*8);
        const wing=Math.sin(t*11+i*2);
        if(theme==='pixel'){
          const line=world==='factory'?'#4c385e':'#2f6968';
          rect(px,py,8,4,line);rect(px-4,py+(wing>0?4:-4),4,4,line);
          rect(px+8,py+(wing>0?4:-4),4,4,line);
        }else if(world==='factory'){
          dot(px,py,4,'#4c385e');dot(px+1,py-1,2,'#ffde83');
          rect(px-7,py-6,10+4*wing,2,'#56374f');rect(px+4,py,3,2,'#ffcf75');
        }else{
          const line=world==='snow'?'#6a6080':'#37706b';
          group(px,py,.9,()=>{
            path('M-10 '+(wing*5)+'Q-3 -4 0 2Q4 -3 10 '+(wing*5),null,line,2);
            oval(0,1,3,1.6,line);
          });
        }
      }
    }
  }
  window.GNAdventureBackdrop=function(ctx,world,cameraLeft,time,lowFx,theme,special,players,span=W) {
    if(!Object.prototype.hasOwnProperty.call(layers,world))world='forest';
    if(theme!=='seaside'&&theme!=='pixel')theme='meadow';
    // Keep just the current biome. Repeated style previews can then switch
    // instantly without retaining the other seven panoramas.
    if(!cache||cache.world!==world)cache={world};
    const scene=cache[theme]||(cache[theme]=build(world,theme));
    const pixel=theme==='pixel', grid=pixel?pixels:1;
    const t=lowFx?0:time||0,offset=(cameraLeft||0)*far,front=(cameraLeft||0)*near;
    c=scene.stage||ctx;c.save();
    c.lineJoin='round';c.lineCap='round';
    c.drawImage(scene.sky,0,0);
    const place=x=>pixel?Math.round(wrap(x)/grid):wrap(x);
    const w=W/grid,h=H/grid;
    c.drawImage(scene.distance,place(offset),0,w,h,0,0,w,h);
    c.save();if(pixel)c.scale(1/grid,1/grid);
    between(world,offset,t,lowFx);
    if(theme==='seaside')voyage(world,offset,t,scene.ship);
    c.restore();
    c.drawImage(scene.foreground,place(front),0,w,h,0,0,w,h);
    if(pixel)c.scale(1/grid,1/grid);
    if(world==='factory'){
      if(theme==='seaside')c.globalAlpha=.69;
      for(const x of [74,951,1231]){
        const a=anchor(x,front);
        gear(a,147,1,t*.49);gear(a+46,208,.6,-t*.8167+.4);
      }
      if(theme==='seaside')c.globalAlpha=1;
    }
    if(!lowFx)wildlife(world,theme,front,t,players,cameraLeft,span);
    if(special)wake(world,special,t,lowFx,pixel,span,cameraLeft);
    if(pixel)c.setTransform(1,0,0,1,0,0);
    c.drawImage(scene.strip,place((cameraLeft||0)*.7),0,w,48/grid,0,h-48/grid,w,48/grid);
    if(!lowFx)weather(world,t,front,pixel);
    c.restore();
    if(pixel){
      ctx.save();ctx.imageSmoothingEnabled=false;
      ctx.drawImage(c.canvas,0,0,W,H);
      ctx.restore();
    }
    c=null;
  };
})();
