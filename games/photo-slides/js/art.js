/* Menu illustrations and projection snow. Illustrations also act as the
   offline preview fallback and never enter the private library or quiz. */
(function(){
  'use strict';
  const W=1920,H=1080,ivory='#fff7dd',gold='#f3ce83';
  const random=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function canvas(w=W,h=H){
    const el=document.createElement('canvas');el.width=w;el.height=h;return el;
  }
  function dot(c,x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function line(c,x,y,x2,y2,color,w=1){
    c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
  }
  function path(c,d,color,stroke,width=1){
    const p=new Path2D(d);
    if(color){c.fillStyle=color;c.fill(p);}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
  }
  function star(c,x,y,size,color=gold){
    c.save();c.translate(x,y);c.scale(size/10,size/10);
    path(c,'M0 -13 Q1 -1 10 0 Q1 1 0 13 Q-1 1 -10 0 Q-1 -1 0 -13Z',color);
    c.restore();
  }
  function sprig(c,x,y,angle,size,seed){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);c.lineCap='round';
    const rng=random(seed);
    line(c,0,0,320,0,'#937343',4);
    for(let n=0;n<12;n++){
      c.save();c.translate(n*25,0);c.rotate((n%2?1:-1)*(.26+rng()*.62));
      const len=145-n*5;
      line(c,0,0,len,0,'#897c46',2);
      for(let i=0;i<len;i+=4){
        const a=(rng()*.6+.4)*(1-i/len*.45);
        for(const d of [-1,1])line(c,i,0,i+54*a,d*(12+rng()*29)*a,['#20624f','#2b7358','#53926d','#114b3b','#608a62'][Math.floor(rng()*5)],2.3+rng()*2);
      }
      c.restore();
    }
    c.restore();
  }
  function bauble(c,x,y,r,color){
    line(c,x,0,x,y-r,'#e4b864',2);
    c.fillStyle=gold;c.fillRect(x-r*.19,y-r*1.1,r*.38,r*.3);
    const g=c.createRadialGradient(x-.4*r,y-.5*r,r*.03,x,y,r);
    g.addColorStop(0,'#fff1b6');g.addColorStop(.23,color);g.addColorStop(.8,color);g.addColorStop(1,'#3e2127');
    dot(c,x,y,r,g);star(c,x,y+4,r*.44,'#ffe9b2');
    for(let i=0;i<24;i++)dot(c,x+Math.sin(i*Math.PI/12)*r*.8,y+Math.cos(i*Math.PI/12)*r*.8,2,'#f8d893');
  }
  // The menu and recorder share one decoded pair per selected style.
  // Load scripts from an explicit list so a query string never becomes a URL.
  const looks={
    christmas:{song:'聖誕同樂 · 雪夜鐘聲'},
    'cute-christmas':{song:'可愛聖誕 · 糖霜小火車',render:'CuteChristmasPaper'},
    aurora:{song:'極光聖誕 · 北極星的來信',render:'AuroraChristmasPaper'},
    watercolor:{song:'水彩聖誕 · 雪夜的明信片',render:'WatercolorPaper'}
  };
  const pending=new Map();
  let paper,selected='christmas';
  async function loadPaper(name) {
    if(!Object.hasOwn(looks,name)||!looks[name].render)return null;
    if(!pending.has(name))pending.set(name,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='../../shared/themes/'+name+'/v1/projector.js?v=1';
      script.onload=()=>Promise.resolve().then(()=>window[looks[name].render]()).then(resolve,reject);
      script.onerror=reject;
      document.head.appendChild(script);
    }));
    try {
      return await pending.get(name);
    } catch(error) {
      pending.delete(name);
      throw error;
    }
  }
  async function select(name){
    selected=name;
    const pages=await loadPaper(name);
    if(name===selected)paper=pages;
  }
  function decor(c,wine=false){
    if(paper){c.drawImage(paper[wine?1:0],0,0,W,H);return;}
    const rng=random(145);
    const g=c.createRadialGradient(960,433,20,965,600,1180);
    g.addColorStop(0,wine?'#912e43':'#1e5747');g.addColorStop(1,wine?'#440f21':'#062820');
    c.fillStyle=g;c.fillRect(0,0,W,H);
    for(let i=0;i<122;i++){
      const x=rng()*W,y=rng()*H;
      if(i%6===0)star(c,x,y,rng()*9+4,'#ffd986ad');
      else dot(c,x,y,rng()*2.4+1,'#ffebc66b');
    }
    for(const flip of [false,true]){
      c.save();
      if(flip){c.translate(W,0);c.scale(-1,1);}
      for(let x=-60;x<900;x+=62){
        const y=30+Math.cos((x-245)/169)*49;
        line(c,x,y,x+62,30+Math.cos((x+62-245)/169)*49,'#d7ae66aa',2);
        c.shadowColor='#ffc447';c.shadowBlur=16;dot(c,x,y+4,5.4,ivory);c.shadowBlur=0;
      }
      bauble(c,128,218,49,'#b82b3e');bauble(c,260,154,29,'#d59334');
      sprig(c,-40,5,.15,1.26,11);
      sprig(c,4,-20,1.19,.93,231);
      sprig(c,-30,H-5,-.31,1.05,409);
      sprig(c,-17,H-12,-1.02,.9,111);
      for(const [x,y] of [[99,81],[88,102],[121,100],[177,1008],[161,991],[146,1017]]){
        dot(c,x,y,12,'#b53339');dot(c,x-4,y-4,3.5,'#ffc6a4');
      }
      c.restore();
    }
  }
  function snow(c,time){
    c.save();
    const rng=random(74);
    for(let i=0;i<120;i++){
      const x=rng()*W+Math.sin(i+time*.38)*19;
      const y=(rng()*H+time*(9+rng()*24))%H;
      const radius=rng()*3+.9;
      if(x<204||x>W-204||y<109||y>H-116)dot(c,x,y,radius,'#fffafaad');
    }
    c.restore();
  }
  function tree(c,x,y,h,color,snowy){
    c.save();c.translate(x,y);c.scale(h/100,h/100);
    path(c,'M-3 0 L-3 -60 L3 -60 L3 0Z',color);
    for(let j=0;j<3;j++){
      const w=17+7*j,k=-100+20*j;
      path(c,'M0 '+k+' Q'+w*.6+' '+(k+36)+' '+w+' '+(k+43)+' Q0 '+(k+48)+' '+(-w)+' '+(k+43)+' Q'+(-w*.45)+' '+(k+27)+' 0 '+k,color);
      if(snowy)path(c,'M0 '+k+' L'+w*.71+' '+(k+32)+' L0 '+(k+24)+' L'+(-w*.64)+' '+(k+32)+'Z','#eaf6ef');
    }
    c.restore();
  }
  const palettes=[
    ['#385b7d','#f9dca8','#779db2','#5c829e','#18475e','#b94a31','#f8ebe0'],
    ['#ec896b','#ffe1ae','#bd6e5d','#83566a','#422f53','#cc6238','#ffc675'],
    ['#47aab7','#fcf0b0','#6ea575','#186f6b','#125453','#c54731','#daba65'],
    ['#344686','#fa8795','#826b9d','#454781','#192946','#911d40','#9fb4cf'],
    ['#b3cdd8','#ffd2a6','#7b98a2','#447188','#264159','#984523','#ef9c43'],
    ['#0e2a46','#42848a','#285469','#173655','#0e2838','#af3535','#d2e6df']
  ];
  // Original paper-cut scenes to demonstrate the five arrangements without
  // substituting stock photography for anyone's memories.
  function illustration(index,portrait=false){
    const out=canvas(portrait?760:1280,portrait?960:800),c=out.getContext('2d');
    const i=index%6,[sky,haze,far,mid,dark,red,paper]=palettes[i],rng=random(47+index*205);
    const snowy=i===0||i===5,night=i===3||i===5;
    const w=out.width,h=out.height,midX=w*(.36+rng()*.26);
    let g=c.createLinearGradient(0,0,0,h*.6);g.addColorStop(0,sky);g.addColorStop(1,haze);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    const sun=w*(i%2?.33:.7);
    c.shadowColor='#ffffaf';c.shadowBlur=40;dot(c,sun,h*.245,night?61:85,'#fff6c8');c.shadowBlur=0;
    if(night)for(let k=0;k<88;k++)star(c,w*rng(),rng()*h*.42,1+rng()*5,'#fff4cb');
    else for(let k=0;k<12;k++){
      const x=w*rng(),y=h*(.04+rng()*.31);
      c.beginPath();c.ellipse(x,y,60+rng()*100,4+rng()*12,0,0,Math.PI*2);c.fillStyle='#fff7da65';c.fill();
    }
    for(let k=0;k<3;k++){
      c.beginPath();c.moveTo(0,h);
      for(let x=0;x<w+100;x+=80)c.lineTo(x,h*(.44+k*.08+Math.cos(x/112+i)*.074-rng()*.12));
      c.lineTo(w,h);c.fillStyle=[far,mid,dark][k];c.fill();
    }
    for(let x=0;x<w;x+=12)tree(c,x,h*.6,54+rng()*122,dark,false);
    g=c.createLinearGradient(0,h*.6,0,h);g.addColorStop(0,haze);g.addColorStop(1,sky);
    c.fillStyle=g;c.fillRect(0,h*.59,w,h*.43);
    for(let k=0;k<350;k++){
      const x=rng()*w,y=h*(.59+.41*rng());
      line(c,x,y,x+rng()*80,y,Math.abs(x-sun)<95?'#fff8bca3':'#ffffff30',rng()*4);
    }
    c.beginPath();c.moveTo(0,h*.55);c.bezierCurveTo(w*.52,h*.59,w*.86,h*.73,0,h*.77);c.fillStyle=paper;c.fill();
    if(i===2||i===1){
      c.save();c.translate(midX,h*.62);
      path(c,'M-104 0L98 0L60 22H-72Z',dark);line(c,0,0,0,-206,dark,5);
      path(c,'M-6 -202L-6 -14H-101Z',ivory);path(c,'M8 -144L8 -14H80Z',red);
      c.restore();
    }else{
      c.save();c.translate(midX-58,h*.64);
      for(let j=0;j<3;j++){
        c.save();c.translate((j-1)*133,-Math.abs(j-1)*3);c.scale(j===1?1.15:.76,j===1?1.15:.76);
        c.fillStyle=j===1?red:mid;c.fillRect(-61,-88,122,88);
        path(c,'M-76 -83L0 -171L76 -83Z',dark);
        path(c,'M-84 -84L0 -180L84 -84L70 -81L0 -154L-70 -81Z',snowy?ivory:red);
        c.fillStyle='#ffd97f';c.shadowColor='#ffb327';c.shadowBlur=16;
        for(const x of [-45,21])c.fillRect(x,-65,24,31);
        c.shadowBlur=0;line(c,-33,-64,-33,-34,red,2);line(c,33,-64,33,-34,red,2);
        c.fillStyle=dark;c.fillRect(-13,-54,26,54);dot(c,0,-110,10,gold);
        c.restore();
      }
      c.restore();
    }
    for(const flip of [0,1]){
      c.save();if(flip){c.translate(w,0);c.scale(-1,1);}
      path(c,'M0 '+h*.71+' Q'+w*.26+' '+h*.79+' '+w*.65+' '+h+' H0Z',dark);
      for(let k=0;k<6;k++){
        const x=rng()*.26*w;
        tree(c,x,h*(.74+rng()*.22),h*(.18+rng()*.43)*(1-x/w*2.5),k%2?dark:mid,snowy);
      }
      c.restore();
    }
    if(snowy)for(let n=0;n<178;n++)dot(c,w*rng(),h*rng(),1+rng()*3,'#fffeeac7');
    else for(let n=0;n<5;n++){
      const x=midX+rng()*170-85,y=h*.15+rng()*100;
      path(c,'M'+x+' '+y+' q9 -3 17 6 q5 -10 17 -10',null,dark,3.5);
    }
    return out;
  }
  window.ChristmasArt={W,H,select,loadPaper,looks,get cute(){return selected==="cute-christmas" && !!paper;},canvas,decor,snow,illustration,star,line,ivory,gold};
})();
