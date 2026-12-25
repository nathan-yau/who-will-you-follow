/* Full-resolution canvas scenery for the local projector. Draw the sky once
   per palette to keep transitions and MP4 exports independent of the network. */
(function(){
  'use strict';
  function sky(violet){
    const {W,H,canvas,line,star}=window.ChristmasArt;
    const bg=canvas(),c=bg.getContext('2d');
    let seed=754;
    const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function glow(x,y,r,shade){
      const tint=c.createRadialGradient(x,y,0,x,y,r);
      tint.addColorStop(0,shade);tint.addColorStop(1,shade.slice(0,7)+'00');
      c.fillStyle=tint;c.fillRect(x-r,y-r,2*r,2*r);
    }
    const g=c.createLinearGradient(0,0,0,H);
    const colors=violet?['#16133b','#452872','#463979','#162049']:['#080f33','#0e2757','#23547a','#182a53'];
    colors.forEach((col,i)=>g.addColorStop(i/3,col));c.fillStyle=g;c.fillRect(0,0,W,H);
    function curtain(y0,col,phase,alpha) {
      c.save();c.globalCompositeOperation='screen';
      for(let x=0;x<W;x+=2) {
        const y=y0+117*Math.sin(phase+x/272)+68*Math.cos(x/187+phase);
        const h=270+150*Math.sin(x/138+phase)+57*rng();
        const wash=c.createLinearGradient(x,y-h,x,y+8);
        wash.addColorStop(0,col+'00');wash.addColorStop(.8,col+'99');wash.addColorStop(.98,col);wash.addColorStop(1,col+'00');
        c.globalAlpha=alpha*(.44+rng()*.56)*(.66+.31*Math.cos(x*2*Math.PI/W));
        c.fillStyle=wash;c.fillRect(x,y-h,2,h+9);
      }
      c.restore();
    }
    curtain(255,'#9962ef',1.7,.58);
    curtain(282,violet?'#f089bd':'#33edbd',.6,.68);
    curtain(205,'#6cf3e4',.8,.37);
    for(let i=0;i<350;i++){
      const x=rng()*W,y=rng()*890;
      if(i%13===0){glow(x,y,20,'#9fedff38');star(c,x,y,3+6*rng(),'#fff8c2');}
      else {c.fillStyle='#ffeac897';c.beginPath();c.arc(x,y,.5+rng()*2,0,Math.PI*2);c.fill();}
    }
    for(let i=0;i<3;i++){
      c.beginPath();c.moveTo(0,H);
      for(let x=0;x<=W+80;x+=80) {
        const y=585+110*i+305*Math.sin(Math.PI*x/W)+128*rng();
        c.lineTo(x,y);
      }
      c.lineTo(W,H);c.fillStyle=['#6981bd','#425086','#252f63'][i];c.fill();
    }
    for(const flipped of [false,true]) {
      c.save();
      if(flipped){c.translate(W,0);c.scale(-1,1);}
      for(let i=0;i<45;i++){
        const x=rng()*635,h=(.46+rng()*.54)*(330-x*.38),y=H-152*Math.cos(x/432)+rng()*85;
        const color=i<22?'#253a66':'#142044';
        c.fillStyle=color;c.fillRect(x-5,y-h,10,h+80);
        for(let j=0;j<4;j++){
          const w=h*(.1+.037*j),top=y-h+j*h*.19;
          c.fillStyle=color;c.beginPath();c.moveTo(x,top);c.lineTo(x+w,top+h*.4);
          c.lineTo(x,top+.36*h);c.lineTo(x-w,top+h*.4);c.fill();
          c.fillStyle='#aac6ef';c.beginPath();c.moveTo(x,top-4);c.lineTo(x+w*.7,top+.21*h);c.lineTo(x-w*.1,top+.14*h);
          c.lineTo(x-w*.72,top+.22*h);c.fill();
        }
      }
      c.beginPath();c.moveTo(-1,913);c.bezierCurveTo(260,923,286,1065,902,1085);c.lineTo(-1,H+4);c.fillStyle='#607fab';c.fill();
      c.fillStyle='#c4d6f7';c.beginPath();c.moveTo(-1,910);c.quadraticCurveTo(117,923,301,993);c.quadraticCurveTo(70,945,-1,955);c.fill();
      const level=x=>95-((x-190)**2)/1250;
      for(let x=0;x<610;x+=44){
        const y=level(x);line(c,x,y,x+44,level(x+44),'#ffd890af',2);
        glow(x,y,22,'#ffcf55ab');
        c.fillStyle='#fff3ba';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
      }
      for(const [x,y,size] of [[65,213,21],[145,307,33],[228,178,17]]){
        line(c,x,level(x),x,y,'#f6cd87',2);
        glow(x,y,size*2.8,'#ffdb669e');
        star(c,x,y,size,'#ffe0a0');star(c,x,y,size*.62,'#fffce1');
      }
      c.restore();
    }
    glow(965,562,723,'#0b113b88');
    return bg;
  }
  window.AuroraChristmasPaper=async()=>[sky(false),sky(true)];
})();
