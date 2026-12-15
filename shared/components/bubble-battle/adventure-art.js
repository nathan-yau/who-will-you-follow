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
  function retroGround(c,b,h,colors){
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
      c.globalAlpha=.24;c.fillStyle=bottom;c.fillRect(0,22,w,h);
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
  function gateway(c,m,x,y,clock){
    const colors=land[m.world];
    c.save();c.translate(x,y);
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
  function plank(c,m,b,y,colors,clock,theme) {
    const w=b.w, floating=b.type==='ledge'||b.type==='crumb'||b.type==='lift';
    const h=floating?25:b.type==='wall'?91:460-y;
    const [rim,grass,edge,top,bottom,line]=colors;
    c.save();c.translate(b.x,y);
    if(theme==='pixel')retroGround(c,b,h,colors);
    else if(theme==='seaside')seasideGround(c,b,h,colors);
    else {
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
      for(let x=20;x<w-8;x+=36)label(c,'↕',x,16,16,'white');
    }
    if(b.type==='crumb'){
      box(c,-1,0,w+2,25,7,'#f4a460','#95472d',3);
      for(let x=18;x<w;x+=39) {
        c.beginPath();c.moveTo(x-5,0);c.lineTo(x+1,9);c.lineTo(x-6,15);c.lineTo(x-1,24);
        path(c,null,'#995537',2.6);
      }
      box(c,5,3,w-10,4,2,'#ffe3a8');c.restore();return;
    }
    if(theme==='meadow'){
      if(!floating&&m.world==='forest'){
        for(let x=7;x<w-12;x+=24){
          const length=13+Math.sin(x*7.1)*6;
          ball(c,x+4,length,12,edge);ball(c,x+4,length-3,12,grass);
        }
      }
      box(c,-2,0,w+4,16,8,grass,edge,2.6);
      box(c,1,1,w-2,6,4,rim);
      for(let x=12;x<w-7;x+=27)ball(c,x,10,3,'#fff9c175',null,0,1.5);
    }
    if(b.type==='belt'){
      for(let x=8+(clock*75)%35;x<w-13;x+=35)label(c,'›',x,6,21,'#663827');
    }
    if(b.type==='spring'){
      for(let j=0;j<3;j++)box(c,39+j*3,-10+j*4,44-j*6,5,3,'#eef8ff','#4a6082',1.3);
      box(c,23,-16,77,12,6,'#ff685d','#863650',2);
      label(c,'⌃',61,-6,19,cream);
    }
    if(!floating&&b.type!=='wall'&&b.type!=='belt'){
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
  function gift(c,x,y,id,clock,theme){
    c.save();c.translate(x,y+3*Math.sin(clock*4+x));
    if(id===5){
      ball(c,0,0,13,'#fc5e6d','#82333b',2);
      draw(c,'M0 -10Q-4 -22 11 -20Q10 -12 0 -10','#47ba72','#376c4a');
      ball(c,-4,-5,3,'#ffeada');
    }else{
      const color=['','#38c7ff','#ffb447','#b788fb','#fa7289'][id];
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
    if(isGoal)label(c,'終點',35,22,21,cream);else star(c,14,12,7);
    c.restore();
  }
  function blob(c,x,y,t,theme){
    if(theme!=='meadow'){themedEnemy(c,x,y,t,theme);return;}
    c.save();c.translate(x,y);c.scale(1,1+Math.sin(t*6)*.085);
    ball(c,0,0,19,'#50244739',null,0,4);
    draw(c,'M-19 -6Q-20 -32 0 -32T19 -6Q18 4 8 -1Q0 3 -7 -1Q-19 4 -19 -6','#b86fcc','#54244e',2.5);
    ball(c,-8,-23,4,'#edb2fd');ball(c,7,-14,3,dark);ball(c,-5,-14,3,dark);
    draw(c,'M-10 -20L-3 -18 M5 -18L12 -20 M-2 -8Q1 -11 5 -8',null,dark,2.5);
    c.restore();
  }
  function guardian(c,b,t,now){
    if(b.id===3) [110,320,704,915].forEach((x,i)=>{
      const on=b.switches&(1<<i);
      box(c,x-30,335,60,17,5,on?'#43dda1':'#ffd167',dark,3);
      label(c,on?'✓':String(i+1),x,343,16,dark);
    });
    if(b.wave)for(const dir of [-1,1]){
      const x=b.origin+dir*b.wave;
      ball(c,x,346,18,'#fc875d8c','#ffed9c',3,10);
      star(c,x,337,13,'#ffdf58','#de572b');
    }
    c.save();c.translate(b.x,b.y-42);
    const coat=['','#e693ee','#c37d4c','#f7956a','#60bddd','#99a3b8'][b.id];
    const ink=['','#6c397c','#733937','#8b3731','#265776','#4c4253'][b.id];
    if(b.flash>now)c.globalAlpha=.64;
    if(b.id===2||b.id===3)for(const d of [-1,1]){
      ball(c,36*d,-30,17,coat,ink,4);
      ball(c,36*d,-30,9,b.id===3?'#ffdc87':'#f5b881');
    }
    if(b.id===3)for(let i=-3;i<=3;i++) {
      draw(c,'M0 13 Q'+i*20+' '+(35+Math.cos(i+t*4)*13)+' '+i*21+' 29',null,ink,17);
      ball(c,i*21,29,6,coat);
    }
    if(b.id===4) for(const d of [-1,1]){
      c.save();c.scale(d,1);c.rotate(Math.sin(t*8)*.45);
      draw(c,'M22 4Q70 -26 101 -18Q78 21 37 23Z',coat,ink,4);c.restore();
    }
    if(b.id===5){
      box(c,-46,-43,92,84,16,coat,ink,5);
      for(const d of [-1,1])box(c,d*49-13,-9,26,45,12,coat,ink,4);
      star(c,2,-34,12);
    }else{
      ball(c,0,2,53,coat,ink,4,41+2*Math.sin(t*5));
      ball(c,-23,-22,10,'#ffffff6b',null,0,5);
      if(b.id===2)ball(c,0,18,23,'#ffdb99',null,0,15);
    }
    for(const d of [-1,1]){
      ball(c,d*18,0,6,dark,null,0,9);
      ball(c,d*18-2,-4,2,'white');
      ball(c,d*33,11,8,'#f57579a8',null,0,5);
    }
    if(b.id===4)draw(c,'M-12 7L0 18L12 7Z','#ffc45d',ink);
    else draw(c,'M-8 14Q-5 20 0 14Q5 20 8 14',null,ink,3);
    if(b.warning) {
      ball(c,0,-63,15,'#fa5942',cream,2);label(c,'!',0,-63,21);
    }
    c.restore();
  }
  const fallback={duck:'guard',charge:'guard',push:'kick',toss:'cast',carry:'run',carried:'fall',
    slide:'dodge',drop:'dash',tumble:'hit',bubble:'fall',climb:'jump',land:'idle',walk:'run',
    rescue:'cast',use:'cast',wave:'win',escape:'hit'};
  function actor(c,p,t,x,y,own,low,still) {
    const found=own||!!(p.flags&16), size=own?82:73;
    c.save();
    if(p.flags&1)c.globalAlpha=.42;
    if((p.flags&8)&&p.pose==='bubble'){
      ball(c,x,y-22,32,'#84e9ff77','#f1ffff',2.5);
      ball(c,x-13,y-40,6,'#ffffffc9',null,0,3.5);
    }else if(!(p.flags&4)&&!['jump','climb','drop','tumble','fall','carried','escape'].includes(p.pose)){
      ball(c,x,y+1,22,'#3b23475e',null,0,4.6);
      if(found)ball(c,x,y+1,23,null,'#ffdb4c',2.8,5.5);
    }
    const phase=p.pose||'idle', act=fallback[phase]||phase, facing=p.facing<0?-1:1;
    const motion=window.GNCharacterMotion, art=p.art;
    const frame=motion?motion.frameAt(act,p.anim||0,still||!!(p.flags&1)):0;
    const opts={x,y:y-24,action:act,frame,size,facing};
    if(p.power===1)ball(c,x,y-21,31,'#2fc2f544','#a6f8ff',3);
    if(p.power===3||p.power===2){
      for(let i=0;i<3;i++)star(c,x-(16+i*8)*facing,y-7-6*Math.sin(t*8+i),4.5,p.power===2?'#ffe079':'#efbbff');
    }
    let shown=false;
    if(art&&fallback[phase]&&motion&&motion.drawAdventure)
      shown=motion.drawAdventure(c,art,phase,opts,p.anim,still);
    if(!shown&&motion&&art)shown=motion.draw(c,art,opts);
    if(!shown){
      if(art&&art.complete&&art.naturalWidth){
        const scale=48/Math.max(art.naturalWidth,art.naturalHeight);
        const relative=motion&&motion.iconScale?motion.iconScale(art):1;
        c.save();c.translate(x,y);c.scale(relative*facing,1);
        c.drawImage(art,-art.naturalWidth*scale/2,-art.naturalHeight*scale,art.naturalWidth*scale,art.naturalHeight*scale);
        c.restore();
      }else{ball(c,x,y-22,19,'#fff0bf','#734123',2);label(c,String(p.name||'★').slice(0,1),x,y-22,17,dark);}
    }
    if(p.flags&64)gift(c,x+facing*20,y-23,5,t);
    if(p.pose==='push'||p.pose==='toss')star(c,x+facing*35,y-21,10);
    c.restore();
  }
  function labels(c,rows,v,s,paintActors) {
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
      if(boss)reserve(width/2-125,60,250,51);
      reserve(0,236,width*.24,188);
      reserve(width*.74,300,width*.26,124);
      if(!boss)reserve(width*.84,208,width*.086,80);
      if(me&&me.p.pack)reserve(width*.16,166,width*.11,87);
    }else reserve(width/2-160,6,320,24);

    // Use the same moving geometry and pickup masks as the world pass.
    m.blocks.forEach((b,i)=>{
      const x=b.x-left;
      if(x+b.w<0||x>width||off.has('b'+i))return;
      const y=A.yOf(b,time);
      const height=b.type==='bell'?45:b.type==='wall'?96:
        b.type==='ledge'||b.type==='lift'||b.type==='crumb'?32:b.type==='bridge'?20:460-y;
      reserve(x-2,y-2,b.w+4,height);
      if(b.type==='spring')reserve(x+21,y-18,81,18);
    });
    m.coins.forEach((o,i)=>{if(Math.abs(o.x-left-width/2)<width/2+12&&!off.has('c'+i))reserve(o.x-left-11,o.y-13,22,26);});
    m.gifts.forEach((o,i)=>{if(!off.has('g'+i))reserve(o.x-left-18,o.y-22,36,44);});
    m.foes.forEach((o,i)=>{if(!off.has('e'+i))reserve(A.foeX(o,time)-left-21,o.y-40,42,46);});
    for(const f of m.flags)reserve(f.x-left-7,f.y-77,46,42);
    if(!boss){
      reserve(38-left,172,56,100);
      reserve(m.end-left-98,159,196,90);
      for(const d of [-1,1])reserve(m.end-left+78*d-14,246,28,86);
    }else{
      const x=boss.x-left, half=boss.id===4?103:boss.id===3?74:65;
      reserve(x-half,boss.y-95,half*2,105);
      if(boss.warning)reserve(x-18,boss.y-124,36,39);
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
      r.near=relevant&&((p.flags&142)||['rescue','push','toss','escape','hit'].includes(p.pose));
      r.priority=r.speech?5:r.found?4:r.own?3:r.near?2:1;
      const half=(p.flags&8)?32:r.own?26:23;
      r.head=y-((p.flags&8)?55:r.own?50:49);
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
      if(x<0||x>width)continue;
      const showName=r.found||mode!=='off'&&(hero||speech||r.near||mode==='all');
      const size=hero?14:12;
      const chars=showName?Array.from(p.name||''):[];
      const limit=hero?9:6;
      const name=chars.length>limit?chars.slice(0,limit-1).join('')+'…'+chars.at(-1):chars.join('');
      const alert=!!(p.flags&128), charge=p.charge>0;
      if(!name&&!speech&&!charge&&!alert&&!hero)continue;
      // Speech replaces the usual name when only one line fits. A locator
      // and charge gauge remain useful even when names are turned off.
      const strong=!!(hero||speech||alert);
      const pad=alert?16:0;
      let text=name, mark=null, wrap=0;
      if(name){
        c.font='900 '+size+'px'+font;
        const nameW=Math.min(hero?109:73,Math.ceil(c.measureText(name).width)+(hero?12:7))+pad;
        const w=speech?Math.max(nameW,speech.length*13+11):nameW;
        mark=place(r,w,(hero?16:15)+(speech?18:0),strong);
      }
      if(!mark&&(speech||alert)){
        text='';
        mark=place(r,(speech?speech.length*13+11:0)+pad,18,true);
        if(!mark&&speech)mark=place(r,speech.length*11+6+pad,16,true);
        if(!mark&&speech){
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
      if(mark){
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
      const baseline=y+(text&&speech?9:0);
      if(hero||speech||pad){
        box(c,l,t,w,h,8,hero?'#ffe374':'#14273be8',hero?'#603920':dark,1.3);
      }
      if(pad){ball(c,l+8,baseline,6,'#ef582f',cream,1);label(c,'!',l+8,baseline,11);}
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
  function celebration(c,s,v,t) {
    const show=s.show, w=Math.min(400,v.width-30), x=v.width/2;
    if(!v.low)for(let i=0;i<51;i++){
      c.fillStyle=['#ffdc40','#ff8c75','#9dffd2','#74e8ff'][i%4];
      c.fillRect((i*137+Math.cos(t*5+i)*16)%v.width,(i*59+t*144)%430,5,11);
    }
    box(c,x-w/2,95,w,194,24,'#112d43ed','#ffdc84',4);
    star(c,x,91,27);
    label(c,show.title,x,140,25,'#ffed9c',w-30);
    label(c,show.first?'領先過關 · '+show.first:'全隊合作成功',x,174,18,'white',w-40);
    show.awards.slice(0,3).forEach((s,i)=>label(c,s,x,202+i*22,15,'#afffee',w-30));
    label(c,'下一關  '+Math.max(1,Math.ceil(3-s.celebration)),x,313,16,cream);
  }
  window.GNAdventureArt=function(c,s,v){
    const theme=themeName();
    const m=s.map, w=v.width, l=v.left, low=v.low, clock=low?0:s.t;
    c.save();c.textBaseline='middle';c.textAlign='center';c.lineJoin=c.lineCap='round';
    c.save();c.scale(w/1024,1);
    window.GNAdventureBackdrop(c,m.world,l,clock,low,theme);
    c.restore();
    c.save();c.translate(-l,0);
    const visible=(x,margin=35)=>x>=l-margin&&x<=l+w+margin;
    if(l<0)plank(c,m,{type:'land',x:-550,w:550},352,land[m.world],clock,theme);
    const end=s.boss?1024:m.end+216;
    if(l+w>end)plank(c,m,{type:'land',x:end,w:760},s.boss?352:332,land[m.world],clock,theme);
    m.blocks.forEach((b,i)=>{
      if(b.x+b.w+5<l||b.x>l+w+5||s.off.has('b'+i))return;
      if(b.type==='bell'){chime(c,b.x,b.y,s.off.has('r'+i),clock,theme);return;}
      if(b.type==='bridge'){bridge(c,b,b.y,land[m.world]);return;}
      plank(c,m,b,A.yOf(b,s.time),land[m.world],clock,theme);
    });
    for(const f of m.flags)if(visible(f.x,65))flag(c,f.x,f.y,false,clock,theme);
    if(!s.boss){
      if(visible(m.end,105))gateway(c,m,m.end,332,clock);
      if(visible(66,44)){
        box(c,40,231,51,38,9,'#fbc552','#784222',2.5);
        c.save();c.translate(62,250);
        draw(c,'M-10 -4H1V-11L16 0L1 11V4H-10Z',cream,'#ac6828',1.6);c.restore();
        crest(c,m.world,65,198,23);
      }
    }
    m.coins.forEach((o,i)=>{if(visible(o.x)&&!s.off.has('c'+i))coin(c,o.x,o.y,clock,theme);});
    m.gifts.forEach((o,i)=>{if(visible(o.x)&&!s.off.has('g'+i))gift(c,o.x,o.y,o.item,clock,theme);});
    m.foes.forEach((f,i)=>{
      const x=A.foeX(f,s.time);
      if(visible(x)&&!s.off.has('e'+i))blob(c,x,f.y+Math.sin(f.phase+s.time*2)*3,clock,theme);
    });
    if(s.boss)guardian(c,s.boss,clock,s.t);
    c.restore();
    const rows=s.players.filter(p=>visible(p.x,25)&&p.y<446).map(p=>({p,x:p.x-l,y:p.y}));
    rows.sort((a,b)=>Number(a.p.id===v.id)-Number(b.p.id===v.id)||a.y-b.y);
    const marks=labels(c,rows,v,s,()=>{
      for(const r of rows)actor(c,r.p,clock,r.x,r.y,r.p.id===v.id,low,reduce.matches||v.still);
    });
    for(const e of s.effects){
      if(!visible(e.x))continue;
      const age=s.t-e.t;
      c.globalAlpha=clamp((.77-age)*4,0,1);
      const x=clamp(e.x-l,35,w-35),y=clamp(e.y-(low?0:age*52),26,390);
      if(marks.some(a=>Math.abs(a.x-x)<(a.w?a.w/2+41:68)&&Math.abs(a.y-y)<(a.h?a.h/2+11:21))||
         rows.some(r=>Math.abs(r.x-x)<34&&y>r.y-44&&y<r.y+21))continue;
      marks.push({x,y});
      c.font='900 16px'+font;c.strokeStyle=dark;c.lineWidth=4;c.strokeText(e.text,x,y,105);
      label(c,e.text,x,y,16,e.tone,105);
    }
    c.globalAlpha=1;
    if(s.boss){
      c.save();
      if(v.id)c.translate(0,53);
      const b=s.boss;
      box(c,w/2-96,10,192,14,7,dark);
      box(c,w/2-93,13,Math.max(1,186*b.hp/b.max),8,4,'#ffb451');
      if(v.id){
        box(c,w/2-122,30,244,25,12,'#12223ddd');
        label(c,A.goals[b.id-1],w/2,43,14,cream,236);
      }
      c.restore();
    }else if(!s.show&&!v.id){
      const width=286, start=(w-width)/2;
      box(c,start-10,11,width+20,17,8,'#173449ba');
      box(c,start,18,width,3,2,'#fff9e1aa');
      for(const f of m.flags.slice(1))ball(c,start+width*f.x/m.end,19,5,'#ffcf6c',dark);
      for(const p of s.players)if(!p.resting)ball(c,start+width*clamp(p.x/m.end,0,1),19,3.5,'#92fbdc');

      star(c,start+width,19,8);
    }
    if(s.show)celebration(c,s,v,clock);
    c.restore();
  };
})();
