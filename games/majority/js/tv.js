(function () {
  'use strict';
  const stage = document.getElementById('stage'), sync = document.getElementById('sync');
  let revision = -1, pending = false, timer, cancel;
  async function refresh() {
    clearTimeout(timer);
    if (pending || document.hidden || GameGroup.closed) return;
    pending = true;
    try {
      const slide = await GameAPI.request('GET', '/state');
      if (slide.revision !== revision) {
        cancel?.();
        cancel = MajorityShow.watch(slide, frame => MajorityShow.render(stage, frame));
        revision = slide.revision;
      }
      sync.textContent = '';
    } catch (_) {
      sync.textContent = '連線中斷，正在重試…';
    } finally {
      pending = false;
      timer = setTimeout(refresh, sync.textContent ? 2500 : 1000);
    }
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
})();
