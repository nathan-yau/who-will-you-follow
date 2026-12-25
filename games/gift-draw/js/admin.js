(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const nav = HostUI.mount({
    root: 'app', defaultTab: 'live',
    tabs: [
      { id:'live', label:'抽獎', icon:'gift' },
      { id:'history', label:'紀錄', icon:'list' },
      { id:'settings', label:'設定', icon:'settings' }
    ]
  });
  const draw = document.querySelector('[data-gift=draw]');
  const cancel = document.querySelector('[data-gift=void]');
  const reset = document.querySelector('[data-gift=reset]');
  const pageSize = 36;
  let editor, round, timer, revealTimer, busy = false, request = 0, visible = pageSize;

  function controls() {
    if (!round) return;
    const locked = busy || !!revealTimer;
    draw.disabled = locked || !$('progress').max || $('progress').value === $('progress').max;
    cancel.disabled = reset.disabled = locked;
    $('drawLabel').textContent = revealTimer ? '正在揭曉…'
      : $('progress').value === $('progress').max ? '全部號碼已抽完'
      : round.history.length ? '抽下一個號碼' : '抽出第一個號碼';
  }
  function results(root, limit) {
    const list = document.createDocumentFragment();
    const count = round.history.length;
    for (let n = count; n > Math.max(0,count - limit); n--) {
      const {number,voided} = round.history[n - 1];
      const item = document.createElement('li');
      const label = document.createElement('small');
      const ticket = document.createElement('strong');
      item.classList.toggle('gd-void', voided);
      label.textContent = '第 ' + n + ' 次' + (voided ? ' · 作廢' : '');
      ticket.textContent = number;
      item.append(label, ticket);
      list.append(item);
    }
    root.replaceChildren(list);
  }
  function history() {
    results($('history'), visible);
    $('more').hidden = visible >= round.history.length;
  }
  function render(next) {
    if (round && next.revision <= round.revision) return;
    // Allow time for the TV poll and the opening of the gift box. Repeated
    // taps during the announcement must not queue another draw.
    if (round && next.history.length > round.history.length) {
      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => { revealTimer = null; controls(); }, 2800);
    }
    round = next;
    if (editor) editor.sync(round);
    else editor = GiftSettings.mount($('settings'), round, async action => {
      const saved = await post(action);
      nav.go('live');
      return saved;
    });
    const count = round.history.length, last = round.history.at(-1);
    if (!count) visible = pageSize;
    const left = GiftRules.remaining(round).length;
    const voided = round.history.filter(entry => entry.voided).length;
    $('range').textContent = round.start + ' – ' + round.end;
    $('phase').textContent = last ? '第 ' + count + ' 次抽獎' : '準備開獎';
    $('number').textContent = last ? last.number : '—';
    $('number').classList.toggle('gd-void', !!last?.voided);
    $('status').textContent = last ? last.voided ? '已作廢，不會再抽出' : '中獎號碼'
      : round.exclude.length ? '已排除 ' + round.exclude.length + ' 個號碼' : '每個號碼只抽一次';
    $('drawn').textContent = '已抽 ' + count + ' / ' + (count + left);
    $('remaining').textContent = '餘下 ' + left + ' 個號碼';
    $('progress').max = count + left;
    $('progress').value = count;
    cancel.hidden = !last || last.voided;
    cancel.textContent = last ? '無人領獎，作廢 ' + last.number + ' 號' : '';
    $('recent').hidden = $('restart').hidden = !count;
    $('totals').textContent = count
      ? '中獎 ' + (count - voided) + ' 個，作廢 ' + voided + ' 個。最近抽出的排在最前。'
      : '本輪尚未抽出號碼。';
    results($('latest'), 6);
    history();
    controls();
    $('drawConsole').hidden = false;
  }

  function login() {
    clearTimeout(timer);
    clearTimeout(revealTimer);
    revealTimer = round = editor = null;
    $('app').hidden = $('drawConsole').hidden = true;
    $('login').hidden = false;
  }
  function schedule(ms = 2400) {
    clearTimeout(timer);
    if ($('login').hidden && !GameGroup.closed) timer = setTimeout(refresh, ms);
  }
  async function refresh() {
    if (busy || document.hidden || !$('login').hidden || GameGroup.closed) return;
    const id = ++request;
    try {
      const result = await GameAPI.admin('GET', 'state');
      if (id !== request) return;
      render(result);
      $('notice').textContent = '';
    } catch (error) {
      if (id !== request) return;
      if (error.status === 401) login();
      else $('notice').textContent = '暫時未能連線，正在重試…';
    } finally {
      if (id === request) schedule();
    }
  }
  async function post(action) {
    if (busy || !round) throw new Error('請等上一個操作完成。');
    clearTimeout(timer);
    ++request;
    busy = true;
    controls();
    try {
      const result = await GameAPI.admin('POST', 'action', {...action, revision:round.revision});
      $('notice').textContent = '';
      render(result);
      return result;
    } catch (error) {
      if (error.status === 401) login();
      throw error;
    } finally {
      busy = false;
      controls();
      schedule();
    }
  }
  async function execute(type) {
    if (!round || busy || revealTimer) return;
    if (type === 'draw') {
      if (draw.disabled) return;
      if (editor.dirty) {
        nav.go('settings');
        $('notice').textContent = '請先確認並套用修改過的號碼。';
        return;
      }
    }
    if (type === 'void' && (cancel.hidden || !confirm('確定作廢 ' + round.history.at(-1).number + ' 號？本輪不會再抽出這個號碼。'))) return;
    if (type === 'reset' && !confirm('確定清除本輪所有抽獎紀錄？號碼設定會保留。')) return;
    try {
      await post({type});
    } catch (error) {
      $('notice').textContent = error.status ? error.message : '未能確認結果，請核對最新紀錄後再操作。';
    }
  }
  for (const button of [draw,cancel,reset]) button.onclick = () => execute(button.dataset.gift);
  $('more').onclick = () => { visible += pageSize; history(); };
  document.addEventListener('keydown', e => {
    if (nav.active !== 'live' || e.isComposing || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key !== ' ' || e.target.closest('button,a,input,select,textarea')) return;
    e.preventDefault();
    if (!e.repeat) execute('draw');
  });
  document.addEventListener('visibilitychange', refresh);
  function start() {
    $('login').hidden = true;
    $('app').hidden = false;
    $('notice').textContent = '載入中…';
    refresh();
  }
  HostUI.bindLogin(start);
  if (GameGroup.adminToken()) start(); else login();
})();
