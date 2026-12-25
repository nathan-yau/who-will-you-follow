(function(){
  'use strict';
  const board=GiftShow.mount(document.getElementById('stage'));
  const sync=document.getElementById('sync');
  let previous,timer,busy=false;
  async function poll(){
    clearTimeout(timer);
    if(busy||document.hidden||GameGroup.closed)return;
    busy=true;
    try{
      const round=await GameAPI.request('GET','/state');
      if(!previous||previous.revision<round.revision){
        // A reconnect shows the actual latest result, never a replay of old draws.
        const next=previous&&previous.revision+1===round.revision&&
          previous.history.length+1===round.history.length&&!round.history.at(-1).voided;
        board.show(round,!!next);
        previous=round;
      }
      sync.textContent='';
    }catch(_){sync.textContent='連線中斷，正在重試…';}
    finally{
      busy=false;
      if(!GameGroup.closed)timer=setTimeout(poll,sync.textContent?2500:800);
    }
  }
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('pageshow',poll);
  poll();
})();
