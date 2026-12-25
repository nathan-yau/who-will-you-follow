/* Build-only costume layer. Widths and the bottom centre of each brim are
   in the same 120 × 120 drawing space as rig-meadow.js. Keep eye lines,
   antlers and ears visible, including on profile and very small heads. */
(function(){
  'use strict';
  // Centre x, y, width, tilt (degrees), pom-pom direction.
  const hats=[null,
    [64,43,42,-8,1], [58,49,32,7,1], [60,36,58,5,-1], [61,43,59,-7,1], [54,39,48,8,-1],
    [62,39,51,-9,1], [58,43,50,6,-1], [61,37,51,-8,1], [55,43,45,7,-1], [59,44,48,4,-1],
    [57,46,48,-10,1], [63,52,44,7,-1], [63,49,45,-9,1], [48,60,48,8,-1], [49,48,30,5,-1],
    [65,51,33,-4,1], [64,51,35,12,1], [56,45,42,-6,1], [49,39,39,11,1], [54,46,41,6,-1],
    [61,36,48,-7,1], [66,40,46,8,-1], [60,34,48,-6,1], [72,33,50,12,-1], [64,38,48,-3,1],
    [67,43,45,-8,1], [61,38,43,7,-1], [55,37,41,-6,1], [57,43,32,5,-1], [59,30,26,-5,1],
    [61,31,44,7,1], [66,32,37,7,-1], [60,34,41,-6,1], [60,47,41,-6,1], [59,36,30,5,-1],
    [64,35,43,6,-1], [59,38,34,-6,1], [55,31,51,-5,1], [35,57,45,-16,-1], [63,35,47,6,1],
    [64,43,48,-8,1], [63,42,45,9,-1], [68,44,39,8,1], [61,34,49,-10,1], [57,38,37,9,-1],
    [66,42,47,-7,1], [61,46,41,2,-1], [52,24,32,9,1], [61,35,50,-6,-1], [39,37,34,9,1],
    [54,40,49,-4,1], [57,24,41,8,1], [43,42,37,-6,1], [42,42,37,-7,-1], [55,40,42,3,1],
    [65,33,43,13,-1], [61,26,35,8,1], [60,49,27,-4,1], [54,33,43,5,-1], [56,39,34,-4,1]
  ];
  function hat(c,id) {
    const [x,y,w,angle,d]=hats[id];
    c.save(); c.translate(x,y); c.rotate(angle*Math.PI/180); c.scale(w*d/100,w/100);
    c.lineJoin='round';c.lineCap='round';
    const cocoa='#4c261e', white='#fffdf3', toast='#f4d9bc', velvet='#ae2036';
    function paint(path,fill,stroke=cocoa,line=5.6) {
      if(typeof path==='string')path=new Path2D(path);
      if(fill){c.fillStyle=fill;c.fill(path);}
      if(stroke){c.lineWidth=line;c.strokeStyle=stroke;c.stroke(path);}
    }
    function ball(x,y,r,color,stroke=null,width=3){
      const b=new Path2D();b.arc(x,y,r,0,2*Math.PI);paint(b,color,stroke,width);
    }
    const top='M-42-15C-37-50-17-74 11-73Q43-74 59-37L48-29L34-36L40-12Z';
    const striped=[3,8,14,17,20,27,32,36,41,48,52,57].includes(id);
    const fabric=c.createLinearGradient(-8,-73,12,-14);
    fabric.addColorStop(0,'#ff6d63');fabric.addColorStop(.54,'#ee3448');fabric.addColorStop(1,'#d51b39');
    paint(top,fabric);
    c.save();c.clip(new Path2D(top));
    if(striped)paint('M-43-47Q-5-56 38-28M-28-68Q4-71 52-44',null,'#ffebbc',9);
    paint('M33-36Q18-55 10-54Q25-38 14-27Q-14-33-39-20L-45-6H45Z',velvet+'c0',null);
    paint('M-28-41Q-18-58-5-60',null,'#ffb69a',5);
    c.restore();
    paint(top,null);
    paint('M34-36Q27-48 21-48',null,cocoa,4.4);
    const cuff='M-48-11Q-51-23-38-25Q-30-31-19-27Q-11-33 0-29Q8-32 18-27Q27-29 34-24Q47-25 46-14Q51-2 40-1Q34 5 23 1Q10 4 1 0Q-10 3-19 0Q-28 5-36 0Q-49 3-48-11Z';
    paint(cuff,white);
    c.save();c.clip(new Path2D(cuff));
    paint('M-55-11Q-42-4-32-10Q-27-4-17-9Q-9-5 1-11Q13-5 21-10Q36-5 48-14V9H-53Z',toast,null);
    c.restore();paint(cuff,null);
    const tip='M46-47Q50-56 60-51Q69-54 73-44Q82-38 74-30Q73-19 61-21Q52-16 46-25Q34-26 39-37Q36-44 46-47Z';
    paint(tip,white);
    paint('M42-33Q53-24 62-31Q67-29 72-34Q70-23 61-24Q52-19 48-28Q43-27 42-33Z',toast,null);
    if(id%3===0){
      paint('M-22-41L-18-32L-8-31L-15-23L-14-13L-23-18L-32-13L-31-23L-38-31L-27-32Z','#ffcf55',cocoa,3.6);
      ball(-23,-29,3,white);
    }else if(id%3===1){
      paint('M-23-16Q-31-5-44-10L-41-16L-47-22Q-36-28-23-16Z','#4cac7d',cocoa,3.4);
      paint('M-24-19L-27-34L-21-32L-16-42L-11-33L-5-31Q-10-18-24-19Z','#57b987',cocoa,3.4);
      ball(-27,-20,6,'#f8554f',cocoa,3.2);ball(-18,-15,6,'#ea3242',cocoa,3.2);ball(-28,-22,2,white);
    }else{
      paint('M-14-47v7m0 10v7m-12-12h7m10 0h7',null,'#fff3ce',4.4);
      ball(3,-50,3.2,white);ball(-29,-43,2.5,white);
    }
    c.restore();
  }

  // Compose game assets once during the build. Keep original sources read-only.
  // The same transform is used for the landmark table and each exported sprite.
  window.buildChristmasCostume=function(id,image){
    const density=4,margin=60;
    const tile=document.createElement('canvas');
    tile.width=tile.height=240*density;
    const c=tile.getContext('2d',{willReadFrequently:true});
    c.scale(density,density);c.translate(margin,margin);
    const ratio=120/Math.max(image.naturalWidth,image.naturalHeight);
    const w=image.naturalWidth*ratio,h=image.naturalHeight*ratio;
    c.drawImage(image,(120-w)/2,(120-h)/2,w,h);
    hat(c,id);
    const a=c.getImageData(0,0,tile.width,tile.height).data;
    let x0=tile.width,y0=tile.height,x1=0,y1=0;
    for(let i=3;i<a.length;i+=4){
      if(a[i]<42)continue;
      const x=(i>>2)%tile.width,y=Math.floor((i>>2)/tile.width);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const size=112/Math.max(x1-x0+1,y1-y0+1);
    const dx=60-size*(x0+x1+1)/2,dy=60-size*(y0+y1+1)/2;
    const icon=document.createElement('canvas');icon.width=icon.height=320;
    const paint=icon.getContext('2d');paint.scale(320/120,320/120);
    paint.imageSmoothingQuality='high';
    paint.drawImage(tile,dx,dy,tile.width*size,tile.height*size);
    const landmarks=window.GNRigMeadow[id].map((value,i)=>{
      if(!value)return 0;
      const offset=(i===6 || (i<6 ? i%2===1 : i%2===0))?dy:dx;
      return Math.round(((value+margin)*density*size+offset)*100)/100;
    });
    return {icon,landmarks};
  };
})();
