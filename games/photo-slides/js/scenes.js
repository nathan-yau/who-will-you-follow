/* 16:9 slide compositions. A frame owns only its scaled pictures and the
   background it needs. Each draw is a pure function of normalized time. */
(function(){
  'use strict';
  const {canvas,W,H,line,star}=ChristmasArt;
  const {paper,tape,santa,heart}=SlidePaper;
  const sans='"Party Round","Microsoft JhengHei","PingFang TC",system-ui,sans-serif';
  const classic='Georgia,"Times New Roman",serif';
  const modern='"Segoe UI",Arial,sans-serif';
  const hand='"Comic Sans MS","Party Round","Trebuchet MS",sans-serif';
  const aspect=im=>im.width/im.height;
  const clamp=n=>Math.min(1,Math.max(0,n));
  const smooth=n=>{const v=clamp(n);return v*v*(3-2*v);};
  function text(c,str,x,y,size,ink,width,font=sans,weight='500',space=0,align='center'){
    if(!str)return;
    c.save();c.textAlign=align;c.textBaseline='middle';c.fillStyle=ink;
    if('letterSpacing' in c)c.letterSpacing=space+'px';
    c.font=weight+' '+size+'px '+font;
    const factor=Math.min(1,width/c.measureText(str).width);
    if(factor<1)c.font=weight+' '+Math.max(size*.6,size*factor)+'px '+font;
    c.fillText(str,x,y,width);c.restore();
  }
  function reveal(c,t,start,fn){
    const alpha=smooth((t-start)/.22);
    if(!alpha)return;
    c.save();c.globalAlpha*=alpha;c.translate(0,22*(1-alpha));fn();c.restore();
  }
  function rect(c,x,y,w,h,color){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function rule(c,x,y,w,p){
    if(p.cute){
      c.save();c.strokeStyle='#e19b60';c.lineWidth=6;c.lineCap='round';
      c.beginPath();c.moveTo(x-w,y);c.quadraticCurveTo(x-18,y-12,x+w,y+1);c.stroke();c.restore();
      return;
    }
    for(const side of [1,-1]){
      line(c,x+side*24,y,x+side*w,y,p.accent,1.4);
      star(c,x+side*(w+6),y,4,p.accent);
    }
    star(c,x,y,p.ice?14:12,p.accent);
  }
  function dimensions(im,w,h){
    const a=aspect(im);
    return [Math.min(w,h*a),Math.min(h,w/a)];
  }
  // Only full and blurred backgrounds fill a non-matching box. Framed pictures
  // take their own proportions, including tall phones, squares and panoramas.
  function cover(c,im,x,y,w,h,t,amount=.035){
    const scale=Math.max(w/im.width,h/im.height)*(1+amount*t);
    const a=im.width*scale,b=im.height*scale;
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    c.drawImage(im,x+(w-a)*(.45+t*.10),y+(h-b)*.43,a,b);
    c.restore();
  }
  function print(c,p,im,x,y,maxW,maxH,t,angle=0,mini=false){
    const [w,h]=dimensions(im,maxW,maxH);
    const s=mini ? .49 : 1;
    c.save();c.translate(x,y);c.rotate(angle);
    const l=-w/2,r=-h/2;
    // A soft cast shadow for the floating prints.
    if(!mini&&angle&&!p.water){
      const shadow=c.createLinearGradient(0,h*.5,0,h*.5+74);
      shadow.addColorStop(0,p.cute?'#683b1d4d':'#02030a77');
      shadow.addColorStop(1,p.cute?'#683b1d00':'#02030a00');
      rect(c,l+4,h*.5,w-8,74,shadow);
    }
    if(p.cute){
      const e=21*s;
      rect(c,l-e+6,r-e+10,w+2*e,h+e*3.65,'#67442628');
      rect(c,l-e+2,r-e+4,w+2*e,h+e*3.65,'#533c2920');
      rect(c,l-e,r-e,w+2*e,h+e*3.65,'#fffdf6');
    }else if(p.water){
      const e=19*s;
      c.save();
      c.shadowColor='#72452155';c.shadowOffsetY=7*s;c.shadowBlur=18*s;
      rect(c,l-e,r-e,w+2*e,h+2*e,'#fffdf6');
      c.restore();
      c.strokeStyle='#bc914e';c.lineWidth=2*s;
      c.strokeRect(l-e*.66,r-e*.66,w+1.32*e,h+1.32*e);
    }else if(p.ice){
      const g=c.createLinearGradient(l,r,w/2,h/2);
      g.addColorStop(0,'#cefffe83');g.addColorStop(.35,'#dcd7ff17');g.addColorStop(1,'#a3d9ff56');
      const e=15*s;
      c.beginPath();c.roundRect(l-e,r-e,w+2*e,h+2*e,18*s);
      c.fillStyle=g;c.fill();c.strokeStyle='#c1f2ffaa';c.lineWidth=1.8;c.stroke();
    }else{
      const e=11*s;
      rect(c,l-e+6,r-e+8,w+2*e,h+2*e,'#000c0852');
      rect(c,l-e,r-e,w+2*e,h+2*e,'#062722');
      c.strokeStyle=p.accent;c.lineWidth=1.7;c.strokeRect(l-e,r-e,w+2*e,h+2*e);
    }
    cover(c,im,l,r,w,h,t,mini ? .012 : .021);
    if(p.cute&&!mini){
      tape(c,0,r-13,-.075,Math.min(185,w*.55),angle<0?'#93b9a2':'#eaa084');
      heart(c,w/2-28,h/2+24,.46,.19);
    }
    if(p.ice&&!mini)star(c,w/2+7,r-7,10,p.ink);
    c.restore();
  }
  function defocus(im,p){
    const low=canvas(192,108),source=low.getContext('2d');
    cover(source,im,0,0,192,108,0);
    const blur=canvas(480,270),c=blur.getContext('2d');
    c.filter='blur(14px)';c.drawImage(low,-50,-30,580,330);c.filter='none';
    c.globalAlpha=p.cute?.6:.46;
    rect(c,0,0,480,270,p.base);
    return blur;
  }
  function caption(c,p,slide,y=975){
    if(!slide.title&&!slide.date)return;
    const both=slide.title&&slide.date;
    const label=slide.title||slide.date;
    if(p.cute){
      c.save();c.translate(960,y);c.rotate(-.014);
      const w=Math.min(both?940:1340,Math.max(290,Array.from(label).length*42+90));
      rect(c,-w/2,-25,w,52,'#fffdf1ca');
      heart(c,-w/2-20,1,.58,-.17);
      text(c,label,0,0,43,p.ink,w-35,sans,'600',2);
      if(both)text(c,slide.date,w/2+45,3,25,p.accent,264,hand,'600',1,'left');
      c.restore();
      return;
    }
    if(p.water){
      const w=Math.min(1440,Math.max(390,Array.from(label).length*49+115));
      c.beginPath();c.roundRect(960-w/2,y-(both?50:36),w,both?117:72,24);
      c.fillStyle='#fff9edeb';c.fill();
    }
    text(c,label,960,y-(both?12:0),43,p.ink,1370,sans,'500',4);
    if(both)text(c,slide.date,960,y+37,23,p.accent,640,modern,'500',5);
  }
  function opening(c,p,im,t,slide,art){
    // Scaled vertically for portrait covers and horizontally for group photos.
    const chapter=slide.layout==='chapter';
    if(p.water&&!chapter){
      const wide=aspect(im)>.97;
      if(wide){
        print(c,p,im,960,571,1050,456,t,-.018);
      }else{
        print(c,p,im,1352,525,623,743,t,.03);
      }
      const x=wide?960:639;
      const w=wide?1014:772;
      reveal(c,t,0,()=>c.drawImage(art[2],x-w/2,(wide?208:456)-w/6,w,w/3));
      reveal(c,t,.12,()=>{
        const y=wide?895:654;
        if(!wide)rule(c,x,y-68,119,p);
        text(c,'一年滿載祝福',x,y,42,p.ink,580,sans,'500',10);
        text(c,'19   DECEMBER   2026',x,y+68,25,p.accent,620,modern,'600',5);
      });
      return;
    }
    const anchor=chapter?1410:504;
    const left=chapter?552:1376;
    const angle=p.cute?(chapter?-.061:.064):0;
    const portrait=aspect(im)<.92;
    const maxW=portrait?758:890, maxH=p.cute?746:830;
    const dy=(.5-t)*24;
    if(p.ice){
      c.save();c.translate(left,534);c.rotate(-.37);
      c.beginPath();c.ellipse(0,0,540,357,0,0,Math.PI*2);
      c.strokeStyle='#c5e6ff70';c.lineWidth=1.4;c.stroke();
      star(c,0,-357,15,'#e1fff8');c.restore();
    }
    print(c,p,im,left,522+dy,maxW,maxH,t,angle);
    if(p.cute){
      const [w,h]=dimensions(im,maxW,maxH);
      santa(c,left+w*.46,535+h*.45+dy,1.04,.14);
      heart(c,anchor+288,328,.91,.3);
    }
    if(chapter){
      if(p.water)rect(c,1020,250,780,530,'#fffaf0de');
      reveal(c,t,0,()=>{
        text(c,'C H A P T E R',anchor,329,26,p.accent,580,modern,'600',6);
        rule(c,anchor,394,117,p);
      });
      reveal(c,t,.08,()=>{
        const title=Array.from(slide.title||'一起走過');
        const n=title.length>12?Math.ceil(title.length/2):title.length;
        const lines=[title.slice(0,n),title.slice(n)].filter(a=>a.length);
        lines.forEach((s,i)=>text(c,s.join(''),anchor,538+(i-(lines.length-1)/2)*86,78,p.ink,770,sans,'500',3));
      });
      reveal(c,t,.14,()=>text(c,slide.date,anchor,707,33,p.accent,645,modern,'500',5));
      return;
    }
    reveal(c,t,0,()=>{
      text(c,'19   DECEMBER   2026',anchor,257,26,p.accent,665,modern,'600',5);
      rule(c,anchor,320,144,p);
    });
    const titleFont=p.gold?classic:p.cute?hand:modern;
    const weight=p.cute?'700':p.ice?'300':'400';
    reveal(c,t,.04,()=>text(c,p.ice?'CHRISTMAS':'Christmas',anchor,451,p.ice?113:145,
      p.cute?'#c63742':p.ink,798,titleFont,weight,p.ice?10:-3));
    reveal(c,t,.12,()=>text(c,p.ice?'TOGETHER':'Together',anchor,594,p.ice?105:150,
      p.cute?'#207052':p.accent,765,titleFont,p.gold?'italic':weight,p.ice?13:-3));
    reveal(c,t,.21,()=>{
      text(c,'A YEAR OF BLESSINGS',anchor,771,27,p.ink,700,modern,'500',6);
      text(c,'一年滿載祝福',anchor,830,32,p.accent,700,sans,'500',8);
    });
  }
  function closing(c,p,im,t){
    if(p.water){
      print(c,p,im,960,390,1110,519,t,-.018);
      reveal(c,t,0,()=>text(c,'Merry Christmas',960,786,114,p.accent,1060,classic,'italic'));
      reveal(c,t,.15,()=>text(c,'多謝你，陪我走過這一年',960,902,42,p.ink,964,sans,'500',5));
      return;
    }
    if(p.cute){
      print(c,p,im,960,355,1060,486,t,-.032);
      santa(c,520,607,1.16,-.19);heart(c,1486,602,1.15,.18);
    }else{
      c.save();c.globalAlpha=p.ice?.32:.37;
      cover(c,im,0,0,W,H,1-t,.064);c.restore();
      const g=c.createLinearGradient(0,0,0,H);
      g.addColorStop(0,'#020b2000');g.addColorStop(1,p.base+'bf');rect(c,0,0,W,H,g);
    }
    const y=p.cute?768:536;
    reveal(c,t,0,()=>{
      if(!p.cute)rule(c,960,y-153,189,p);
      text(c,p.ice?'MERRY CHRISTMAS':'Merry Christmas',960,y,p.cute?101:p.gold?150:107,
        p.cute?p.accent:p.ink,1500,p.gold?classic:p.cute?hand:modern,p.gold?'italic':p.cute?'700':'300',p.ice?12:0);
    });
    reveal(c,t,.17,()=>{
      text(c,'多謝你，陪我走過這一年',960,y+132,46,p.ink,1320,sans,'500',6);
      if(!p.cute)rule(c,960,y+236,118,p);
    });
  }
  function full(c,p,im,t,slide){
    cover(c,im,0,0,W,H,t,.04);
    if(!(slide.title||slide.date))return;
    const g=c.createLinearGradient(0,744,0,H);
    g.addColorStop(0,'#07081400');g.addColorStop(1,'#04070cde');
    rect(c,0,744,W,336,g);
    const accent=(p.cute||p.water)?'#ffe7aa':p.accent;
    if(p.cute)heart(c,127,936,.88,-.2);
    else{
      star(c,117,931,16,accent);
      line(c,117,961,117,1005,accent,1.6);
    }
    text(c,slide.title||slide.date,175,928,57,'#fffef3',1410,sans,'500',4,'left');
    if(slide.title)text(c,slide.date,177,992,27,accent,1280,modern,'500',5,'left');
  }
  function split(c,p,images,t,slide){
    const [first,second]=images;
    const portrait=aspect(second)<.96;
    const boundary=aspect(first)<.96?785:portrait?1160:1056;
    const center=boundary+(W-boundary)/2;
    const title=slide.title||slide.date;
    const body=title?537:744;
    const w=W-boundary-(portrait?172:148);
    const [sw,sh]=dimensions(second,w,body);
    const top=(H-sh-(title?168:0))/2;
    const tilt=p.cute?.03:0;
    print(c,p,first,boundary/2+10,520,boundary-138,810,t,-tilt);
    print(c,p,second,center,top+sh/2,sw,sh,1-t,tilt);
    if(!title)return;
    const y=top+sh+102;
    if(p.water)rect(c,center-w/2-22,y-70,w+44,183,'#fffaf0e8');
    rule(c,center,y-42,90,p);
    text(c,title,center,y+18,52,p.ink,w+35,sans,'500',3);
    if(slide.title)text(c,slide.date,center,y+80,26,p.accent,w,modern,'500',4);
  }
  function floating(c,p,images,t,y){
    const three=images.length===3;
    const shift=t-.5;
    const w=three?540:843;
    const positions=three?[370,960,1550]:[536,1384];
    images.forEach((im,i)=>{
      const d=i%2===0?-1:1;
      const speed=i%2===0?38:82;
      print(c,p,im,positions[i]+d*shift*32,y+d*(three?47:78)+shift*speed,
        w,three?603:590,i%2?t:1-t,d*(p.cute?.069:.043)+shift*.023);
    });
    if(p.cute)santa(c,three?180:871,y+277,.81,-.22);
  }
  function portraits(c,p,images,t,y){
    images.forEach((im,i)=>{
      const d=i-1;
      print(c,p,im,960+d*558,y+(d?16:-16)+(t-.5)*d*18,510,p.cute?697:763,
        i%2?t:1-t,p.cute?d*.039:0);
    });
  }
  function wall(c,p,images,t,y){
    const gap=p.cute?36:27;
    const rows=[images.slice(0,Math.ceil(images.length/2)),images.slice(Math.ceil(images.length/2))];
    let i=0;
    rows.forEach((row,j)=>{
      const ratios=row.map(aspect);
      const sum=ratios.reduce((a,b)=>a+b,0);
      const h=Math.min(376,(1690-gap*(row.length-1))/sum);
      let x=(W-sum*h-gap*(row.length-1))/2;
      row.forEach((im,k)=>{
        const w=ratios[k]*h;
        const alpha=smooth((t-.36*i/images.length)/.15);
        const centerY=y+(j?1:-1)*(h+gap)*.5;
        c.save();c.globalAlpha*=alpha;
        c.translate(x+w/2,centerY+21*(1-alpha));c.scale(.95+.05*alpha,.95+.05*alpha);
        print(c,p,im,0,0,w,h,i%2?t:1-t,p.cute?(i%2?.019:-.023):0,true);
        c.restore();x+=w+gap;i++;
      });
    });
  }
  function film(c,p,images,t,y){
    const groups=[images.slice(0,2),images.slice(2)];
    groups.forEach((row,j)=>{
      c.save();c.translate(960,y+(j?1:-1)*207);c.rotate(-.029);
      c.translate((t-.5)*(j?1:-1)*206,0);
      // Edge perforations move with the negatives. Both rows stay inside
      // the screen even with motion disabled or when cued manually.
      const color=(p.cute||p.water)?'#5c3a2d':p.ice?'#091023':'#13130e';
      const edge=(p.cute||p.water)?'#ffebb6':p.accent;
      rect(c,-1160,-198,2320,396,color);
      for(let i=-1160;i<=1160;i+=39){
        for(const d of [-1,1]){
          c.beginPath();c.roundRect(i,d*179-9,24,18,3);c.fillStyle=edge+'a6';c.fill();
        }
      }
      const gap=38;
      const width=row.reduce((n,im)=>n+aspect(im)*319,0)+gap*(row.length-1);
      const factor=Math.min(1,1630/width);
      const band=width*factor/2;
      for(const side of [-1,1]){
        const start=side*(band+20);
        line(c,start,-150,start,150,edge+'83',2);
        if(band>615)continue;
        const n=j===0?1:3;
        const frame=side===-1?n:n+row.length-1;
        const label='0'+frame;
        const midpoint=side*(band+154);
        text(c,label,midpoint,0,108,edge+'ba',188,classic,'italic');
        for(const d of [-1,1])line(c,midpoint-73,d*82,midpoint+73,d*82,edge+'85',1.6);
      }
      let x=-band;
      for(let i=0;i<row.length;i++){
        const im=row[i],w=319*aspect(im)*factor,h=319*factor;
        cover(c,im,x,-h/2,w,h,t,.012);
        x+=w+gap*factor;
      }
      c.restore();
    });
  }
  function sampleLabel(c,slide){
    c.save();c.translate(1729,1013);
    c.beginPath();c.roundRect(-146,-22,292,44,22);
    c.fillStyle='#071a23bb';c.fill();
    text(c,'示意相  ·  '+slide.name,0,0,22,'#fffdf3',260);
    c.restore();
  }
  function compose(slide,images,art){
    const {p,paint}=paper(slide.style,art);
    const im=images[0],layout=slide.layout;
    const blur=(layout==='spotlight'||layout==='float')&&defocus(im,p);
    const y=slide.title||slide.date?490:535;
    function draw(c,time){
      const t=clamp(time);
      c.save();
      if(layout!=='full')paint(c,t);
      switch(layout){
        case 'opening':case 'chapter':opening(c,p,im,t,slide,art);break;
        case 'closing':closing(c,p,im,t);break;
        case 'full':full(c,p,im,t,slide);break;
        case 'split':split(c,p,images,t,slide);break;
        case 'float':
          c.save();c.globalAlpha=(p.cute||p.water)?.07:.36;
          cover(c,blur,0,0,W,H,1-t,.14);c.restore();
          floating(c,p,images,t,y);break;
        case 'portraits':portraits(c,p,images,t,y);break;
        case 'wall':wall(c,p,images,t,y);break;
        case 'film':film(c,p,images,t,y);break;
        case 'spotlight':
          c.save();c.globalAlpha=p.water?.18:p.ice?.65:.83;
          cover(c,blur,0,0,W,H,1-t,.12);c.restore();
          print(c,p,im,960,y,1660,p.cute?754:831,t,0);
          break;
      }
      if(['float','portraits','wall','film','spotlight'].includes(layout))caption(c,p,slide);
      if(slide.preview&&!slide.hideLabel)sampleLabel(c,slide);
      c.restore();
    }
    return {draw};
  }
  window.SlideScenes={compose};
})();
