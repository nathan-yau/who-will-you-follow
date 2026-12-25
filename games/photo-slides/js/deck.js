/* Local slideshow. Only the preview path can request the fictional photo sheets.
   Keep the chosen visual style on each slide so a theme change during playback
   never alters the live show or an in-progress recording. */
(function(){
  'use strict';
  const planner=window.SlidePlanner;
  const styles=['christmas','cute-christmas','aurora','watercolor'];
  const resolve=style=>styles.includes(style)?style:'christmas';
  function styled(slides,style){
    return slides.map((slide,i)=>({...slide,style:resolve(style),index:i}));
  }
  const plan=(items,options={})=>styled(planner.plan(items,options),options.style);
  async function prepare(items,options={},progress,cancelled){
    const slides=await planner.prepare(items,options,progress,cancelled);
    return styled(slides,options.style);
  }

  // Use the same photos in all previews so the design is easy to compare.
  const examples=[
    ['opening','電影開場',[4]],
    ['full','全幅合照',[7],'聖誕聚餐','12 · 19'],
    ['split','雜誌雙頁',[0,5],'相聚的時光','12 · 19'],
    ['float','浮光掠影',[1,3],'山湖之間','07 · 18'],
    ['film','菲林相帶',[2,1,3,0],'一年四季',''],
    ['portraits','直相藝廊',[4,5,6],'冬日市集','12 · 12'],
    ['wall','相片牆',[1,2,3,0,7,5],'這一年，我們一起',''],
    ['spotlight','柔焦特寫',[5],'初雪那天','12 · 12'],
    ['chapter','活動扉頁',[3],'盛夏湖畔','07'],
    ['closing','片尾祝福',[7]]
  ];
  const layouts=examples.map(([id,name,scenes])=>[id,name,scenes.length]);
  function demo(style,options={}){
    return styled(examples.map(([layout,name,scenes,title='',date=''])=>({
      layout,name,title,date:date?'2026 · '+date:'',preview:true,
      duration:planner.duration(scenes.length,options),
      items:scenes.map(scene=>({scene,portrait:scene>=4&&scene<=6}))
    })),style);
  }

  // Using embedded webp bytes in a lazy local script keeps file:// canvases
  // origin-clean for captureStream, without contacting a CDN or reading an album.
  let bundle;
  const sheets=new Map();
  function samples(){
    if(!bundle)bundle=new Promise((ok,fail)=>{
      const script=document.createElement('script');
      script.src='assets/preview.js?v=1';
      script.onload=()=>ok(window.SlideSamples);
      script.onerror=()=>fail(Error('Missing preview photos'));
      document.head.appendChild(script);
    });
    return bundle;
  }
  async function loadImage(src){
    const image=new Image();
    image.src=src;
    await image.decode();
    return image;
  }
  async function sample(item){
    const id=item.scene;
    try{
      const key=id<4?'land':id<7?'portrait':'hero';
      const data=await samples();
      if(!sheets.has(key))sheets.set(key,loadImage(data[key]));
      const image=await sheets.get(key);
      if(key==='hero')return image;
      const col=id<4?id%2:id-4, row=id<4?Math.floor(id/2):0;
      const w=image.width/(id<4?2:3),h=image.height/(id<4?2:1);
      const canvas=ChristmasArt.canvas(Math.floor(w)-12,Math.floor(h)-12);
      canvas.getContext('2d').drawImage(image,Math.round(col*w)+6,Math.round(row*h)+6,
        canvas.width,canvas.height,0,0,canvas.width,canvas.height);
      return canvas;
    }catch(_){
      return ChristmasArt.illustration(id%6,item.portrait);
    }
  }
  async function photo(item,count){
    const image=await loadImage(PhotoLibrary.url(item.id));
    // Decode sequentially, keeping only display-size pixels for the animation.
    const maxWidth=count===1?2112:count<=3?1440:1040;
    const scale=Math.min(1,maxWidth/image.width,1190/image.height);
    const canvas=ChristmasArt.canvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
    const c=canvas.getContext('2d');
    c.imageSmoothingQuality='high';
    c.drawImage(image,0,0,canvas.width,canvas.height);
    image.removeAttribute('src');
    return canvas;
  }
  async function render(slide){
    const images=[];
    for(const item of slide.items){
      try{ images.push(await (slide.preview?sample(item):photo(item,slide.items.length))); }
      catch(_){ /* Keep the other pictures if a local file is no longer readable. */ }
    }
    if(!images.length)return null;
    const fallback=['','spotlight','split','float','film'];
    const layout=images.length===slide.items.length?slide.layout:fallback[images.length]||'wall';
    // Loading a slide's artwork must not switch the menu or its music.
    const art=slide.style==='watercolor'?await ChristmasArt.loadPaper(slide.style):null;
    return SlideScenes.compose({...slide,layout},images,art);
  }
  window.PhotoDeck={plan,prepare,layouts,demo,render};
})();
