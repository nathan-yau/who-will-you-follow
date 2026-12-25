/* One stage for both the local projector and the read-only group TV.
   Each reveal uses a committed result. Animation never picks a winner. */
(function(){
  'use strict';
  function mount(root){
    root.innerHTML=`<div class="gd-screen">
      <header class="gd-heading">
        <div lang="en">Christmas Gift Draw</div>
        <h1>聖誕禮物抽獎</h1>
      </header>
      <div class="gd-main">
        <div class="gd-box" aria-hidden="true">${GiftPresent.markup()}</div>
        <div class="gd-ticket">
          <div class="gd-status"></div>
          <div class="gd-number" aria-hidden="true"></div>
          <div class="gd-note"></div>
        </div>
      </div>
      <div class="gd-info">
        <div class="gd-stats"></div>
        <div class="gd-recent"></div>
      </div>
      <div class="gd-confetti" aria-hidden="true"></div>
      <div class="gd-sr" role="status" aria-atomic="true"></div>
    </div>`;
    const el=selector=>root.querySelector('.gd-'+selector);
    const screen=el('screen'),number=el('number'),sparks=el('confetti');
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let timer,finish,remove;
    function stop(){
      clearInterval(timer);clearTimeout(finish);clearTimeout(remove);
      screen.classList.remove('gd-rolling','gd-won');
      sparks.replaceChildren();
    }
    function celebrate(){
      screen.classList.add('gd-won');
      for(let i=0;i<46;i++){
        const fleck=document.createElement('i');
        fleck.style.left=((i*37)%101)+'%';
        fleck.style.animationDelay=((i*31)%53)/100+'s';
        fleck.style.animationDuration=(1.3+(i%8)*.16)+'s';
        sparks.append(fleck);
      }
      remove=setTimeout(()=>sparks.replaceChildren(),3100);
    }
    function stats(round){
      const winners=round.history.filter(item=>!item.voided);
      const left=GiftRules.remaining(round).length;
      const format=n=>String(n).padStart(String(round.end).length,'0');
      const range=round.start===round.end?format(round.start):format(round.start)+' – '+format(round.end);
      el('stats').textContent='號碼 '+range+'　·　已中獎 '+winners.length+'　·　剩餘 '+left;
      const recent=el('recent');
      recent.replaceChildren();
      if(winners.length){
        recent.append('最近中獎');
        for(const item of winners.slice(-6).reverse()){
          const chip=document.createElement('b');
          chip.textContent=format(item.number);recent.append(chip);
        }
      }else{
        recent.textContent=round.exclude.length?'已排除 '+round.exclude.length+' 個號碼':'每個號碼只會抽出一次';
      }
    }
    function show(round,animate=false,done=()=>{}){
      stop();
      const winner=round.history.at(-1);
      const digits=String(round.end).length;
      const format=n=>String(n).padStart(digits,'0');
      number.dataset.digits=digits;
      const play=winner&&animate&&!motion.matches&&!winner.voided;
      const exhausted=GiftRules.remaining(round).length===0;
      function reveal(){
        clearInterval(timer);
        screen.classList.remove('gd-rolling');
        screen.classList.toggle('gd-voided',!!winner?.voided);
        const title=!winner?'準備開獎':winner.voided?'號碼已作廢':'恭喜中獎';
        const note=exhausted?'全部號碼已抽完':!winner?'請準備好你的號碼':winner.voided?'此號碼不再參與抽獎':'請憑號碼領取禮物';
        el('status').textContent=title;
        el('note').textContent=note;
        number.textContent=winner?format(winner.number):'?'.repeat(Math.max(2,digits));
        el('sr').textContent=[title,winner?.number,note].filter(Boolean).join('，');
        stats(round);
        if(play)celebrate();
        done();
      }
      if(!play){reveal();return;}
      const before={...round,history:round.history.slice(0,-1)};
      const pool=GiftRules.remaining(before);
      stats(before);
      screen.classList.remove('gd-voided');
      screen.classList.add('gd-rolling');
      el('status').textContent='正在抽獎';
      el('note').textContent='幸運兒會是誰？';
      el('sr').textContent='正在抽獎';
      // Sweep across the entire pool, even for four-digit ticket ranges.
      let i=0;
      const stride=Math.max(1,Math.floor(pool.length/23));
      function tick(){
        number.textContent=format(pool[i++*stride%pool.length]);
      }
      tick();timer=setInterval(tick,68);finish=setTimeout(reveal,1750);
    }
    return {show,stop};
  }
  window.GiftShow={mount};
})();
