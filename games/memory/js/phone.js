(function () {
  'use strict';
  const {modes,rules,esc,letter,winners}=MemoryPresentation;
  const $=id=>document.getElementById(id);
  let game, pending=false, reading=false, stamp='';
  function redirect() { location.replace(GameGroup.url('../../../characters/?manage=1')); }
  function headers() {
    if (GameNight.current?.joinMode==='team') return GameAPI.playerHeaders();
    try {
      const c=JSON.parse(localStorage.getItem(GameGroup.key('gn.team.memory')));
      if (c && c.generation===GameNight.current.generation && c.epoch===GameNight.current.teamEpoch) {
        return {'X-Player-Id':c.id,'X-Player-Token':c.token};
      }
    } catch (_) {}
    return {};
  }
  function paint() {
    const g=game, q=g.current;
    const key=[g.version,g.team,g.mode,g.choice].join('/');
    if (key===stamp && !pending) return;
    stamp=key;
    let copy='<p class="mem-kicker">' + esc(g.teams[g.team]) + '　·　' + modes[g.mode] + '</p>';
    if (g.phase==='lobby') copy+='<h2>等候主持人開場</h2><p>' + rules[g.mode] + '</p>';
    else if (g.phase==='final') copy+='<h2>最終成績 · Results</h2><p>' + esc(winners(g)) + '</p>';
    else {
      const done=g.phase==='reveal';
      copy+='<small>第 '+(g.round+1)+' / '+g.total+' 題</small><h2>'+esc(q.prompt)+'</h2><small>'+esc(q.en)+'</small>';
      copy+='<p role="status">' + (done ? '答案 '+letter(q.answer)+' · '+(g.winners.includes(g.team)?'本隊答對！＋1':'本隊未得分') :
        g.choice!=null ? '已提交 ' + letter(g.choice) + '，等候揭曉。' : '請看 TV · 點選即提交，每人限答一次。') + '</p>';
      copy+='<div class="mem-ballot">' + q.options.map((o,i)=>'<button class="mem-btn' +
        (done && q.answer===i ? ' mem-primary' : '') + '" data-answer="'+i+'" aria-pressed="'+(g.choice===i)+'"' +
        (pending || done || g.choice!=null ? ' disabled' : '') + '><b>'+letter(i)+'</b><span>'+esc(MemoryPresentation.label(o,i))+'</span>'+
        (g.choice===i?' ✓':'')+'</button>').join('')+'</div>';
    }
    copy+='<p>本隊得分　<strong>' + g.scores[g.team] + '</strong></p>';
    $('play').innerHTML=copy;
  }
  function fail(e) {
    if (e.status===401 || e.code==='mode_changed' || e.code==='stale_team') return redirect();
    $('warning').textContent=e.message || '連線中斷，請重試。'; $('warning').hidden=false;
  }
  let readId=0;
  async function poll() {
    if (document.hidden || pending || reading || GameGroup.closed || !GameNight.current) return;
    const id=++readId;
    reading=true;
    try {
      const next=await GameAPI.request('GET','/me',null,headers());
      if (id===readId) {game=next; paint();$('warning').hidden=true;}
    } catch (e) { if(id===readId) fail(e); }
    finally { reading=false; }
  }
  $('play').onclick=async e=>{
    const button=e.target.closest('[data-answer]');
    if (!button || button.disabled || !game || pending) return;
    pending=true; readId++; paint();
    try {
      const {version,mode,epoch}=game;
      game=await GameAPI.request('POST','/answer',{version,mode,epoch,choice:Number(button.dataset.answer)},headers());
      $('warning').hidden=true;
    } catch (err) {fail(err);}
    finally {pending=false;stamp='';paint();}
  };
  GameNight.onChange((n,prev)=>{
    if (n.active!=='memory') return;
    if (n.joinMode==='none'||(prev&&(n.joinMode!==prev.joinMode||n.teamEpoch!==prev.teamEpoch))) redirect();
    else poll();
  });
  document.addEventListener('visibilitychange',poll);
  setInterval(poll,1800);
})();
