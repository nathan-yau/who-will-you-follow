(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const library=PhotoLibrary, art=ChristmasArt, deck=PhotoDeck;
  const look=$('partyLook'), style=$('slideStyle'), party=$('party');
  const settings=$('preferences'), preparing=$('preparing');
  const tiles=[...settings.querySelectorAll('[data-slide-style]')];
  const params=new URL(location.href).searchParams;
  const prefs=['partyLook','slideStyle','seconds','layout','captions','chapters','bookends','adaptive','motion','snow'];
  const storeKey=GameGroup.key('projector.preferences.v1');
  const saved={};
  const value=id=>$(id).type==='checkbox'?$(id).checked:$(id).value;
  const hasOption=(el,key)=>[...el.options].some(o=>o.value===key);
  if(!GameGroup.scoped)look.querySelector('[value=auto]').remove();
  $('motion').checked=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  try{
    const data=JSON.parse(localStorage.getItem(storeKey)||'{}');
    for(const id of prefs){
      const el=$(id);
      if(el.type==='checkbox'){
        if(typeof data[id]!=='boolean')continue;
        el.checked=data[id];
      }else{
        if(!hasOption(el,data[id]))continue;
        el.value=data[id];
      }
      saved[id]=data[id];
    }
  }catch(_){}
  // A shortcut changes this launch only. Save each setting on explicit edits.
  if(hasOption(look,params.get('look')))look.value=params.get('look');
  if(hasOption(style,params.get('style')))style.value=params.get('style');
  const audio=new Audio();audio.loop=true;
  let track,active='menu',exit,first=0,waiting=false,pending=null;

  function slideStyle(){
    return style.value==='auto'?(party.dataset.look||'christmas'):style.value;
  }
  function updateSettings(){
    for(const tile of tiles)tile.setAttribute('aria-pressed',String(tile.dataset.slideStyle===slideStyle()));
    $('chapters').disabled=!$('captions').checked;
    $('adaptive').disabled=$('layout').value==='single';
    $('snow').disabled=!$('motion').checked;
  }
  settings.onchange=({target})=>{
    if(!prefs.includes(target.id))return;
    updateSettings();
    first=0;
    saved[target.id]=value(target.id);
    try{localStorage.setItem(storeKey,JSON.stringify(saved));}catch(_){}
  };
  for(const tile of tiles)tile.onclick=()=>{
    style.value=tile.dataset.slideStyle;
    style.dispatchEvent(new Event('change',{bubbles:true}));
  };
  // Thumbnails use the same opening frame as the projector, never the local album.
  let drawingTiles=false;
  async function drawTiles(){
    if(drawingTiles||tiles.every(tile=>tile.dataset.drawn))return;
    drawingTiles=true;
    const buffer=art.canvas(),ctx=buffer.getContext('2d');
    try{
      await ready;
      for(const tile of tiles){
        if(!settings.open)break;
        if(tile.dataset.drawn)continue;
        const slide=deck.demo(tile.dataset.slideStyle)[0];
        const frame=await deck.render({...slide,hideLabel:true});
        if(!frame)continue;
        frame.draw(ctx,.85);
        const target=tile.querySelector('canvas');
        target.getContext('2d').drawImage(buffer,0,0,target.width,target.height);
        tile.dataset.drawn='true';
      }
    }catch(error){console.warn('未能載入風格示意圖。',error);}
    finally{buffer.width=0;drawingTiles=false;}
  }

  function card(selector,guess){
    const c=document.querySelector(selector).getContext('2d');
    const mini=(image,x,y,angle)=>{
      c.save();c.translate(x,y);c.rotate(angle);c.shadowColor='#27180d50';c.shadowBlur=7;c.shadowOffsetY=4;
      c.fillStyle='#fffef1';c.fillRect(-96,-68,192,146);c.shadowColor='transparent';
      c.drawImage(image,-88,-60,176,110);c.restore();
    };
    if(guess){
      mini(art.illustration(3),174,86,-.09);
      c.translate(258,98);c.rotate(-.19);
      c.lineWidth=18;c.lineCap='round';art.line(c,19,24,49,68,'#82374a',18);
      c.fillStyle='#164637';c.beginPath();c.arc(0,0,51,0,2*Math.PI);c.fill();
      c.lineWidth=6;c.strokeStyle='#dbad62';c.stroke();c.textAlign='center';c.fillStyle='#ffedbe';c.font='italic bold 80px Georgia';c.fillText('?',-2,26);
    }else{
      mini(art.illustration(2),143,84,-.15);
      mini(art.illustration(0),241,88,.137);
    }
  }
  let themeRequest=0,lookReady;
  async function applyLook(){
    const group=window.GameNight?.current?.theme?.split('@')[0]||document.documentElement.dataset.theme;
    const choice=look.value==='auto'?group:look.value;
    let theme=Object.hasOwn(art.looks,choice)?choice:'christmas';
    if(party.dataset.look===theme&&!party.hasAttribute('aria-busy'))return;
    const request=++themeRequest;
    party.setAttribute('aria-busy','true');
    try{
      try{await art.select(theme);}
      catch(_){
        if(request!==themeRequest)return;
        theme='christmas';
        await art.select(theme);
        status('未能載入活動主題，請確認已解壓整個資料夾。');
      }
      if(request!==themeRequest)return;
      party.dataset.look=theme;
      art.decor($('evergreen').getContext('2d'));
      updateSettings();
      if(track&&!track.startsWith('blob:'))$('themeTrack').click();
    }finally{
      if(request===themeRequest)party.removeAttribute('aria-busy');
    }
  }
  function refreshLook(){
    if(active==='menu')lookReady=applyLook();
  }
  look.addEventListener('change',refreshLook);
  if(GameGroup.scoped)GameTheme.onChange(()=>{if(look.value==='auto')refreshLook();});
  updateSettings();
  if(window.GiftPresent)document.querySelector('.ps-present').innerHTML=GiftPresent.markup();
  card('.ps-photos canvas',false);card('.ps-recall canvas',true);
  function status(message){
    $('partyStatus').textContent=message||'免手機放映 · 相片只留在這部裝置　/　按 M 返回選單';
    $('album').textContent=library.count?'本機相簿 · '+library.count+' 張':'＋ 選取本機相片';
  }
  function home(message){
    const prior=active;
    active='menu';
    if(exit){
      const close=exit;exit=null;
      const index=close();
      if(prior==='show')first=index||0;
    }
    for(const id of ['majorityHost','memoryHost','giftsHost','projector'])$(id).hidden=true;
    $('menu').hidden=false;
    refreshLook();
    status(typeof message==='string'?message:'');
  }
  async function fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch(_){status('此瀏覽器不支援全螢幕，請改用瀏覽器的放映模式。');}
  }
  document.addEventListener('fullscreenchange',()=>{
    $('full').textContent=$('expand').textContent=document.fullscreenElement?'離開全螢幕':'全螢幕';
  });
  function options(){
    const prefs={
      style:slideStyle(),layout:value('layout'),captions:value('captions'),seconds:value('seconds'),
      chapters:!$('chapters').disabled&&value('chapters'),bookends:value('bookends'),
      adaptive:!$('adaptive').disabled&&value('adaptive'),motion:value('motion'),
      snow:!$('snow').disabled&&value('snow')
    };
    return {...prefs,duration:+prefs.seconds*1000,music:track?audio:null,fullscreen,home};
  }
  function progress(done,total){
    $('prepareProgress').max=total;
    $('prepareProgress').value=done;
    $('prepareMsg').textContent='已檢查 '+done+' / '+total+' 張相片';
  }
  function cancelPreparation(){
    pending=null;
    preparing.close();
    status('已取消準備。');
  }
  $('prepareCancel').onclick=cancelPreparation;
  preparing.oncancel=e=>{e.preventDefault();cancelPreparation();};
  async function start(mode){
    if(active!=='menu'||pending||GameGroup.closed)return;
    const job=pending={};
    const cancelled=()=>pending!==job||GameGroup.closed;
    try{
      await ready;
      if(cancelled())return;
      if(mode!=='demo'&&!library.count){
        if(mode==='record')$('videoHelp').textContent='請先回到選單，選取本機相片。';
        else{waiting=true;library.pick();}
        return;
      }
      if(settings.open)settings.close();
      if(mode!=='demo'){
        progress(0,library.count);
        preparing.showModal();
      }
      while(!cancelled()&&party.hasAttribute('aria-busy'))await lookReady;
      if(cancelled())return;
      const opts=options();
      const items=mode==='demo'?deck.demo(opts.style,opts):await deck.prepare(
        Array.from({length:library.count},(_,i)=>library.get(i+1)),opts,
        (done,total)=>{if(!cancelled())progress(done,total);},cancelled);
      if(cancelled())return;
      if(preparing.open)preparing.close();
      if(!items.length){status('未能讀取相片，請改用 JPG、PNG 或 WebP。');return;}
      active=mode;
      if(mode==='record'){
        try{status(await PhotoProjector.record(items,opts));}
        finally{active='menu';refreshLook();}
      }else{
        $('menu').hidden=true;
        $('projector').hidden=false;
        exit=PhotoProjector.play(items,{...opts,start:mode==='demo'?0:first%items.length});
      }
    }catch(error){
      if(!cancelled())home((mode==='record'?'未能製作備份。':'未能開始播放。')+error.message);
    }finally{
      if(pending===job){
        pending=null;
        if(preparing.open)preparing.close();
      }
    }
  }
  async function game(name){
    if(active!=='menu'||pending||GameGroup.closed)return;
    // Draw the local stage with the selected theme, even on a cold shortcut launch.
    if(name==='gifts'||name==='majority'){
      while(party.hasAttribute('aria-busy'))await lookReady;
      if(active!=='menu'||pending||GameGroup.closed||document.querySelector('dialog[open]'))return;
    }
    const module={majority:window.MajorityOffline,memory:window.MemoryOffline,gifts:window.GiftOffline}[name];
    if(!module){status('請確認已解壓整個離線資料夾。');return;}
    active=name;$('menu').hidden=true;
    const root=$(name+'Host');root.hidden=false;
    try{exit=module.mount(root,{home,library,fullscreen});}
    catch(err){console.error(err);home('未能開啟遊戲，請重新整理再試。');}
  }
  library.onChange(()=>{
    if(preparing.open)cancelPreparation();
    if(active==='record')$('exportCancel').click();
    if(active==='show')home();
    first=0;status();
    if(waiting&&library.count){
      waiting=false;
      setTimeout(()=>start('show'),0);
    }
  });
  document.addEventListener('close',e=>{if(e.target.classList.contains('tl-library'))waiting=false;},true);
  $('album').onclick=()=>{if(!pending){waiting=false;library.pick();}};
  $('slides').onclick=()=>start('show');
  $('demo').onclick=$('previewStyle').onclick=()=>start('demo');
  for(const id of ['majority','memory','gifts'])$(id).onclick=()=>game(id);
  const videoHelp=$('videoHelp').textContent;
  $('settings').onclick=()=>{
    if(pending)return;
    if(!$('backup').disabled)$('videoHelp').textContent=videoHelp;
    settings.showModal();
    drawTiles();
  };
  $('full').onclick=fullscreen;
  function releaseMusic(){
    audio.pause();
    if(track?.startsWith('blob:'))URL.revokeObjectURL(track);
    track=null;
  }
  $('themeTrack').onclick=()=>{
    releaseMusic();
    const key=party.dataset.look||'christmas';
    audio.src=track='../../shared/themes/'+key+'/v1/audio/bgm.mp3';
    $('musicName').textContent=art.looks[key].song+' · 循環播放';
    $('clearTrack').hidden=false;
  };
  $('chooseTrack').onclick=()=>$('music').click();
  $('music').onchange=function(){
    if(!this.files.length)return;
    releaseMusic();
    audio.src=track=URL.createObjectURL(this.files[0]);
    $('musicName').textContent=this.files[0].name;
    $('clearTrack').hidden=false;this.value='';
  };
  audio.onerror=()=>{if(track)$('musicName').textContent='此瀏覽器不能播放這個檔案，請換另一首。';};
  $('clearTrack').onclick=()=>{
    releaseMusic();audio.removeAttribute('src');
    $('clearTrack').hidden=true;
    $('musicName').textContent='已移除配樂。';
  };
  if(!PhotoProjector.mp4()){
    $('backup').disabled=true;
    $('videoHelp').textContent='此瀏覽器不支援 MP4 錄製。請在支援 MP4 的電腦版瀏覽器開啟。';
  }
  $('backup').onclick=()=>start('record');
  document.addEventListener('keydown',e=>{
    if(active!=='menu'||pending||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.repeat||document.querySelector('dialog[open]'))return;
    const target={'1':'slides','2':'majority','3':'memory','4':'gifts',f:'full',p:'album',d:'demo',s:'settings'}[e.key.toLowerCase()];
    if(target){e.preventDefault();$(target).click();}
  });
  if(GameGroup.scoped){
    $('onlineHost').hidden=false;
    $('onlineHost').href=GameGroup.link(GameGroup.code,'admin')+'#games';
  }
  const ready=Promise.all([library.ready,window.GameNight?.ready,document.fonts.load('24px "Party Round"').catch(()=>{})]);
  refreshLook();
  ready.then(()=>{
    status();
    refreshLook();
    if(active!=='menu'||pending||document.querySelector('dialog[open]'))return;
    const mode=params.get('show');
    if(mode==='preview')start('demo');
    if(mode==='photos')start('show');
    if(mode==='gifts'||mode==='majority')game(mode);
  });
})();
