/* The same computer drives the projector and the answer key. The in-memory
   round survives a trip to dinner slides; only a saved question set persists. */
(function () {
  'use strict';
  const {render,editor,esc}=MemoryPresentation;
  let game, activeAlbum;
  const key='tl.memory.offline.v1.'+(window.GameGroup?.code||'local');
  function lobby(config) {
    return {...config,total:config.questions.length,phase:'lobby',round:0,mode:'none',page:0,
      scores:config.teams.map(()=>0),winners:[]};
  }
  function initial(lib) {
    let config={teams:['紅隊 · Red','綠隊 · Green'],questions:[]};
    try {
      const saved=JSON.parse(localStorage.getItem(key));
      if (saved && Array.isArray(saved.questions) && saved.questions.length && Array.isArray(saved.teams)) {
        config.teams=saved.teams;
        if (saved.album===lib.album || saved.questions.every(q=>!q.photo&&!q.extras?.length&&!q.choices?.length)) config.questions=saved.questions;
      }
    } catch (_) {}
    if (!config.questions.length) config.questions=lib.questions();
    return lobby(config);
  }
  function mount(root, {home, library:lib}) {
    root.innerHTML='<main class="mem-screen mem-local"><div data-screen></div>' +
      '<div class="mem-tools" data-toolbar></div><dialog class="mem-dialog"><button class="mem-btn" data-close>關閉</button>' +
      '<h2>題庫及隊伍</h2><p>儲存後會在本機保留題目和隊名，相片只由本機相簿讀取。</p><div data-editor></div></dialog></main>';
    const node=root.querySelector('.mem-local'), screen=node.querySelector('[data-screen]');
    const panel=node.querySelector('dialog'), toolbar=node.querySelector('[data-toolbar]');
    let stopEditor, timer, closed=false;
    const btn=(action,label,active=false)=>'<button type="button" data-memory="'+action+'" class="'+(active?'is-on':'')+'">'+label+'</button>';
    function showTools() {
      clearTimeout(timer); node.classList.add('mem-awake');
      if(game?.phase==='question') timer=setTimeout(()=>node.classList.remove('mem-awake'),3200);
    }
    function paint() {
      if (closed||!game) return;
      const g=game;
      g.current=g.questions[g.round];
      render(screen,g,lib);
      let html=btn('menu','選單 M')+btn('full','全螢幕 F');
      if (g.phase==='lobby') {
        html+=btn('album','選相片 · '+lib.count)+btn('edit','題庫及隊伍');
        if (g.total) html+=btn('next','開始遊戲 →',true);
      } else if(g.phase==='final') html+=btn('reset','再玩一局',true);
      else {
        html+=btn('reset','重設');
        if (g.phase==='reveal') {
          html+='<span>答對 ＋1</span>';
          html+=g.teams.map((name,i)=>btn('award'+i,(i+1)+' '+esc(name),g.winners.includes(i))).join('');
          if (g.current.extras?.length) html+=btn('extra','加映相片 ↓');
        }
        html+=btn('next',g.phase==='question'?'揭曉答案 →':g.round+1===g.total?'最終成績 →':'下一題 →',true);
      }
      toolbar.innerHTML=html;
      showTools();
    }
    function setup() {
      const target=panel.querySelector('[data-editor]');
      stopEditor=editor(target,game,lib,config=>{
        game=lobby(config);activeAlbum=lib.album;
        try { localStorage.setItem(key,JSON.stringify({...config,album:activeAlbum})); }
        catch (_) { alert('瀏覽器未能儲存題目。這次活動仍可正常進行。'); }
        panel.close();paint();
      });
      panel.showModal();
    }
    function action(name) {
      const g=game;
      if (!g || closed || document.querySelector('dialog[open]')) return;
      if(name==='menu')return home();
      if(name==='full') {
        const task=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
        task?.catch(()=>{});return;
      }
      if(name==='album')return lib.pick();
      if(name==='reset') {
        if(g.phase!=='final'&&!confirm('重設本局及所有分數？')) return;
        game=lobby({questions:g.questions,teams:g.teams});
      } else if(name==='edit'&&g.phase==='lobby') return setup();
      else if(name==='next') {
        if(g.phase==='lobby'&&!g.total) return setup();
        if(g.phase==='lobby')g.phase='question';
        else if(g.phase==='question')g.phase='reveal';
        else if(g.phase==='reveal'){
          g.winners=[];g.page=0;
          if(g.round+1===g.total)g.phase='final';
          else {g.round++;g.phase='question';}
        } else return;
      } else if(g.phase==='reveal' && name==='extra') g.page=(g.page+1)%(1+(g.current.extras?.length||0));
      else if(g.phase==='reveal'&&name.startsWith('award')) {
        const i=Number(name.slice(5));
        if (!g.teams[i])return;
        if(g.winners.includes(i)){g.winners.splice(g.winners.indexOf(i),1);g.scores[i]--;}
        else{g.winners.push(i);g.scores[i]++;}
      } else return;
      paint();
    }
    function keydown(e) {
      if (e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
      const key=e.key.toLowerCase();
      const actionKey=({m:'menu',f:'full',arrowright:'next',arrowdown:'extra',' ':'next',enter:'next'})[key] ||
        (/^[1-8]$/.test(key)?'award'+(Number(key)-1):'');
      if(!actionKey)return;
      if((key===' '||key==='enter')&&e.target.closest('button'))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat)action(actionKey);
    }
    function update() {
      if(closed)return;
      const linked = game?.questions.some(q=>q.photo||q.extras?.length||q.choices?.length);
      if (!game || (activeAlbum!==lib.album && (linked || !game.total))) game=initial(lib);
      activeAlbum=lib.album;
      paint();
    }
    // Wrapped controls (e.g. eight long team names) need space below the scoreboard.
    const observer=new ResizeObserver(()=>{
      const offset=screen.getBoundingClientRect().bottom-toolbar.getBoundingClientRect().top;
      node.style.setProperty('--mem-safe', Math.ceil(offset+10)+'px');
    });
    observer.observe(toolbar);observer.observe(node);
    const unsubscribe=lib.onChange(update);
    panel.querySelector('[data-close]').onclick=()=>panel.close();
    panel.onclose=()=>{stopEditor?.();stopEditor=null;};
    toolbar.onclick=e=>{const b=e.target.closest('[data-memory]');if (b)action(b.dataset.memory);};
    for(const event of ['pointermove','pointerdown','focusin'])node.addEventListener(event,showTools);
    document.addEventListener('keydown',keydown,true);
    lib.ready.then(update);
    return ()=>{
      closed=true;
      clearTimeout(timer);observer.disconnect();unsubscribe();stopEditor?.();
      if (panel.open)panel.close();
      document.removeEventListener('keydown',keydown,true);
      root.replaceChildren();
    };
  }
  window.MemoryOffline={mount};
})();
