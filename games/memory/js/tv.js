(function () {
  'use strict';
  const lib=window.PhotoLibrary, display=window.MemoryPresentation;
  const $=id=>document.getElementById(id);
  let game, waiting=false, key='', hideTimer;
  const qr=GameGroup.closed ? '' : GameGroup.joinQR();
  function render() {
    if (!game) return;
    const next=[game.version,game.mode,game.epoch].join('/');
    if (next!==key) {
      display.render($('stage'),game,lib,qr);
      $('album').textContent=lib.count ? '本機相簿 · ' + lib.count + ' 張' : '選擇本機相簿';
      key=next;
    }
    const q=game.current;
    const numbers=q ? [q.photo, ...(q.choices||[]), ...(q.extras||[])] : [];
    document.body.classList.toggle('mem-missing-photos', numbers.some(n=>n>lib.count) || (!lib.count && game.phase==='lobby'));
  }
  function controls() {
    clearTimeout(hideTimer);
    document.body.classList.add('mem-awake');
    hideTimer=setTimeout(()=>document.body.classList.remove('mem-awake'),3000);
  }
  async function poll() {
    if (document.hidden || waiting || GameGroup.closed) return;
    waiting=true;
    try {
      game=await GameAPI.request('GET','/state');
      render(); $('warning').hidden=true;
    } catch (_) { $('warning').hidden=false; }
    finally { waiting=false; }
  }
  $('album').onclick=()=>lib.pick();
  $('full').onclick=async()=>{
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (_) { $('full').textContent='請用瀏覽器全螢幕'; }
  };
  document.addEventListener('fullscreenchange',()=>{
    $('full').textContent=document.fullscreenElement?'離開全螢幕':'全螢幕';
  });
  lib.onChange(()=>{ key=''; render(); controls(); });
  document.addEventListener('keydown',e=>{
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
    if (e.key.toLowerCase()==='f') $('full').click();
    if (e.key.toLowerCase()==='p') lib.pick();
  });
  for(const event of ['pointermove','pointerdown','focusin']) document.addEventListener(event,controls);
  controls();
  document.addEventListener('visibilitychange',poll);
  Promise.all([lib.ready,GameNight.ready]).then(()=>{ poll(); setInterval(poll,1200); });
})();
