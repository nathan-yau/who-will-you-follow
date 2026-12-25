/* Offline TV paper. Inline SVG as a data URL here so the local canvas stays
   exportable. File URLs fetched as images would prevent MP4 recording. */
(function () {
'use strict';
const cream='#fffaf0',ink='#73393a',milk='#fffef8',rose='#ed536c',berry='#af314a',mint='#62cdb2',pine='#227971',honey='#ffc967';
const group=(s,t,more='')=>'<g transform="'+t+'" '+more+'>'+s+'</g>';
const at=(s,x,y,k=1,angle=0)=>group(s,'translate('+x+' '+y+') rotate('+angle+') scale('+k+')');
const line=(d,s=ink,w=3)=>'<path d="'+d+'" fill="none" stroke="'+s+'" stroke-width="'+w+'"/>';
const p=(d,f,s="none",w=3)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const dot=(x,y,r,f=milk,s="none",w=3)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const oval=(x,y,r,h,f,s="none",w=3)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+r+'" ry="'+h+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const rect=(x,y,w,h,f,r=0,s='none',t=3)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+t+'"/>';
const mul=(n,cb)=>Array.from({length:n},(_,i)=>cb(i)).join('');
const sides=cb=>[-1,1].map(cb).join('');
const grad=(id,...colors)=>'<linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1">'+colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
const shade=(x,y,r)=>oval(x,y,r,r*.16,'#ad99af38');
const star=p('M0-17Q3-22 7-9L17-7Q22-5 13 3L10 5Q14 21 7 17L0 13L-8 17Q-15 21-11 5L-18-2Q-22-8-6-9Z',honey,'#b86a42',2.6)+line('M-10-4L-5-5L-2-10',milk,2.6);
const glint=p('M0-12Q2-2 10 0Q2 2 0 12Q-2 2-10 0Q-2-2 0-12',milk,milk,2);
const heart=p('M0 11C-29-4-10-19 0-9C13-19 26-3 0 11',rose,berry,2)+oval(-7,-6,3,2,cream);
function snowflake(x,y,r,col=milk){
  return at(mul(6,j=>at(line('M0 0V-19M-5-12L0-8L5-12',col,2.6),0,0,1,j*60)),x,y,r/20);
}
const bow=p('M-3 4L-16 26L-4 24L1 32L6 8L19 26L23 18L31 19L14-1',rose,ink,3)+sides(d=>group(p('M0-5Q33-34 35-12Q44 23 20 16L1 8Z',rose,ink,3)+line('M12 1L22-3',berry,3)+line('M23-12Q32-19 31-9','#ffacb7',3),'scale('+d+' 1)'))+rect(-10,-10,20,21,'#fd7585',7,ink,3);
function face(x,y,k=1,kind=0){
  return at(sides(d=>oval(27*d,6,7.6,4.6,'#ff9195')+
   (kind===1&&d===1?line('M20 -5L13 -1L20 1',ink,3.6):oval(16*d,-2,4.3,5.6,'#522d2e')+dot(16*d-1,-4,1.5,milk)))+
   (kind===0?p('M-3 0Q0-2 3 0L0 3Z',ink,ink,1.8)+line('M-7 5Q-4 10 0 4Q4 10 7 5M0 2V5',ink,2.8):p('M-6 4Q0 7 6 4Q3 17-4 11Z','#f77479',ink,2.6)),x,y,k)
}
const bell=p('M-10 0Q-10-17 0-17T10 0L14 6Q17 10 0 10T-14 6Z',honey,'#984c34',2.5)+line('M-7 4H7M-4-6Q-3-12 1-12',cream,2.5)+dot(0,11,3.6,ink);
function gift(c,a){
 return rect(-21,-35,42,35,c,5,ink,2.6)+rect(-24,-38,48,11,c,3,ink,2.6)+rect(-5,-37,10,36,a,1)+line('M-15-20V-10',cream,3)+line('M0 -39C-26-41-19-68 0-40C10-62 29-44 0-39',ink,6)+line('M0 -39C-26-41-19-68 0-40C10-62 29-44 0-39',a,3.4);
}
function cane(h=85){
 const d='M0 0V-'+(h-20)+'a22 22 0 0 1 44 0';
 return line(d,'#ad4d50',20)+line(d,milk,15)+'<path d="'+d+'" fill="none" stroke="#f15b69" stroke-width="15" stroke-dasharray="8 11" stroke-linecap="butt"/>'+at(bow,0,-h*.4,.55,8);
}
// Marzipan lamb with a pom-pom hat and a knitted winter scarf. Feet at y=0.
function lamb(){
 const foot=sides(d=>oval(20*d,-8,12,10,'#efbc96',ink,3.6)+line('M'+(20*d)+' -4v5',ink,2.3));
 const body=p('M-31-54Q-50-45-39-33Q-51-17-33-13Q-30-1-14-6Q-5 1 4-6Q21 2 27-10Q48-9 41-31Q52-45 33-56Z',cream,ink,3.6);
 const scarf=p('M10-54Q18-26 42-21L48-38Q27-39 31-60',mint,ink,3)+line('M33 -23L39-35M21-31L28-42',cream,4)+
 p('M-35-65Q-48-55-36-46Q-2-31 33-47Q44-53 33-66Z',mint,ink,3.5)+line('M-26-52L-27-58M-12-48L-13-56M7-47L7-57M23-51L22-58',cream,5)+at(bell,-2,-40,.68,5);
 const fluff=p('M-47-102Q-43-123-24-120Q-9-135 7-121Q32-131 39-111Q61-111 61-89Q75-76 57-66Q57-46 33-51Q19-38 4-47Q-15-37-28-51Q-47-44-53-62Q-76-67-62-87Q-64-103-47-102',milk,ink,4);
 const ears=sides(d=>at(oval(0,0,12,16,'#ffd7b9',ink,3.2)+oval(0,4,5.4,8,'#f49693'),d*55,-89,1,-d*60));
 const wool=p('M-42-83C-42-99-29-105-20-100Q-11-90-1-99Q11-91 19-102Q44-107 45-80Q48-55 0-55Q-45-55-42-83Z','#ffe4c7','#bd7660',2.4)+line('M-30 -106Q-22-92-10-102Q0-88 14-103Q20-96 28-104','#a86252',2.6);
 const hat=at(p('M-46 1C-40-52 8-70 49-24L63-7L53-3L35-12L39 0Z',rose,ink,3.6)+p('M16-39Q35-32 45-17L34-21L29-3H-3Q21-13 16-39','#cc3f57')+line('M-31-22Q-23-35-10-37','#ffacb2',5)+
 p('M-45-6Q-38-15-18-13Q-9-19 2-13Q14-17 24-11Q52-12 45 6Q39 13 15 8Q2 14-10 9Q-30 14-36 8Q-56 10-45-6Z',milk,ink,3.6)+dot(58,-9,14,milk,ink,3)+at(star,0,-22,.46,12),-1,-114,.98,10);
 const hand=sides(d=>at(oval(0,0,9,10,cream,ink,3),d*31,-24));
 return foot+body+at(scarf,0,10)+ears+fluff+wool+face(1,-79,1.08)+hat+hand;
}
function cookie(){
 return p('M-25-69C-57-84-70-56-48-45L-32-39L-43-15C-51 5-23 12-13-3L0-20L15-3C29 11 53-4 42-20L31-40L52-49C67-63 50-84 25-68Z','#d88b4a',ink,4)+
    sides(d=>group(line('M43-70Q37-63 43-59L40-47M17-7Q20-18 32-16L40-24',cream,4),'scale('+d+' 1)'))+
    oval(0,-99,51,48,'#e8a363',ink,4)+line('M-43-108Q-40-135-12-138Q22-145 39-120',cream,5)+
    line('M-33-117Q-19-108-13-119Q-6-107 5-117Q14-106 27-117',cream,4)+
    face(0,-92,1.18,1)+at(bow,0,-57,.7,2)+dot(-3,-32,4,cream,ink,1.7)+
    at(p('M0 0Q-23-11-16-32L-4-25L4-29Q15-14 0 0',mint,pine,2.8)+p('M0 0L8-21L13-15L28-19L27-4Q6 6 0 0',mint,pine,2.8)+dot(1,0,7,rose,ink,2.6)+dot(13,-4,6,rose,ink,2.4),24,-131);
}

function tree(kind=0){
 const rim=kind?'#b85767':'#33736b',fill=kind?'#ff8d9f':'#54b7a2',shade=kind?'#f56982':'#308d82';
 const layer=(dx,dy,k)=>at(p('M-63-9C-54-30-22-70-2-80C13-73 50-38 64-10Q74 8 52 10Q44 22 27 14Q12 28 0 17Q-17 29-28 13Q-49 25-54 9Q-72 11-63-9Z',shade,rim,3)+
 p('M-62-11Q0-112 62-11Q54 14 33 1Q18 18 1 7Q-15 19-30 2Q-53 14-62-11Z',fill)+
 p('M-60-13Q0-112 60-13Q45-6 40-18Q16-6 8-21Q-9-7-20-21Q-32-8-40-19Q-55-6-60-13',milk,'#80c8bb',2)+
 line('M-53-2Q-4 21 51-5','#ffe28e',2.2)+mul(5,i=>at(dot(0,0,5.2,[rose,cream,honey,kind?pine:rose,cream][i],rim,1.9)+dot(-1,-2,1.7,milk),(i-2)*21,5-Math.abs(i-2)*4)),dx,dy,k);
 return rect(-11,-42,22,42,'#c58059',8,ink,3)+layer(0,-37,1)+layer(-1,-81,.82)+layer(1,-120,.61)+at(star,0,-161,.89,-7);
}
const flurry=(seed,w,h,n)=>{
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 return mul(n,j=>{const x=Math.floor(rand()*w),y=Math.floor(rand()*h),r=+(1+rand()*2.7).toFixed(1);return j%21===1?snowflake(x,y,r*3.8):j%9===4?at(glint,x,y,r*.22):dot(x,y,r,j%7?'#ffffffbb':'#fff7b6')});
}
function garland(){
 const sizes=[0,40,80,120,160,200,240,280,320,360];
 const ht=x=>Math.round(88-x*x/1430);
 const s=line('M0 88Q190 88 380-13',pine,3)+sizes.map((x,i)=>{
  const pos=ht(x),color=[rose,cream,honey,mint][i%4];
  if(i===2||i===6){
    const y=i===2?75:54;
    return line('M'+x+' '+pos+'v'+y,'#bf8063',2.3)+at(i===2?
      dot(0,0,21,rose,ink,3)+p('M-19-4L-10 1L-3-5L5 0L11-6L20-2V6L13 2L6 8L-2 3L-11 9L-19 3',cream)+oval(-9,-12,5,3,milk)+at(bow,0,-22,.48,-10):
      at(star,0,0,1.2,6)+at(bow,-1,-23,.47,-7),x,pos+y);
  }
  return at(rect(-4,0,8,8,ink,2)+oval(0,13,7.4,9.4,color,ink,2)+dot(-2,11,2,milk),x,pos,1,-x*.056)
 }).join('');
 return s;
}
const swatch=[
 ['#96e4dc','#d4f4e7','#fff0d0','#a3dcd9','#77c4bc','#faece9'],
 ['#ffb7c4','#ffddd9','#fff0cb','#f2abb4','#cd879a','#fde5ee'],
 ['#a89cd8','#d8cdf4','#ffe1e5','#aeabdc','#9482bf','#f8edfb']
];
function hills(w,h,y,k,i){
 const [,,last,fade,deep,floor]=swatch[i];
 return group(p('M0 60Q155-88 291 8Q395-50 536 17Q710-80 891 26Q980-31 1024 13V242H0Z',fade)+
 mul(24,j=>{
   const ht=(j*117%91)+50,pos=Math.round(32+Math.sin(j*2)*14);
   return at(p('M-36 0Q-50-7-27-32Q-43-34-20-58Q-31-59-3-97Q2-104 19-67Q36-53 19-54Q46-31 27-27Q51-4 33 0Z',deep)+p('M-22-60Q-4-107 4-96L20-61L10-55L-1-60L-11-53Z',milk),j*45,pos,ht/110)
 })+p('M0 2Q120-39 310 22T633 20Q875-20 1024 7V900H0Z',floor)+
 p('M0 9Q155-30 330 47Q540 100 727 30T1024 20V1024H0Z',cream),
 'translate(0 '+y+') scale('+(w/1024)+' '+k+')');
}
function snowEdge(w,h,n,scale=1){
 return group(p('M0 1Q83 6 129 50T332 83Q505 63 605 77T843 53T1024-2V180H0Z',swatch[n][3])+
  p('M0 25Q158 112 315 104Q533 93 802 121Q907 84 1024 29V210H0Z',swatch[n][5])+
  p('M0 118Q180 78 326 133Q529 94 800 147Q940 118 1024 92V220H0Z',milk),
  'translate(0 '+(h-169*scale)+') scale('+w/1024+' '+scale+')');
}

function paper(i) {
 const [sky,mid,base]=swatch[i];
 // Keep faces outside the wider polaroids and the chapter photograph.
 const size=i ? 0.54 : 0.77;
 const drawing=flurry(999+423*i,1024,487,164)+hang(1024,.73)+hills(1024,576,487,.8,i)+
  snowEdge(1024,576,i,.72)+
  at(shade(75,0,93)+at(cane(),5,-3,1.29,-9)+at(lamb(),85,0,1,-7)+at(gift(rose,honey),26,5,1.1,4),6,548,size)+
  at(shade(-78,0,88)+at(tree(i!==1),-5,-6,1.14)+at(cookie(),-100,0,1.03,8)+at(gift(mint,honey),-26,4,1.22),1014,546,size);
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1024 576" stroke-linecap="round" stroke-linejoin="round">'+
  '<defs>'+grad('sky',sky,mid,base,cream)+'</defs>'+rect(0,0,1024,576,'url(#sky)')+drawing+'</svg>';
}
function wrap(w,s){return s+group(s,'translate('+w+' 0) scale(-1 1)');}
function hang(w,k){return wrap(w,at(garland(),0,-4,k));}
window.CuteChristmasPaper = async function() {
  return Promise.all([0,1].map(async i=>{
    const image=new Image();
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(paper(i));
    await image.decode();
    return image;
  }));
};
})();
