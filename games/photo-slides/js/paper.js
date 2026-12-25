/* Original artwork for the three projection papers. No dependency on the
   active game's skin. Paint detail once at 1080p and animate only the layers. */
(function(){
  'use strict';
  const {canvas,line,star,W,H}=ChristmasArt;
  const palettes={
    christmas:{ink:'#fff7e1',accent:'#eaca8a',base:'#03211d',gold:true},
    'cute-christmas':{ink:'#403229',accent:'#bc3446',base:'#fff6df',cute:true},
    watercolor:{ink:'#492f22',accent:'#ae3826',base:'#fff4e8',water:true},
    aurora:{ink:'#f3faff',accent:'#a0ffef',base:'#06152f',ice:true}
  };
  const random=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function disk(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function glow(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function stroke(c,path,color,width=2){
    c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path));
  }
  function fill(c,path,color){
    c.fillStyle=color;c.fill(new Path2D(path));
  }
  function branch(c,x,y,a,s){
    c.save();c.translate(x,y);c.rotate(a);c.scale(s,s);
    c.lineCap='round';
    const brass='#e1bc7c';
    stroke(c,'M0 0Q143 38 310 0',brass,2.2);
    for(let i=0;i<12;i++){
      c.save();c.translate(i*23,76*(i/13)*(1-i/13));
      c.rotate(.2-i*.03);
      for(const sign of [-1,1]){
        c.save();c.scale(1-i*.028,sign*(1-i*.046));
        c.rotate(.05*i);
        stroke(c,'M0 0 Q17 -27 55 -40 Q32 -9 0 0',brass,1.35);
        stroke(c,'M0 0 Q24 -22 42 -31','#e1bc7c98',1);
        c.restore();
      }
      if(i%3===0){disk(c,32,-58,5,brass);disk(c,43,-64,3,brass);}
      c.restore();
    }
    c.restore();
  }
  function goldPaper(c,rng){
    glow(c,422,120,1300,'#195449');
    glow(c,1714,901,900,'#0f4338');
    for(let i=0;i<140;i++){
      const x=rng()*W,y=rng()*H;
      if(i%8===0)glow(c,x,y,34+rng()*127,'#dfba6712');
      disk(c,x,y,.45+rng()*1.8,'#f6d1907c');
    }
    for(let j=0;j<2;j++){
      c.save();
      if(j){c.translate(W,H);c.rotate(Math.PI);c.scale(.74,.74);}
      branch(c,-55,95,.35,1.17);branch(c,34,-45,1.29,.94);
      branch(c,44,-22,.112,1.23);
      star(c,352,153,16,'#f6d597');star(c,381,122,5,'#f6d597');
      star(c,300,213,6,'#f6d597');
      c.restore();
    }
    c.strokeStyle='#d6b27177';c.lineWidth=1.5;c.strokeRect(45,45,W-90,H-90);
    for(const [x,y] of [[45,H-45],[W-45,45]]){
      disk(c,x,y,14,'#082d25');star(c,x,y,11,'#eaca8a');
    }
  }
  function heart(c,x,y,s,a=0){
    c.save();c.translate(x,y);c.scale(s,s);c.rotate(a);
    fill(c,'M0 29C-62 -13 -16 -43 0 -19C20 -46 57 -7 0 29Z','#e95059');
    stroke(c,'M-22 -8Q-23 -16 -16 -17','#fff6d9',5);
    c.restore();
  }
  function tape(c,x,y,angle,w,color){
    c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=.91;
    c.beginPath();c.moveTo(-w/2,-22);
    for(const side of [1,-1]){
      for(let i=0;i<=10;i++)c.lineTo(side*(w/2+(i%2)*4),side*(i*4.4-22));
    }
    c.closePath();c.clip();
    c.fillStyle=color;c.fillRect(-w/2-5,-22,w+10,44);
    for(let i=-w/2-20;i<w/2+40;i+=23)line(c,i,-23,i-20,23,'#fffee974',8);
    c.restore();
  }
  function santa(c,x,y,s,angle){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(s,s);
    c.lineJoin='round';c.lineCap='round';
    const hat='M-68 0Q-50 -92 15 -108Q51 -119 84 -57L62 -53L52 4Z';
    const beard='M-66 -20Q-90 -5 -74 22Q-87 48 -57 58Q-51 82 -28 79Q-13 105 13 86Q37 96 50 68Q81 67 77 36Q98 13 65 -20Z';
    const band='M-70 -12Q-84 -27 -71 -42Q-12 -64 58 -40Q78 -32 67 -8Q63 -2 45 -8Q-5 -22 -53 -10Q-61 -6 -70 -12Z';
    for(const p of [hat,beard,band])stroke(c,p,'#fffefd',21);
    disk(c,82,-54,29,'#fffefd');
    const ink='#5e3731';
    fill(c,hat,'#e94e4f');stroke(c,hat,ink,5);
    fill(c,beard,'#fffdf2');stroke(c,beard,ink,5);
    const face='M-53 -28Q-72 34 -11 38Q60 44 54 -24Z';
    fill(c,face,'#ffd8a7');stroke(c,face,ink,4);
    for(const d of [-1,1]){
      disk(c,d*26,6,5.5,ink);disk(c,d*37,17,7,'#f79784');
    }
    const smile='M-13 38Q3 69 16 38Z';
    fill(c,smile,'#d34b51');stroke(c,smile,ink,4);
    const moustache='M0 22Q-13 13 -25 25Q-31 32 -45 30Q-33 57 0 41Q33 57 45 30Q31 32 25 25Q13 13 0 22Z';
    fill(c,moustache,'white');stroke(c,moustache,ink,4);
    disk(c,0,22,13,ink);disk(c,0,22,9,'#ee8263');
    fill(c,band,'#fffdf5');stroke(c,band,ink,5);
    disk(c,82,-54,21,ink);disk(c,82,-54,16,'#fffdf5');
    c.restore();
  }
  function scrapbook(c,rng){
    for(let i=0;i<W;i+=42)line(c,i,0,i,H,'#c69f6636',1.3);
    for(let j=0;j<H;j+=42)line(c,0,j,W,j,'#c69f6636',1.3);
    for(let k=0;k<24000;k++)disk(c,rng()*W,rng()*H,rng()*1.4,'#995a270c');
    for(const flip of [false,true]){
      c.save();
      if(flip){c.translate(W,H);c.rotate(Math.PI);}
      c.fillStyle='#a8c5a6';c.fillRect(0,0,W,16);
      for(let i=0;i<W;i+=40)disk(c,i,12,16,'#a8c5a6');
      c.restore();
    }
    tape(c,103,68,-.49,290,'#e98c86');tape(c,W-118,H-75,-.55,345,'#e9b552');
    for(const [x,y] of [[103,204],[188,152],[1711,943],[1828,178]]){
      star(c,x,y,20,'#ecaa36');star(c,x+25,y-27,7,'#dd6357');
    }
    heart(c,1798,854,1,.3);heart(c,81,935,1.2,-.4);
  }
  function night(c,rng){
    glow(c,940,400,1080,'#1c3469');
    glow(c,1920,1000,940,'#4f2e7c');
    for(let i=0;i<920;i++){
      const x=rng()*W,y=rng()*H;
      c.globalAlpha=.3+.68*rng();
      disk(c,x,y,.4+1.5*rng(),'#e0f5ff');
      if(i%42===0){
        glow(c,x,y,29,'#a5faff63');
        star(c,x,y,rng()*6+2,'#e9fdff');
      }
    }
    c.globalAlpha=1;
    // Mountain silhouettes at the foot of the sky.
    for(let layer=0;layer<3;layer++){
      c.beginPath();c.moveTo(0,H);
      for(let x=0;x<=W;x+=12){
        const ridge=90*Math.sin(x*.007+layer)+40*Math.cos(x*.014+layer);
        c.lineTo(x,H-135+layer*55+ridge*.78+rng()*27);
      }
      c.lineTo(W,H);c.closePath();
      c.fillStyle=['#4861a850','#122955b5','#0b1536'][layer];c.fill();
    }
  }
  function veil(){
    const surface=canvas(1200,730),c=surface.getContext('2d');
    for(const [phase,rgb,base] of [[.8,'127,99,255',220],[2,'21,241,211',193],[2.45,'120,255,178',170]]){
      for(let x=0;x<surface.width;x++){
        const wave=Math.sin(x*.008+phase)*77+Math.sin(x*.015+phase)*24;
        const y=base+wave+Math.sin(x*.03)*7;
        const height=230+Math.sin(x*.023)*43;
        const a=(.3+.11*Math.sin(x*.01+phase))*(.93+.055*Math.sin(x*.074)+.015*Math.sin(x*.42));
        const color=t=>'rgba('+rgb+','+a*t+')';
        const g=c.createLinearGradient(x,y-height,x,y+65);
        g.addColorStop(0,color(0));g.addColorStop(.63,color(.41));g.addColorStop(.77,color(1));g.addColorStop(1,color(0));
        c.fillStyle=g;c.fillRect(x,y-height,1,height+65);
      }
    }
    return surface;
  }
  let cache;
  function paper(style,art){
    const p=palettes[style]||palettes.christmas;
    if(p.water)return {p,paint(c){c.drawImage(art[0],0,0);}};
    if(cache?.p===p)return cache;
    const base=canvas(),c=base.getContext('2d');
    c.fillStyle=p.base;c.fillRect(0,0,W,H);
    (p.gold?goldPaper:p.ice?night:scrapbook)(c,random(789));
    const sky=p.ice&&veil();
    function paint(c,t){
      c.drawImage(base,0,0);
      if(sky){
        c.save();
        c.globalAlpha=.86+.14*Math.sin(t*Math.PI);
        c.drawImage(sky,-324+260*t,-170+76*Math.cos(Math.PI*t),2400,1460);
        c.restore();
      }
    }
    cache={p,paint};
    return cache;
  }
  window.SlidePaper={paper,tape,santa,heart};
})();
