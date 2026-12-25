(function(){
  'use strict';
  const {editor,esc,modes,rules,letter,winners}=MemoryPresentation;
  const $=id=>document.getElementById(id), lib=PhotoLibrary;
  let game, busy=false, readId=0, polling=false, editorStop, editorVersion, key='';
  const nav=HostUI.mount({
    root:'app', defaultTab:'play',
    tabs:[{id:'play',label:'現場',icon:'play'},{id:'settings',label:'題庫及隊伍',icon:'book'}],
    onChange(tab){ if (tab==='settings' && game) edit(); }
  });
  function edit() {
    if (editorVersion===game.version) return;
    if (editorStop) editorStop();
    editorVersion=game.version;
    if(game.phase!=='lobby') {
      $('editor').innerHTML='<p>遊戲中不能改題。請先在「現場」重設本局。</p>';
      editorStop=null;
      return;
    }
    editorStop=editor($('editor'),game,lib,async draft=>{
      if (editorVersion!==game.version) throw new Error('題庫已有更新，請重新整理。');
      if(await send('config',draft)){
        nav.go('play');
        message('已儲存 ' + game.total + ' 題。投影電腦須選取相同相簿。');
      }
    });
  }
  function message(text) { $('warning').hidden=!text; $('warning').textContent=text; }
  function button(action, label, primary=false, disabled=false) {
    return '<button type="button" class="mem-btn'+(primary?' mem-primary':'')+'" data-act="'+action+'"'+
      (disabled||busy?' disabled':'')+'>'+label+'</button>';
  }
  function paint() {
    const g=game;
    const next=[g.version,g.mode,g.epoch,busy,lib.count].join('/');
    if (key!==next) {
      key=next;
      const reveal=g.phase==='reveal', q=g.current;
      let copy='<div class="mem-picker"><b>'+modes[g.mode]+'</b><a href="'+esc(GameGroup.url('../../../admin/#games'))+'">切換加入方式 ↗</a></div>';
      if (g.phase==='lobby') {
        copy+='<h2>小組回憶大考驗</h2><p>'+rules[g.mode]+'</p>';
        copy+='<p>共 '+g.teams.length+' 隊 · '+g.total+' 題</p>';
        if (g.questions.some(item=>item.photo)) copy+='<p>請在 TV 電腦選擇與題庫相同的相簿及排序。</p>';
        copy+='<div class="mem-picker">'+button('setup',g.total?'編輯題庫':'設定題目',!g.total)+
          button('start','開始遊戲',true,!g.total)+'</div>';
      } else if (g.phase==='final') {
        copy+='<h2>最終成績</h2><p>'+esc(winners(g))+'</p>';
      } else {
        copy+='<p>第 '+(g.round+1)+' / '+g.total+' 題　·　'+(reveal?'已揭曉':'作答中')+'</p>';
        copy+='<h2>'+esc(q.prompt)+'</h2><p>'+esc(q.en)+'</p>';
        copy+='<p>答案　'+letter(g.questions[g.round].answer)+' · '+esc(MemoryPresentation.label(q.options[g.questions[g.round].answer],g.questions[g.round].answer))+'</p>';
        if (g.mode==='team') copy+='<p>隊內最多票代表全隊，平票不計分。</p>';
        if (reveal && g.manual) copy+='<p>點選下方答中的隊伍加一分，再按可撤銷。</p>';
        if (reveal && q.extras.length) {
          copy+='<div class="mem-picker">'+button('prevPhoto','‹ 上張',false,!g.page)+'<b>'+(g.page+1)+' / '+(q.extras.length+1)+'</b>'+
            button('nextPhoto','下張 ›',false,g.page===q.extras.length)+'</div>';
        }
        copy+='<div class="mem-picker">'+(reveal?button('next',g.round+1===g.total?'最終成績':'下一題 →',true):button('reveal','揭曉答案',true))+'</div>';
      }
      if (g.phase!=='lobby') copy+='<div class="mem-picker">'+button('reset','重設本局')+'</div>';
      $('controls').innerHTML=copy;
      if (nav.active==='settings') edit();
    }
    const scores=g.teams.map((team,i)=>{
      const win=g.phase==='reveal' && g.winners.includes(i);
      const manual=g.phase==='reveal' && g.manual;
      return '<button class="mem-btn'+(win?' mem-primary':'')+'" data-award="'+i+'" '+(manual&&!busy?'':'disabled')+'>'+
        esc(team)+'<small>'+(manual ? (win?'撤銷＋1':'＋1') : g.phase==='question' && g.mode!=='none'?g.voted[i]+' 票':win?'✓':'')+'</small><b>'+g.scores[i]+' 分</b></button>';
    }).join('');
    if($('scores').dataset.key!==scores) {
      $('scores').innerHTML=scores;
      $('scores').dataset.key=scores;
    }
  }
  function fail(e) {
    if(e.status===401) {
      $('login').hidden=false; $('app').hidden=$('topRight').hidden=true; return;
    }
    message(e.message || '暫時未能連線');
  }
  async function poll(){
    if (document.hidden || $('app').hidden || polling || busy || GameGroup.closed) return;
    const id=++readId;
    polling=true;
    try {
      const g=await GameAPI.admin('GET','state');
      if (id!==readId) return;
      if (editorStop && nav.active==='settings' && editorVersion!==g.version) {
        message('另一位主持人已更新內容，請重新整理以取得最新版。');return;
      }
      game=g;paint();
    } catch (e) {if(id===readId)fail(e);}
    finally {polling=false;}
  }
  async function send(action,data={}) {
    if (!game || busy) return false;
    busy=true; readId++; message(''); paint();
    const {version,mode,epoch}=game;
    try {
      game=await GameAPI.admin('POST',action,{version,mode,epoch,...data});
      return true;
    } catch(e) { fail(e);return false; }
    finally {busy=false; paint();}
  }
  $('controls').onclick=e=>{
    const action=e.target.closest('[data-act]')?.dataset.act;
    if (!action || busy) return;
    if(action==='setup') return nav.go('settings');
    if(action==='reset'&&!confirm('清除本局分數及作答紀錄？題庫及隊伍名稱會保留。')) return;
    if(action==='prevPhoto'||action==='nextPhoto') return send('photo',{page:game.page+(action==='prevPhoto'?-1:1)});
    send(action);
  };
  $('scores').onclick=e=>{
    const b=e.target.closest('[data-award]');
    if(b&&!b.disabled) send('award',{team:Number(b.dataset.award)});
  };
  function start(){
    $('login').hidden=true;$('app').hidden=$('topRight').hidden=false;
    poll();
  }
  HostUI.bindLogin(start);
  if(GameGroup.adminToken()) start(); else $('login').hidden=false;
  document.addEventListener('visibilitychange',poll);
  setInterval(poll,1700);
})();
