(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const {canvas,W,H}=ChristmasArt;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Small, reusable textures. No readback from a photo or the projection canvas.
  function film(c){
    const dust=canvas(256,256),d=dust.getContext('2d');
    const noise=d.createImageData(256,256);
    for(let i=0;i<noise.data.length;i+=4){
      noise.data[i]=noise.data[i+1]=noise.data[i+2]=Math.random()*256;
      noise.data[i+3]=255;
    }
    d.putImageData(noise,0,0);
    const grain=c.createPattern(dust,'repeat');
    const glow=canvas(480,270),g=glow.getContext('2d');
    const light=g.createRadialGradient(0,200,0,0,200,440);
    light.addColorStop(0,'#fff1c16b');
    light.addColorStop(.46,'#ffab623b');
    light.addColorStop(1,'#ff845100');
    g.fillStyle=light;g.fillRect(0,0,480,270);
    return (time,mix)=>{
      c.save();
      if(mix>0){
        c.globalAlpha=Math.sin(Math.PI*mix);
        c.drawImage(glow,-W*.17*(1-mix),0,W,H);
      }
      const step=Math.floor(time/92);
      c.translate(-(step*89%256),-(step*61%256));
      c.globalAlpha=.013;c.fillStyle=grain;
      c.fillRect(0,0,W+256,H+256);
      c.restore();
    };
  }
  function draw(c,frame,t){
    c.save();
    if(frame.draw)frame.draw(c,t);
    else c.drawImage(frame,0,0);
    c.restore();
  }

  // Playback and recording share the same clock, transitions and frame budget.
  // Only the current scene and its successor retain decoded photos. The second
  // canvas lets the incoming composition set its own opacity during a dissolve.
  function timeline(deck,c,{duration=7000,motion=!reduced,snow},loop,changed,failed){
    const lengths=deck.map(slide=>slide.duration||duration);
    const offsets=[0];
    for(const ms of lengths)offsets.push(offsets.at(-1)+ms);
    const buffer=motion?canvas().getContext('2d',{alpha:false}):null;
    const texture=motion?film(c):null;
    let current,next,cursor=0,elapsed=0,clock=0,entry=0,fade=0,seeking=true,pending=false;
    let generation=0,serial=Promise.resolve();

    function paint(){
      const ms=lengths[current.index];
      draw(c,current.frame,motion?(entry+elapsed)/(entry+ms):1);
      if(!motion)return;
      const overlap=elapsed-ms+fade;
      let mix=0;
      if(next&&overlap>0&&fade){
        const t=overlap/fade;
        mix=t*t*(3-2*t);
        draw(buffer,next.frame,overlap/(fade+lengths[next.index]));
        c.globalAlpha=mix;c.drawImage(buffer.canvas,0,0);c.globalAlpha=1;
      }
      texture(clock,mix);
      if(snow)ChristmasArt.snow(c,clock/1000);
    }

    // Superseded seeks wait for one in-flight decode, never a stack of walls.
    function load(start,dir,accept){
      const own=++generation;
      serial=serial.then(async()=>{
        for(let n=0;n<deck.length&&own===generation;n++){
          const raw=start+n*dir;
          if(!loop&&raw>=deck.length)break;
          const index=(raw+deck.length)%deck.length;
          const frame=index===current?.index?current.frame:await PhotoDeck.render(deck[index]);
          if(own!==generation)return;
          if(frame){accept({index,frame});return;}
        }
        if(own===generation)accept(null);
      }).catch(error=>{if(own===generation)failed(error);});
      return serial;
    }
    function begin(scene,overlap=0,carry=0){
      if(!scene){failed(Error('未能讀取相片，請改用可顯示的 JPG、PNG 或 WebP。'));return;}
      current=scene;next=null;cursor=current.index;seeking=false;
      // Continue the incoming camera move rather than restarting it at the cut.
      entry=overlap;elapsed=carry;
      fade=motion?Math.min(1100,lengths[cursor]*.24):0;
      changed(cursor);paint();
      pending=loop||cursor+1<deck.length;
      if(pending)load(cursor+1,1,scene=>{next=scene;pending=false;});
    }
    function seek(index,dir=1,paused=false){
      cursor=deck.length?(index+deck.length)%deck.length:0;
      const display=scene=>begin(scene,0,paused&&scene?lengths[scene.index]*.6:0);
      if(next?.index===cursor){display(next);return;}
      seeking=true;next=null;
      return load(cursor,dir,display);
    }
    function advance(dt){
      if(seeking)return true;
      clock+=dt;elapsed+=dt;
      const ms=lengths[current.index];
      // Hold the image if the next photo is still being decoded.
      if(pending)elapsed=Math.min(elapsed,ms-fade);
      else if(elapsed>=ms){
        if(!next){elapsed=ms;paint();return false;}
        begin(next,fade,Math.min(elapsed-ms,lengths[next.index]));
        return true;
      }
      if(motion||!loop)paint();
      return true;
    }
    function stop(){
      ++generation;
      const index=current?.index||0;
      current=next=null;
      return index;
    }
    return {seek,step:(dir,paused)=>seek(cursor+dir,dir,paused),advance,stop,
      progress:()=>(offsets[current.index]+elapsed)/offsets.at(-1)};
  }

  function play(deck,options){
    const {start=0,music,home,fullscreen}=options;
    const el=$('projector'),c=$('screen').getContext('2d',{alpha:false});
    let playing=true,last=0,anim,hide;
    const show=timeline(deck,c,options,true,index=>{
      $('slideNo').textContent=(index+1)+' / '+deck.length;
      last=performance.now();
    },error=>home(error.message));
    function audio(){
      if(!music)return;
      if(!playing||document.hidden)music.pause();
      else music.play().catch(()=>{});
    }
    function reveal(){
      el.classList.remove('hide-controls');
      clearTimeout(hide);
      hide=setTimeout(()=>el.classList.add('hide-controls'),playing?2400:4500);
    }
    function toggle(){
      playing=!playing;
      $('play').textContent=playing?'暫停':'播放';
      last=performance.now();audio();reveal();
    }
    function step(dir){
      show.step(dir,!playing);reveal();
    }
    function tick(t){
      anim=requestAnimationFrame(tick);
      if(!playing||document.hidden||t-last<32)return;
      const dt=t-last;last=t;
      show.advance(dt);
    }
    function keydown(e){
      if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('dialog'))return;
      const action={ArrowLeft:()=>step(-1),ArrowRight:()=>step(1),' ':toggle,
        m:()=>home(),M:()=>home(),Escape:()=>home(),f:fullscreen,F:fullscreen}[e.key];
      if(action){e.preventDefault();if(!e.repeat)action();}
    }
    function visibility(){last=performance.now();audio();}
    $('play').textContent='暫停';$('slideNo').textContent='…';c.clearRect(0,0,W,H);
    $('return').onclick=()=>home();
    $('previous').onclick=()=>step(-1);$('next').onclick=()=>step(1);
    $('play').onclick=toggle;$('expand').onclick=fullscreen;
    el.onpointermove=el.onpointerdown=reveal;
    el.onclick=e=>{if(e.detail>0&&e.target.tagName==='BUTTON')e.target.blur();};
    document.addEventListener('keydown',keydown);
    document.addEventListener('visibilitychange',visibility);
    audio();reveal();show.seek(start);anim=requestAnimationFrame(tick);
    return function stop(){
      clearTimeout(hide);cancelAnimationFrame(anim);
      if(music)music.pause();
      el.onpointermove=el.onpointerdown=el.onclick=null;
      for(const id of ['return','previous','next','expand','play'])$(id).onclick=null;
      document.removeEventListener('keydown',keydown);
      document.removeEventListener('visibilitychange',visibility);
      c.clearRect(0,0,W,H);
      return show.stop();
    };
  }
  function mp4(){
    return typeof MediaRecorder!=='undefined' && HTMLCanvasElement.prototype.captureStream &&
      ['video/mp4;codecs=avc1.42E028','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  }

  // One real-time pass through the same scenes. The output stream is video only.
  async function record(deck,options){
    const dialog=$('exporting'),progress=$('progress'),msg=$('exportMsg');
    const out=canvas(),c=out.getContext('2d',{alpha:false});
    let rec,stream,cancelled=false,failure,interrupt;
    const aborted=new Promise(resolve=>{interrupt=resolve;});
    const cancel=()=>{cancelled=true;interrupt();};
    const visibility=()=>{if(document.hidden)cancel();};
    const fail=error=>{failure=error;cancel();};
    const show=timeline(deck,c,options,false,i=>{
      msg.textContent='第 '+(i+1)+' / '+deck.length+' 頁 · 請保持視窗在前景';
    },fail);
    $('exportCancel').onclick=cancel;
    dialog.oncancel=e=>{e.preventDefault();cancel();};
    progress.value=0;msg.textContent='正在準備相片…';dialog.showModal();
    document.addEventListener('visibilitychange',visibility);
    try{
      const chunks=[];
      await Promise.race([show.seek(0),aborted]);
      if(failure)throw failure;
      if(cancelled)return '已取消錄製。';
      stream=out.captureStream(24);
      rec=new MediaRecorder(stream,{mimeType:mp4(),videoBitsPerSecond:6500000});
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onerror=()=>fail(Error('瀏覽器未能完成 MP4 編碼。'));
      const ended=new Promise(resolve=>rec.onstop=resolve);
      rec.start(1000);
      let last=performance.now(),updated=last;
      while(!cancelled){
        const now=performance.now();
        const more=show.advance(now-last);
        last=now;
        if(now-updated>=150||!more){progress.value=show.progress();updated=now;}
        await new Promise(resolve=>setTimeout(resolve,Math.max(0,40-(performance.now()-now))));
        if(!more)break;
      }
      if(rec.state!=='inactive')rec.stop();
      await ended;
      if(failure)throw failure;
      if(cancelled)return '錄製已取消，播放時請保持視窗在前景。';
      if(!chunks.length)throw Error('未能建立影片。');
      const blob=new Blob(chunks,{type:'video/mp4'});
      const link=document.createElement('a');
      link.download='Christmas-Together-2026.mp4';link.href=URL.createObjectURL(blob);
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      return '已建立 MP4 備份，請檢查下載的影片。';
    }finally{
      show.stop();
      if(rec&&rec.state!=='inactive')rec.stop();
      stream?.getTracks().forEach(t=>t.stop());
      $('exportCancel').onclick=dialog.oncancel=null;
      dialog.close();document.removeEventListener('visibilitychange',visibility);
    }
  }
  window.PhotoProjector={play,record,mp4};
})();
