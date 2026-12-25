/* One projector tab owns its draw, independent of group-controlled TV games.
   Save before the reveal so a reload cannot put a winning ticket back in. */
(function(){
  'use strict';
  const R=window.GiftRules;
  const key=GameGroup.key('gift-draw.projector.v1');
  let round,warning='';
  function restore(){
    if(round)return;
    try{
      const saved=sessionStorage.getItem(key);
      round=saved?R.restore(JSON.parse(saved)):R.lobby();
    }catch(_){
      round=R.lobby();
      warning='未能讀取上次紀錄。這是新一局，請核對號碼後再抽。';
    }
  }
  function save(){
    try{sessionStorage.setItem(key,JSON.stringify(round));warning='';}
    catch(_){warning='未能保存紀錄，請勿重新整理或關閉這個分頁。';}
  }
  function mount(root,{home,fullscreen}){
    restore();
    root.innerHTML=`<div class="gd-local">
      <canvas class="gd-backdrop" width="1920" height="1080" aria-hidden="true"></canvas>
      <div class="gd-stage"></div>
      <p class="gd-warning" role="alert" hidden></p>
      <nav class="gd-tools" aria-label="本機抽獎">
        <button data-gift="menu">選單 <kbd>M</kbd></button>
        <button data-gift="settings">號碼設定 <kbd>S</kbd></button>
        <button class="gd-draw" data-gift="draw"><span></span><kbd>空白鍵</kbd></button>
        <button data-gift="void">作廢</button>
        <button data-gift="history">紀錄 <kbd>H</kbd></button>
        <button data-gift="reset">重新開局</button>
        <button data-gift="full">全螢幕 <kbd>F</kbd></button>
      </nav>
      <dialog class="ps-panel" aria-labelledby="giftTitle">
        <header><h2 id="giftTitle"></h2><button type="button">返回</button></header>
        <div class="gd-detail"></div>
      </dialog>
    </div>`;
    const $=selector=>root.querySelector(selector);
    const dialog=$('dialog'),toolbar=$('nav'),body=$('.gd-detail'),alert=$('.gd-warning');
    const button=op=>$('[data-gift="'+op+'"]');
    const board=GiftShow.mount($('.gd-stage'));
    ChristmasArt.decor($('canvas').getContext('2d'));
    let rolling=false;
    function controls(){
      const last=round.history.at(-1),end=!R.remaining(round).length;
      alert.hidden=!warning;alert.textContent=warning;
      for(const op of ['settings','draw','history','reset','void'])button(op).disabled=rolling;
      button('draw').disabled=rolling||end;
      button('void').hidden=!last||last.voided;
      button('reset').hidden=button('history').hidden=!last;
      $('.gd-draw span').textContent=rolling?'正在抽獎…':end?'已抽完':last?'抽下一個':'開始抽獎';
    }
    function commit(action){
      round=R.step(round,action);
      save();
      rolling=action.type==='draw';
      controls();
      board.show(round,rolling,()=>{rolling=false;controls();});
      return round;
    }
    function panel(config){
      $('#giftTitle').textContent=config?'本機抽獎 · 號碼設定':'本機抽獎 · 抽獎紀錄';
      body.replaceChildren();
      if(config){
        GiftSettings.mount(body,round,action=>{
          const saved=commit(action);
          dialog.close();
          return saved;
        });
      }else{
        const summary=document.createElement('p');
        const count=round.history.length;
        const voided=round.history.filter(item=>item.voided).length;
        summary.textContent='中獎 '+(count-voided)+' 個，作廢 '+voided+' 個。最近抽出的排在最前。';
        const list=document.createElement('ol');
        list.className='gd-history';
        round.history.slice().reverse().forEach((item,i)=>{
          const li=document.createElement('li');
          const value=document.createElement(item.voided?'s':'b');
          value.textContent=String(item.number).padStart(String(round.end).length,'0');
          li.append('第 '+(count-i)+' 次',value,item.voided?'作廢':'中獎');
          list.append(li);
        });
        body.append(summary,list);
      }
      dialog.showModal();
    }
    function act(op){
      if(op==='full')return fullscreen();
      if(op==='menu')return home();
      if(rolling||!button(op)||button(op).hidden||button(op).disabled)return;
      if(op==='settings'||op==='history')return panel(op==='settings');
      if(op==='void'&&!confirm('將 '+round.history.at(-1).number+' 號作廢？此號碼不會再抽出。'))return;
      if(op==='reset'&&!confirm('清除本局抽獎紀錄並重新開局？現有號碼範圍及排除設定會保留。'))return;
      try{commit({type:op});}
      catch(error){warning=error.message;controls();}
    }
    function keydown(e){
      if(e.defaultPrevented||dialog.open||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
      const op=({' ':'draw',m:'menu',s:'settings',f:'full',h:'history',escape:'menu'})[e.key.toLowerCase()];
      if(!op)return;
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)act(op);
    }
    toolbar.onclick=e=>{
      const target=e.target.closest('button');
      if(target&&e.detail<2)act(target.dataset.gift);
    };
    $('dialog header button').onclick=()=>dialog.close();
    document.addEventListener('keydown',keydown,true);
    board.show(round);controls();
    return ()=>{
      board.stop();document.removeEventListener('keydown',keydown,true);
      if(dialog.open)dialog.close();
      root.replaceChildren();
    };
  }
  window.GiftOffline={mount};
})();
