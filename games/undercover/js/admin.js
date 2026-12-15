/* 誰是臥底. Navigation is local to the host. Only explicit commands change the TV or game. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var st, poll, requestId = 0, busy = false;
  var ucCount = 1, cfgDirty = false, showRoles = false, playersKey, confirmEl, confirmTimer;
  HostUI.mount({
    root: 'app', defaultTab: 'live',
    tabs: [
      { id: 'live', label: '現場', icon: 'play' },
      { id: 'players', label: '玩家', icon: 'users' },
      { id: 'words', label: '詞語', icon: 'cards' }
    ],
    onChange: function (page) {
      cancelConfirmation();
      if (page !== 'players' && showRoles) { showRoles = false; renderPlayers(); }
    }
  });
  function msg(id, text, error) {
    $(id).textContent = text || '';
    $(id).classList.toggle('is-err', !!error);
  }
  function showLogin() {
    $('login').hidden = false; $('app').hidden = $('topRight').hidden = true;
    clearTimeout(poll); cancelConfirmation();
  }
  function showApp() {
    $('login').hidden = true; $('app').hidden = $('topRight').hidden = false;
    load();
  }
  HostUI.bindLogin(showApp);

  function cancelConfirmation() {
    if (!confirmEl) return;
    clearTimeout(confirmTimer);
    confirmEl.classList.remove('is-confirm');
    confirmEl.textContent = confirmEl.dataset.original;
    if (confirmEl.dataset.kick) confirmEl.setAttribute('aria-label', '移除 ' + confirmEl.closest('[data-player]').dataset.player);
    $('resetHint').hidden = true;
    confirmEl = null;
  }
  function confirmed(el, label) {
    var yes = el === confirmEl;
    cancelConfirmation();
    if (yes) return true;
    confirmEl = el;
    el.dataset.original = el.textContent;
    if (el.dataset.kick) el.setAttribute('aria-label', '確認移除 ' + el.closest('[data-player]').dataset.player);
    el.textContent = label;
    el.classList.add('is-confirm');
    $('resetHint').hidden = el.id !== 'bReset';
    confirmTimer = setTimeout(cancelConfirmation, 4000);
    return false;
  }
  // A poll started before a command must never replace the command's newer state.
  async function load() {
    clearTimeout(poll);
    var id = ++requestId;
    try {
      var data = await WWYF.admin('GET', 'state');
      if (id !== requestId) return;
      msg('syncMsg');
      render(data);
    } catch (e) {
      if (id !== requestId) return;
      if (e.status === 401) showLogin();
      else msg('syncMsg', '連線失敗，正在重試…', true);
    }
    if (!$('app').hidden) poll = setTimeout(load, st && (st.vote || st.meta.howto) ? 1500 : 3000);
  }
  async function act(path, data, target, success) {
    if (busy || !st) return;
    busy = true;
    clearTimeout(poll); requestId++;
    cancelConfirmation();
    target = target || 'flowMsg';
    msg(target);
    $('app').setAttribute('aria-busy', 'true');
    try {
      var result = await WWYF.admin('POST', path, data || {});
      if (path === 'config') { st.config = result.config; resetConfig(); }
      msg(target, success);
    } catch (e) {
      if (e.status === 401) showLogin();
      else msg(target, e.message || '操作失敗', true);
    } finally {
      if (!$('app').hidden) await load();
      busy = false;
      $('app').removeAttribute('aria-busy');
    }
  }

  function renderLive() {
    var m = st.meta, v = st.vote, r = st.result, count = st.players.length;
    var play = m.phase === 'play', over = m.phase === 'over', h = m.howto;
    var minimum = 2 * st.config.ucCount + 1;
    var title, detail, agents = st.config.ucCount;
    if (!play) {
      title = over ? (m.winner === 'uc' ? '臥底勝利' : '平民勝利') : count < minimum ? '等候玩家加入' : '可以發牌了';
      detail = count < minimum ? '還差 ' + (minimum - count) + ' 人，最少 ' + minimum + ' 人' : '將為 ' + count + ' 位玩家發牌';
    } else if (m.step === 'describe') {
      title = '輪流描述';
      detail = '按 TV 次序發言，完成後投票';
    } else if (m.step === 'vote') {
      title = v.open ? '投票中' : '已封票';
      detail = '已投 ' + v.voted + ' / ' + v.total + (v.remain != null && v.open ? ' · 餘下 ' + Math.ceil(v.remain / 1000) + ' 秒' : '');
      $('voteBar').max = v.total || 1;
      $('voteBar').value = v.voted;
      $('missing').textContent = v.missing.length ? '未投票 · ' + v.missing.map(UC.name).join('、') : '';
    } else {
      title = r.out ? '有人出局' : r.none ? '無人投票' : '平手';
      detail = r.out ? UC.name(r.out.characterId) + ' 出局（' + UC.ROLE[r.out.role] + '）' : '本輪無人出局';
    }
    if (play) agents = st.players.filter(function (p) { return p.role === 'uc' && p.alive; }).length;
    $('round').textContent = play ? '第 ' + m.round + ' 輪' : over ? '遊戲結束' : '誰是臥底';
    if ($('status').textContent !== title) $('status').textContent = title;
    $('statusDetail').textContent = detail;
    $('joined').textContent = $('nPlayers').textContent = count;
    $('online').textContent = st.players.filter(function (p) { return p.online; }).length;
    $('agents').textContent = agents;
    $('agentsLabel').textContent = play ? '場上臥底' : over ? '下場臥底' : '臥底人數';
    // The waiting-room mascots follow the same preset choices as the picker.
    var cast = st.players.slice(0, 3).map(function (p) { return p.characterId; });
    if (!cast.length) cast = ['character_03', 'character_09', 'character_02'];
    var key = cast.join(',');
    if ($('cast').dataset.cast !== key) {
      $('cast').dataset.cast = key;
      $('cast').innerHTML = cast.map(function (id) { return '<img src="' + UC.esc(UC.img(id)) + '" alt="" />'; }).join('');
    }
    $('flow').hidden = false;
    $('bDeal').hidden = play;
    $('bDeal').disabled = count < minimum;
    if (confirmEl !== $('bDeal')) $('bDeal').textContent = over ? '重新發牌' : '發牌開始';
    $('bVote').hidden = $('duration').hidden = !(play && m.step === 'describe');
    $('bVoteEnd').hidden = $('voting').hidden = !(play && m.step === 'vote');
    $('bNext').hidden = !(play && m.step === 'result');
    $('bNext').textContent = m.pending ? '公佈勝負' : '下一輪';
    $('bHowto').disabled = $('bReset').disabled = false;
    $('bHowto').textContent = h ? '關閉玩法說明' : '播放玩法說明';
    $('howtoRow').hidden = !h;
    if (h) {
      $('slideTitle').textContent = UC.howto[h.page].title;
      $('hPage').textContent = (h.page + 1) + ' / ' + h.pages;
      if (document.activeElement !== $('hAuto')) $('hAuto').value = h.auto ? h.auto.sec : 0;
    }
  }

  function filterPlayers() {
    if (!st) return;
    var query = $('playerSearch').value.toLowerCase().trim(), found = 0;
    var online = $('onlineOnly').getAttribute('aria-pressed') === 'true';
    $('players').querySelectorAll('[data-player]').forEach(function (row) {
      row.hidden = (online && row.dataset.online !== 'true') || !row.dataset.player.toLowerCase().includes(query);
      if (!row.hidden) found++;
    });
    $('noPlayers').hidden = !!found;
  }
  function renderPlayers() {
    if (!st) return;
    var lobby = st.meta.phase === 'lobby';
    var rows = st.players.slice().sort(function (a, b) { return (a.order || 99) - (b.order || 99); });
    $('reveal').hidden = lobby;
    $('reveal').textContent = showRoles ? '隱藏身份與詞語' : '顯示身份與詞語';
    $('reveal').setAttribute('aria-pressed', String(showRoles));
    $('playersHint').textContent = rows.length ? (lobby ? rows.length + ' 人已加入。' : '依發言順序排列。') + '移除會令玩家退出整晚遊戲。' : '請玩家掃描 TV 上的 QR Code 加入。';
    $('playerFilter').hidden = !rows.length;
    // Preserve focus and a pending two-step confirmation through unchanged polls.
    var key = JSON.stringify([rows, rows.map(function (p) { return UC.name(p.characterId); }), showRoles, lobby]);
    if (key === playersKey) return;
    playersKey = key;
    if (confirmEl && confirmEl.dataset.kick) cancelConfirmation();
    $('players').innerHTML = rows.map(function (p) {
      var name = UC.esc(UC.name(p.characterId));
      var state = !p.inGame ? (lobby ? '等候中' : '觀戰') : p.alive ? '場上' : '出局';
      var info = p.inGame && showRoles ? '<strong class="' + p.role + '">' + UC.ROLE[p.role] + '</strong> · ' + UC.esc(p.word) + (p.alive ? '' : ' · 出局') : state;
      return '<div class="uc-player" data-online="' + !!p.online + '" data-player="' + name + '">' +
        '<span class="uc-portrait"><img src="' + UC.esc(UC.img(p.characterId)) + '" alt="" />' +
        (p.order ? '<b>' + p.order + '</b>' : '') + '</span><div><b>' + name + '</b>' +
        '<small><span class="' + (p.online ? 'uc-online' : '') + '">' + (p.online ? '在線' : '離線') + '</span> · ' + info + '</small></div>' +
        '<button class="uc-text uc-danger" type="button" data-kick="' + UC.esc(p.id) + '" aria-label="移除 ' + name + '">移除</button></div>';
    }).join('') + '<p id="noPlayers">' + (rows.length ? '找不到符合的玩家。' : '尚未有玩家加入') + '</p>';
    filterPlayers();
  }

  function editConfig() {
    var cfg = st.config;
    cfgDirty = $('civWord').value !== cfg.civWord || $('ucWord').value !== cfg.ucWord || ucCount !== cfg.ucCount;
    $('saveCfg').disabled = $('discard').disabled = !cfgDirty;
    $('unsaved').hidden = !cfgDirty;
    $('minPlayers').textContent = '最少 ' + (ucCount * 2 + 1) + ' 位玩家';
    $('ucCount').querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(+b.dataset.count === ucCount));
    });
  }
  function resetConfig() {
    $('civWord').value = st.config.civWord; $('ucWord').value = st.config.ucWord;
    ucCount = st.config.ucCount;
    editConfig();
  }
  function render(s) {
    if (!st || s.meta.gameId !== st.meta.gameId || s.meta.phase !== st.meta.phase) showRoles = false;
    if (!st || s.meta.phase !== st.meta.phase || s.meta.step !== st.meta.step) cancelConfirmation();
    st = s;
    renderLive();
    renderPlayers();
    if (!cfgDirty && !$('config').contains(document.activeElement)) resetConfig();
    else editConfig();
  }

  function onlineOnly(on) {
    cancelConfirmation();
    $('onlineOnly').setAttribute('aria-pressed', String(on));
    filterPlayers();
  }
  $('onlineOnly').onclick = function () { onlineOnly(this.getAttribute('aria-pressed') !== 'true'); };
  document.querySelectorAll('.uc-metrics [data-host-go="players"]').forEach(function (b) {
    b.onclick = function () {
      $('playerSearch').value = '';
      onlineOnly(b.hasAttribute('data-online'));
    };
  });
  $('bDeal').onclick = function () {
    if (cfgDirty || st.meta.phase === 'over') {
      if (!confirmed(this, cfgDirty ? '使用已儲存的設定發牌' : '確認重新發牌')) return;
    }
    act('deal');
  };
  $('bVote').onclick = function () { act('vote', { duration: +$('bDur').value }); };
  $('bVoteEnd').onclick = function () { if (confirmed(this, '確認結束投票')) act('vote-end'); };
  $('bNext').onclick = function () { act('next'); };
  $('bHowto').onclick = function () { act('howto', { action: st.meta.screen === 'howto' ? 'exit' : 'enter' }); };
  $('hPrev').onclick = function () { act('howto', { action: 'prev' }); };
  $('hNext').onclick = function () { act('howto', { action: 'next' }); };
  $('hAuto').onchange = function () {
    var seconds = +this.value;
    this.blur();
    act('howto', seconds ? { action: 'auto', sec: seconds } : { action: 'auto', on: false });
  };
  $('bReset').onclick = function () {
    if (confirmed(this, '確認重設')) act('reset', {}, 'flowMsg', '已開新一場，保留所有玩家。');
  };
  $('ucCount').onclick = function (e) {
    var choice = e.target.closest('[data-count]');
    if (choice && st) { ucCount = +choice.dataset.count; msg('cfgMsg'); editConfig(); }
  };
  $('config').oninput = function () { if (st) { msg('cfgMsg'); editConfig(); } };
  $('discard').onclick = function () { msg('cfgMsg'); resetConfig(); };
  $('config').onsubmit = async function (e) {
    e.preventDefault();
    if (!cfgDirty || busy) return;
    $('config').inert = true;
    try {
      await act('config', { civWord: $('civWord').value, ucWord: $('ucWord').value, ucCount: ucCount }, 'cfgMsg', '已儲存，下次發牌時生效。');
    } finally { $('config').inert = false; }
  };
  $('reveal').onclick = function () { showRoles = !showRoles; renderPlayers(); };
  $('playerSearch').oninput = function () { cancelConfirmation(); filterPlayers(); };
  $('players').onclick = function (e) {
    var b = e.target.closest('[data-kick]');
    if (b && confirmed(b, '確認移除')) act('kick', { playerId: b.dataset.kick }, 'playerMsg', '已移除玩家。');
  };
  WWYF.onRoster(function (data, namesChanged) { if (namesChanged) renderPlayers(); });
  var tok = GameGroup.adminToken();
  UC.ready.then(function () { if (tok) showApp(); else showLogin(); });
})();
