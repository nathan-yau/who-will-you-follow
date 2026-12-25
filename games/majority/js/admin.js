(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const show = window.MajorityShow;
  const nav = HostUI.mount({
    root: 'app', defaultTab: 'live',
    tabs: [
      { id: 'live', label: '現場', icon: 'play' },
      { id: 'bank', label: '題庫', icon: 'book' }
    ]
  });
  let data, timer, busy = false, request = 0;
  const editor = window.MajorityEditor($('editor'), async (questions, revision) => {
    const updated = await post('config', { questions, revision });
    return updated.bank;
  });
  const kinds = { warmup: '熱身', round: '正式賽', bonus: '後備題' };
  let live, stopWatch;

  function instruction(s) {
    const warmup = s.kind === 'warmup';
    switch (s.phase) {
      case 'intro': return '請大家面向 TV，預留左邊 A 區同右邊 B 區。';
      case 'rules': return '講解玩法後出題，讀完題目再開始倒數。';
      case 'question': return warmup ? '熱身唔淘汰。讀完題目再開始倒數。' : '讀完題目再倒數，提醒大家揀定唔可以轉。';
      case 'countdown': return s.remainingMs > 3000 ? '準備' : '倒數 ' + Math.ceil(s.remainingMs / 1000) + ' 秒';
      case 'locked': return '等大家企好，揀人多嗰邊。一樣多就揀平手。';
      case 'result':
        if (warmup) return (s.result === 'T' ? '平手' : s.result + ' 區人多') + '，熱身唔淘汰。';
        if (s.result === 'T') return '平手，兩邊都晉級！';
        return s.result + ' 區晉級，' + (s.result === 'A' ? 'B' : 'A') + ' 區出局，留喺旁邊打氣。';
      case 'final': return '恭喜留到最後嘅玩家，大家都係冠軍！';
    }
  }

  function renderStage(s) {
    const { counts } = s;
    const labels = { intro: '大多數決', rules: '遊戲規則', final: '並列冠軍' };
    $('round').textContent = s.question ? kinds[s.kind] + ' ' + s.number + ' / ' + counts[s.kind] : '免手機';
    $('position').textContent = s.question ? '第 ' + (s.index + 1) + ' 題，共 ' + s.total + ' 題' : '共 ' + s.total + ' 題';
    $('phase').textContent = s.question ? s.question.zh : labels[s.phase];
    $('detail').textContent = s.question ? s.question.en
      : Object.keys(kinds).filter(k => counts[k]).map(k => kinds[k] + ' ' + counts[k] + ' 題').join(' · ');
    $('choices').hidden = !s.question;
    if (s.question) {
      $('left').textContent = s.question.a;
      $('leftEn').textContent = s.question.aEn;
      $('right').textContent = s.question.b;
      $('rightEn').textContent = s.question.bEn;
    }
    $('results').hidden = !s.results.length;
    $('tally').textContent = s.results.filter(Boolean).length + ' / ' + s.total;
    $('history').innerHTML = s.results.map((result, i) => {
      const offset = i - counts.warmup;
      const label = offset < 0 ? '熱身 ' + (i + 1)
        : offset < counts.round ? '正式 ' + (offset + 1) : '後備 ' + (offset - counts.round + 1);
      return '<li data-winner="'+(result || '')+'"><small>'+label+'</small><b>'+(result === 'T' ? '平手' : result || '—')+'</b></li>';
    }).join('');
  }

  function tick(s) {
    live = s;
    $('tip').textContent = instruction(s);
    if ($('tip').dataset.phase === s.phase && s.phase === 'countdown') return;
    $('tip').dataset.phase = s.phase;
    $('actions').innerHTML = show.controls(s).map(([op, title]) =>
      '<button type="button" data-code="'+op+'">'+title+'</button>').join('');
  }

  function render(next) {
    const sameRound = data && data.stage.revision === next.stage.revision;
    if (sameRound && data.bank.revision === next.bank.revision) return;
    editor.sync(next.bank);
    $('changed').hidden = !next.changed;
    data = next;
    // Updating the next game's bank must not reset an active countdown.
    if (sameRound && live.phase === 'countdown') return;
    stopWatch?.();
    renderStage(next.stage);
    stopWatch = show.watch(next.stage, tick);
  }
  function login() {
    stopWatch?.();
    clearTimeout(timer);
    $('login').hidden = false;
    $('app').hidden = true;
    data = null;
  }
  function schedule() {
    clearTimeout(timer);
    if ($('login').hidden && !GameGroup.closed) timer = setTimeout(refresh, 2500);
  }
  async function refresh() {
    if (busy || document.hidden || !$('login').hidden || GameGroup.closed) return;
    const id = ++request;
    try {
      const result = await GameAPI.admin('GET', 'state');
      if (id !== request) return;
      $('app').hidden = false;
      $('notice').textContent = '';
      render(result);
    } catch (e) {
      if (id !== request) return;
      if (e.status === 401) login();
      else {
        $('app').hidden = false;
        $('notice').textContent = '暫時未能連線，正在重試…';
      }
    } finally {
      if (id === request) schedule();
    }
  }
  async function post(path, payload) {
    if (busy) throw new Error('請等上一個操作完成。');
    clearTimeout(timer); request++; busy = true;
    $('actions').inert = true;
    try {
      const next = await GameAPI.admin('POST', path, payload);
      $('notice').textContent = '';
      render(next);
      return next;
    } catch (e) {
      if (e.status === 401) login();
      throw e;
    } finally {
      busy = false;
      $('actions').inert = false;
      schedule();
    }
  }
  async function execute(op) {
    if (!data || busy) return;
    if (op === 'reset' && !confirm('重新開始？本局結果會清除，題庫保留。')) return;
    if (op === 'next' && live.phase === 'intro' && editor.dirty &&
        !confirm('題庫有未儲存的改動，仍要用已儲存的題目開始？')) return;
    try {
      await post('action', { ...show.command(op), revision: data.stage.revision, bankRevision: data.bank.revision });
    } catch (e) { $('notice').textContent = e.message; }
  }
  $('actions').onclick = e => {
    const b = e.target.closest('[data-code]');
    if (b) execute(b.dataset.code);
  };
  document.addEventListener('keydown', e => {
    if (!data || nav.active !== 'live' || e.target.closest?.('summary')) return;
    const op = show.shortcut(e, live);
    if (op) { e.preventDefault(); execute(op); }
  });
  document.addEventListener('visibilitychange', refresh);
  function start() {
    $('login').hidden = true;
    $('app').hidden = false;
    refresh();
  }
  HostUI.bindLogin(start);
  if (GameGroup.adminToken()) start(); else login();
})();
