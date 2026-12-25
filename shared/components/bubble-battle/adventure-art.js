/* Adventure scene renderer. World units and camera projection are shared
   between the TV and phone. Terrain, animals and labels are separate passes. */
(function(){
  'use strict';
  const A=window.GNAdventure, clamp=A.clamp, tau=2*Math.PI;
  const font=' "Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif';
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const land={
    forest:['#bcf06a','#69b43c','#436c39','#cb8554','#9b5643','#673b32'],
    beach:['#fff2a5','#f9bb57','#ce8442','#f3b073','#d88b63','#9b5634'],
    snow:['#fff','#a5edff','#6089bc','#86b8e5','#537fb8','#345687'],
    lava:['#ffbf52','#f56631','#90343d','#735066','#472f4c','#392143'],
    sky:['#fffafd','#caeefc','#92b1dd','#b399d9','#866cb7','#614b95'],
    candy:['#fff4d3','#fe98b0','#d35590','#ffbf7b','#d77765','#8a4857'],
    stars:['#bdfbff','#62d2ee','#5567bc','#8775d1','#5447a4','#342479'],
    factory:['#fce674','#ed9b3a','#aa512d','#8097ad','#4f6084','#33445e']
  };
  const dark='#192943', cream='#fff7dd';
  function path(c,fill,stroke,w=2){
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke();}
  }
  function box(c,x,y,w,h,r,fill,line,width=2) {
    c.beginPath();c.roundRect(x,y,w,h,r);path(c,fill,line,width);
  }
  function ball(c,x,y,r,fill,line,width=2,ry=r) {
    c.beginPath();c.ellipse(x,y,r,ry,0,0,tau);path(c,fill,line,width);
  }
  function draw(c,d,fill,line,width=2){
    const p=new Path2D(d);
    if(fill){c.fillStyle=fill;c.fill(p);}
    if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke(p);}
  }
  function label(c,text,x,y,size=14,tint='white',width=250) {
    c.font='900 '+size+'px'+font;c.fillStyle=tint;
    c.fillText(text,x,y,width);
  }
  function star(c,x,y,r,fill='#fff7a3',outline='#ae6321'){
    c.beginPath();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,d=i%2?r*.53:r;
      c.lineTo(x+Math.sin(a)*d,y-Math.cos(a)*d);
    }
    c.closePath();path(c,fill,outline,1.3);
  }
  // The same paws, sparks and switches appear on a course and on its HUD.
  // All geometry is local. These marks never depend on a device font.
  function paw(c,x,y,tint,size=1){
    c.save();c.translate(x,y);c.scale(size,size);
    draw(c,'M-7 4Q0 -8 7 4C11 12 3 9 0 9S-11 12 -7 4Z',tint);
    for(const d of [-1,1]){
      ball(c,3.5*d,-6,2.7,tint,null,0,3.7);
      ball(c,9*d,-1.5,2.2,tint,null,0,3);
    }
    c.restore();
  }
  function spark(c,x,y,r,fill,outline){
    c.save();c.translate(x,y);c.scale(r/10,r/10);
    draw(c,'M0 -11Q1 -2 9 0Q1 2 0 11Q-1 2 -9 0Q-1 -2 0 -11Z',fill,outline,1.6);
    c.restore();
  }
  function padLight(c,x,y,on){
    if(on)star(c,x,y,6.7,cream,'#295348');
    else{
      ball(c,x,y,6,dark,cream,1.4);
      ball(c,x,y,3.5,'#ffae42');
    }
  }
  function danger(c,x,y,size=1){
    c.save();c.translate(x,y);c.scale(size,size);
    draw(c,'M-11 8L-9 -6L-4 0L0 -11L5 0L10 -5L11 8Z',warning,alarm,2.4);
    draw(c,'M-6 5L-4 2L-2 3L0 -3L3 3L5 2L7 5Z',cream);
    c.restore();
  }
  // Theme is purely visual. Never feed it into the course RNG or collision
  // tests, even if a phone finishes downloading a new pack after the TV.
  function themeName() {
    const key=typeof document!=='undefined'&&document.documentElement.dataset.theme;
    return key==='pixel'||key==='seaside'?key:'meadow';
  }
  const ink='#272049';
  function tile(c,x,y,w,h,fill){
    c.fillStyle=fill;c.fillRect(Math.round(x),Math.round(y),w,h);
  }
  function pixels(c,x,y,rows,paints,size=3){
    for(let i=0;i<rows.length;i++){
      const row=rows[i];
      for(let start=0;start<row.length;){
        const sym=row[start];let end=start+1;
        while(end<row.length&&row[end]===sym)end++;
        if(sym!=='.')tile(c,x+start*size,y+i*size,(end-start)*size,size,paints[sym]);
        start=end;
      }
    }
  }
  const gem=['..000..','.01230.','0122230','0122230','0122230','.02330.','..030..','...0...'];
  const gemInk=[ink,'#fffece','#ffdc4b','#ff861e'];
  const critter=['...00...00...','..011000110..','.01221112210.','0111311131110',
    '0111301031110','0111033301110','0441133311440','.04411111440.','..000000000..'];
  const enemyInk=[ink,'#df6094','#ff9ca1','#fff8c9','#8e4397'];
  function retroGround(c,b,h,colors,world){
    const [rim,grass,edge,top,bottom]=colors,w=b.w;
    tile(c,-2,0,w+4,h,ink);
    tile(c,1,2,w-2,h-6,bottom);
    for(let y=21;y<h-6;y+=24){
      for(let i=0;i<w-6;i+=32){
        const sw=Math.min(31,w-i-4),sh=Math.min(23,h-y-4);
        if(sw<6||sh<5)continue;
        tile(c,i+2,y,sw,sh,top);
        tile(c,i+2,y+sh-4,sw-3,4,'#36164532');
        tile(c,i+5,y+3,Math.min(sw-4,10),3,'#ffedbd55');
        if((y+i)%7<4&&sw>=26&&sh>=18)tile(c,i+19,y+10,5,5,bottom);
      }
    }
    tile(c,-2,0,w+4,17,ink);tile(c,0,1,w,13,grass);tile(c,0,1,w,4,rim);
    for(let i=0;i<w-16;i+=24){
      tile(c,i+3,8,9,4,edge);tile(c,i+6,8,3,9,edge);
      tile(c,i+14,3,4,5,rim);
    }
    if(h>49&&world!=='factory'){
      for(let i=6;i<w-24;i+=21){
        const dep=(Math.abs(Math.round(i+b.x))%7)*3;
        if(world==='forest'||world==='beach'){
          tile(c,i,16,18,6+dep,edge);tile(c,i,12,15,6+dep,grass);
          tile(c,i+3,10,6,4+dep,grass);tile(c,i+9,18,3,6,rim);
        }else if(world==='candy'||world==='sky'){
          tile(c,i,14,21,9+dep,edge);tile(c,i+3,12,15,8+dep,grass);
          tile(c,i+5,16,6,dep*.5,rim);
        }else{
          for(let j=0;j<4;j++)tile(c,i+3*j,15+4*j,18-j*4,5,grass);
          tile(c,i+6,16,4,11,rim);
        }
      }
    }
    if(b.type==='lift'||b.type==='belt'){
      tile(c,2,3,w-4,11,b.type==='lift'?'#9664d7':'#ef9644');
    }
  }
  function seasideGround(c,b,h,colors){
    const [rim,grass,edge,,bottom]=colors,w=b.w;
    const floating=b.type==='ledge'||b.type==='lift';
    // Lightly wash the sand with the local world's tint.
    box(c,0,3,w,h,10,floating?'#be7650':'#d99762','#834e43',2.3);
    c.save();c.clip();
    if(floating){
      for(let k=3;k<w;k+=32){
        box(c,k,6,29,h-7,3,'#f5ba73','#965339',1.4);
        ball(c,k+15,h-3,2,'#884f44');
      }
    }else{
      const wash=c.createLinearGradient(0,15,0,h);
      wash.addColorStop(0,'#ffe7a4');wash.addColorStop(1,'#eead6d');
      c.fillStyle=wash;c.fillRect(0,6,w,h);
      c.globalAlpha=.44;c.fillStyle=bottom;c.fillRect(0,22,w,h);
      c.globalAlpha=1;
      for(let j=22;j<h;j+=26){
        c.beginPath();c.moveTo(-2,j);
        for(let k=-2;k<w;k+=88)c.bezierCurveTo(k+28,j+13,k+58,j-10,k+88,j);
        path(c,null,'#fff1c059',3);
        for(let k=(j*7)%35;k<w;k+=54){
          ball(c,k,j+10,3,'#a1594444',null,0,2);ball(c,k+8,j+7,2,'#fff8ddad');
        }
      }
    }
    c.restore();
    // Braided trim and a line of sea foam mark the true landing surface.
    box(c,-1,0,w+2,15,6,grass,edge,2.3);
    box(c,1,1,w-2,6,4,rim);
    for(let k=9;k<w-5;k+=22){
      ball(c,k,7,5,'#fffff173',null,0,2);
      if(!floating&&b.type!=='belt')ball(c,k,14,8,edge,null,0,4);
    }
    if(floating&&b.type!=='lift'){
      for(const x of [10,w-17]){
        box(c,x,-2,7,29,3,'#fff1cd','#875441',1.4);
        for(let j=3;j<24;j+=7){c.beginPath();c.moveTo(x,j);c.lineTo(x+7,j+4);path(c,null,'#c0834a',1.4);}
      }
    }
  }
  function seastar(c,x,y){
    c.save();c.translate(x,y);c.rotate(.34);
    star(c,0,0,12,'#ff765b','#9e5145');
    for(let i=0;i<5;i++){c.rotate(tau/5);ball(c,0,-5,1.35,'#ffebbf');}
    c.restore();
  }
  function themedEnemy(c,x,y,t,theme){
    const stride=Math.sin(t*8)>0?1:0;
    if(theme==='pixel'){
      for(const s of [-1,1])tile(c,x+s*11-5,y-6,10,stride===(s>0?1:0)?7:4,ink);
      pixels(c,x-19,y-31+stride*2,critter,enemyInk);
      return;
    }
    c.save();c.translate(x,y-11);
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      const f=Math.sin(t*7+side)*2;
      c.translate(0,f);
      draw(c,'M6 2Q18 -3 18 7M3 3Q13 6 10 10M6 -3L20 -9',null,'#983e43',3);
      draw(c,'M16 -7Q10 -15 17 -20L20 -14L25 -18Q29 -6 16 -7Z','#ff805d','#983e43',2);
      c.restore();
    }
    ball(c,0,0,15,'#ec664f','#88354a',2,10);
    for(const s of [-1,1]){ball(c,s*6,-7,5,cream,dark,1.6);ball(c,s*5,-7,2.6,dark);}
    draw(c,'M-4 4Q0 0 4 4 M-11 -14L-3 -11 M11 -14L3 -11',null,'#663645',2.5);
    c.restore();
  }
  function chime(c,x,y,spent,t,theme){
    c.save(); c.translate(x+23,y);
    const edge=spent?'#534969':'#97441b';
    if(theme==='pixel'){
      tile(c,-23,0,46,42,ink);
      tile(c,-20,3,40,36,spent?'#b0a2c0':'#ffb729');
      tile(c,-20,3,40,4,spent?'#d1c0d6':cream);
      if(spent)tile(c,-6,19,12,4,'#716181');
      else pixels(c,-14,8,['...0...','..010..','.01110.','.01110.','0111110','0000000','...0...'],['#733442',cream],4);
      c.restore();return;
    }
    if(theme==='seaside'){
      ball(c,0,21,21,spent?'#9fbaa9':'#ffb84d','#784633',2.5);
      ball(c,0,21,17,null,cream,2);
    }else{
      box(c,-23,2,46,41,9,spent?'#806883':'#e6802d',edge,2.8);
      box(c,-22,0,44,36,8,spent?'#bcabb1':'#ffcf49',edge,2.4);
      box(c,-18,3,36,5,3,spent?'#dbd0cc':'#fff6a4');
    }
    if(spent){
      ball(c,0,19,9,'#8e7b88');star(c,0,19,6,'#ddccd2','#736079');
    }else{
      c.translate(0,19); c.rotate(Math.sin(t*3.8)*.11);
      ball(c,0,8,4,'#ffe486',edge);
      ball(c,0,-10,2.7,'#fff4b4',edge);
      draw(c,'M-11 6Q-8 4 -8 -1C-8 -12 8 -12 8 -1Q8 4 11 6Q0 10 -11 6Z','#fffbdb',edge,2.2);
    }
    c.restore();
  }
  function bridge(c,b,y,colors){
    c.save();c.translate(b.x,y);
    const n=Math.ceil(b.w/27),step=b.w/n;
    for(let i=0;i<=n;i++){
      const x=i*step, sag=15*Math.sin(i/n*Math.PI);
      if(i===0||i===n||i%4===0)
        box(c,x-5,sag-47,10,80-sag,5,'#99583b','#563549',2);
      if(i>0){
        c.beginPath(); c.moveTo(x-step,15*Math.sin((i-1)/n*Math.PI)-39);
        c.lineTo(x,sag-39);path(c,null,'#67412f',4);
        path(c,null,'#f0bb77',2);
      }
      if(i<n){
        box(c,x,0,step,18,4,'#c57d42','#583845',2);
        box(c,x+2,1,step-4,6,2,'#ffda89');
        ball(c,x+step/2,12,2,'#8a4928');
      }
    }
    c.beginPath(); c.moveTo(1,17);c.quadraticCurveTo(b.w/2,72,b.w-1,17);
    path(c,null,'#704935',5);path(c,null,'#f2bd7e',2);
    for(let j=0;j<n;j+=3){
      const x=(j+.5)*step, y=18+108*(x/b.w)*(1-x/b.w);
      c.beginPath();c.moveTo(x-9,y);c.lineTo(x+9,y);c.lineTo(x,y+18);c.closePath();
      path(c,j%2?'#ff8062':colors[0],'#76453d',1.4);
    }
    c.restore();
  }
  // A distinct silhouette for each world's gate, repeated on the finish arch.
  function crest(c,world,x,y,r){
    c.save();c.translate(x,y);c.scale(r/20,r/20);
    const color=land[world][0];
    ball(c,0,0,20,'#25455d','#ffcd61',3);
    if(world==='forest'){
      draw(c,'M-8 9Q-18 -7 12 -13Q15 13 -8 9','#bcec61','#739031');
      draw(c,'M-12 13L6 -6',null,cream,2.5);
    }else if(world==='beach'){
      draw(c,'M-14 -3Q-4 -18 9 -5Q-1 -6 -1 0Q1 7 14 2Q10 13 -11 8Z','#83edfe',cream);
    }else if(world==='candy'){
      ball(c,0,0,12,'#ff819c',cream);
      draw(c,'M0 0C5 -5 10 5 2 7C-12 10 -12 -10 0 -11',null,cream,3);
    }else if(world==='lava'){
      draw(c,'M0 12Q-18 7 -8 -5L-5 0Q3 -6 -1 -15Q19 1 7 10Z','#ff784f','#ffb03e');
      draw(c,'M0 11Q-5 10 1 0Q9 8 0 11','#fff283');
    }else if(world==='sky'){
      ball(c,0,0,10,cream);ball(c,-8,4,6,cream);ball(c,8,4,6,cream);
    }else if(world==='stars')star(c,0,0,14,'#fff591','#fed864');
    else{
      for(let i=0;i<6;i++){
        c.rotate(Math.PI/3);
        if(world==='snow')draw(c,'M0 0V-13M-4 -9L0 -5L4 -9',null,color,2.5);
        else box(c,-4,-14,8,10,1,color);
      }
      if(world==='factory'){ball(c,0,0,10,color);ball(c,0,0,5,'#25455d');}
    }
    c.restore();
  }
  function gateway(c,m,x,y,clock,theme){
    const colors=land[m.world];
    c.save();c.translate(x,y);
    // Checkered streamers and a wash of light distinguish the goal from flags.
    const gleam=c.createLinearGradient(0,-125,0,0);
    gleam.addColorStop(0,'#fff5bbac');gleam.addColorStop(.82,'#fffbd24c');gleam.addColorStop(1,'#fff8ba98');
    tile(c,-72,-115,144,115,gleam);
    if(theme==='pixel'){
      for(const d of [-1,1]){
        c.save();c.scale(d,1);
        tile(c,62,-139,32,140,ink);
        tile(c,66,-130,24,128,colors[4]);
        tile(c,66,-131,8,128,colors[3]);
        for(let i=0;i<5;i++){
          tile(c,66,-119+i*24,24,8,colors[1]);
          tile(c,66,-119+i*24,8,4,colors[0]);
        }
        tile(c,58,-148,40,28,ink);tile(c,62,-144,32,20,colors[2]);
        pixels(c,64,-179,['...0...','0.010.0','1012101','1222221','1222221','0333330'],gemInk,4);
        c.restore();
      }
      tile(c,-80,-146,160,36,ink);
      tile(c,-76,-142,152,6,colors[0]);
      for(let i=0;i<18;i++)for(let j=0;j<2;j++)tile(c,-72+i*8,-132+j*8,8,8,(i+j)%2?'#fc7763':cream);
      pixels(c,-18,-171,gem,gemInk,5);
      c.restore();return;
    }
    if(theme==='seaside'){
      for(const d of [-1,1]){
        c.save();c.scale(d,1);
        box(c,68,-153,21,155,9,cream,'#67445a',3);
        for(let i=0;i<4;i++)draw(c,'M69 '+(-120+i*32)+'l19 -8v15l-19 8Z','#fa7154','#9d4650',1.5);
        box(c,62,-17,33,18,5,'#54769a','#294766');
        ball(c,78,-152,9,'#ffe08e','#7d5544');
        draw(c,'M77 -150Q105 -151 103 -137Q92 -141 79 -136Z','#4288b7','#3a4661');
        c.restore();
      }
      draw(c,'M-77 -146Q0 -97 77 -146L77 -119Q0 -70 -77 -119Z','#ffebcc','#664861',3);
      for(let i=-3;i<=3;i++){
        const x=20*i,h=-96-x*x/250;
        draw(c,'M'+(x-9)+' '+h+'l18 0l-9 13Z',i%2?'#e95b69':'#1199b4','#593b58',1.4);
      }
      ball(c,0,-124,23,'#295988','#fbe7cb',3);
      ball(c,0,-124,17,null,cream,7);
      for(let i=0;i<4;i++){c.save();c.translate(0,-124);c.rotate(i*Math.PI/2);tile(c,-4,-21,8,8,'#fb6a45');c.restore();}
      star(c,0,-125,9);c.restore();return;
    }
    for(const k of [-1,1]){
      box(c,k*78-9,-133,18,136,6,colors[3],colors[5],3);
      box(c,k*78-14,-29,28,32,4,colors[4],colors[5]);
      for(let n=0;n<5;n++)box(c,k*78-9,-126+n*21,18,7,2,colors[0],colors[2]);
      ball(c,k*78,-154,9,'#ffcc4c','#8b5421');
    }
    box(c,-95,-148,190,36,11,colors[5],colors[2],3);
    box(c,-89,-144,178,7,4,colors[0]);
    crest(c,m.world,0,-138,30);
    for(const k of [-1,1])for(let i=0;i<3;i++){
      const x=k*(39+i*16);
      c.beginPath();c.moveTo(x-8,-112);c.lineTo(x+8,-112);
      c.lineTo(x+Math.sin(clock*3+i)*3,-92+i*2);c.closePath();
      path(c,i%2?colors[0]:'#ff8764','#683929',1);
    }
    c.restore();
  }
  function forestSpring(c,m,b,age,i,theme,clock){
    const w=b.w,pixel=theme==='pixel',sea=theme==='seaside',top=b.type==='canopy';
    const start=m.branches&&m.branches.get(i);
    const force=start==null?0:clamp((age-start)/.34,0,1);
    const rim=sea?'#4a637b':'#254c48',fill=top?'#ffb733':sea?'#64e5c6':'#9fdd44';
    for(let x=8;x<w-6;x+=17){
      const h=19+Math.round(5*Math.sin(x))+Math.floor(7*force);
      if(pixel){
        tile(c,x-8,4,14,h,rim);tile(c,x-5,9,8,h-8,fill);
      }else{
        ball(c,x,h,10,'#5ca647',rim,2,8);
        if(x%4===0)ball(c,x,h+5,4,'#ef7c53',rim,1);
      }
    }
    box(c,0,6,w,16+7*force,pixel?1:9,sea?'#ce8a57':'#a8603b','#563538',3);
    box(c,-2,0,w+4,13,pixel?1:7,fill,rim,2.5);
    box(c,1,1,w-2,5,pixel?1:3,cream);
    if(force)box(c,1,3,(w-2)*force,8,4,'#f36b37');
    for(const x of [10,w-11]){
      if(pixel)pixels(c,x-8,-12,['..00..','.0110.','011110','011110','00..00'],[rim,fill]);
      else{
        ball(c,x,6,8,'#ffc364','#70472b');
        ball(c,x,6,3,'#81522f');
      }
    }
    for(let j=0;j<(top?3:2);j++)arrow(c,w/2+21*(j-(top?1:.5)),12+2*Math.sin(clock*6),-Math.PI/2,mint,.72);
  }
  function tideStone(c,b,y,clock,theme){
    const w=b.w,lost=y>366,blocky=theme==='pixel';
    c.save();
    if(lost)c.globalAlpha=.37;
    box(c,0,0,w,24,blocky?1:11,'#499eae','#214c6a',3);
    box(c,0,0,w,11,blocky?1:7,lost?'#60bebe':'#fee491','#1a5474',2);
    for(let i=6;i<w-7;i+=20)ball(c,i,14,4,'#bceedd',null,0,2);
    if(!lost)arrow(c,w/2,12,Math.PI/2,'#8dfffa',.79);
    c.restore();
    const dy=366-y;
    for(let x=0;x<w;x+=18){
      const h=dy+Math.sin(clock*4+x*.1)*3;
      tile(c,x,h,18,63,'#128dcc84');
      if(blocky)tile(c,x,h,18,3,cream);
      else ball(c,x+9,h,10,'#99faffcf',cream,1,3);
    }
  }
  // Hazard and launch hints read the real simulation phase even under low FX.
  function mechanism(c,b,w,age,clock,theme){
    if(b.type==='wind'||b.type==='belt'){
      const air=b.type==='wind',dir=air?A.wind(b,age):b.dir;
      c.save();if(dir<0){c.translate(w,0);c.scale(-1,1);}
      box(c,1,3,w-2,14,5,air?'#6078c3':'#4f435e',dark);
      for(let x=10+(clock*74)%31;x<w-10;x+=31)arrow(c,x,10,0,air?'#89fff2':'#ffbe4c',.58);
      if(air)for(let i=0;i<5;i++){
        const x=34+(clock*70+63*i)%(w-80),y=-23-22*(i%3);
        c.globalAlpha=.45+.55*Math.abs(dir)/86;
        box(c,x-26,y-2,32,4,2,cream,'#4ea5ae',1);
        arrow(c,x+9,y,0,cream,.56);
      }
      c.restore();
    }
    if(b.type==='slope'){
      for(let x=15;x<w-16;x+=36)arrow(c,x,9,b.drop<0?Math.PI:0,'#edfefe',.57);
      for(let x=8;x<w-8;x+=23){
        draw(c,'M'+x+' 16l6 '+(10+(x%17))+'l5 -'+(10+(x%17))+'Z','#adefff','#518cb7',1.6);
      }
    }
    if(b.type==='vent'){
      const hot=A.hot(b,age),soon=A.hot(b,age+.55),pix=theme==='pixel';
      box(c,0,2,w,16,pix?0:5,'#612c4a',alarm);
      for(let x=15;x<w-9;x+=25){
        const h=hot?36+13*Math.sin(clock*15+x):soon?14:0;
        if(h>0){
          if(pix)tile(c,x-7,6-h,14,h,'#ffbc52');
          else draw(c,'M'+(x-10)+' 8q-2 -12 10 -'+h+'q11 '+(h-12)+' 10 '+h+'Z','#ff853eb0','#ffc852',2);
          tile(c,x-3,6-h*.65,6,h*.65,cream);
        }
        arrow(c,x,10,-Math.PI/2,hot||soon?cream:'#ffa94d',.7);
      }
    }
  }
  function exposed(b,i,off){
    if(b.type==='assist'||off.has('b'+i))return false;
    if(b.type==='secret')return off.has('h'+b.secret);
    if(b.type==='teamBridge')return off.has('bridge');
    return true;
  }
  const little=new Set(['ledge','lift','crumb','branch','canopy','tide','secret','rope','zip','raft','teamBridge']);
  const surfaceLeft=(b,t)=>window.GNAdventureWorld?.xAt?.(b,t)??b.x;
  function liftField(c,u,t,pix){
    const sky=u.kind==='stars', hue=sky?'#d9c4ff':'#8cf6ff';
    c.save();c.translate(u.x,0);
    const x=u.w*.5;
    const aura=c.createLinearGradient(0,109,0,349);
    aura.addColorStop(0,sky?'#bb99ff55':'#57deff44');aura.addColorStop(1,'#7cf8ff05');
    tile(c,-x,109,u.w,229,aura);
    for(const side of [-1,1]){
      for(let j=0;j<6;j++){
        const y=323-((t*49+34*j)%207);
        const dx=side*(x-8);
        c.globalAlpha=.74;arrow(c,dx,y,-Math.PI/2,hue,.53);
      }
    }
    c.globalAlpha=1;
    if(sky){
      ball(c,0,78,16,'#9666ee','#49377d',2);star(c,0,78,11,'#fffcc5','#604091');
    }else{
      box(c,-19,66,38,19,pix?0:5,'#4c6981',dark);
      box(c,-15,80,10,12,2,'#ff8666',dark);box(c,5,80,10,12,2,hue,dark);
    }
    c.restore();
  }
  function ride(c,b,y,theme,t){
    const w=b.w,pix=theme==='pixel',sea=theme==='seaside';
    const rope=b.type==='rope',skiff=b.type==='raft',zip=b.type==='zip';
    const xNow=surfaceLeft(b,t),anchor=b.x-xNow;
    c.save();c.translate(xNow,y);
    if(rope||zip){
      const height=clamp(y-86,58,152);
      for(const x of [9,w-9]){
        const sway=anchor*.36;
        c.beginPath();c.moveTo(x,3);c.quadraticCurveTo(x+sway,-52,x+anchor,-height);
        path(c,null,'#4a3848',4);path(c,null,zip?cream:'#dd9e4e',2);
        ball(c,x+anchor,-height,6,zip?'#9faeb6':'#ffce5c',dark,2);
      }
      box(c,anchor-4,-height-9,w+8,7,pix?0:3,zip?'#7c8296':'#985d37',dark);
      if(rope)for(let i=0;i<5;i++){
        ball(c,anchor+(i+.5)*w/5,-height-7,14,i%2?'#509d58':'#99c749','#39623c',1.5,8);
      }
    }
    if(skiff){
      for(let i=0;i<4;i++){
        const x=w*(i+.5)/4;
        ball(c,x,18,12,'#fee3ae','#824632',2,8);
        ball(c,x,18,6,null,'#db996b',1.5,4);
      }
      for(let i=0;i<w;i+=20)ball(c,i,26+Math.sin(t*4+i)*2,13,'#8be5fd',cream,1.5,3);
    }
    box(c,0,0,w,17,pix?1:6,zip?'#746cab':sea?'#cf6a47':'#a86935',dark,2.6);
    box(c,1,1,w-2,6,pix?0:3,zip?'#cbebff':'#ffe0a1');
    for(let i=12;i<w;i+=26)box(c,i,1,5,16,1,cream,dark,1);
    if(zip)for(let i=20;i<w-10;i+=40)arrow(c,i,9,-Math.PI/2,mint,.56);
    c.restore();
  }
  function magicPlatform(c,o,t,theme){
    const k=o.kind,w=o.w,pix=theme==='pixel';
    c.save();c.translate(o.x,o.y);
    if(o.life!=null&&o.life<1)c.globalAlpha=.65+.3*Math.cos(t*22);
    if(k==='vine'){
      for(let j=0;j<3;j++){
        const x=w*(.2+.3*j);
        draw(c,'M'+x+' 8q12 23 -1 36q-8 14 0 21',null,'#326050',4);
        ball(c,x+6,27,8,'#a9ec75','#27654b',1.6,5);
      }
    }
    if(k==='gust'){
      for(let j=0;j<3;j++){
        const y=20+14*j;
        const d='M'+(12+j*4)+' '+y+'h'+(w-36-j*5)+'q17 0 9 -10q-5 -5 -9 1';
        draw(c,d,null,'#426aa1',6);draw(c,d,null,'#e3fffc',3);
      }
    }
    const hue={vine:'#75ce60',ice:'#84d8fc',gust:'#a5e5ef',bubble:'#78d8f5',trail:'#ffd752',
      secret:'#d791fa',teamBridge:'#7febc5'}[k]||'#bde775';
    const count=Math.ceil(w/21),d=w/count;
    if(!pix)for(let j=0;j<count;j++){
      const x=(j+.5)*d;
      if(k==='ice')draw(c,'M'+(x-10)+' 8l12 '+(14+j%3*6)+'l8 -'+(14+j%3*6)+'Z',hue,'#285e91',1.6);
      else if(k==='bubble'||k==='gust'||k==='vine'){
        ball(c,x,9,d*.58,hue,'#33566e',1.8,d*.61);ball(c,x-3,12,3,cream);
      }
    }
    box(c,0,0,w,12,pix?0:6,hue,dark,2.5);
    box(c,2,1,w-4,4,2,cream);
    for(let j=0;j<count;j++)tile(c,j*d+d*.36,6,5,3,'#37254a5e');
    if(o.life!=null)box(c,1,11,(w-2)*clamp(o.life/2,0,1),4,2,o.life<1?warning:mint,dark,1);
    c.restore();
  }
  function secretArt(c,o,theme,t,open,near,solo){
    const w=Math.min(134,o.w||100),k=o.kind,pix=theme==='pixel',edge='#372747',wood='#ac6d42';
    c.save();c.translate(o.x,o.y);
    if(k==='den'||k==='tunnel'||k==='waterfall'||k==='wall'){
      box(c,-w*.43,-65,w*.86,64,pix?1:25,k==='den'?wood:'#78818f',edge,2.6);
      box(c,-w*.31,-51,w*.62,50,pix?1:20,'#40334f',edge);
      for(const d of [-1,1])for(let i=0;i<4;i++){
        box(c,w*.37*d-10,-15-i*14,18,15,pix?1:5,k==='den'?'#ce915c':'#9badb9',edge,1.6);
      }
      if(!open&&k==='wall'){
        box(c,-w*.29,-53,w*.58,52,4,'#bba492',edge);
        draw(c,'M-8 -52L2 -40L-5 -26L5 -22L-6 -6M2 -40L18 -37',null,'#63433f',3);
      }
      if(k==='waterfall'||k==='den'){
        for(let i=0;i<8;i++){
          const x=(i-3.5)*w/9;
          ball(c,x,-60,9,i%2?'#acdf72':'#619c58','#245557',1.2,9);
          if(k==='waterfall'&&(!open||i<2||i>5)){
            tile(c,x-6,-60,12,56,'#68d7e3c2');
            tile(c,x-3,-56+(i*9+t*56)%32,2,19,'#d7ffffe8');
            ball(c,x,-4,10,'#b6f5ff',cream,1,6);
          }
        }
      }
      if(open)arrow(c,0,-22,0,mint,.93);
    }else if(k==='vine'){
      for(const d of [-1,1]){
        const x=w*.29*d;
        draw(c,'M'+x+' 0q-18 -40 0 -61q10 -20 0 -34',null,'#31573b',6);
        for(let i=0;i<6;i++)ball(c,x+(i%2?6:-9),-14*i-7,12,'#70c364','#355f40',1.8,6);
      }
    }else if(k==='pet'){
      for(const dir of [-1,1])ball(c,dir*13,-30,7,'#ffe7ac',edge);
      ball(c,0,-17,21,'#ffe7ac',edge,2,17);
      for(const dir of [-1,1])ball(c,dir*8,-19,3,edge);
      ball(c,0,-14,4,edge,null,0,2);box(c,-13,-5,26,5,2,'#ef698b',edge,1.5);
    }else if(k==='cloud'){
      for(let j=0;j<3;j++)ball(c,-22+j*22,j===1?-25:-16,19,cream,'#5277a1',2);
      box(c,-31,-17,62,16,6,cream);
      for(const d of [-8,8])ball(c,d,-21,2.5,dark);
    }else{
      box(c,-24,-26,48,26,4,wood,edge,3);
      box(c,-24,open?-50:-37,48,16,5,'#d38743',edge,2.5);
      for(const x of [-20,13])box(c,x,-24,7,24,1,'#ffd557',edge,1);
      box(c,-6,-24,12,13,3,'#ffde66',edge,1.5);
      ball(c,0,-18,2.6,dark);
    }
    const y=k==='tunnel'||k==='wall'||k==='den'||k==='waterfall'?-83:k==='vine'?-95:-57;
    if(!open){
      // Glints draw the eye only to unopened routes. Up close the cue
      // belongs to the entrance itself, leaving the space over it free.
      for(const d of [-1,1]){
        const u=(t*.75+(d>0?.75:.25))%1;
        spark(c,d*(w*.25+4*Math.sin(t*4)),y+34-u*32,4+3*Math.sin(Math.PI*u),cream,'#ac7021');
      }
      if(near){
        if(k==='den'||k==='tunnel'||k==='waterfall'){
          for(let j=0;j<2;j++)arrow(c,0,-41+j*12+3*Math.sin(t*5),Math.PI/2,'#ffeb84',.72);
        }else if(k==='wall'){
          draw(c,'M-16 -32L-8 -38L-11 -27L-2 -26L-12 -22L-8 -13L-19 -22L-31 -20L-25 -29L-33 -37Z','#ffcb5e','#913a37',2);
          arrow(c,-33,-27,0,cream,.82);
        }else if(k==='chest'){
          box(c,solo?-13:-24,y-12,solo?26:48,24,pix?1:12,'#3b3356','#ffdb70',1.5);
          if(!solo)paw(c,-11,y,mint,.79);
          paw(c,solo?0:11,y,cream,.79);
        }
      }
    }
    c.restore();
  }
  function plank(c,m,b,y,colors,clock,theme,age=clock,index=-1,players) {
    const w=b.w, floating=little.has(b.type)||b.y<265&&['wind','spring','belt'].includes(b.type);
    const h=floating?25:b.type==='wall'?91:460-y-Math.min(0,b.drop||0);
    const [rim,grass,edge,top,bottom,line]=colors;
    c.save();c.translate(b.x,y);
    if(b.type==='branch'||b.type==='canopy'){
      forestSpring(c,m,b,age,index,theme,clock);c.restore();return;
    }
    if(b.type==='tide'){tideStone(c,b,y,clock,theme);c.restore();return;}
    if(b.type==='slope')c.transform(1,b.drop/w,0,1,0,0);
    const natural=!floating&&b.type!=='wall'&&window.GNAdventureTerrain;
    if(natural)natural(c,b,h,m.world,colors,theme,clock,players);
    if(theme==='pixel')retroGround(c,b,h,colors,m.world);
    else if(!natural&&theme==='seaside')seasideGround(c,b,h,colors);
    else if(!natural){
      const face=c.createLinearGradient(0,4,0,h);
      face.addColorStop(0,top);face.addColorStop(1,bottom);
      box(c,1,5,w-2,h,11,face,line,3);
      if(!floating&&b.type!=='wall'){
        c.save();
        c.clip();
        for(let row=0;row*31<h;row++){
          const v=row*31+23;
          for(let k=0;k<w+49;k+=55){
            const u=k-(row%2)*24;
            box(c,u+4,v,47,25,9,'#59214323');
            box(c,u+7,v+2,39,6,3,'#fffad222');
            if((row+k)%3===1)ball(c,u+19,v+15,4,'#47284232',null,0,3);
          }
        }
        c.restore();
      }
    }
    if(b.type==='lift'){
      box(c,5,8,w-10,19,8,'#9c6ccd','#3e3567');
      for(let x=20;x<w-8;x+=36)arrow(c,x,17,x%72===20?-Math.PI/2:Math.PI/2,cream,.55);
    }
    if(b.type==='crumb'){
      box(c,-1,0,w+2,25,7,'#f4a460','#95472d',3);
      for(let x=18;x<w;x+=39) {
        c.beginPath();c.moveTo(x-5,0);c.lineTo(x+1,9);c.lineTo(x-6,15);c.lineTo(x-1,24);
        path(c,null,'#995537',2.6);
      }
      box(c,5,3,w-10,4,2,'#ffe3a8');c.restore();return;
    }
    if(theme==='meadow'||natural&&theme==='seaside'){
      if(!natural&&!floating&&m.world==='forest'){
        for(let x=7;x<w-12;x+=24){
          const length=13+Math.sin(x*7.1)*6;
          ball(c,x+4,length,12,edge);ball(c,x+4,length-3,12,grass);
        }
      }
      box(c,-2,0,w+4,16,8,grass,edge,2.6);
      box(c,1,1,w-2,6,4,rim);
      for(let x=12;x<w-7;x+=27)ball(c,x,10,3,'#fff9c175',null,0,1.5);
    }
    mechanism(c,b,w,age,clock,theme);
    if(b.type==='stream'){
      box(c,0,1,w,15,4,'#43b5d3','#27547b',2);
      for(let i=-8;i<w;i+=27)ball(c,i,4+Math.sin(clock*4+i)*2,14,'#8feaff',cream,1.5,3.6);
    }
    if(b.type==='boost'){
      box(c,0,-1,w,16,5,'#146b7e',dark);
      for(let i=14+(clock*80)%33;i<w-10;i+=33)arrow(c,i,7,0,mint,.75);
    }
    if(b.type==='spring'){
      if(m.world==='candy'){
        box(c,27,-13,68,16,8,'#873c78','#702957');
        for(let j=0;j<5;j++)ball(c,35+j*13,-6,7,'#fd8daa','#a14370',1);
      }
      for(let j=0;j<3;j++)box(c,39+j*3,-10+j*4,44-j*6,5,3,'#eef8ff','#4a6082',1.3);
      box(c,23,-16,77,12,6,'#ff685d','#863650',2);
      arrow(c,61,-9,-Math.PI/2,cream,.65);
    }
    if(m.world==='stars'&&w>86&&b.type==='land'){
      for(let i=0;i<3;i++){
        const phase=(clock*.65+i/3)%1;
        c.save();c.globalAlpha=.72*(1-phase);
        ball(c,30,-5-phase*35,15-phase*4,null,rim,2,3);
        c.restore();
      }
    }
    if(!natural&&!floating&&b.type!=='wall'&&b.type!=='belt'){
      c.translate(w-30,-1);
      if(theme==='seaside')seastar(c,0,-7);
      else if(theme==='pixel'){
        pixels(c,-10,-18,['..1..','.121.','..0..','3.0.3','.303.','..0..'],[ink,'#ff669b','#fff5b3','#52bb62']);
      }else if(m.world==='forest'||m.world==='beach'||m.world==='candy'){
        draw(c,'M0 1Q-21 -14 -16 -15Q-4 -15 0 1Q-4 -32 5 -23Q10 -19 4 1Q21 -14 22 -8L12 1Z','#6aa43e','#458642',1.6);
        ball(c,0,-12,5,'#fff6be','#d6923a',1.8);ball(c,0,-12,2,'#ed873a');
      }
    }
    c.restore();
  }
  function coin(c,x,y,clock,theme){
    if(theme==='pixel'){
      pixels(c,x-10,y-12+(Math.sin(clock*4+x)>0?2:0),gem,gemInk);
      return;
    }
    if(theme==='seaside'){
      c.save();c.translate(x,y+Math.sin(x+clock*4)*2);
      ball(c,0,0,10,'#ffa843','#884527',1.6);
      ball(c,0,-1,8,'#ffe896','#fff5d8',1.4);
      for(let j=-2;j<=2;j++){
        c.beginPath();c.moveTo(0,5);c.lineTo(j*2.9,Math.abs(j)*1.9-6);
        path(c,null,'#db7c3b',1.3);
      }
      ball(c,0,3,3,'#fffdf6');ball(c,-5,-5,1.7,'#fff');
      c.restore();return;
    }
    const tilt=.2+.8*Math.abs(Math.cos(x*.017+clock*3.8));
    c.save();c.translate(x,y+Math.sin(x+clock*4)*2);c.scale(tilt,1);
    ball(c,0,0,9,'#ffb317','#aa5c17',2.2);
    ball(c,0,-1,7,'#ffdc39','#fff6a3',1.8);
    star(c,0,-1,5,'#fff5bf','#dc8619');c.restore();
  }
  const giftColor=['','#38c7ff','#ffb447','#b788fb','#fa7289','#ff6254','#32c2b7','#7fd4ff',
    '#ff6764','#517bea','#84c736','#ffb735','#a181f1','#df5bba'];
  function emblem(c,id){
    if(id===6){
      draw(c,'M-7 5Q-12 -7 10 -11L8 -3L4 -2L7 -1Q2 9 -7 7Z',cream,dark);
      draw(c,'M-10 10L4 -5',null,dark,2);
    }else if(id===7){
      draw(c,'M0 -11L8 -3L6 6L0 11L-8 4L-7 -4Z','#d9ffff',dark);
      draw(c,'M-6 -3L0 0L7 -3L0 9Z','#1898d7');
      draw(c,'M0 -9V-2',null,'#58ace3',2);
    }else if(id===8){
      draw(c,'M-6 -3L-10 -10L-4 -7L0 -12L4 -7L10 -10L6 -3Z','#ffdf4f',dark);
      ball(c,0,3,9,'#ffcb86',dark,2,7);ball(c,-3,1,2,cream);
    }else if(id===9){
      draw(c,'M-6 8Q-11 2 -11 -2Q-11 -7 -6 -3V-7Q-6 -12 -2 -8Q1 -13 4 -8Q10 -10 9 -1Q9 5 6 8Z','#e6f3ff',dark);
      box(c,-7,6,14,5,2,'#55ddec',dark,1.6);
      ball(c,2,0,3,'#3d9dce');
    }else if(id===10){
      draw(c,'M-1 2Q-12 3 -10 -7Q-3 -8 0 -2Q2 -11 10 -10Q11 1 1 1V8H-1Z','#dfff8c',dark);
      ball(c,-1,6,6,'#f6c491',dark,1.8,4);
    }else if(id===11){
      draw(c,'M-6 -5V3L-9 8H8Q12 4 5 0H1V-5Z',cream,dark);
      draw(c,'M-11 -8L-5 -2L-4 -5L3 -2L-1 -8Z','#fff280',dark,1.5);
    }else if(id===12){
      draw(c,'M-10 6Q-7 -8 -1 -3V-8M-10 6H11',null,dark,2);
      draw(c,'M-10 6Q0 -11 9 6Z',cream,dark);
      ball(c,-4,-8,5,cream,dark,1.6,2.5);ball(c,4,-8,5,cream,dark,1.6,2.5);
    }else if(id===13){
      ball(c,0,2,9,'#fee2db',dark,2,8);
      draw(c,'M0 -5Q2 -12 8 -10Q7 -4 0 -5Z','#a9ea6f',dark,1.6);
      draw(c,'M-1 1Q4 0 2 4Q0 7 -4 3Q-6 -3 1 -3Q7 -3 7 3',null,'#b63b97',2);
    }
  }
  // Personal coins remain bright on a phone until its owner collects them.
  // On TV they stay in place as a softer route guide for the remaining team.
  function collected(p,i){
    return !!(p&&p.coins&&(p.coins[i>>>5]&(1<<(i&31))));
  }
  function coinsForView(s,v,visible){
    const out=[],me=v.id&&s.players.find(p=>p.id===v.id);
    s.map.coins.forEach((o,i)=>{
      if(!visible(o.x))return;
      const gone=o.rare?s.off.has('c'+i):v.id?collected(me,i):false;
      if(gone&&!o.guide)return;
      const dim=!o.rare&&!v.id&&s.players.some(p=>collected(p,i));
      out.push({o,dim,gone});
    });
    return out;
  }
  function treasure(c,x,y,t,theme,starGem){
    const pix=theme==='pixel',r=starGem?17:11;
    c.save();c.translate(x,y+2*Math.sin(t*4+x));
    const line=starGem?'#352575':'#8d492c', top=starGem?'#bffefe':'#fff9c7', hi=starGem?'#72eef4':'#ffea82';
    const face=starGem?'#3972f6':'#ffac36',shade=starGem?'#a642e4':'#ed621f';
    const gleam=.5+.5*Math.cos(t*4+x);
    if(!pix){
      ball(c,0,0,r+6,starGem?'#bbf7ff62':'#fffabe62',cream,1.5);
      c.scale(r/15,r/15);
      draw(c,'M-16 -4L-9 -13H9L16 -4L0 15Z',face,line,2.6);
      draw(c,'M-14 -4L-8 -12H8L14 -4Z',hi);
      draw(c,'M-8 -12H8L0 -4Z',cream);
      draw(c,'M-14 -3H-5L0 13Z',top);draw(c,'M14 -3H5L0 13Z',shade);
      draw(c,'M-14 -4H14M-7 -12L-4 -4L0 13L4 -4L7 -12',null,line,1.2);
      draw(c,'M-13 -5L-8 -11H-4',null,'white',2);
    }else{
      pixels(c,-r,-r,['..000000..','.01122220.','0122132220','0000000000','.01233440.',
        '..013340..','...0340...','....00....'],[line,top,hi,face,shade],starGem?3.5:2.3);
    }
    if(gleam>.25){
      c.translate(13,-12);c.scale(gleam,gleam);
      draw(c,'M0 -8L2 -2L7 0L2 2L0 7L-2 2L-7 0L-2 -2Z',cream,line,1.1);
    }
    c.restore();
  }
  function gift(c,x,y,id,clock,theme){
    c.save();c.translate(x,y+3*Math.sin(clock*4+x));
    if(id===5){
      ball(c,0,0,13,'#fc5e6d','#82333b',2);
      draw(c,'M0 -10Q-4 -22 11 -20Q10 -12 0 -10','#47ba72','#376c4a');
      ball(c,-4,-5,3,'#ffeada');
    }else{
      const color=giftColor[id]||'#ffeb75';
      if(theme==='pixel'){
        tile(c,-18,-18,36,36,ink);tile(c,-15,-15,30,30,color);
        tile(c,-12,-12,24,3,cream);tile(c,-12,10,24,3,'#33184466');
      }else if(theme==='seaside'){
        ball(c,0,0,18,cream,'#244c5c',2.5);
        ball(c,0,0,14,color,'#407281',1.4);
        for(let i=0;i<4;i++){c.rotate(Math.PI/2);box(c,-3,-18,6,5,1,'#f47755');}
      }else{
        box(c,-16,-16,32,32,9,color,dark,2.5);
        box(c,-13,-13,26,26,7,null,'#ffffff88',1.7);
      }
      if(id>=6)emblem(c,id);
      if(id===1)draw(c,'M0 -10L9 -6Q9 7 0 10Q-9 7 -9 -6Z',cream,dark);
      if(id===2)draw(c,'M1 -12L-8 2H-1L-5 12L9 -3H2L6 -12Z',cream,dark);
      if(id===3)draw(c,'M-9 -9V0A9 9 0 0 0 9 0V-9H3V1A3 3 0 0 1 -3 1V-9Z',cream,dark);
      if(id===4)draw(c,'M0 10C-21 -4 -6 -15 0 -6C6 -15 21 -4 0 10',cream,'#a83655');
    }
    c.restore();
  }
  function flag(c,x,y,isGoal,clock,theme){
    if(theme==='pixel'){
      tile(c,x-3,y-77,6,77,ink);
      tile(c,x-1,y-77,2,77,cream);
      for(let j=0;j<5;j++)tile(c,x+3,y-70+j*5,34-j*5,5,j===0?'#a6ff9d':'#21b783');
      pixels(c,x+8,y-67,['..0..','.010.','01110','.010.','..0..'],[ink,cream]);
      return;
    }
    if(theme==='seaside'){
      box(c,x-3,y-75,6,75,2,cream,'#855539');
      c.save();c.translate(x,y-68);draw(c,'M3 0L35 27L3 27Z','#27bda9','#216773');
      draw(c,'M-4 8L-4 27L-22 27Z','#fff3d2','#995342');
      box(c,-6,32,28,5,2,'#ec694f');c.restore();return;
    }
    const pole=isGoal?155:65;
    box(c,x-3,y-pole,6,pole,3,'#fff2ba','#8e4a26',1.7);
    ball(c,x,y-pole,6,'#ffd858','#8e4a26');
    c.save();c.translate(x,y-pole+5);
    const len=isGoal?84:37;
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(len*.4,-5,len,6*Math.sin(clock*3));
    c.lineTo(len-11,isGoal?20:12);c.lineTo(len,isGoal?45:25);c.lineTo(0,isGoal?44:24);
    path(c,isGoal?'#e3514f':'#209f8c','#704129',2);
    star(c,isGoal?35:14,isGoal?22:12,isGoal?15:7);
    c.restore();
  }
  // Small, readable secondary silhouettes link a foe to its biome. Palette
  // and headwear vary, while the dark expression and collision size stay put.
  const mood={forest:'#af67ce',beach:'#ee7467',sky:'#ff8287',snow:'#7795e3',
    candy:'#ef6d9a',factory:'#e18a5a',lava:'#fb7259',stars:'#dc6bba'};
  function crestlet(c,x,y,theme,world,t){
    c.save();c.translate(x,y-29+1.5*Math.sin(t*6));
    const fill=land[world][1],edge='#552b55',light=land[world][0];
    if(theme==='pixel'){
      const cap={
        forest:['00...00','010.010','.01110.','..010..'],
        beach:['...0...','..020..','.02120.','0111110'],
        snow:['..000..','.02220.','0211120','0000000'],
        lava:['..0..0.','0.10.10','0121210','0011100'],
        sky:['.0...0.','0100010','0211120','.01110.'],
        stars:['...0...','0011100','.02120.','0110110'],
        candy:['.00.00.','0121210','0211120','.00.00.'],
        factory:['..000..','.01110.','0121210','0011100']
      };
      pixels(c,-10,-9,cap[world],[ink,fill,light]);c.restore();return;
    }
    if(world==='forest')draw(c,'M1 2Q-14 0 -12 -10Q-4 -11 0 -3Q3 -16 12 -11Q11 -2 1 2Z',fill,edge,1.9);
    if(world==='snow'||world==='factory'){
      box(c,-11,-9,22,11,7,fill,edge,1.6);
      box(c,-13,-3,26,5,3,light,edge,1.8);
      ball(c,0,-8,4,light,edge,1.4);
    }
    if(world==='sky'||world==='beach'){
      draw(c,'M-12 1L-3 -9L10 2Z',cream,edge,1.8);
      draw(c,'M-14 0H15Q12 6 0 5Q-9 5 -14 0Z','#e8796b',edge,1.6);
    }
    if(world==='lava')draw(c,'M-10 2L-11 -8L-5 -5L0 -14L3 -4L9 -8L10 2Z',light,edge,2);
    if(world==='stars'){
      ball(c,0,-7,8,light,edge,1.7);
      ball(c,0,-6,14,null,edge,2,3);
    }
    if(world==='candy'){
      draw(c,'M-9 -8L0 -4L9 -8L8 3L0 1L-8 3Z',light,edge,1.8);
      ball(c,0,-3,4,fill,edge,1.8);
    }
    c.restore();
  }
  function blob(c,x,y,t,theme,world){
    if(theme!=='meadow'){themedEnemy(c,x,y,t,theme);crestlet(c,x,y,theme,world,t);return;}
    c.save();c.translate(x,y);c.scale(1,1+Math.sin(t*6)*.085);
    ball(c,0,0,19,'#50244739',null,0,4);
    draw(c,'M-19 -6Q-20 -32 0 -32T19 -6Q18 4 8 -1Q0 3 -7 -1Q-19 4 -19 -6',mood[world],'#54244e',2.5);
    ball(c,-8,-23,4,'#edb2fd');ball(c,7,-14,3,dark);ball(c,-5,-14,3,dark);
    draw(c,'M-10 -20L-3 -18 M5 -18L12 -20 M-2 -8Q1 -11 5 -8',null,dark,2.5);
    c.restore();
    crestlet(c,x,y,theme,world,t);
  }
  // All silhouettes face right at rest. The simulation controls the soles,
  // state and direction, and the art only moves secondary parts around them.
  function enemyBody(c,f,t,sea,rolling){
    const k=f.kind,a=f.phase==='active',wind=f.phase==='warn';
    const line=sea?'#4a3547':'#472342',orange=sea?'#df7964':'#fa7056';
    const beat=Math.sin(t*8),step=Math.sign(beat),body=k==='snail'?'#f9b975':'#7bcd8d';
    function pair(fn){
      for(const d of [-1,1]){c.save();c.scale(d,1);fn();c.restore();}
    }
    function eye(x,y){
      ball(c,x,y,3,line,null,0,4);ball(c,x+.8,y-1,1.2,'white');
    }
    function shell(x,y){
      c.save();c.translate(x,y);
      if(rolling)c.rotate(t*12);
      ball(c,0,0,15,k==='shell'?'#66b7a2':'#ef845e',line,2.5);
      draw(c,'M-9 -6Q-1 -15 9 -6',null,'#fff1c499',3);
      draw(c,'M-4 1Q0 -5 4 0Q6 6 -2 7Q-12 7 -11 -2',null,line,2.6);
      c.restore();
    }
    if(k==='snail'||k==='shell'){
      if(rolling){shell(0,-16);return;}
      draw(c,'M-21 -5Q-14 -4 1 -9Q0 -25 10 -25Q24 -25 20 -6Q15 3 -16 -1Z',body,line,2.3);
      for(const x of [8,16]){
        if(k==='snail')draw(c,'M'+x+' -22q'+(2+beat)+' -12 4 -10',null,line,2.3);
        eye(x,-16);
      }
      ball(c,15,-9,2,line);
      shell(-7,-17+beat);
      if(k==='shell')box(c,-21,-9,28,6,3,cream,line,2);
    }
    if(k==='bee'){
      for(const x of [-11,0])ball(c,x,-29+5*beat,8,'#e6fcff',line,2,8+4*step);
      draw(c,'M-15 -21L-26 -20L-15 -11Z',line,line);
      ball(c,-1,-16,20,'#ffcd4b',line,2.5,13);
      draw(c,'M-12 -25Q-19 -15 -11 -7M-3 -27Q-8 -16 -2 -5',null,line,4);
      eye(6,-16);eye(14,-16);
      draw(c,'M4 -25Q12 -37 20 -31',null,line,2);
    }
    if(k==='puff'){
      c.save();c.translate(0,-18);
      const scale=wind?1+.08*Math.sin(t*17):a?1.1:1;c.scale(scale,scale);
      for(let i=0;i<10;i++){
        c.rotate(tau/10);
        draw(c,'M-6 -13L0 -'+(a?25:wind?21:17)+'L6 -13Z',a?'#fff5cb':orange,line,2);
      }
      ball(c,0,0,16,a?'#ea3957':'#f48a93',line,2.4);
      eye(0,-3);eye(9,-3);ball(c,6,6,4,cream,line,2,3);
      c.restore();
    }
    if(k==='crab'){
      pair(()=>{
        draw(c,'M6 -11L17 -3M12 -14L22 -8M8 -12L19 -21',null,line,3);
        draw(c,'M16 -16Q5 -22 16 -32L20 -25L26 -31Q32 -19 16 -16Z',orange,line,2);
      });
      ball(c,0,-12,16,orange,line,2.5,11);eye(-3,-13);eye(6,-13);
      box(c,14,-28,9,26,4,'#ffce80',line,2);ball(c,19,-13,2.5,line);
      draw(c,'M-7 -18L0 -16M10 -18L3 -16',null,line,2);
    }
    if(k==='frog'){
      pair(()=>{
        ball(c,16,-7,6,'#51b27a',line,2,a?9:6);
        box(c,8,-4,13,5,3,'#fbba66',line);
        ball(c,9,-24,9,'#84dc69',line,2.3);eye(10,-24);
      });
      ball(c,0,-12,17,'#91de5c',line,2.2,11);
      ball(c,0,-8,12,'#fff0b0',null,0,6);
      draw(c,'M-7 -12Q1 -8 10 -12',null,line,2);
      if(a)ball(c,6,-10,5,'#ef7991',line,1.5,3);
    }
    if(k==='ghost'){
      draw(c,'M-20 -2Q-19 -34 1 -34Q20 -35 20 -6Q16 0 10 -5Q4 2 -4 -4Q-13 2 -20 -2Z','#e9deff',line,2.6);
      draw(c,'M-17 -18Q-27 -27 -24 -10Q-22 -6 -13 -9M14 -18Q23 -25 24 -14Q24 -9 16 -10','#c6aff9',line,2);
      eye(0,-19);eye(10,-19);ball(c,6,-12,3,line);
      draw(c,'M-10 -28Q-8 -43 4 -39L-3 -29Z','#c28deb',line,2);
    }
    if(k==='bird'){
      ball(c,-1,-16,16,'#6460a7',line,2.5,15);
      draw(c,'M-11 -23L-19 -35L-7 -30L-5 -38L5 -29Z','#72bec8',line,2);
      ball(c,7,-12,10,'#fce7b2');eye(8,-18);
      draw(c,'M14 -19Q27 -18 21 -10L14 -13Z','#ffb23e',line,2.3);
      c.save();c.translate(-8,-15);c.rotate(beat*.8);
      draw(c,'M3 -6Q-4 -14 -20 -8L-16 -3L-21 1Q0 10 3 -6Z','#7ccae1',line,2);c.restore();
      draw(c,'M-2 -3L2 2L5 -1M7 -3L11 1',null,line,2);
    }
    if(sea&&k!=='puff'){
      draw(c,'M-7 -31Q-3 -41 10 -34L12 -27Z',cream,line,1.8);
      draw(c,'M-8 -31L12 -27',null,'#246aa0',3.5);
    }
  }
  let critterPixels;
  function monster(c,f,t,theme,m){
    const {x,y,kind,phase}=f;
    if(!kind){blob(c,x,y,t,theme,m.world);return;}
    c.save();c.translate(x,y);
    const wind=phase==='warn',active=phase==='active',ghost=kind==='ghost'&&phase==='rest';
    if(ghost)c.globalAlpha=.38;
    c.scale(f.dir===-1?-1:1,1);
    if(f.ice)box(c,-23,-39,46,40,theme==='pixel'?0:9,'#9ceffcce','#28528b',3);
    else if(wind||active&&kind==='puff'){
      ball(c,0,-17,28,'#ff527837',alarm,4);
      ball(c,0,-17,28,null,warning,2);
    }
    if(theme==='pixel'){
      if(!critterPixels){
        const el=document.createElement('canvas');el.width=32;el.height=30;
        critterPixels=el.getContext('2d');critterPixels.scale(.5,.5);critterPixels.translate(32,48);
      }
      critterPixels.clearRect(-32,-48,64,60);
      enemyBody(critterPixels,f,t,false,f.shell);
      c.imageSmoothingEnabled=false;c.drawImage(critterPixels.canvas,-32,-48,64,60);
    }else enemyBody(c,f,t,theme==='seaside',f.shell);
    if(f.ice){
      draw(c,'M-19 -22L-5 -36M-15 -17L3 -35M6 -2L20 -16',null,'#edffff',3);
      box(c,-24,-5,48,6,3,'#c5faff','#315588',2);
    }
    c.restore();
  }
  function enemies(s,visible){
    const W=window.GNAdventureWorld, result=[];
    s.map.foes.forEach((f,i)=>{
      if(s.off.has('e'+i))return;
      const pose=W&&W.enemy&&f.kind?W.enemy(f,s.time,s.map):{x:A.foeX(f,s.time),y:f.y};
      if(pose&&visible(pose.x,44))result.push({...pose,loot:f.loot,ice:s.off.has('ice'+i),shell:s.off.has('shell'+i)});
    });
    return result;
  }
  const warning='#fd6250', alarm='#6c2047', mint='#76ffd3';
  function arrow(c,x,y,a,tint,size=1){
    c.save();c.translate(x,y);c.rotate(a);c.scale(size,size);
    draw(c,'M-8 -9L5 0L-8 9H1L14 0L1 -9Z',tint,dark,2);
    c.restore();
  }
  // Danger has a broken red silhouette. Collectible stars stay yellow.
  function waveFront(c,x,t,top,pixel){
    c.save();c.translate(x,352);
    if(!top){
      ball(c,0,-3,29,'#d022686e',null,0,10);
      if(pixel)pixels(c,-18,-33,['.....0......','....010.....','...0110..0..','..01110.010.',
        '0.012100110.','10012201110.','11122211210.','012222221110','..011111110.','...0000000..'],[alarm,warning,cream],3);
      else{
        c.scale(1,1+.07*Math.sin(t*13));
        draw(c,'M-20 -4L-16 -24L-8 -15L0 -37L7 -16L18 -26L21 -5L12 0H-12Z',warning,alarm,3);
        draw(c,'M-12 -5L-9 -13L-4 -9L0 -24L7 -10L12 -14L14 -5Z',cream);
      }
    }else{
      draw(c,'M-18 -6L-9 -11L-4 -8L1 -26L7 -9L12 -13L18 -6',null,alarm,6);
      draw(c,'M-18 -6L-9 -11L-4 -8L1 -26L7 -9L12 -13L18 -6',null,'#fff3cb',2.5);
      box(c,-19,-3,38,5,2,warning,alarm,1);
    }
    c.restore();
  }
  function warningPass(c,b,t,top,theme){
    if(b.wave)for(const d of [-1,1])waveFront(c,b.origin+d*b.wave,t,top,theme==='pixel');
    if(!b.warning&&!b.charging)return;
    const charging=b.id===5, dir=b.dir<0?-1:1;
    c.save();c.translate(b.x,352);
    const pulse=.55+.45*Math.sin(t*11);
    if(charging){
      c.scale(dir,1);
      const length=Math.max(0,dir<0?b.x:1024-b.x);
      if(!top){
        // Stripe the collision lane up to the actual safe jump height.
        c.save();c.beginPath();c.rect(0,-65,length,65);c.clip();
        tile(c,0,-65,length,65,'#fa254937');
        for(let i=-90+(t*42)%42;i<length;i+=42){
          draw(c,'M'+i+' 0l32 -65h16l-32 65Z','#ff65435e');
        }
        tile(c,0,-65,length,2,'#f54762');
        c.restore();
        if(length>140){
          tile(c,length-210,-8,210,8,mint);
          for(let i=0;i<4;i++)arrow(c,length-31-45*i,-53,-Math.PI/2,mint,.67);
        }
      }else{
        // Keep the jump threshold visible even in a crowd of 20.
        tile(c,0,-66,length,4,alarm);
        for(let x=0;x<length;x+=21)tile(c,x,-65,Math.min(13,length-x),2,'#ff9577');
        tile(c,0,-3,length,5,alarm);
        for(let x=11;x<length;x+=36)tile(c,x,-3,19,4,'#ff9466');
        for(let x=60;x<length-26;x+=72)arrow(c,x+8*pulse,1,0,cream,.79);
      }
    }else{
      for(const d of [-1,1]){
        c.save();c.scale(d,1);
        if(!top){
          tile(c,0,-15,420,16,'#ff534666');
          for(let x=0;x<452;x+=55){
            const z='M'+x+' -6l12 -6l8 13l15 -16l11 7h9';
            draw(c,z,null,alarm,6);draw(c,z,null,warning,3);
          }
        }else for(let i=0;i<3;i++)arrow(c,45+i*47+pulse*12,-3,0,warning,.84);
        c.restore();
      }
    }
    c.restore();
  }
  // Cast-specific silhouettes. The boss is a separate sprite pass from its
  // hit zone, so cosmetic changes cannot move a collision or the danger lane.
  function guardianBody(c,b,t,theme) {
    const id=b.id, sea=theme==='seaside', pix=theme==='pixel';
    const palette=[null,['#ffd0f6','#de73df','#9643b8','#672e7c'],
      ['#ffd892','#cf8444','#a14d36','#673141'],['#ffbf87','#f67461','#bd3651','#6d304a'],
      ['#a6efff','#4cb0e7','#4a69bb','#203976'],['#bacede','#7187a9','#4f5279','#2f2d50']][id];
    const [light,body,shade,line]=palette;
    const pulse=Math.sin(t*5), windup=b.warning?1:0;
    const outline=pix?5:sea?2.7:3.6;
    const wash=c.createLinearGradient(0,-42,0,39);
    wash.addColorStop(0,light);wash.addColorStop(.6,body);wash.addColorStop(1,shade);
    const fill=pix?body:wash;
    function mirror(fn){
      for(const side of [-1,1]){c.save();c.scale(side,1);fn(side);c.restore();}
    }
    c.save();
    if(id===1){
      // Dewdrop monarch with a soft skirt and a live sprout.
      c.translate(0,42);c.scale(1+windup*.075,1+.04*pulse-.115*windup);c.translate(0,-42);
      draw(c,'M-54 24Q-52 -12 -28 -29Q-10 -40 -8 -47Q-4 -55 12 -42Q55 -26 54 23Q50 47 30 36Q16 47 0 37Q-12 46 -29 36Q-54 47 -54 24Z',fill,line,outline);
      draw(c,'M-37 -4Q-28 -27 -8 -28',null,'#ffeffab8',7);
      ball(c,-39,6,3,'#fff6ca');
      draw(c,'M-2 -41Q-4 -50 -20 -56Q-6 -64 0 -50Q9 -63 25 -57Q16 -42 -2 -41','#79d68a',line,3);
      mirror(()=>{ball(c,43,24+3*pulse,10,body,line,2,7);});
    }
    if(id===2){
      mirror(()=>{
        ball(c,34,-29,18,body,line,outline);
        ball(c,34,-30,10,'#f9a279',shade,2);
        ball(c,36,30,17,shade,line,3,11);
      });
      box(c,-49,-37,98,74,33,fill,line,outline);
      draw(c,'M-45 12Q0 30 45 12L39 26Q0 41 -40 25Z','#36afaa',line,2);
      draw(c,'M22 22L47 32L34 43L17 26Z','#64ded2',line,2);
      ball(c,0,7,24,'#ffe8be',null,0,15);
      draw(c,'M-6 4Q-3 0 6 4Q0 13 -6 4',line);
      mirror(()=>{ball(c,44,16+4*pulse,13,light,line,outline);ball(c,45,15+4*pulse,6,'#ee9674');});
    }
    if(id===3){
      mirror(()=>{
        for(let j=0;j<3;j++){
          const a=25+j*18,y=24+6*Math.sin(t*6+j*1.3);
          const d='M14 9 Q'+a+' 42 '+a+' '+y+'l7 -9';
          draw(c,d,null,line,17);draw(c,d,null,body,10);
          ball(c,a+7,y-9,3,light);
        }
      });
      ball(c,0,-5,46,fill,line,outline,37);
      mirror(side=>{
        c.save();c.translate(43,-20);c.rotate(t*.84+side);
        for(let i=0;i<8;i++){c.rotate(tau/8);tile(c,-4,-21,8,8,line);}
        ball(c,0,0,17,'#ffc655',line,3);ball(c,0,0,10,shade,line,2);ball(c,0,0,4,cream);
        c.restore();
      });
      draw(c,'M-23 16Q0 4 23 16Q5 34 0 23Q-5 34 -23 16','#ffbe69',line,2);
    }
    if(id===4){
      mirror(()=>{
        c.rotate(.35*Math.sin(t*7.5)-.19*windup);
        draw(c,'M27 5Q59 -41 98 -41L83 -20L99 -24Q89 -6 75 -3L87 -2Q65 27 31 19Z',fill,line,outline);
        draw(c,'M37 5Q56 -20 80 -27L56 -5L70 -8Q49 13 37 5',light);
      });
      draw(c,'M-43 19Q-56 -20 -25 -33L-35 -49L-6 -38L4 -53L13 -36L39 -43L30 -28Q61 0 37 27Q6 54 -31 32Z',fill,line,outline);
      draw(c,'M-39 -10Q-20 -27 0 -9Q22 -27 39 -10Q42 33 0 40Q-42 32 -39 -10Z',cream);
    }
    if(id===5){
      c.translate(0,5*windup);
      mirror(()=>{
        box(c,34,-8,29,46,10,shade,line,outline);
        box(c,37,8,24,24,8,body,line,2);
        tile(c,40,10,18,5,'#efab57');
      });
      draw(c,'M-47 -25L-28 -46L12 -49L43 -32L47 18L29 39H-30L-47 17Z',fill,line,outline);
      draw(c,'M-44 -24L-28 -43L13 -46L40 -32L-6 -30L-24 -14Z',light);
      draw(c,'M-9 -44L-3 -35L-9 -27L0 -20L8 -33L5 -42Z',b.charging?'#fff389':warning,line,2);
      box(c,-37,-14,74,31,11,line);
      mirror(()=>{
        draw(c,'M11 30L20 22L15 15',null,line,3);
        draw(c,'M29 -26L24 -14L16 -17',null,shade,4);
      });
    }
    if(sea){
      c.save();c.rotate(-.14+.03*pulse);
      draw(c,'M-26 -31 Q-23 -57 -4 -51L10 -50Q26 -48 25 -32Z',cream,line,2);
      box(c,-27,-36,54,9,3,'#3977ae',line,2);
      ball(c,0,-32,7,'#f4bf50',line,2);
      draw(c,'M0 -36V-28 M-4 -31Q0 -25 4 -31 M-3 -34H3',null,line,1.7);
      c.restore();
    }
    mirror(()=>{
      const iris=id===5?b.warning||b.charging?warning:'#a4fcfc':dark;
      if(pix){
        tile(c,11,-9,12,17,iris);tile(c,11,-9,6,6,cream);tile(c,25,6,9,5,'#ff87a4');
      }else{
        ball(c,17,-1,6,iris,null,0,8);ball(c,15,-4,2.5,cream);
        if(id!==5)ball(c,29,7,7,'#ff8d94bf',null,0,4);
      }
      if(windup||b.charging)draw(c,'M9 -10L24 -16',null,id===5?cream:line,4);
    });
    if(id===4)draw(c,'M-10 5L0 18L10 5L0 1Z','#ffc348',line,2);
    else if(id!==5)draw(c,windup?'M-6 14Q0 5 6 14':'M-7 10Q-4 15 0 10Q4 15 7 10',null,line,2.5);
    c.restore();
  }
  let bossPixels;
  function guardian(c,b,t,now,theme){
    if(b.id===3) [110,320,704,915].forEach((x,i)=>{
      const on=b.switches&(1<<i);
      box(c,x-30,335,60,17,5,on?'#52e2ae':'#ffd167',dark,3);
      padLight(c,x,343,on);
      if(!on)arrow(c,x,319+3*Math.sin(t*6),Math.PI/2,mint,.62);
    });
    warningPass(c,b,t,false,theme);
    ball(c,b.x,352,55,'#30213361',null,0,7);
    c.save();c.translate(b.x,b.y-42);
    if(b.flash>now)c.globalAlpha=.65;
    if(theme==='pixel'){
      if(!bossPixels){
        const el=document.createElement('canvas');el.width=76;el.height=52;
        bossPixels=el.getContext('2d');bossPixels.scale(1/3,1/3);bossPixels.translate(114,78);
      }
      bossPixels.clearRect(-114,-78,228,156);
      guardianBody(bossPixels,b,t,theme);
      c.imageSmoothingEnabled=false;
      c.drawImage(bossPixels.canvas,-114,-78,228,156);
    }else guardianBody(c,b,t,theme);
    c.restore();
  }
  const fallback={duck:'guard',charge:'guard',push:'kick',toss:'cast',carry:'run',carried:'fall',
    slide:'dodge',drop:'dash',tumble:'hit',bubble:'fall',climb:'jump',land:'idle',walk:'run',
    rescue:'cast',use:'cast',wave:'win',escape:'hit',leap:'jump',brake:'dodge',sprint:'run',jog:'run',
    peek:'idle',balance:'guard',fear:'hit',slam:'guard',highfive:'win',float:'fall',burst:'cast',transform:'win'};
  // Project to the first real landing surface below each avatar. Shadows move
  // with the lift, shear with a slope and vanish over a missing or sunk tile.
  function shadows(c,rows,s,v){
    const terrain=s.map.blocks.filter((b,i)=>b.x+b.w>v.left&&b.x<v.left+v.width&&
      b.type!=='bell'&&exposed(b,i,s.off)).concat((s.map.support||[]).filter(o=>o.life>0));
    for(const r of rows){
      if(r.p.flags&13)continue;
      const at=r.p.x;
      if(r.p.flags&2048){ball(c,r.x,r.y+2,11,'#29173774',null,0,3);continue;}
      let floor=Infinity,angle=0;
      for(const b of terrain){
        const x0=surfaceLeft(b,s.time);
          if(at<x0||at>x0+b.w)continue;
        const h=A.surface(b,at,s.time);
        if(h<r.y-4||h>=floor||b.type==='tide'&&h>366)continue;
        floor=h;angle=(b.drop||0)/b.w;
      }
      if(floor>424)continue;
      const dist=clamp((floor-r.y)/170,0,1);
      c.save();c.translate(r.x,floor+2);c.transform(1,angle,0,1,0,0);
      c.globalAlpha=1-.6*dist;
      ball(c,0,0,23-dist*11,'#23133e78',null,0,5-dist*2);
      if(!r.hero&&(r.p.flags&32))ball(c,0,0,19-dist*6,null,mint,2.2,4);
      if(r.hero){
        c.globalAlpha=1;
        ball(c,0,0,24-dist*9,null,dark,4.7,5);
        ball(c,0,0,24-dist*9,null,'#ffed5d',2.6,5);
      }
      c.restore();
    }
  }
  function motionFX(c,p,x,y,t,dir){
    const skid=p.flags&256,run=p.flags&512;
    c.save();c.translate(x,y);c.scale(dir,1);
    if(skid||p.pose==='land'||run){
      for(let i=0;i<(run?3:5);i++){
        const u=(t*2.6+i*.29)%1,sgn=run?-1:skid?1:i%2?-1:1;
        ball(c,sgn*(11+23*u),-2-10*u,1+5*u,'#fff7dcbb',null,0,5-3*u);
      }
      if(run){
        for(let i=0;i<3;i++)box(c,-39-7*Math.sin(t*22+i),-27+i*8,16,2,1,cream);
      }
    }
    if(p.flags&1024)for(let i=0;i<3;i++)box(c,-17+14*i,2+6*i,4,14,2,'#fff8c7',dark,1);
    if(p.pose==='carry'&&p.anim<280){
      const f=p.anim/280;
      c.globalAlpha*=Math.sin(Math.PI*f);
      for(const side of [-1,1]){
        const u=side*(21+6*f),h=-19-32*f;
        draw(c,'M'+u+' '+h+'q'+side*6+' -9 0 -17',null,cream,2.5);
        star(c,u,h-21,3.5,'#ffe692');
      }
    }
    if(p.pose==='tumble'&&p.anim<310){
      const a=Math.atan2(p.vy,p.vx*dir);
      c.save();c.translate(0,-22);c.rotate(a);
      c.globalAlpha*=1-p.anim/310;
      for(let i=-1;i<=1;i++)box(c,-51+Math.abs(i)*7,i*9,20,2.5,1,cream);
      c.restore();
    }
    if(p.pose==='push'||p.pose==='toss'||p.pose==='rescue'){
      const pulse=.7+.3*Math.cos(t*15);
      c.translate(28,-24);c.scale(pulse,pulse);
      draw(c,'M3 -17Q25 0 3 17Q15 0 3 -17',cream,'#542f69',1.5);
      draw(c,'M18 0H24M13 -11L18 -16M13 11L18 16',null,cream,3);
    }
    c.restore();
  }
  function burst(c,x,y,t,color){
    if(t<0||t>.38)return;
    c.save();c.translate(x,y);c.globalAlpha=clamp((.38-t)*6,0,1);
    for(let i=0;i<7;i++){
      c.rotate(tau/7);
      box(c,17+t*(i%2?78:41),-1.8,7,3.6,1,i%2?cream:color,dark,1);
    }
    c.restore();
  }
  function evade(b,target){
    // Calling for a jump at the start of a long charge would have the player
    // back on the ground at impact. Give roughly .4 s lead to clear the lane.
    const ready=b.dir<0?target.x<210:target.x>814;
    const jump=ready&&b.charging&&Math.abs(b.x-target.x)<166;
    return {ready,jump};
  }
  function battleOverlay(c,s,v,t,theme){
    const b=s.boss,x=b.x,y=b.y,id=b.id;
    c.save();c.translate(-v.left,0);
    warningPass(c,b,t,true,theme);
    if(id===5&&b.stage===3&&(b.warning||b.charging)){
      const total=Math.min(8,b.helpers||0);
      for(let j=0;j<total;j++){
        const theta=t*2+j*tau/total;
        star(c,x+Math.cos(theta)*74,y-65+Math.sin(theta)*46,11,'#9bffff','#18466d');
      }
    }
    if(id===1||id===4){
      // The collision window for a downward stomp begins at y - 88.
      const phase=1-(t*1.65)%1;
      ball(c,x,y-85,30+phase*14,null,dark,5,7);
      ball(c,x,y-85,30+phase*14,null,mint,3,7);
      arrow(c,x,y-105-phase*9,Math.PI/2,mint,.8);
    }
    if(id===2&&!b.warning){
      c.save();c.translate(x,y-110+2*Math.sin(3*t));
      ball(c,0,0,17,cream,dark);ball(c,7,19,3.6,cream,dark,1.3);
      c.scale(.76,.76);gift(c,0,3,5,0,theme);c.restore();
    }
    if(id===3){
      // Repeat switch state in the foundation beneath the players' feet.
      [110,320,704,915].forEach((u,i)=>{
        const on=b.switches&(1<<i);
        box(c,u-31,355,62,23,5,on?'#59e8b1':dark,cream,1.6);
        for(const d of [-1,1])ball(c,u+d*20,366,3,on?dark:'#f6a550');
        padLight(c,u,367,on);
      });
    }
    if(id===4&&b.warning)for(const d of [-1,1]){
      c.save();c.translate(x,y-41);c.scale(d,1);
      for(let i=0;i<2;i++)arrow(c,114+25*i+(t*95)%25,0,0,warning);
      c.restore();
    }
    if(id===5&&(b.warning||b.charging)){
      const end=b.dir<0?0:814;
      box(c,end,356,210,24,6,dark,mint,2);
      for(let i=-2;i<=2;i++)arrow(c,end+105+i*39,369-Math.sin(t*7)*2,-Math.PI/2,mint,.72);
    }
    if(id===5&&b.bait&&(b.warning||b.charging)){
      const target=s.players.find(p=>p.id===b.bait);
      if(target){
        const {ready,jump}=evade(b,target);
        ball(c,target.x,target.y-24,31,null,alarm,5);
        ball(c,target.x,target.y-24,31,null,jump?mint:warning,3);
        if(!ready||jump)arrow(c,target.x,target.y-65,jump?-Math.PI/2:b.dir<0?Math.PI:0,jump?mint:warning,.94);
      }
    }
    const u=b.x-v.left;
    if(u<0||u>v.width)arrow(c,v.left+clamp(u,26,v.width-26),b.y-72,u<0?Math.PI:0,warning,1.15);
    c.restore();
  }
  function actor(c,p,t,x,y,own,low,still,dim) {
    const finished=p.flags&2048, giant=!finished&&p.power===8, size=finished?42:(own?82:73)*(giant?1.26:1);
    c.save();
    if(p.flags&1)c.globalAlpha=.42;else if(dim)c.globalAlpha=dim==='behind'?.34:.66;
    const inBubble=(p.flags&8)&&p.pose==='bubble',help=inBubble&&p.say===1;
    if(inBubble){
      if(help&&!low&&!still){
        const f=((p.anim||0)%540)/540;
        c.save();c.globalAlpha*=1-f;
        ball(c,x,y-22,32+10*f,null,'#bcffff',3);c.restore();
      }
      ball(c,x,y-22,32,'#84e9ff77','#f1ffff',2.5);
      ball(c,x-13,y-40,6,'#ffffffc9',null,0,3.5);
    }
    const phase=help?'wave':p.pose||'idle', act=fallback[phase]||phase, facing=p.facing<0?-1:1;
    const elapsed=help?(p.anim||0)%540:p.anim||0;
    const motion=window.GNCharacterMotion, art=p.art;
    const frame=motion?motion.frameAt(act,elapsed*(phase==='leap'?1.12:1),still||!!(p.flags&1)):0;
    const opts={x,y:y-(finished?13:giant?size*.32:24),action:act,frame,size,facing};
    const outfit=!finished&&p.power>=6&&window.GNAdventureReactions;
    if(!low&&!dim&&!still)motionFX(c,p,x,y,t,facing);
    if(finished)star(c,x,y-30,5);
    if(own&&!finished){
      const rim=c.createRadialGradient(x,y-25,6,x,y-25,35);
      rim.addColorStop(0,'#14253b77');rim.addColorStop(1,'#14253b00');
      ball(c,x,y-25,35,rim);
    }
    if(!finished&&(p.flags&32)&&!(p.flags&8)&&(own||p.flags&16)){
      c.save();c.setLineDash([10,5]);c.lineDashOffset=-t*35;
      ball(c,x,y-24,33,null,dark,3.5);ball(c,x,y-24,33,null,mint,2);c.restore();
    }
    if(!finished&&p.power===1)ball(c,x,y-21,31,'#2fc2f544','#a6f8ff',3);
    if(!finished&&(p.power===3||p.power===2)){
      for(let i=0;i<3;i++)star(c,x-(16+i*8)*facing,y-7-6*Math.sin(t*8+i),4.5,p.power===2?'#ffe079':'#efbbff');
    }
    if(outfit)outfit.power(c,p,t,opts,low,still,false);
    let shown=false;
    if(art&&fallback[phase]&&motion&&motion.drawAdventure){
      // Start low, reach forward, then take the load on the overhead
      // frames. The same atlas timings apply to every animal and style.
      const lift=!still&&phase==='carry'&&elapsed<180;
      const pose=lift&&elapsed<55?'duck':lift&&elapsed<110?'push':phase;
      const ms=lift?(elapsed<55?190:elapsed<110?90:2.55*(elapsed-110)):elapsed;
      shown=motion.drawAdventure(c,art,pose,opts,ms,still);
    }
    if(!shown&&motion&&art)shown=motion.draw(c,art,opts);
    if(!shown){
      if(art&&art.complete&&art.naturalWidth){
        const scale=(finished?24:giant?61:48)/Math.max(art.naturalWidth,art.naturalHeight);
        const relative=motion&&motion.iconScale?motion.iconScale(art):1;
        c.save();c.translate(x,y);c.scale(relative*facing,1);
        c.drawImage(art,-art.naturalWidth*scale/2,-art.naturalHeight*scale,art.naturalWidth*scale,art.naturalHeight*scale);
        c.restore();
      }else{
        ball(c,x,opts.y,finished?10:19,'#fff0bf','#734123',2);
        paw(c,x,opts.y,'#734123',finished?.62:1.15);
      }
    }
    if(outfit)outfit.power(c,p,t,opts,low,still,true);
    // Keep the sparkle just outside the face. Eye positions differ across
    // the three illustrated styles and custom portraits.
    if(!dim&&!finished&&(p.flags&A.DISCOVERY)){
      const light=low||still?1:.84+.16*Math.sin(t*20);
      spark(c,x+facing*size*.30,opts.y-8,6*light,'#ffed74','#874f15');
      spark(c,x+facing*size*.36,opts.y-16,3,cream,'#9b591e');
    }
    if(!finished&&(p.flags&64))gift(c,x+facing*20,y-23,5,t);
    c.restore();
  }
  // The helper count and the duration of an active shield are separate.
  // A bright pip means that a distinct teammate has already contributed.
  function aid(c,b,s,x,y){
    const full=b.guardUntil>s.t,alarmOn=b.warning||b.charging;
    const need=Math.max(1,b.needed||1),got=b.helpers||0;
    if(!full&&!alarmOn)return;
    const step=Math.min(12,70/need),span=step*need;
    box(c,x-17,y-14,36+span,28,14,dark,full?mint:cream,1.8);
    c.save();c.translate(x,y);
    draw(c,'M-10 -7L0 -11L10 -7Q11 5 0 11Q-11 5 -10 -7Z',full?mint:'#59768c',cream,1.6);
    if(b.stage===3)draw(c,'M2 -8L-5 1H-1L-2 8L6 -2H2Z','#ffde62',dark,1.2);
    else paw(c,0,-1,full?dark:cream,.53);
    c.restore();
    for(let i=0;i<need;i++)ball(c,x+13+(i+.5)*step,y,Math.min(4.3,step*.38),i<got?mint:'#354458',cream,1);
    if(full){
      const fill=clamp((b.guardUntil-s.t)/2.2,0,1);
      box(c,x+11,y+7,span+4,3,1.5,'#60728b');
      box(c,x+11,y+7,(span+4)*fill,3,1.5,mint);
    }
  }
  function hostileOverlay(c,foes,t,theme){
    for(const f of foes){
      const x=f.x,y=f.y,k=f.kind;
      if(f.loot){
        c.save();c.translate(x-19*f.dir,y-29);c.scale(.64,.64);
        gift(c,0,0,f.loot,0,theme);c.restore();
      }
      if(f.ice)continue;
      if(f.shell){
        arrow(c,x+24*f.dir,y-13,f.dir<0?Math.PI:0,mint,.65);continue;
      }
      if(f.phase==='warn'){
        const bounce=Math.sin(t*12)*3;
        if(k==='bee'||k==='bird'||k==='frog'||k==='crab'){
          const angle=k==='crab'?f.dir>0?0:Math.PI:k==='frog'?-Math.PI/2:Math.PI/2;
          arrow(c,x+Math.cos(angle)*33,y-15+Math.sin(angle)*(33+bounce),angle,warning,.77);
        }else{
          danger(c,x,y-48+bounce,.92);
        }
      }
      if(k==='puff'&&f.phase==='active'){
        c.save();c.translate(x,y-43);
        draw(c,'M-16 5L-11 -6L-5 1L0 -11L6 0L12 -8L16 5Z',warning,alarm,2);c.restore();
      }
    }
  }
  // Short charged action guide for the phone owner. Check the same reach,
  // direction and switch choice as bossPush on the TV.
  function aim(c,p,b,l){
    if(!p||!p.charge||!b||b.id===5||b.id===2&&!(p.flags&64))return;
    const n=b.id,a=p.charge;
    let x=b.x,y=b.y,reach=[0,116+a*16,200+a*300,100+a*125,300+a*235][n];
    if(n===3){
      const candidates=[110,320,704,915].filter((_,i)=>!(b.switches&(1<<i)));
      if(!candidates.length||p.y<=204)return;
      x=candidates.sort((u,w)=>Math.abs(p.x-u)-Math.abs(p.x-w))[0];y=352;
    }
    const distance=n===3?Math.abs(p.x-x):Math.hypot(p.x-x,p.y-y);
    const facing=n!==4||distance<=115||p.facing*(x-p.x)>0;
    const ready=distance<=reach&&facing;
    const targetX=p.x+(x-p.x)*Math.min(1,reach/Math.max(distance,1));
    const tint=ready?mint:'#ffce7a';
    c.save();c.translate(-l,0);c.setLineDash([5,5]);
    c.beginPath();c.moveTo(p.x,p.y-18);
    const tipY=y-(n===3?10:36);
    c.quadraticCurveTo((p.x+targetX)*.5,Math.min(p.y-28,tipY)-(n===2?66:18),targetX,tipY);
    path(c,null,dark,4);path(c,null,tint,2);c.setLineDash([]);
    ball(c,x,tipY,16,null,dark,4);ball(c,x,tipY,16,null,tint,2.4);
    if(ready)ball(c,x,tipY,4,mint,dark);
    c.restore();
  }
  function hudTop(v){
    return v.id?80:v.sky?34-v.sky:19;
  }
  function bossBars(c,s,v){
    const b=s.boss,x=v.width/2;
    const y=hudTop(v);
    const left=x-103,hp=clamp(b.hp/b.max,0,1),alert=b.warning||b.charging;
    const fill=hp<=.4?warning:'#ffb854';
    box(c,left,y-9,206,18,9,dark,alert?'#ff876e':cream,1.7);
    if(hp>0){
      box(c,left+3,y-6,200*hp,12,6,fill);
      box(c,left+4,y-5,Math.max(1,200*hp-2),3,1.5,'#ffefadac');
    }
    for(let i=1;i<b.max;i++)tile(c,left+3+i*200/b.max,y-6,1,12,'#7136598c');
    // A flame grows with the phase. Alert and shield can coexist.
    for(let i=(b.stage||1)-1;i>=0;i--)danger(c,left-18-i*15,y,i===0?1.16:.78);
    aid(c,b,s,x+128,y);
  }
  // The pursuing object has one finite collision band. The long wake is
  // translucent and sits behind the course so it cannot look like a wall.
  function pursuitBody(c,k,t,sea){
    const h=Math.sin(t*6);
    if(k==='snow'||k==='forest'||k==='candy'){
      const snow=k==='snow',log=k==='forest';
      c.rotate(t*4.8);
      const rim=snow?'#74acce':log?'#673649':'#a02d56';
      ball(c,0,0,42,snow?'#a7e0ff':log?'#8e5340':'#fc7a95',dark,3);
      for(let i=0;i<12;i++){
        c.rotate(Math.PI/6);
        if(log){
          box(c,-7,32,15,12,2,'#835034',rim,2);
          tile(c,-5,38,8,2,'#dc9060');
        }else ball(c,0,35,7,snow?'#c7eaff':cream,rim,1.5);
      }
      ball(c,0,0,34,snow?'#f0feff':log?'#ffca83':'#ffcca6',rim,2);
      if(snow){
        for(let i=0;i<6;i++){
          c.rotate(Math.PI/3);
          draw(c,'M0 0V-26M-8 -16L0 -11L8 -16',null,'#83c9ed',3);
        }
      }else if(log){
        for(let i=0;i<3;i++)ball(c,0,0,8+8*i,null,'#ae633b',2);
        draw(c,'M0 -33L-2 -27L4 -21L3 -14M28 17L18 17L12 11',null,rim,3);
        draw(c,'M-11 -34Q-17 -42 -32 -43Q-25 -28 -11 -34','#89ce5c','#255544',2);
      }else{
        draw(c,'M0 0Q14 0 6 12Q-1 19 -13 7Q-25 -15 -1 -22Q28 -25 26 9Q23 27 0 33',null,'#e4527a',8);
        ball(c,0,0,5,'#fff2e0');
      }
    }else if(k==='beach'||k==='lava'){
      const water=k==='beach';
      const wave=water?'#2399d8':'#ed5130',crest=water?'#91f2ff':'#ffb733';
      draw(c,'M-83 43Q-50 28 -35 -9C-21 -55 32 -57 37 -12Q32 -22 17 -17Q-3 0 36 31L37 42Z',wave,dark,3);
      draw(c,'M-66 37Q-38 24 -27 -5Q-9 -48 28 -22Q4 -28 -2 0Q-4 20 21 39Q-21 26 -66 37',crest);
      draw(c,'M-39 32Q-20 22 -16 0Q-19 26 1 34',null,cream,4);
      for(let i=0;i<7;i++)ball(c,-19+i*8,-31-Math.sin(i*.7)*10+h*2,6,water?cream:'#ffdc75');
      if(water)ball(c,28,-8,5,cream);
      else for(let i=0;i<4;i++)ball(c,6+i*9,21+8*Math.sin(t*9+i),4,'#ffdb5b');
    }else if(k==='sky'){
      for(let j=0;j<6;j++){
        const x=Math.sin(t*6+j)*7,y=36-14*j,r=10+6*j;
        ball(c,x,y,r,j%2?'#7b79c3':'#b3cded','#393266',2,10);
        ball(c,x,y-4,r-5,'#64488d',null,0,4);
        ball(c,(r-4)*Math.cos(t*10+j),y+3,5,cream,null,0,2);
      }
      draw(c,'M-9 -27L-16 -9H-4L-9 9L14 -14H3L9 -27Z','#ffed83','#733e72',2);
    }else if(k==='stars'){
      c.rotate(t*2);
      ball(c,0,0,40,'#5d43a9','#ffc6ee',3);
      for(let i=0;i<6;i++){
        c.rotate(Math.PI/3);
        draw(c,'M-13 0Q-19 -29 28 -38Q-1 -19 5 0Z',i%2?'#cb96f7':'#82def1');
      }
      ball(c,0,0,20,'#251333','#f3d6ff',4);
    }else if(k==='factory'){
      c.translate(0,4*h);
      draw(c,'M-104 -62L-54 -62L-49 -20H-12V11H-74L-84 -30H-104Z','#9599b4',dark,3);
      draw(c,'M-96 -51L-63 -52L-57 -3H-24',null,'#eae5de',4);
      ball(c,-58,-5,16,'#da7838',dark,3);ball(c,-58,-5,8,'#8e4a3f',dark,3);
      box(c,-30,-32,49,59,10,'#b77845',dark,3);
      box(c,-13,-40,48,79,10,'#ffbf49',dark,3);
      for(let i=0;i<4;i++)draw(c,'M-11 '+(-34+i*18)+'l25 10l-25 4Z',dark);
      box(c,26,-31,12,62,5,'#ff655c',alarm,3);
      ball(c,-8,-8,4,cream);
    }
    if(sea)ball(c,-28,-26,4,'#fffefc',dark,1.5);
  }
  let eventPixels;
  function pursuit(c,z,t,theme,top){
    if(!z||z.phase==='end')return;
    const pix=theme==='pixel',active=z.phase==='run';
    c.save();c.translate(z.x,z.y);
    if(!top){
      c.globalAlpha=active?1:.62;
      if(pix){
        if(!eventPixels){
          const el=document.createElement('canvas');el.width=56;el.height=47;
          eventPixels=el.getContext('2d');eventPixels.scale(1/3,1/3);eventPixels.translate(111,76);
        }
        eventPixels.clearRect(-111,-76,168,141);
        pursuitBody(eventPixels,z.kind,t,false);
        c.imageSmoothingEnabled=false;c.drawImage(eventPixels.canvas,-111,-35,168,141);
      }else{c.translate(0,41);pursuitBody(c,z.kind,t,theme==='seaside');}
    }else{
      tile(c,-39,-2,78,5,alarm);
      for(let j=0;j<4;j++)tile(c,-37+j*20,-1,14,3,'#ff9576');
      for(const dir of [-1,1])for(let j=0;j<5;j++)tile(c,39*dir-2,j*17,4,11,warning);
      arrow(c,0,-17-3*Math.sin(t*10),-Math.PI/2,mint,.94);
    }
    c.restore();
  }
  function crystalBar(c,m,s,v){
    if(!m.stars||!m.stars.length)return;
    const u=v.id?55:v.width/2-250,y=hudTop(v);
    box(c,u-42,y-13,84,26,12,dark,'#fffbe094',1.7);
    m.stars.forEach((o,i)=>{
      const x=u+24*(i-1),lit=s.off.has('s'+i);
      c.save();c.translate(x,y);
      draw(c,'M-9 -2L-5 -8H5L9 -2L0 9Z',lit?'#64f4fb':'#3a4765',lit?'#fff3bb':'#b7bfd2',1.5);
      if(lit)draw(c,'M-4 -7L0 7L6 -1L1 -2Z','#a68bff');
      c.restore();
    });
  }
  function chaseHUD(c,z,s,v){
    if(!z||z.phase==='end'||s.remaining)return;
    const u=v.width/2,y=hudTop(v)+(v.id?0:35);
    const x=z.x-v.left;
    if(z.phase==='run'&&(x< -540||x>v.width+100))return;
    box(c,u-46,y-14,92,28,14,alarm,'#ffcb78',1.7);
    danger(c,u-26,y,.95);
    const phase=v.low||reduce.matches?0:Math.floor(s.t*6)%3;
    for(let i=0;i<3;i++)arrow(c,u-3+i*15,y,0,i===phase?'#fff9dd':'#ffac5f',.76);
    if(x<0||x>v.width)arrow(c,clamp(x,21,v.width-21),z.y-54,x<0?Math.PI:0,warning,1);
  }
  // Distinct colours for a player's locator and a teammate asking for help.
  // Keep these out of the two mobile control zones and out of the roster.
  function rimCues(c,s,v){
    const w=v.width,me=v.id&&s.players.find(p=>p.id===v.id);
    for(const side of [-1,1]){
      let target=null,dist=Infinity;
      for(const p of s.players){
        if(p.flags&2049)continue;
        const owner=me===p,found=owner||p.flags&16,rescue=v.id&&p.flags&8;
        if(!found&&!rescue)continue;
        const gap=side<0?v.left-p.x:p.x-v.left-w;
        if(gap<20||!found&&gap>332)continue;
        const rank=owner?-2:found?-1:gap;
        if(rank<dist){dist=rank;target=p;}
      }
      if(target){
        const x=side<0?31:w-31,y=clamp(target.y-28,136,v.id?202:327);
        const help=target.flags&8;
        ball(c,x,y,19,dark,help?'#96ffff':'#ffed80',2);
        arrow(c,x,y,side<0?Math.PI:0,help?mint:'#ffed80',.85);
        if(help){
          ball(c,x,y-19,10,'#37b0cc',cream,2);
          draw(c,'M'+x+' '+(y-24)+'v10m-5 -5h10',null,cream,3);
        }
      }
    }
  }
  function footfall(c,r,world,t){
    const p=r.p;
    if(p.flags&2061||r.y<100||p.ground<0||Math.abs(p.vy||0)>8)return;
    const dash=p.flags&768;
    if(!dash&&p.pose!=='land')return;
    const x=r.x,y=r.y,d=p.facing<0?1:-1;
    c.save();c.translate(x,y);c.scale(d,1);
    for(let j=0;j<3;j++){
      const f=(t*3+j/3)%1;
      c.globalAlpha=1-f;c.save();
      c.translate(8+29*f,-2-(18+3*j)*4*f*(1-f));c.rotate(-3*f);
      if(world==='forest')ball(c,0,0,5,'#b8e766','#356140',1.2,2);
      else if(world==='beach'||world==='snow')ball(c,0,0,3.5,world==='beach'?'#83f3f8':cream,'#439fbc',1);
      else box(c,-4,-1,8,3,1,land[world][0],land[world][5],1);
      c.restore();
    }
    c.restore();
  }
  function timer(c,x,y,left){
    const urgent=left<=3;
    box(c,x-4,y-20,8,6,2,cream,dark,1.5);
    ball(c,x,y,15,dark,cream,1.7);
    const angle=-Math.PI*.5;
    c.beginPath();c.moveTo(x,y);c.arc(x,y,12,angle,angle+tau*clamp(left/8,0,1));
    path(c,urgent?warning:mint);
    ball(c,x,y,2.5,cream,dark,1.2);
  }
  function courseHUD(c,s,v) {
    const m=s.map,w=v.width,mid=w/2,wait=s.remaining,y=hudTop(v);
    if(!v.id){
      const width=317,start=(w-width)/2;
      const place=x=>start+width*clamp((x-736)/Math.max(m.end-736,1),0,1);
      box(c,start-14,y-11,width+28,22,10,'#132e46d6','#fff5cfa3',1.5);
      box(c,start,y-2,width,4,2,'#fff9e18c');
      let top=start;
      for(const p of s.players)if(!p.resting)top=Math.max(top,place(p.x));
      if(top>start)box(c,start,y-2,top-start,4,2,'#4ecfaa');
      for(const f of m.flags.slice(1))ball(c,place(f.x),y,6,'#ffcf6c',dark);
      for(const p of s.players)if(!p.resting)ball(c,place(p.x),y,4,'#92fbdc',dark,1.2);
      star(c,start+width,y,9);
    }
    if(wait)timer(c,v.id?mid:mid+280,y,wait);
    if(s.nextFlag==null)return;
    const u=s.nextFlag-v.left;
    if(u>36&&u<w-36)return;
    const goal=s.nextFlag>=m.end;
    const x=v.id?(u<36?137:w-48):mid+(u<36?-319:222),d=u<36?-1:1;
    const tint=goal?'#ffda5a':mint;
    box(c,x-28,y-13,56,26,13,dark,'#fcfbe4af',1.5);
    c.save();c.translate(x-d*11,y);
    if(goal)star(c,0,0,10,tint);
    else{
      draw(c,'M-6 -8L9 -7L6 -3L9 1L-6 0Z',tint);
      draw(c,'M-6 -9V9',null,cream,2.3);
    }
    c.restore();
    arrow(c,x+d*12,y,d<0?Math.PI:0,tint,.76);
  }
  // The TV shows quick reactions without spelling them out across the
  // field. Phone speech bubbles keep the original player-selected phrase.
  function reaction(c,id,x,y){
    c.save();c.translate(x,y);
    const line='#253047';
    if(id===1){
      ball(c,0,0,7,'#fa6554',line,1.4);
      draw(c,'M0 -4V4M-4 0H4',null,cream,2.8);
    }else if(id===2){
      ball(c,0,0,7,'#9cfff0',line,1.5);
      draw(c,'M-2 -3V3M2 -3V3',null,line,2.4);
    }else if(id===3){
      arrow(c,-5,0,0,'#55db9c',.65);arrow(c,3,0,0,'#55db9c',.65);
    }else if(id===4){
      paw(c,-6,2,line,.51);arrow(c,5,0,-Math.PI/2,'#ffc95c',.66);
    }else if(id===5){
      arrow(c,-6,0,-Math.PI/2,'#6bf2d2',.64);arrow(c,6,0,-Math.PI/2,'#fca550',.64);
    }else if(id===6){
      draw(c,'M0 7C-17 -3 -6 -12 0 -5C6 -12 17 -3 0 7Z','#ff6176','#96305a',1.4);
    }else if(id===7||id===9||id===10){
      ball(c,0,0,7.5,id===7?'#ff9977':'#ffdb64',line,1.2);
      if(id===7)draw(c,'M-5 -4L-2 -2M5 -4L2 -2M-3 4Q0 1 3 4',null,line,1.6);
      else if(id===9){
        draw(c,'M-5 -1L-2 -3M5 -1L2 -3M-2 4Q0 1 2 4',null,line,1.5);
        ball(c,5,2,1.6,'#32b3f5');
      }else{
        draw(c,'M-5 -1L-4 -3L-2 -1M5 -1L4 -3L2 -1',null,line,1.4);
        draw(c,'M-4 1H4Q0 10 -4 1Z',line);
      }
    }else if(id===8){
      paw(c,0,0,line,.59);
      ball(c,0,0,7.5,null,warning,1.7);draw(c,'M-5 5L5 -5',null,warning,2);
    }else if(id===11){
      draw(c,'M-7 0A7 7 0 1 1 -5 5',null,line,2.5);
      draw(c,'M-11 -4L-7 2L-2 -4Z',line);
    }else{
      draw(c,'M2 -8L-6 2H-1L-2 8L6 -2H1Z','#fbaa34','#934925',1.6);
    }
    c.restore();
  }
  // Canvas can condense the complete name a little. Only shorten names that
  // would become unreadable, using the actual space left after badge placement.
  const clippedNames=new Map();
  let segmenter;
  function fitName(c,name,natural,space) {
    if(natural*.7<=space)return name;
    const key=c.font+'|'+natural+'|'+Math.floor(space)+'|'+name;
    if(clippedNames.has(key))return clippedNames.get(key);
    if(!segmenter&&typeof Intl!=='undefined'&&Intl.Segmenter)segmenter=new Intl.Segmenter();
    const letters=segmenter?Array.from(segmenter.segment(name),s=>s.segment):Array.from(name);
    if(letters.length<2)return name;
    let lo=1, hi=letters.length;
    while(lo+1<hi){
      const mid=(lo+hi)>>1;
      if(c.measureText(letters.slice(0,mid).join('')+'…').width*.7<=space)lo=mid;
      else hi=mid;
    }
    const text=letters.slice(0,lo).join('')+'…';
    if(clippedNames.size>=128)clippedNames.clear();
    clippedNames.set(key,text);
    return text;
  }
  function labels(c,rows,v,s,field,paintActors) {
    const {map:m,boss,off,time}=s, {width,left}=v;
    const me=v.id&&rows.find(r=>r.p.id===v.id), mode=v.names||(v.id?'focus':'all');
    const blocks=[], badges=[], marks=[];
    // Protect the visible surface, not an entire column of sky above it.
    // Keep these intervals sorted so placement can stop at the nearest gap.
    function reserve(x,y,w,h){
      if(x+w<0||x>width)return;
      let i=blocks.length;
      while(i&&blocks[i-1].x>x)i--;
      blocks.splice(i,0,{x,y,right:x+w,bottom:y+h});
    }
    if(v.id){
      reserve(0,0,width,57);
      if(!boss&&m.stars)reserve(9,64,90,30);
      if(s.remaining&&!boss)reserve(width/2-20,59,40,39);
      if(boss)reserve(width/2-242,60,521,51);
      reserve(0,236,width*.24,188);
      reserve(width*.74,300,width*.26,124);
      if(!boss)reserve(width*.84,208,width*.086,80);
      if(me&&me.p.pack)reserve(width*.16,166,width*.11,87);
    }else if(!v.sky)reserve(width/2-180,6,360,40);

    if(!boss){
      reserve(v.id?width-79:width/2+191,hudTop(v)-16,62,32);
      if(v.id&&s.nextFlag-left<36)reserve(106,64,62,32);
    }
    // Use the same moving geometry and pickup masks as the world pass.
    m.blocks.forEach((b,i)=>{
      const x=surfaceLeft(b,time)-left;
      if(x+b.w<0||x>width||!exposed(b,i,off))return;
      const y=A.yOf(b,time);
      const height=b.type==='bell'?45:b.type==='wall'?96:
        little.has(b.type)||b.y<265&&['wind','spring','belt'].includes(b.type)?32:b.type==='bridge'?20:460-y;
      reserve(x-2,Math.min(y,y+(b.drop||0))-2,b.w+4,height+Math.abs(b.drop||0));
      if(b.type==='spring')reserve(x+21,y-18,81,18);
    });
    for(const {o,gone} of field.coins)if(!gone)reserve(o.x-left-11,o.y-13,22,26);
    for(const o of field.crystals)reserve(o.x-left-20,o.y-23,40,46);
    for(const o of field.support)reserve(o.x-left,o.y-2,o.w,22);
    for(const o of field.secrets)reserve(o.x-left-46,o.y-93,92,92);
    if(field.hazards)reserve(field.hazards.x-left-43,236,86,129);
    if(field.special)reserve(width/2-48,hudTop(v)+(v.id?0:35)-16,96,32);
    m.gifts.forEach((o,i)=>{if(!off.has('g'+i))reserve(o.x-left-18,o.y-22,36,44);});
    for(const f of field.foes)reserve(f.x-left-25,f.y-50,50,55);
    for(const f of m.flags)reserve(f.x-left-7,f.y-77,46,42);
    if(!boss){
      reserve(38-left,172,56,100);
      reserve(m.end-left-98,159,196,90);
      for(const d of [-1,1])reserve(m.end-left+78*d-14,246,28,86);
    }else{
      const x=boss.x-left, half=boss.id===4?103:boss.id===3?74:65;
      reserve(x-half,boss.y-95,half*2,105);
      if(boss.warning||boss.id===1||boss.id===2||boss.id===4)reserve(x-42,boss.y-131,84,43);
      if(boss.wave)for(const d of [-1,1])reserve(boss.origin+d*boss.wave-left-22,320,44,36);
      if(boss.id===3)for(const tx of [110,320,704,915])reserve(tx-left-31,333,62,22);
    }
    for(const r of rows){
      const {p,x,y}=r;
      r.own=r===me;
      r.found=!!(p.flags&16);
      r.hero=r.own||r.found;
      r.speech=A.chats[p.say];
      const relevant=!v.id||me&&Math.abs(x-me.x)<100&&Math.abs(y-me.y)<72;
      r.near=!!(boss&&boss.bait&&boss.bait===p.id)||relevant&&((p.flags&142)||['rescue','push','toss','escape','hit'].includes(p.pose));
      r.priority=r.speech?5:r.found?4:r.own?3:r.near?2:1;
      const half=(p.flags&2048)?13:p.power===8?34:(p.flags&8)?32:r.own?26:23;
      r.head=y-((p.flags&2048)?34:(p.flags&8)?55:p.power===8?65:r.own?50:49);
      reserve(x-half,r.head,half*2,y-r.head+4);
    }
    // Search only within a short leader's reach. A crowded badge can yield
    // space, but can never jump to the other side of the screen.
    function place(r,w,h,important){
      const edge=w/2+2, top=h/2+2, x=r.x;
      const base=r.head-h/2-(r.hero?6:4);
      const limit=r.speech?50:important?40:r.near?29:19;
      let best=Infinity, result;
      function line(y){
        if(y<top||y>423-top)return;
        let start=edge;
        const end=Math.min(width-edge,x+edge+limit);
        function gap(right){
          if(start>right)return;
          const cx=clamp(x,start,right);
          const dx=Math.abs(cx-x), dy=Math.abs(y-base);
          const cost=dx+dy*1.12;
          if(cost>=best||Math.max(0,dx-w/2)**2+dy*dy>limit*limit)return;
          if(!important&&dx>Math.min(w/2+12,32)&&!(r.p.flags&2))return;
          best=cost;result={x:cx,y,w,h};
        }
        for(const b of blocks){
          if(b.x-edge>end)break;
          if(b.bottom+top<=y||b.y-top>=y)continue;
          gap(b.x-edge);
          start=Math.max(start,b.right+edge);
          if(start>end)return;
        }
        gap(end);
      }
      line(base);
      if(important&&best>3)line(base+2);
      if(best>8)line(base-8);
      if(best>18)line(base-18);
      if(important&&best>28)line(base-31);
      if(best>18&&(important||r.p.flags&6)){
        line(base+14);
        if(important&&best>32)line(base+30);
        if(!result&&r.speech)line(base+41);
      }
      if(!result)return null;
      reserve(result.x-w/2,result.y-h/2,w,h);
      marks.push(result);
      return result;
    }
    const order=rows.slice().sort((a,b)=>b.priority-a.priority||a.y-b.y||a.x-b.x);
    for(const r of order){
      const {p,x,hero,speech}=r;
      if(x<0||x>width||p.flags&2048&&!hero&&!speech)continue;
      const showName=r.found||mode!=='off'&&(hero||speech||r.near||mode==='all');
      const size=hero?14:12;
      const name=showName?String(p.name||''):'';
      const alert=!!(p.flags&128), charge=p.charge>0;
      const icon=!!(speech&&!v.id);
      if(!name&&!speech&&!charge&&!alert&&!hero)continue;
      // Speech replaces the usual name when only one line fits. A locator
      // and charge gauge remain useful even when names are turned off.
      const strong=!!(hero||speech||alert);
      const pad=alert?16:0;
      let text=name, mark=null, wrap=0;
      if(name){
        c.font='900 '+size+'px'+font;
        const natural=c.measureText(name).width;
        const nameW=Math.min(hero?109:73,Math.ceil(natural)+(hero?12:7))+pad;
        const w=speech?Math.max(nameW,icon?30:speech.length*13+11):nameW;
        mark=place(r,w,(hero?16:15)+(icon?20:speech?18:0),strong);
        // The bottom of the three starting tiers is only 66 px below a
        // platform. Use a foot label on its solid foundation in this case.
        if(!mark&&!v.id&&!boss&&!speech&&!alert&&r.y===352&&p.x<868&&p.ground===0){
          let room=Math.min(w,x*2-4,(width-x)*2-4);
          for(const a of marks)if(Math.abs(a.y-376)<18)room=Math.min(room,2*Math.abs(a.x-x)-a.w-3);
          if(room>=Math.min(w,42)){
            mark={x,y:376,w:room,h:16,foot:true};
            marks.push(mark);
          }
        }
        if(mark)text=fitName(c,name,natural,mark.w-pad-5);
      }
      if(!mark&&(speech||alert)){
        text='';
        mark=place(r,(icon?30:speech?speech.length*13+11:0)+pad,icon?20:18,true);
        if(!mark&&speech&&!icon)mark=place(r,speech.length*11+6+pad,16,true);
        if(!mark&&speech&&!icon){
          wrap=Math.ceil(speech.length/2);
          mark=place(r,wrap*12+7+pad,30,true);
        }
      }
      if(!mark&&!hero&&!alert&&!charge)continue;
      badges.push({r,mark,text,size,pad,charge,wrap});
    }
    // A small cue lives directly on the actor. Connectors go behind the
    // sprites and cannot cross a face, even during a carry.
    for(const {r,mark} of badges){
      const {x,head:y,hero}=r;
      if(mark&&!mark.foot){
        const dx=clamp(x-mark.x,5-mark.w/2,mark.w/2-5);
        const sx=mark.x+dx, sy=mark.y+mark.h/2;
        const targetY=y+(r.p.flags&2?9:0);
        if(Math.abs(sx-x)>4||Math.abs(sy-targetY)>10){
          const length=Math.hypot(x-sx,targetY-sy), scale=Math.min(1,16/length);
          c.beginPath();c.moveTo(sx,sy);c.lineTo(sx+(x-sx)*scale,sy+(targetY-sy)*scale);
          path(c,null,'#152941b8',2.5);
          path(c,null,hero?'#ffdb53':'#e5efffcb',1.2);
        }
      }
      if(hero){
        const carried=r.p.flags&2;
        const ax=carried?x+(x>width-32?-25:25):x, ay=carried?y+15:y;
        c.beginPath();c.moveTo(ax-6,ay-7);c.lineTo(ax+6,ay-7);c.lineTo(ax,ay);c.closePath();
        path(c,'#ffdf51',dark,1.6);
      }
    }
    paintActors();
    for(const {r,mark,text,size,pad,charge,wrap} of badges){
      const {p,hero,speech}=r;
      if(charge){
        // Attached to the feet, independent of badge visibility.
        box(c,r.x-15,r.y-4,30,5,2,dark);
        box(c,r.x-14,r.y-3,Math.max(1,28*p.charge),3,1,p.charge>.87?'#ff7541':'#ffdf62');
      }
      if(!mark)continue;
      const {x,y,w,h}=mark, l=x-w/2, t=y-h/2;
      const baseline=y+(text&&speech?v.id?9:10:0);
      if(mark.foot)box(c,l,t,w,h,7,'#1932459e');
      if(hero||speech||pad){
        box(c,l,t,w,h,8,hero?'#ffe374':'#14273be8',hero?'#603920':dark,1.3);
      }
      if(pad)arrow(c,l+8,baseline,0,'#ff8054',.59);
      if(text){
        if(!hero&&!speech&&!pad){
          const motion=Math.min(1,(Math.abs(p.vx||0)+Math.abs(p.vy||0))/190);
          c.globalAlpha=(p.flags&1) ? .46 : .94-.21*motion;
          c.font='900 '+size+'px'+font;
          c.strokeStyle='#102137';c.lineWidth=3.4;
          c.strokeText(text,x,baseline,w-5);
        }
        label(c,text,x+pad/2,baseline,size,hero?'#352610':'#fffef4',w-pad-5);
        c.globalAlpha=1;
      }
      if(speech){
        const dx=text?0:pad;
        if(!v.id){
          box(c,l+dx,t,w-dx,20,8,'#fff8d9',dark,1.3);
          reaction(c,p.say,x+dx/2,t+10);
          continue;
        }
        const height=wrap?h:Math.min(18,h);
        box(c,l+dx,t,w-dx,height,8,'#fff8d9',dark,1.3);
        if(wrap){
          label(c,speech.slice(0,wrap),x+dx/2,t+8,12,dark,w-dx-6);
          label(c,speech.slice(wrap),x+dx/2,t+22,12,dark,w-dx-6);
        }else label(c,speech,x+dx/2,t+height/2,height===18?13:12,dark,w-dx-6);
      }
    }
    return marks;
  }
  function victoryCup(c,x,y,t){
    c.save();c.translate(x,y+Math.sin(t*3)*2);
    const rim='#673927',gold='#ffc84a',shine='#fff3ae';
    const loop='M-26 -28H-43Q-42 -2 -19 -4M26 -28H43Q42 -2 19 -4';
    draw(c,loop,null,rim,9);draw(c,loop,null,gold,5);
    draw(c,'M-6 2H6L8 18L17 23H-17L-8 18Z',gold,rim,2.4);
    box(c,-21,22,42,10,3,'#b46438',rim,2.7);
    box(c,-11,24,22,5,1,gold);
    draw(c,'M-30 -34H30Q25 8 0 9Q-25 8 -30 -34Z',gold,rim,3);
    draw(c,'M-23 -30H-17Q-16 -12 -10 -7Q-19 -9 -23 -30Z',shine);
    draw(c,'M24 -32Q20 -3 3 4Q25 2 28 -32Z','#ee9132');
    box(c,-33,-40,66,9,4,shine,rim,2.6);
    paw(c,0,-14,'#91412c',1.02);
    for(const d of [-1,1]){
      c.save();c.scale(d,1);
      draw(c,'M25 30Q56 28 71 -4',null,dark,5);
      draw(c,'M25 30Q56 28 71 -4',null,gold,2.5);
      for(let i=0;i<4;i++){
        c.save();c.translate(35+i*11,29-i*i*3);c.rotate(-.3-.19*i);
        draw(c,'M0 0Q-12 -5 -7 -16Q4 -10 0 0Q14 -4 15 5Q2 9 0 0Z',gold,rim,1.4);
        c.restore();
      }
      spark(c,59,-28,9+2*Math.sin(t*5),shine,rim);
      spark(c,75,-17,6,cream,rim);
      c.restore();
    }
    c.restore();
  }
  function celebration(c,s,v,t) {
    const show=s.show, w=Math.min(400,v.width-30), x=v.width/2;
    if(!v.low&&!reduce.matches)for(let i=0;i<51;i++){
      c.fillStyle=['#ffdc40','#ff8c75','#9dffd2','#74e8ff'][i%4];
      c.fillRect((i*137+Math.cos(t*5+i)*16)%v.width,(i*59+t*144)%(424+(v.sky||0))-(v.sky||0),5,11);
    }
    if(!v.id){
      victoryCup(c,x,Math.max(12,96-(v.sky||0)*.65),t);
      return;
    }
    // Personal recap only. The shared stage stays clear for the group.
    box(c,x-w/2,109,w,183,24,'#112d43ed','#ffdc84',4);
    star(c,x,106,23);
    label(c,show.title,x,144,25,'#ffed9c',w-30);
    label(c,show.first?'領先過關 · '+show.first:'全隊合作成功',x,176,18,'white',w-40);
    show.awards.slice(0,3).forEach((s,i)=>label(c,s,x,204+i*22,15,'#afffee',w-30));
  }
  window.GNAdventureArt=function(c,s,v){
    const theme=themeName();
    const m=s.map, w=v.width, l=v.left, low=v.low, clock=low?0:s.t;
    const W=window.GNAdventureWorld;
    const special=W&&W.special&&!s.boss?W.special(m,s.time,s.off):null;
    c.save();c.textBaseline='middle';c.textAlign='center';c.lineJoin=c.lineCap='round';
    c.save();c.translate(0,-(v.sky||0));c.scale(w/1024,1+(v.sky||0)/424);
    window.GNAdventureBackdrop(c,m.world,l,clock,low,theme,special,s.players,w);
    c.restore();
    c.save();c.translate(-l,0);
    const visible=(x,margin=35)=>x>=l-margin&&x<=l+w+margin;
    if(m.fields)for(const u of m.fields)if(visible(u.x,110))liftField(c,u,clock,theme==='pixel');
    if(!s.boss&&l<0)plank(c,m,{type:'land',x:-550,w:550},352,land[m.world],clock,theme);
    const end=s.boss?1024:m.end+216;
    if(!s.boss&&l+w>end)plank(c,m,{type:'land',x:end,w:760},332,land[m.world],clock,theme);
    if(s.boss){
      if(l<0)tile(c,l,0,-l,424,'#1a29485d');
      if(l+w>1024)tile(c,1024,0,l+w-1024,424,'#1a29485d');
      for(const dir of [-1,1]){
        c.save();c.translate(dir<0?0:1024,0);c.scale(dir,1);
        box(c,-13,228,18,194,7,land[m.world][4],dark,3);
        for(let j=0;j<6;j++)tile(c,-11,238+j*31,14,8,land[m.world][0]);
        c.restore();
      }
    }
    m.blocks.forEach((b,i)=>{
      if(b.x+b.w+50<l||b.x>l+w+50||!exposed(b,i,s.off))return;
      if(b.type==='bell'){chime(c,b.x,b.y,s.off.has('r'+i),clock,theme);return;}
      if(b.type==='bridge'){bridge(c,b,b.y,land[m.world]);return;}
      const y=A.yOf(b,s.time);
      if(b.type==='secret'||b.type==='teamBridge'){
        magicPlatform(c,{x:b.x,y,w:b.w,kind:b.type},clock,theme);return;
      }
      if(b.type==='rope'||b.type==='zip'||b.type==='raft'){ride(c,b,y,theme,s.time);return;}
      plank(c,m,b,y,land[m.world],clock,theme,s.time,i,s.players);
    });
    for(const f of m.flags)if(visible(f.x,65))flag(c,f.x,f.y,false,clock,theme);
    if(!s.boss){
      if(visible(m.end,105))gateway(c,m,m.end,332,clock,theme);
      if(visible(66,44)){
        box(c,40,231,51,38,9,'#fbc552','#784222',2.5);
        c.save();c.translate(62,250);
        draw(c,'M-10 -4H1V-11L16 0L1 11V4H-10Z',cream,'#ac6828',1.6);c.restore();
        crest(c,m.world,65,198,23);
      }
    }
    // Every visible interaction is projected once and shared by the paint,
    // label and threat passes. Never recompute a random path inside drawing.
    const coins=coinsForView(s,v,visible),foes=enemies(s,visible);
    const crystals=(m.stars||[]).filter((q,i)=>visible(q.x)&&!s.off.has('s'+i));
    const support=(m.support||[]).filter(o=>o.life>0&&visible(o.x+o.w/2,o.w/2+5));
    const hazards=special&&visible(special.x,156)?special:null;
    const secrets=[];
    (m.secrets||[]).forEach((o,i)=>{
      if(!visible(o.x,77))return;
      const open=s.off.has('h'+i),near=s.players.some(p=>!(p.flags&9)&&(!v.id||p.id===v.id)&&
        Math.abs(p.x-o.x)<142&&Math.abs(p.y-o.y)<88);
      secrets.push(o);
      secretArt(c,o,theme,clock,open,near,s.players.filter(p=>!(p.flags&2061)).length<=1);
    });
    for(const o of support)magicPlatform(c,o,clock,theme);
    if(hazards)pursuit(c,hazards,clock,theme,false);
    for(const {o,dim,gone} of coins){
      if(gone){
        c.save();c.globalAlpha=.63;
        if(theme==='pixel')tile(c,o.x-3,o.y-3,6,6,cream);
        else ball(c,o.x,o.y,3.6,cream,dark,1.3);
        c.restore();
      }else if(o.rare)treasure(c,o.x,o.y,clock,theme,false);
      else{
        c.save();if(dim)c.globalAlpha=.38;
        coin(c,o.x,o.y,clock,theme);c.restore();
      }
    }
    for(const o of crystals)treasure(c,o.x,o.y,clock,theme,true);
    const tried=v.id&&s.players.some(p=>p.id===v.id&&(p.flags&4096));
    m.gifts.forEach((o,i)=>{
      if(visible(o.x)&&!s.off.has('g'+i)&&!(o.personal&&tried))gift(c,o.x,o.y,o.item,clock,theme);
    });
    for(const f of foes)monster(c,f,clock,theme,m);
    if(s.boss)guardian(c,s.boss,clock,s.t,theme);
    c.restore();
    const rows=s.players.filter(p=>visible(p.x,25)&&p.y<446).map(p=>({p,x:p.x-l,y:p.y}));
    rows.sort((a,b)=>Number(a.p.id===v.id)-Number(b.p.id===v.id)||(b.p.flags&2048)-(a.p.flags&2048)||a.y-b.y);
    const field={coins,foes,crystals,support,secrets,hazards,special};
    const marks=labels(c,rows,v,s,field,()=>{
      if(s.boss&&v.id)aim(c,rows.find(r=>r.p.id===v.id)?.p,s.boss,l);
      if(!s.boss&&window.GNAdventureTrajectory)window.GNAdventureTrajectory(c,s,v,rows);
      shadows(c,rows,s,v);
      for(const r of rows){
        const atBoss=s.boss&&Math.abs(r.p.x-s.boss.x)<55&&Math.abs(r.p.y-s.boss.y)<49;
        const dim=v.id&&!r.hero&&!r.speech&&!r.near&&!(r.p.flags&72)&&rows.length>6;
        if(!dim&&!low&&!reduce.matches)footfall(c,r,m.world,clock);
        actor(c,r.p,clock,r.x,r.y,r.p.id===v.id,low,reduce.matches||v.still,
          atBoss&&!r.hero&&r.p.id!==s.boss.bait&&!r.speech&&!(r.p.flags&80)?'behind':dim);
      }
      if(s.boss){
        battleOverlay(c,s,v,clock,theme);
        if(s.boss.guardUntil>s.t){
          for(const r of rows){
            if(r.p.flags&9)continue;
            ball(c,r.x,r.y-23,28,null,'#167889',4);
            ball(c,r.x,r.y-23,28,null,mint,2);
          }
        }
      }else{
        c.save();c.translate(-l,0);
        if(hazards)pursuit(c,hazards,clock,theme,true);
        hostileOverlay(c,foes,clock,theme);
        c.restore();
      }
    });
    for(const e of s.effects){
      if(!visible(e.x))continue;
      const age=s.t-e.t;
      if(!low&&!reduce.matches)burst(c,e.x-l,e.y,age,e.tone);
      c.globalAlpha=clamp((.77-age)*4,0,1);
      const x=clamp(e.x-l,35,w-35),y=clamp(e.y-(low?0:age*52),26,390);
      if(marks.some(a=>Math.abs(a.x-x)<(a.w?a.w/2+41:68)&&Math.abs(a.y-y)<(a.h?a.h/2+11:21))||
         rows.some(r=>Math.abs(r.x-x)<34&&y>r.y-44&&y<r.y+21))continue;
      marks.push({x,y});
      spark(c,x,y,8,e.tone||'#ffeab2',dark);
      if(!low&&!reduce.matches)spark(c,x+8,y-6,4,cream,dark);
    }
    c.globalAlpha=1;
    if(!s.show){
      rimCues(c,s,v);
      if(s.boss)bossBars(c,s,v);
      else{courseHUD(c,s,v);crystalBar(c,m,s,v);chaseHUD(c,special,s,v);}
    }
    if(s.show)celebration(c,s,v,clock);
    c.restore();
  };
})();
