/* 大電視 — host controls. The shared shell owns navigation and authentication
   remains the platform's host PIN / token. Gameplay commands are serialized. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var CKEY = GameGroup.key('bt.cat');
  var AUTOS = [0, 6, 10, 15], LEADS = [3, 5, 0], PAGE = 6;
  var st = null, got = 0, timer = 0, q = Promise.resolve(), cq = Promise.resolve(), pending = 0, confirmEl = null, confirmT = 0;
  var tab = 'play', adjIdx = -1, nameT = 0;
  var picked = {};
  var db = null, selCat = '', search = '', noPic = false, page = 0, ed = null, mgrView = 'list', renamingCat = '';

  function msg(id, t, err) { var e = $(id); if (!e) return; e.textContent = t || ''; e.classList.toggle('is-err', !!err); }
  function showLogin() { document.querySelector('.join-dialog')?.close(); $('login').hidden = false; $('app').hidden = true; $('topRight').hidden = true; clearTimeout(timer); }
  function showApp() { $('login').hidden = true; $('app').hidden = false; $('topRight').hidden = false; prepareTab(); load(); }
  HostUI.bindLogin(showApp);
  function fail(e, id) { if (e && e.status === 401) showLogin(); else msg(id || 'flowMsg', (e && e.message) || '操作失敗', true); }

  /* Confirmation is scoped to the current task. A poll must not overwrite the prompt. */
  function disarm() {
    clearTimeout(confirmT);
    if (!confirmEl) return;
    confirmEl.classList.remove('is-confirm', 'is-armed');
    confirmEl.textContent = confirmEl.dataset.label;
    confirmEl = null;
  }
  function confirmed(el, label) {
    var accepted = confirmEl === el;
    disarm();
    if (accepted) return true;
    confirmEl = el;
    el.dataset.label = el.textContent;
    el.textContent = label || '再按確認';
    el.classList.add('is-confirm', 'is-armed');
    confirmT = setTimeout(disarm, 3000);
    return false;
  }
  function label(id, text) {
    if ($(id) === confirmEl) $(id).dataset.label = text;
    else $(id).textContent = text;
  }
  /* game actions: queued, each answer may carry the fresh state */
  function act(path, data, okMsg) {
    pending++;
    q = q.then(function () {
      msg('flowMsg', '');
      return WWYF.admin('POST', path, data || {}).then(function (r) { if (okMsg) msg('flowMsg', okMsg); if (r && r.state) { render(r.state); return; } return load(true); });
    }).catch(function (e) { if (e.status === 401) showLogin(); else { msg('flowMsg', e.message || '操作失敗', true); return load(); } }).then(function () { pending--; });
    return q;
  }
  /* settings: saved as soon as tapped (queued too) */
  function cfg(patch, msgId) {
    cq = cq.then(function () { return WWYF.admin('POST', 'config', patch).then(function () { return load(); }); }).catch(function (e) { fail(e, msgId || 'cfgMsg'); return load(); });
    return cq;
  }

  // Keep the live controls independent of setup, question editing and TV settings.
  function prepareTab() {
    if (!$('app').hidden && (tab === 'bank' || tab === 'deal') && !db) loadDb();
  }
  HostUI.mount({
    root: 'app', defaultTab: 'play',
    tabs: [
      { id: 'play', label: '現場', icon: 'play' },
      { id: 'teams', label: '隊伍', icon: 'users' },
      { id: 'deal', label: '派題', icon: 'cards' },
      { id: 'bank', label: '題庫', icon: 'book' },
      { id: 'settings', label: '設定', icon: 'settings' }
    ],
    onChange: function (id) {
      disarm();
      tab = id;
      prepareTab();
    }
  });
  HostJoin.shortcut($('btJoinPolicy'), showLogin);
  function pane(id) {
    var button = $('app').querySelector('[data-pane="' + id + '"]');
    if (!button) return;
    disarm();
    button.parentElement.querySelectorAll('[data-pane]').forEach(function (b) {
      $(b.dataset.pane).hidden = b !== button;
      b.setAttribute('aria-pressed', String(b === button));
    });
    window.scrollTo(0, 0);
  }
  $('app').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pane],[data-open]');
    if (b) pane(b.dataset.pane || b.dataset.open);
  });
  $('extras').addEventListener('toggle', function () { if (!$('extras').open) disarm(); });

  // Keep focus and native pickers intact while polling.
  function updateOptions(el, html, value) {
    if (el.dataset.options !== html) { el.innerHTML = html; el.dataset.options = html; }
    if (el.value !== String(value)) el.value = value;
  }
  function renderCatN(s) {
    var box = $('catN'); if (!box || !s.plan || !s.plan.all) return;
    var key = JSON.stringify(s.plan.all);
    if (key === box.dataset.plan) return;
    box.dataset.plan = key;
    var n = s.teams.length;
    box.innerHTML = s.plan.all.map(function (k) {
      var off = k.count === 0;
      return '<div class="bt-catn__row' + (off ? ' is-off' : '') + (k.short ? ' is-short' : '') + '" data-row="' + BT.esc(k.name) + '">' +
        '<div class="bt-catn__m"><b>' + BT.esc(k.name) + '</b><small>' + (off ? '唔用' : '需要 ' + k.need + ' 題（' + k.count + ' × ' + n + ' 隊）· 有 ' + k.avail + ' 題') + (k.short ? ' · ⚠ 唔夠' : '') + '</small></div>' +
        '<button type="button" class="btn btn--ghost bt-s bt-s--sq" data-cn="' + BT.esc(k.name) + '" data-d="-1" aria-label="' + BT.esc(k.name) + ' 減 1 題"' + (off ? ' disabled' : '') + '>−</button>' +
        '<b class="bt-catn__v" data-cnv="' + BT.esc(k.name) + '">' + k.count + '</b>' +
        '<button type="button" class="btn btn--ghost bt-s bt-s--sq" data-cn="' + BT.esc(k.name) + '" data-d="1" aria-label="' + BT.esc(k.name) + ' 加 1 題"' + (k.count >= 40 ? ' disabled' : '') + '>＋</button></div>';
    }).join('');
  }
  /* ---------- 比賽 ---------- */
  function clockText() {
    if (!st) return '';
    var t = st.turn;
    if (!t || st.phase === 'lobby' || st.phase === 'over') return BT.clock(st.setup.seconds * 1000);
    var dt = st.phase === 'play' ? Date.now() - got : 0;
    if (st.phase === 'count') return t.timed ? BT.clock(t.limit * 1000) : '0:00.0';
    return t.timed ? BT.clock(Math.max(0, t.remainMs - dt)) : BT.clock(t.elapsedMs + dt, true);
  }
  function tick() {
    if (!st) return;
    $('clock').textContent = clockText();
    var ms = st.turn && st.turn.timed && st.phase === 'play' ? st.turn.remainMs - (Date.now() - got) : 99999;
    $('clock').classList.toggle('is-low', ms <= 10000);
  }
  function progText() {
    var t = st && st.turn;
    if (!t || !t.img || !(st.phase === 'play' || st.phase === 'paused')) return '';
    if (t.effect === 'off') return '圖片：唔遮（一開始就清楚）';
    var qq = t.qMs + (st.phase === 'play' ? Date.now() - got : 0), p = t.clear ? 1 : Math.min(1, t.revealMs ? qq / t.revealMs : 1);
    return '圖片清晰度 ' + Math.round(p * 100) + '%' + (p >= 1 ? ' · 已清楚' : '');
  }
  setInterval(function () { if (st) $('wordProg').textContent = progText(); }, 250);
  setInterval(tick, 200);

  function renderStatus(s) {
    var ph = s.phase, t = s.turn, lobby = ph === 'lobby', how = s.screen === 'howto';
    var phases = { lobby: '準備出場', count: '預備倒數', play: '比賽中', paused: '已暫停', end: '回合結束', over: '已公佈排名' };
    $('live').dataset.phase = ph;
    $('liveSum').textContent = how ? 'TV 播放中' : ph === 'over' ? phases.over :
      '第 ' + s.roundNo + ' 回合 · ' + phases[ph];
    $('status').textContent = how ? '玩法說明' : ph === 'over' ?
      (s.winners && s.winners.length === 1 ? s.teams[s.winners[0]] + ' 勝出' : '平手') :
      s.teams[lobby || !t ? s.setup.team : t.team];
    $('clock').hidden = how || ph === 'over';
    $('toSettings').hidden = how || !lobby;
    $('preflight').hidden = how || !lobby;
    $('chosenTeam').textContent = s.teams.length + ' 隊 · 選擇下一隊';
    $('chosenDeal').textContent = !s.deal ? '開始時自動派題' : s.deal.stale ? '設定有變 · 檢查' : '已派題 · 檢查';
    $('chosenDeal').parentElement.dataset.open = s.deal ? 'secReview' : 'arrange';
    $('chosenDeal').classList.toggle('is-err', !!(s.deal && s.deal.stale));
    $('progress').hidden = how || !t || lobby || ph === 'over' || ph === 'count';
    if (!$('progress').hidden) {
      $('progress').textContent = (ph === 'end' ? BT.reasonText(t.reason) + '  ' : '') +
        '答啱 ' + t.correct + '  ·  跳過 ' + t.skipped + '  ·  作廢 ' + t.voided;
    }
    $('howtoSlide').hidden = !how;
    if (how && s.howto) {
      var slide = BT.howto[s.howto.page];
      // Same static slide copy as the TV, never supplied by the network.
      $('howtoSlide').innerHTML = slide ? '<b>' + slide.title + '</b>' + slide.body : '';
    }
  }
  /* 排名 (answered correctly / skipped): the same numbers the TV rank page shows; ties share a rank */
  function renderRankBox(s) {
    var R = s.liveRanking || [], show = s.history.length > 0 || s.phase === 'play' || s.phase === 'paused';
    $('rankBox').hidden = !show || !R.length;
    if ($('rankBox').hidden) return;
    $('rankBoxT').textContent = s.phase === 'over' ? '最終排名（TV 顯示緊）' : s.done ? '全部隊伍完成 · 排名（未公佈）' : '目前排名（TV 唔會顯示）';
    $('rankBoxL').innerHTML = R.map(function (r) {
      return '<li class="bt-rankbox__r' + (r.rank === 1 && R[0].correct > 0 ? ' is-top' : '') + '"><span class="bt-rankbox__n">' + r.rank + '</span><i class="bt-t' + (r.team % 8) + '"></i><span class="bt-rankbox__name">' + BT.esc(r.name) + '</span><b>答啱 ' + r.correct + '</b><small>跳過 ' + r.skipped + '</small></li>';
    }).join('');
  }
  function renderChips(s) {
    var live = s.turn && (s.phase === 'play' || s.phase === 'paused' || s.phase === 'count') ? s.turn.team : (s.phase === 'lobby' ? s.setup.team : -1);
    $('chips').innerHTML = s.teams.map(function (n, i) {
      return '<button type="button" class="btn btn--ghost bt-chip bt-t' + (i % 8) + (live === i ? ' is-on' : '') + (adjIdx === i ? ' is-sel' : '') + '" data-team="' + i + '" aria-label="' + BT.esc(n) + ' ' + s.totals[i] + ' 分，撳一下改分"><i>' + BT.esc(n) + '</i><b>' + s.totals[i] + '</b></button>';
    }).join('');
    $('adjust').hidden = adjIdx < 0 || adjIdx >= s.teams.length;
    if (!$('adjust').hidden) { $('adjName').textContent = s.teams[adjIdx]; $('adjVal').textContent = s.totals[adjIdx]; }
  }
  $('chips').addEventListener('click', function (e) { var b = e.target.closest('[data-team]'); if (!b) return; var i = +b.getAttribute('data-team'); adjIdx = adjIdx === i ? -1 : i; if (st) renderChips(st); });
  $('adjMinus').addEventListener('click', function () { if (adjIdx >= 0) act('adjust', { team: adjIdx, delta: -1 }); });
  $('adjPlus').addEventListener('click', function () { if (adjIdx >= 0) act('adjust', { team: adjIdx, delta: 1 }); });
  $('adjClose').addEventListener('click', function () { adjIdx = -1; if (st) renderChips(st); });

  function render(s) {
    if (st && (st.phase !== s.phase || st.gameId !== s.gameId || st.setup.team !== s.setup.team)) {
      disarm();
      $('extras').open = false;
    }
    st = s; got = Date.now();
    var ph = s.phase, t = s.turn, live = ph === 'play' || ph === 'paused', cnt = ph === 'count', how = s.screen === 'howto';
    renderStatus(s);
    $('wordBox').hidden = !live && !cnt;
    $('judge').hidden = !live;
    renderChips(s); renderRankBox(s);
    // the question on screen (host sees the answer)
    var box = $('wordBox'), word = t && (live || ph === 'end') ? t.word : '';
    box.classList.toggle('is-live', live); box.classList.toggle('is-wait', !live);
    $('wordCat').textContent = t && t.cat && live ? t.cat : '';
    var hasImg = !!(t && t.img && live);
    $('wordImg').hidden = !hasImg; if (hasImg) { var u = BT.imgUrl(t.img); if ($('wordImg').getAttribute('src') !== u) $('wordImg').src = u; }
    box.classList.toggle('has-img', hasImg);
    $('word').textContent = live ? (t.empty ? '本隊題目已用完' : word || '（圖片題）') : '預備…';
    $('wordProg').textContent = progText();
    // buttons
    $('playBtns').hidden = !live;
    $('playRow').hidden = !(live || cnt);
    var sk = (t && live && t.skips) || [];
    $('skipBox').hidden = !(live && sk.length);
    if (sk.length) { $('skipT').textContent = '跳過咗 ' + sk.length + ' 題（冇計分）'; $('skipList').innerHTML = sk.map(function (k) { return '<li>' + BT.esc(k.w || '（圖片）') + (k.c ? ' <small>' + BT.esc(k.c) + '</small>' : '') + '</li>'; }).join(''); $('skipN').textContent = t.skipBack ? '呢隊其他題目玩完之後會返轉頭再玩' : '跳過嘅題今次唔會再出'; }
    $('bClear').hidden = !(live && (t.img || t.hide) && t.effect !== 'off');
    $('bClear').disabled = !!(t && t.clear);
    $('bClear').textContent = t && t.clear ? '題目已完全顯示' : '立即顯示清晰題目';
    $('bPause').hidden = !live; $('bPause').textContent = ph === 'paused' ? '繼續' : '暫停';
    $('bUndo').hidden = cnt; $('bUndo').disabled = !s.canUndo;
    ['bOk', 'bSkip', 'bVoid'].forEach(function (id) { $(id).disabled = ph !== 'play' || (t && t.empty); });
    $('bStart').hidden = !(ph === 'lobby' && !how);
    $('bNext').hidden = ph !== 'end'; $('bNext').textContent = ph === 'end' && s.done ? '在 TV 公佈排名' : '下一隊';
    $('bReplay').hidden = ph !== 'over';
    $('bFinish').hidden = how || !((ph === 'lobby' && s.history.length) || (ph === 'end' && !s.done));
    $('flow').hidden = $('bStart').hidden && $('bNext').hidden && $('bFinish').hidden && $('bReplay').hidden;
    $('skipRow').hidden = !(ph === 'lobby' && !how && s.roundNo <= s.roundsTotal);
    label('bSkipTeam', '跳過' + s.teams[s.setup.team] + '這一輪');
    label('bSkipRound', '跳過整個第 ' + s.roundNo + ' 回合');
    $('moreHint').textContent = $('skipRow').hidden ? '新一場' : '跳過回合、新一場';
    $('bHowto').hidden = live || cnt;
    $('bHowto').textContent = how ? '關閉玩法說明' : '玩法說明';
    $('howtoRow').hidden = !how;
    if (how && s.howto) { $('hPage').textContent = (s.howto.page + 1) + ' / ' + s.howto.pages; $('hAuto').textContent = '自動：' + (s.howto.auto ? s.howto.auto.sec + ' 秒' : '關'); }
    // next-team setup
    var su = s.setup;
    $('secV').textContent = su.seconds + ' 秒';
    $('bLead').textContent = su.lead ? su.lead + ' 秒' : '即刻開始';
    $('bSkipBack').setAttribute('aria-pressed', String(s.config.skipBack)); $('bSkipBack').textContent = '跳過的題目留到最後再玩（' + (s.config.skipBack ? '開' : '關') + '）'; $('bSkipBack').classList.toggle('is-on', s.config.skipBack);
    $('teamPick').innerHTML = s.teams.map(function (n, i) { return '<button type="button" class="btn btn--ghost bt-chip bt-t' + (i % 8) + (su.team === i ? ' is-sel' : '') + '" data-pick="' + i + '" aria-pressed="' + (su.team === i) + '"><i>' + BT.esc(n) + '</i></button>'; }).join('');
    renderTeamsTab(s);
    tick();
  }

  /* ---------- 隊伍 · 派題 ---------- */
  function renderTeamsTab(s) {
    var c = s.config, n = s.teams.length, locked = s.history.length > 0 || s.phase !== 'lobby';
    $('nV').textContent = n;
    $('nMinus').disabled = locked || n <= 2; $('nPlus').disabled = locked || n >= s.maxTeams;
    $('teamHint').textContent = locked ? '開新一場後可改隊數' : '2 至 ' + s.maxTeams + ' 隊';
    if ((!nameT && !$('nameList').contains(document.activeElement)) || $('nameList').children.length !== n) {
      $('nameList').innerHTML = s.teams.map(function (nm, i) { return '<div class="bt-name bt-t' + (i % 8) + '"><i></i><input class="input bt-in" data-name="' + i + '" value="' + BT.esc(nm) + '" maxlength="10" aria-label="第 ' + (i + 1) + ' 隊名稱" autocomplete="off" /></div>'; }).join('');
    }
    renderCatN(s);
    $('rdV').textContent = c.rounds; $('rdMinus').disabled = c.rounds <= 1 || s.history.length > 0; $('rdPlus').disabled = c.rounds >= 6 || s.history.length > 0;
    var pl = s.plan;
    $('plan').innerHTML = '<p class="bt-plan__t">每隊全場 <b>' + pl.perTeam + '</b> 題' + (pl.perTeam < pl.want ? '（想要 ' + pl.want + '）' : '') + ' · ' + pl.rounds + ' 個回合 · ' + pl.n + ' 隊</p>' +
      '<ul class="bt-plan__c">' + pl.cats.map(function (k) { return '<li' + (k.short ? ' class="is-short"' : '') + '>' + BT.esc(k.name) + ' <b>' + k.quota + '</b>' + (k.short ? '（想要 ' + k.want + '）' : '') + '</li>'; }).join('') + '</ul>' +
      pl.notes.map(function (x) { return '<p class="bt-plan__n">' + BT.esc(x) + '</p>'; }).join('') + pl.warns.map(function (x) { return '<p class="bt-plan__w">⚠ ' + BT.esc(x) + '</p>'; }).join('');
    $('bDeal').disabled = !(s.phase === 'lobby' || s.phase === 'end');
    var d = s.deal;
    $('toReview').hidden = !d;
    if (!d) $('dealTable').innerHTML = '<p class="hint">尚未派題，按「開始比賽」時會自動派發。</p>';
    else $('dealTable').innerHTML = '<p class="hint">第 ' + d.n + ' 次派題' + (d.stale ? ' · <b>設定改咗但未重派</b>' : '') + '</p>' +
      d.teams.map(function (tm, i) {
        var parts = s.cats.filter(function (k) { return tm.cats[k.name]; }).map(function (k) { return BT.esc(k.name) + ' ' + tm.cats[k.name]; });
        return '<div class="bt-dealrow bt-t' + (i % 8) + '"><b>' + BT.esc(s.teams[i]) + ' 尚餘 <em>' + tm.left + '</em> / ' + tm.dealt + '</b><p>' + (parts.join(' · ') || '（派晒喇）') + '</p></div>';
      }).join('');
    renderReview(s);
    $('fx').querySelectorAll('[data-fx]').forEach(function (b) { var on = b.getAttribute('data-fx') === c.effect; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    $('revealBox').hidden = c.effect === 'off'; if (document.activeElement !== $('revIn')) $('revIn').value = c.revealSec;
    $('txtDelayBox').hidden = c.effect === 'off'; if (document.activeElement !== $('txtDelayIn')) $('txtDelayIn').value = c.textDelaySec == null ? 3 : c.textDelaySec;
    $('easeBox').hidden = c.effect === 'off'; $('curveSeg').hidden = c.effect === 'off'; var lin = c.revealCurve === 'linear'; $('easeBox').classList.toggle('is-off', lin); ['midSecIn', 'midPctIn'].forEach(function (id) { $(id).disabled = lin; }); Array.prototype.forEach.call($('curveSeg').children, function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-curve') === 'linear') === lin)); }); if (document.activeElement !== $('midSecIn')) $('midSecIn').value = c.revealMidSec == null ? 5 : c.revealMidSec; if (document.activeElement !== $('midPctIn')) $('midPctIn').value = c.revealMidPct == null ? 50 : c.revealMidPct;
    [['musicSeg', c.audioMusic !== false], ['sfxSeg', c.audioSfx !== false]].forEach(function (x) { Array.prototype.forEach.call($(x[0]).children, function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-aud') === '1') === x[1])); b.classList.toggle('is-on', (b.getAttribute('data-aud') === '1') === x[1]); }); });
    var av = c.audioVol == null ? 50 : c.audioVol; if (document.activeElement !== $('volIn')) $('volIn').value = av; $('volV').textContent = av;
    $('audSum').textContent = (c.audioMusic === false && c.audioSfx === false) ? '全關' : (c.audioMusic === false ? '淨係音效' : c.audioSfx === false ? '淨係音樂' : '音樂 + 音效') + ' · ' + av;
    $('bgPick').innerHTML = BT.BG_ORDER.map(function (k) { return '<button type="button" class="bt-bg' + (c.bg === k ? ' is-on' : '') + '" data-bg="' + k + '" aria-pressed="' + (c.bg === k) + '"><img data-gn-asset="bg-' + k + '" alt="" loading="lazy" /><span>' + BT.esc(BT.BGS[k].name) + '</span></button>'; }).join('');
    GameTheme.sync($('bgPick'));
    $('usedHint').textContent = s.usedN + ' 題';
  }
  $('nMinus').addEventListener('click', function () { setTeamCount(st.teams.length - 1); });
  $('nPlus').addEventListener('click', function () { setTeamCount(st.teams.length + 1); });
  function setTeamCount(n) { n = Math.max(2, Math.min(st.maxTeams, n)); var names = [].map.call($('nameList').querySelectorAll('[data-name]'), function (i) { return i.value; }).slice(0, n); while (names.length < n) names.push(st.teamNames[names.length]); cfg({ teams: names }, 'nameMsg'); }
  function saveNames() {
    if (!nameT) return;
    clearTimeout(nameT);
    nameT = 0;
    var names = [].map.call($('nameList').querySelectorAll('[data-name]'), function (i) { return i.value; });
    cfg({ teams: names }, 'nameMsg');
  }
  $('nameList').addEventListener('input', function () {
    clearTimeout(nameT);
    nameT = setTimeout(saveNames, 700);
  });
  $('nameList').addEventListener('change', saveNames);
  $('catN').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cn]'); if (!b || !st || !st.plan) return;
    var name = b.getAttribute('data-cn'), d = +b.getAttribute('data-d'), cur = 0;
    (st.plan.all || []).forEach(function (k) { if (k.name === name) cur = k.count; });
    var o = {}; o[name] = Math.max(0, Math.min(40, cur + d));
    cfg({ catN: o }, 'dealMsg');
  });
  $('rdMinus').addEventListener('click', function () { cfg({ rounds: Math.max(1, st.config.rounds - 1) }, 'dealMsg'); });
  $('rdPlus').addEventListener('click', function () { cfg({ rounds: Math.min(6, st.config.rounds + 1) }, 'dealMsg'); });
  $('bDeal').addEventListener('click', function () {
    msg('dealMsg', '');
    if (st && st.deal && !confirmed(this, '再撳確認重新派題')) return;
    $('bDeal').disabled = true;
    WWYF.admin('POST', 'deal', {}).then(function (r) {
      if (r.state) render(r.state);
      msg('dealMsg', '已派題。可按「檢查換題」查看各隊題目。');
      if (tab === 'deal' && !$('arrange').hidden) { pane('secReview'); msg('rvMsg', '已為各隊派題。'); }
    }).catch(function (e) { fail(e, 'dealMsg'); $('bDeal').disabled = false; });
  });

  /* ---------- 逐隊檢查 / 換題 ---------- */
  var rvTeam = 0, rvSlot = -1, rvRound = 0, rvPage = 0, expandedId = null;
  function qById(id) { return db && db.qs.filter(function (x) { return x.id === id; })[0]; }
  function qLabel(x) { return x ? (x.text || '（圖片題）') : '（已刪除）'; }
  var rvDrag = null, rvSaving = false;
  function renderReview(s) {
    if (rvDrag || rvSaving) return;   // Don't redraw while drag or save is active.
    var d = s.deal, n = s.teams.length;
    if (rvTeam >= n) rvTeam = 0;
    label('bDeal', d ? '重新派題' : '派題');
    var valid = d && d.teams.length === n;
    $('rvTools').hidden = !valid || (s.phase !== 'lobby' && s.phase !== 'end') || rvSlot >= 0;
    $('rvStale').hidden = !(d && d.stale);
    $('rvRedeal').disabled = $('bDeal').disabled;
    label('rvTeamRedeal', '重派' + s.teams[rvTeam]);
    $('reviewFields').hidden = !valid;
    if (!valid || !db) {
      rvSlot = -1; $('rvMain').hidden = false; $('rvPick').hidden = true;
      $('rvNote').textContent = !d ? '先在「分配」派題，即可檢查每隊題目。' : !valid ? '隊數已改變，請重新派題。' : '載入題庫中…';
      $('rvList').innerHTML = '';
      return;
    }
    if (rvRound >= d.rounds) rvRound = 0;
    updateOptions($('rvTeams'), s.teams.map(function (nm, i) {
      return '<option value="' + i + '">' + BT.esc(nm) + '</option>';
    }).join(''), rvTeam);
    updateOptions($('rvRounds'), d.lists.map(function (rl, i) {
      return '<option value="' + i + '">第 ' + (i + 1) + ' 回合</option>';
    }).join(''), rvRound);
    if (rvSlot >= 0 && (!d.editable[rvRound][rvTeam] || rvSlot >= d.lists[rvRound][rvTeam].length)) rvSlot = -1;
    $('rvMain').hidden = rvSlot >= 0; $('rvPick').hidden = rvSlot < 0;
    $('rvNote').textContent = '拖動 ☰ 排序。點選「編排」可移動或換題。';
    var usedSet = {}; (s.usedIds || []).forEach(function (u) { usedSet[u] = 1; });
    var canOrder = s.phase !== 'over';
    $('rvList').innerHTML = d.lists.map(function (rl, r) {
      if (r !== rvRound) return '';
      var list = rl[rvTeam] || [], ok = d.editable[r][rvTeam];
      var movable = list.map(function (id) { return canOrder && !usedSet[id]; });
      var nMov = movable.filter(Boolean).length;
      return '<h3 class="bt-rv__h">第' + BT.zhNum(r + 1) + '回合 <small>' + list.length + ' 題' + (ok ? '' : ' · 本輪已開始，無法換題') + '</small></h3>' + list.map(function (id, k) {
        var x = qById(id), mv = movable[k];
        var prevM = false, nextM = false;
        for (var a = k - 1; a >= 0; a--) if (movable[a]) { prevM = true; break; }
        for (var b2 = k + 1; b2 < list.length; b2++) if (movable[b2]) { nextM = true; break; }
        var ord = mv && nMov > 1 ? '<span class="bt-rv__ord"><button type="button" class="btn btn--ghost bt-s bt-rv__mv" data-rvup="' + r + ':' + k + '" aria-label="移上"' + (prevM ? '' : ' disabled') + '>↑</button><button type="button" class="btn btn--ghost bt-s bt-rv__mv" data-rvdown="' + r + ':' + k + '" aria-label="移落"' + (nextM ? '' : ' disabled') + '>↓</button></span>' : '';
        var grip = mv && nMov > 1 ? '<span class="bt-rv__grip" aria-hidden="true">☰</span>' : '';
        var expanded = id === expandedId, editable = !!ord || ok;
        return '<div class="bt-rv__row' + (mv ? ' is-movable' : ' is-fixed') + '" data-r="' + r + '" data-k="' + k + '" data-id="' + BT.esc(id) + '">' + grip +
          '<button type="button" class="bt-rv__item" data-expand aria-expanded="' + expanded + '"' + (editable ? '' : ' disabled') + '>' +
          '<span class="bt-rv__n">' + (k + 1) + '</span><span class="bt-rv__t">' + BT.esc(qLabel(x)) + '<small>' +
          BT.esc(x ? x.cat : '') + (usedSet[id] ? ' · 已出過' : '') + '</small></span>' + (editable ? '<span>' + (expanded ? '收起' : '編排') + '</span>' : '') + '</button>' +
          '<div class="bt-rv__actions"' + (expanded ? '' : ' hidden') + '>' + ord +
          (ok ? '<button type="button" class="btn btn--ghost" data-rvswap="' + r + ':' + k + '">跟別隊交換</button>' +
          '<button type="button" class="btn btn--ghost" data-rvroll="' + r + ':' + k + '">隨機換題</button>' +
          '<button type="button" class="btn btn--ghost" data-rvpick="' + k + '">自選題目</button>' : '') + '</div></div>';
      }).join('');
    }).join('');
    if (rvSlot >= 0) renderPick(s);
  }
  function renderPick(s) {
    var d = s.deal, id = d.lists[rvRound][rvTeam][rvSlot], cur = qById(id);
    if (!cur) { $('rvPickT').textContent = '換題'; $('rvCand').innerHTML = ''; $('rvPager').hidden = true; return; }
    var taken = {}; (s.usedIds || []).forEach(function (u) { taken[u] = 1; }); d.lists.forEach(function (rl) { rl.forEach(function (l) { l.forEach(function (u) { taken[u] = 1; }); }); });
    var all = db.qs.filter(function (x) { return x.cat === cur.cat; }), free = all.filter(function (x) { return !taken[x.id]; });
    var qs = $('rvSearch').value.trim().toLowerCase();
    var shownC = qs ? free.filter(function (x) { return (x.text + ' ' + x.hint).toLowerCase().indexOf(qs) >= 0; }) : free;
    $('rvPickT').textContent = '換走「' + qLabel(cur) + '」（' + cur.cat + '）';
    $('rvPickN').textContent = '找到 ' + shownC.length + ' 題，已排除已派或用過的題目。';
    rvPage = pager('rv', shownC.length, rvPage);
    $('rvCand').innerHTML = shownC.slice(rvPage * PAGE, (rvPage + 1) * PAGE).map(function (x) { return '<button type="button" class="bt-q" data-to="' + BT.esc(x.id) + '">' + (x.img ? '<img src="' + BT.esc(BT.imgUrl(x.img)) + '" alt="" loading="lazy" />' : '<i class="bt-q__noimg">字</i>') + '<span class="bt-q__m"><b>' + BT.esc(qLabel(x)) + '</b><small>' + BT.esc(x.era || '') + '</small></span></button>'; }).join('') || '<p class="hint">冇符合嘅題目</p>';
  }
  /* ---------- 排次序: drag & drop (pointer events, works with mouse and touch) + ↑ / ↓ ---------- */
  function rvMovableIdx(r, list) {
    var usedSet = {}; ((st && st.usedIds) || []).forEach(function (u) { usedSet[u] = 1; });
    var out = []; list.forEach(function (id, k) { if (st.phase !== 'over' && !usedSet[id]) out.push(k); });
    return out;
  }
  function rvSaveOrder(r, order) {
    rvSaving = true;
    WWYF.admin('POST', 'deal-reorder', { round: r, team: rvTeam, order: order }).then(function (res) { rvSaving = false; render(res.state); msg('rvMsg', '已經改咗' + st.teams[rvTeam] + '嘅出題次序'); }).catch(function (er) { rvSaving = false; fail(er, 'rvMsg'); load(); });
  }
  function rvMoveTo(r, fromId, toId, after) {
    if (!st || !st.deal || fromId === toId) return;
    var list = st.deal.lists[r][rvTeam].slice(), slots = rvMovableIdx(r, list), seq = slots.map(function (k) { return list[k]; });
    var fi = seq.indexOf(fromId), ti = seq.indexOf(toId);
    if (fi < 0 || ti < 0) return;
    seq.splice(fi, 1); ti = seq.indexOf(toId); seq.splice(after ? ti + 1 : ti, 0, fromId);
    slots.forEach(function (k, i) { list[k] = seq[i]; });
    if (list.join('\u0000') === st.deal.lists[r][rvTeam].join('\u0000')) return;
    rvSaveOrder(r, list);
  }
  function rvStep(r, k, dir) {
    if (!st || !st.deal) return;
    var list = st.deal.lists[r][rvTeam].slice(), slots = rvMovableIdx(r, list), pos = slots.indexOf(k), np = pos + dir;
    if (pos < 0 || np < 0 || np >= slots.length) return;
    var a = slots[pos], b = slots[np], tmp = list[a]; list[a] = list[b]; list[b] = tmp;
    rvSaveOrder(r, list);
  }
  $('rvList').addEventListener('click', function (e) {
    var u = e.target.closest('[data-rvup]'), dn = e.target.closest('[data-rvdown]');
    if (!u && !dn) return;
    var q = rk((u || dn).getAttribute(u ? 'data-rvup' : 'data-rvdown'));
    rvStep(q.r, q.k, u ? -1 : 1);
  });
  $('rvList').addEventListener('pointerdown', function (e) {
    var grip = e.target.closest('.bt-rv__grip'); if (!grip || rvDrag || (e.button && e.button !== 0)) return;
    var row = grip.closest('.bt-rv__row'); if (!row) return;
    e.preventDefault();
    rvDrag = { row: row, r: +row.getAttribute('data-r'), id: row.getAttribute('data-id'), pid: e.pointerId, y0: e.clientY, target: null, after: false };
    row.classList.add('is-dragging');
    try { grip.setPointerCapture(e.pointerId); } catch (x) {}
  });
  $('rvList').addEventListener('pointermove', function (e) {
    if (!rvDrag || e.pointerId !== rvDrag.pid) return;
    e.preventDefault();
    var dy = e.clientY - rvDrag.y0;
    rvDrag.row.style.transform = 'translateY(' + dy + 'px)';
    // auto-scroll near the top / bottom of the screen while dragging
    if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
    $('rvList').querySelectorAll('.is-over').forEach(function (x) { x.classList.remove('is-over', 'is-after'); });
    var el = document.elementFromPoint(e.clientX, e.clientY), t = el && el.closest ? el.closest('.bt-rv__row') : null;
    rvDrag.target = null;
    if (t && t !== rvDrag.row && +t.getAttribute('data-r') === rvDrag.r && t.classList.contains('is-movable')) {
      var rc = t.getBoundingClientRect(); rvDrag.after = e.clientY > rc.top + rc.height / 2;
      rvDrag.target = t.getAttribute('data-id'); t.classList.add('is-over'); if (rvDrag.after) t.classList.add('is-after');
    }
  });
  function rvDragEnd(e, cancel) {
    if (!rvDrag || (e && e.pointerId !== rvDrag.pid)) return;
    var d = rvDrag; rvDrag = null;
    d.row.style.transform = ''; d.row.classList.remove('is-dragging');
    $('rvList').querySelectorAll('.is-over').forEach(function (x) { x.classList.remove('is-over', 'is-after'); });
    if (!cancel && d.target) rvMoveTo(d.r, d.id, d.target, d.after);
    else if (st) renderReview(st);
  }
  $('rvList').addEventListener('pointerup', function (e) { rvDragEnd(e, false); });
  $('rvList').addEventListener('pointercancel', function (e) { rvDragEnd(e, true); });
  function rk(v) { var p = v.split(':'); return { r: +p[0], k: +p[1] }; }
  function changeReview() {
    disarm();
    rvTeam = +$('rvTeams').value; rvRound = +$('rvRounds').value;
    rvSlot = -1; expandedId = null; $('rvSearch').value = ''; msg('rvMsg', '');
    renderReview(st);
  }
  $('rvTeams').addEventListener('change', changeReview);
  $('rvRounds').addEventListener('change', changeReview);
  $('rvList').addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-expand]'), choose = e.target.closest('[data-rvpick]');
    if (toggle) {
      var id = toggle.closest('[data-id]').dataset.id;
      expandedId = expandedId === id ? null : id;
      renderReview(st);
      var actions = $('rvList').querySelector('.bt-rv__actions:not([hidden])');
      if (actions) actions.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (choose) {
      rvSlot = +choose.dataset.rvpick; rvPage = 0;
      $('rvSearch').value = '';
      renderReview(st);
      window.scrollTo(0, 0);
      return;
    }
    var b = e.target.closest('[data-rvswap]'), r = e.target.closest('[data-rvroll]');
    if (b) {
      var q0 = rk(b.getAttribute('data-rvswap')), k0 = q0.k, me = rvTeam;
      var oldId = st.deal.lists[q0.r][me][k0], oldT = qLabel(qById(oldId));
      b.disabled = true;
      WWYF.admin('POST', 'deal-exchange', { round: q0.r, team: me, index: k0 }).then(function (res) {
        render(res.state);
        var nw = qLabel(qById(res.to));
        msg('rvMsg', res.mode === 'exchange' ? '已經同' + res.state.teams[res.otherTeam] + '互換：「' + oldT + '」換咗做「' + nw + '」（' + res.state.teams[res.otherTeam] + '就攞返「' + oldT + '」）' : '其他隊冇同類題目可以換，改為換一條未派過嘅「' + nw + '」');
      }).catch(function (er) { b.disabled = false; fail(er, 'rvMsg'); });
    }
    else if (r) {
      var q1 = rk(r.getAttribute('data-rvroll')), k = q1.k, old = qLabel(qById(st.deal.lists[q1.r][rvTeam][k]));
      WWYF.admin('POST', 'deal-reroll', { round: q1.r, team: rvTeam, index: k }).then(function (res) { render(res.state); var nw = qById(res.to); msg('rvMsg', '已將「' + old + '」洗成「' + qLabel(nw) + '」'); }).catch(function (er) { fail(er, 'rvMsg'); });
    }
  });
  $('rvBack').addEventListener('click', function () { rvSlot = -1; renderReview(st); });
  function reviewPage(n) {
    if (!st || rvSlot < 0) return;
    rvPage = n; renderPick(st);
  }
  $('rvSearch').addEventListener('input', function () { reviewPage(0); });
  $('rvPrev').addEventListener('click', function () { reviewPage(rvPage - 1); });
  $('rvNext').addEventListener('click', function () { reviewPage(rvPage + 1); });
  $('rvPage').addEventListener('change', function () { reviewPage(+this.value); });
  $('rvCand').addEventListener('click', function (e) {
    var b = e.target.closest('[data-to]'); if (!b) return;
    var k = rvSlot, old = qLabel(qById(st.deal.lists[rvRound][rvTeam][k]));
    WWYF.admin('POST', 'deal-swap', { round: rvRound, team: rvTeam, index: k, to: b.getAttribute('data-to') }).then(function (res) { rvSlot = -1; render(res.state); msg('rvMsg', '已經將「' + old + '」換成「' + qLabel(qById(res.to)) + '」'); }).catch(function (er) { fail(er, 'rvMsg'); });
  });
  function redealAll(btn, msgId) {
    if (!st || !st.deal || confirmed(btn, '再撳確認重新派題')) {
      WWYF.admin('POST', 'deal', {}).then(function (r) { if (r.state) render(r.state); msg(msgId, '已經重新派題（全部隊伍）'); }).catch(function (e) { fail(e, msgId); });
    }
  }
  $('rvAllRedeal').addEventListener('click', function () { redealAll(this, 'rvMsg'); });
  $('rvRedeal').addEventListener('click', function () { redealAll(this, 'rvMsg'); });
  $('rvTeamRedeal').addEventListener('click', function () {
    if (!confirmed(this, '再撳確認重派')) return;
    var t = rvTeam;
    WWYF.admin('POST', 'deal-team', { team: t }).then(function (r) { if (r.state) render(r.state); msg('rvMsg', '已經重派' + st.teams[t] + '（其他隊不變）'); }).catch(function (e) { fail(e, 'rvMsg'); });
  });
  $('fx').addEventListener('click', function (e) { var b = e.target.closest('[data-fx]'); if (b) cfg({ effect: b.getAttribute('data-fx') }, 'pictureMsg'); });
  $('curveSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-curve]'); if (b) cfg({ revealCurve: b.getAttribute('data-curve') }, 'pictureMsg'); });
  $('musicSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-aud]'); if (b) cfg({ audioMusic: b.getAttribute('data-aud') === '1' }, 'audMsg'); });
  $('sfxSeg').addEventListener('click', function (e) { var b = e.target.closest('[data-aud]'); if (b) cfg({ audioSfx: b.getAttribute('data-aud') === '1' }, 'audMsg'); });
  var volT = 0;
  $('volIn').addEventListener('input', function () { var n = Math.round(Number(this.value)); $('volV').textContent = n; clearTimeout(volT); volT = setTimeout(function () { cfg({ audioVol: n }, 'audMsg'); }, 250); });
  $('midSecIn').addEventListener('change', function () {
    var n = Number(this.value);
    if (!Number.isFinite(n) || this.value === '') { this.value = st.config.revealMidSec; return; }
    n = Math.min(59.5, Math.max(0.5, Math.round(n * 10) / 10)); this.value = n;
    cfg({ revealMidSec: n }, 'pictureMsg');
  });
  $('midPctIn').addEventListener('change', function () {
    var n = Math.round(Number(this.value));
    if (!Number.isFinite(n) || this.value === '') { this.value = st.config.revealMidPct; return; }
    n = Math.min(95, Math.max(5, n)); this.value = n;
    cfg({ revealMidPct: n }, 'pictureMsg');
  });
  $('txtDelayIn').addEventListener('change', function () {
    var n = Math.round(Number(this.value));
    if (!Number.isFinite(n) || this.value === '') { this.value = st.config.textDelaySec; return; }
    n = Math.min(30, Math.max(0, n)); this.value = n;
    cfg({ textDelaySec: n }, 'pictureMsg');
  });
  $('revIn').addEventListener('change', function () {
    var n = Math.round(Number(this.value));
    if (!Number.isFinite(n) || this.value === '') { this.value = st.config.revealSec; return; }
    n = Math.min(60, Math.max(1, n)); this.value = n;
    if (n !== st.config.revealSec) cfg({ revealSec: n }, 'pictureMsg');
  });
  $('bgPick').addEventListener('click', function (e) { var b = e.target.closest('[data-bg]'); if (b) cfg({ bg: b.getAttribute('data-bg') }, 'sceneMsg'); });
  $('wordsReset').addEventListener('click', function () {
    if (!confirmed(this, '再撳確認重置')) return;
    WWYF.admin('POST', 'words-reset', {}).then(function () { msg('bankMsg', '已重置，所有題目都可以再派'); return load(); }).catch(function (e) { fail(e, 'bankMsg'); });
  });

  /* ---------- state polling ---------- */
  function load(afterCommand) {
    clearTimeout(timer);
    return WWYF.admin('GET', 'state').then(function (s) {
      $('connection').hidden = true;
      if (!pending || afterCommand === true) render(s);
    }).catch(function (e) { if (e.status === 401) showLogin(); else $('connection').hidden = false; })
      .then(function () { if (!$('app').hidden) timer = setTimeout(load, st && (st.phase === 'play' || st.phase === 'count' || st.phase === 'paused') ? 1200 : 3000); });
  }

  /* ---------- 比賽 buttons ---------- */
  $('bSkipTeam').addEventListener('click', function () { if (confirmed(this, '再撳確認跳過')) act('skip-turn', { scope: 'team' }, '已跳過（冇計分）'); });
  $('bSkipRound').addEventListener('click', function () { if (confirmed(this, '再撳確認跳過成個回合')) act('skip-turn', { scope: 'round' }, '已跳過成個回合（冇計分）'); });
  $('bStart').addEventListener('click', function () { act('start'); });
  $('bOk').addEventListener('click', function () { act('ok'); });
  $('bSkip').addEventListener('click', function () { act('skip'); });
  $('bVoid').addEventListener('click', function () { act('void'); });
  $('bUndo').addEventListener('click', function () { act('undo'); });
  $('bClear').addEventListener('click', function () { act('clear-now'); });
  $('bPause').addEventListener('click', function () { act('pause', { on: st && st.phase === 'play' }); });
  $('bEnd').addEventListener('click', function () { if (confirmed(this, '再撳確認結束')) act('end'); });
  $('bNext').addEventListener('click', function () { act('next'); });
  $('bReplay').addEventListener('click', function () { act('rank-replay'); });
  $('bFinish').addEventListener('click', function () { if (!confirmed(this, '確認公佈結果')) return; act('finish'); });
  $('bReset').addEventListener('click', function () { if (confirmed(this, '再撳開新一場')) act('reset', {}, '已開新一場（分數清零，本次活動已用過嘅題目唔會重複）'); });
  $('bHowto').addEventListener('click', function () { act('howto', { action: st && st.screen === 'howto' ? 'exit' : 'enter' }); });
  $('hPrev').addEventListener('click', function () { act('howto', { action: 'prev' }); });
  $('hNext').addEventListener('click', function () { act('howto', { action: 'next' }); });
  $('hAuto').addEventListener('click', function () {
    var cur = st && st.howto && st.howto.auto ? st.howto.auto.sec : 0, nx = AUTOS[(AUTOS.indexOf(cur) + 1) % AUTOS.length];
    act('howto', nx ? { action: 'auto', sec: nx } : { action: 'auto', on: false });
  });
  $('tMinus').addEventListener('click', function () { cfg({ seconds: Math.max(10, st.setup.seconds - 10) }); });
  $('tPlus').addEventListener('click', function () { cfg({ seconds: Math.min(600, st.setup.seconds + 10) }); });
  $('bSkipBack').addEventListener('click', function () { cfg({ skipBack: !st.config.skipBack }); });
  $('teamPick').addEventListener('click', function (e) { var b = e.target.closest('[data-pick]'); if (b) cfg({ team: +b.getAttribute('data-pick') }, 'teamMsg'); });
  $('bLead').addEventListener('click', function () { cfg({ lead: LEADS[(LEADS.indexOf(st.setup.lead) + 1) % LEADS.length] }); });

  /* ====================== 題庫 ====================== */
  function loadDb() {
    return WWYF.admin('GET', 'questions').then(function (d) { d.catInfo = d.cats; d.cats = d.cats.map(function (c) { return c.name; }); db = d; renderBank(); if (st) renderReview(st); }).catch(function (e) { fail(e, tab === 'deal' ? 'rvMsg' : 'qMsg'); });
  }
  try { selCat = localStorage.getItem(CKEY) || ''; } catch (e) {}
  function showView(v) {
    disarm();
    mgrView = v;
    ['List', 'Edit', 'Cats', 'Lines', 'Tools'].forEach(function (k) { $('mgr' + k).hidden = k.toLowerCase() !== v; });
    if (tab === 'bank') window.scrollTo(0, 0);
  }
  var SRC = { upload: '自訂圖', default: '預設圖', none: '冇圖' };
  function filtered() {
    var s = search.trim().toLowerCase();
    return db.qs.filter(function (x) { return (!selCat || x.cat === selCat) && (!noPic || x.src === 'none') && (!s || x.text.toLowerCase().indexOf(s) >= 0 || x.cat.toLowerCase().indexOf(s) >= 0); });
  }
  function pager(prefix, count, wanted) {
    var pages = Math.ceil(count / PAGE);
    var current = Math.max(0, Math.min(wanted, pages - 1));
    $(prefix + 'Pager').hidden = pages < 2;
    updateOptions($(prefix + 'Page'), Array.from({ length: pages }, function (_, i) {
      return '<option value="' + i + '">' + (i + 1) + ' / ' + pages + '</option>';
    }).join(''), current);
    $(prefix + 'Prev').disabled = current === 0;
    $(prefix + 'Next').disabled = current + 1 >= pages;
    return current;
  }
  function renderBank() {
    if (!db) return;
    if (selCat && db.cats.indexOf(selCat) < 0) selCat = '';
    var counts = {}; db.qs.forEach(function (x) { counts[x.cat] = (counts[x.cat] || 0) + 1; });
    ['qNew','qCatsBtn','qLinesBtn','qToolsBtn','qSearch','qNoPic','qCats'].forEach(function (id) { $(id).disabled = false; });
    updateOptions($('qCats'), '<option value="">全部類別</option>' + db.cats.map(function (c) {
      return '<option value="' + BT.esc(c) + '">' + BT.esc(c) + ' (' + (counts[c] || 0) + ')</option>';
    }).join(''), selCat);
    var list = filtered();
    $('mgrHint').textContent = list.length + ' / ' + db.qs.length + ' 題 · 有圖 ' + db.qs.filter(function (x) { return x.src !== 'none'; }).length;
    $('qNoPic').setAttribute('aria-pressed', String(noPic)); $('qNoPic').classList.toggle('is-on', noPic);
    $('selBar').hidden = !selCat;
    if (!selCat) { picked = {}; $('selBox').hidden = true; }
    renderSel();
    page = pager('q', list.length, page);
    $('qList').innerHTML = list.slice(page * PAGE, (page + 1) * PAGE).map(function (x) {
      return '<div class="bt-qrow' + (selCat ? ' has-pick' : '') + '">' + (selCat ? '<label class="bt-pickbox"><input type="checkbox" data-pick="' + BT.esc(x.id) + '"' + (picked[x.id] ? ' checked' : '') + ' aria-label="揀 ' + BT.esc(x.text || '呢題') + '" /></label>' : '') + '<button type="button" class="bt-q" data-id="' + BT.esc(x.id) + '">' + (x.img ? '<img src="' + BT.esc(BT.imgUrl(x.img)) + '" alt="" loading="lazy" />' : '<i class="bt-q__noimg">字</i>') +
        '<span class="bt-q__m"><b>' + BT.esc(x.text || '（淨圖片）') + '</b><small>' + BT.esc(x.cat) + (x.era ? ' · ' + BT.esc(x.era) : '') + ' · ' + SRC[x.src] + '</small></span><span class="bt-q__go">›</span></button></div>';
    }).join('') || '<p class="hint">冇符合嘅題目。</p>';
    $('restoreN').textContent = db.seed.n;
    fillCatSelect($('edCat'), ed ? ed.cat : selCat); fillCatSelect($('lCat'), $('lCat').value || selCat);
  }
  function fillCatSelect(el, cur) {
    el.innerHTML = db.cats.map(function (c) { return '<option value="' + BT.esc(c) + '">' + BT.esc(c) + '</option>'; }).join('') + '<option value="__new">＋ 新類別…</option>';
    el.value = cur && (db.cats.indexOf(cur) >= 0 || cur === '__new') ? cur : (db.cats[0] || '__new');
  }
  function changeFilter() {
    page = 0;
    picked = {};
    $('selBox').hidden = true;
    renderBank();
  }
  function pageTo(n) {
    page = n;
    renderBank();
    $('qList').scrollIntoView({ block: 'start' });
  }
  $('qCats').addEventListener('change', function () {
    selCat = this.value;
    try { localStorage.setItem(CKEY, selCat); } catch (x) {}
    changeFilter();
  });
  $('qSearch').addEventListener('input', function () { search = this.value; changeFilter(); });
  $('qNoPic').addEventListener('click', function () { noPic = !noPic; changeFilter(); });
  $('qPrev').addEventListener('click', function () { pageTo(page - 1); });
  $('qNext').addEventListener('click', function () { pageTo(page + 1); });
  $('qPage').addEventListener('change', function () { pageTo(+this.value); });
  $('qToolsBtn').addEventListener('click', function () {
    $('restoreBox').hidden = true; $('qRestore').hidden = false; showView('tools');
  });
  $('toolsBack').addEventListener('click', function () { showView('list'); });

  /* ---------- multi-select delete (inside one category) ---------- */
  function visibleList() { return filtered(); }
  function pickedIds() { return Object.keys(picked).filter(function (k) { return picked[k] && db && db.qs.some(function (x) { return x.id === k; }); }); }
  function renderSel() {
    var n = pickedIds().length;
    $('selDel').textContent = '刪除已選（' + n + '）'; $('selDel').disabled = !n;
    if (!n) $('selBox').hidden = true;
  }
  $('qList').addEventListener('change', function (e) { var c = e.target.closest('[data-pick]'); if (!c) return; picked[c.getAttribute('data-pick')] = c.checked; $('selBox').hidden = true; renderSel(); });
  $('selAll').addEventListener('click', function () { visibleList().forEach(function (x) { picked[x.id] = true; }); $('selBox').hidden = true; renderBank(); });
  $('selNone').addEventListener('click', function () { picked = {}; $('selBox').hidden = true; renderBank(); });
  $('selDel').addEventListener('click', function () { var n = pickedIds().length; if (!n) return; $('selN').textContent = n; $('selBox').hidden = false; $('selBox').scrollIntoView({ block: 'nearest' }); });
  $('selNo').addEventListener('click', function () { $('selBox').hidden = true; });
  $('selYes').addEventListener('click', function () {
    var ids = pickedIds(); if (!ids.length) return;
    $('selYes').disabled = true;
    WWYF.admin('POST', 'questions-remove', { ids: ids }).then(function (r) { picked = {}; $('selBox').hidden = true; msg('qMsg', '已刪除 ' + r.removed + ' 題'); return loadDb(); }).catch(function (e) { fail(e, 'qMsg'); }).then(function () { $('selYes').disabled = false; });
  });
  $('qList').addEventListener('click', function (e) { var b = e.target.closest('[data-id]'); if (b) openEdit(b.getAttribute('data-id')); });
  $('qNew').addEventListener('click', function () { openEdit(null); });

  /* restore */
  $('qRestore').addEventListener('click', function () { $('restoreBox').hidden = false; $('qRestore').hidden = true; });
  $('restoreNo').addEventListener('click', function () { $('restoreBox').hidden = true; $('qRestore').hidden = false; });
  $('restoreYes').addEventListener('click', function () {
    WWYF.admin('POST', 'db-restore', { confirm: true }).then(function () { $('restoreBox').hidden = true; $('qRestore').hidden = false; selCat = ''; picked = {}; msg('bankMsg', '已還原預設題庫'); return Promise.all([loadDb(), load()]); }).catch(function (e) { fail(e, 'bankMsg'); });
  });

  /* ---------- edit / add one question ---------- */
  /* every question picture is shown in a fixed 4:3 frame. Whatever is picked is made 4:3 here, in the browser, before it is uploaded:
     the whole picture is kept (contain: no crop, no stretch), the rest of the frame is a blurred copy of the same picture, and the outer edge
     is feathered (soft fade, rounded corners; transparent in webp, blended into the cream sky where the browser can't write webp). 1200×900 (smaller when the file would be too big), ≤ 450 KB. */
  function shrink(file) {
    return new Promise(function (res, rej) {
      if (!/^image\//.test(file.type)) return rej(new Error('請揀圖片檔案'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var iw = im.naturalWidth, ih = im.naturalHeight, k = 1, out = '';
        for (var attempt = 0; attempt < 8; attempt++) {
          var W = Math.round(1200 * k), H = Math.round(W * 3 / 4);
          out = frame43(im, iw, ih, W, H, 'image/webp', 0.82);
          if (out.indexOf('data:image/webp') !== 0) out = frame43(im, iw, ih, W, H, 'image/png');   // a browser that can't write webp: PNG keeps the transparent edge
          if (out.length * 0.75 <= 450 * 1024) break;
          k *= 0.8;
        }
        URL.revokeObjectURL(url); res(out);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('讀唔到呢張圖片')); };
      im.src = url;
    });
  }
  function frame43(im, iw, ih, W, H, type, qual) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d');
    if (type === 'image/jpeg') { c.fillStyle = '#fdf3e1'; c.fillRect(0, 0, W, H); }
    var r = iw / ih;
    if (Math.abs(r - 4 / 3) > 0.01) {
      // blurred cover copy: shrink to a few pixels, stretch back with smoothing
      var kc = Math.max(W / iw, H / ih), sm = document.createElement('canvas'); sm.width = Math.max(2, Math.round(W / 28)); sm.height = Math.max(2, Math.round(H / 28));
      var sx = sm.getContext('2d'); sx.imageSmoothingQuality = 'high';
      sx.drawImage(im, (sm.width - iw * kc * sm.width / W) / 2, (sm.height - ih * kc * sm.height / H) / 2, iw * kc * sm.width / W, ih * kc * sm.height / H);
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(sm, 0, 0, W, H);
      c.fillStyle = 'rgba(255,248,232,0.18)'; c.fillRect(0, 0, W, H);
      var kf = Math.min(W / iw, H / ih), w = iw * kf, h = ih * kf;
      c.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
    } else c.drawImage(im, 0, 0, W, H);
    // feathered rounded edge (mask drawn as a shadow so it works in every browser)
    var m = document.createElement('canvas'); m.width = W; m.height = H;
    var mx = m.getContext('2d'), f = W * 0.025, ins = f * 0.9, OFF = 20000;
    mx.shadowColor = '#000'; mx.shadowBlur = f; mx.shadowOffsetX = OFF; mx.fillStyle = '#000';
    mx.beginPath(); if (mx.roundRect) mx.roundRect(ins - OFF, ins, W - 2 * ins, H - 2 * ins, Math.min(W, H) * 0.07); else mx.rect(ins - OFF, ins, W - 2 * ins, H - 2 * ins); mx.fill();
    if (type === 'image/jpeg') {
      var tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; var tc = tmp.getContext('2d');
      tc.drawImage(cv, 0, 0); tc.globalCompositeOperation = 'destination-in'; tc.drawImage(m, 0, 0);
      c.fillStyle = '#fdf3e1'; c.fillRect(0, 0, W, H); c.drawImage(tmp, 0, 0);
    } else { c.globalCompositeOperation = 'destination-in'; c.drawImage(m, 0, 0); c.globalCompositeOperation = 'source-over'; }
    return cv.toDataURL(type, qual);
  }
  function effPic() {
    var x = ed.q;
    if (ed.img) return { kind: 'new', url: ed.img };
    if (x && x.upload && !ed.removeUp) return { kind: 'upload', url: BT.imgUrl(x.img) };
    if (x && x.hasDef && !ed.noDef) return { kind: 'default', url: BT.imgUrl(x.defImg) };
    return { kind: ed.noDef && x && x.hasDef ? 'nodef' : 'none', url: '' };
  }
  function renderEdit() {
    var p = effPic(), x = ed.q, text = $('edText').value.trim();
    $('edPrev').hidden = !p.url; if (p.url) $('edPrev').src = p.url;
    $('edPicTxt').hidden = !!p.url;
    $('edSrc').textContent = { new: '圖片：新揀嘅（撳「儲存」先生效）', upload: '圖片：自訂圖（你上載嘅）', default: '圖片：預設圖', nodef: '圖片：已揀「唔用圖片」（淨文字）', none: '圖片：未有（淨文字）' }[p.kind];
    $('edDelUp').hidden = !(ed.img || (x && x.upload && !ed.removeUp)); $('edDelUp').textContent = x && x.hasDef ? '還原預設' : (ed.img ? '取消新圖' : '移除自訂圖');
    $('edNoDef').hidden = !(x && x.hasDef); $('edNoDef').textContent = p.kind === 'nodef' ? '用返預設圖' : '唔用圖片';
    $('edHide').hidden = !text; $('edHide').setAttribute('aria-pressed', String(ed.hide)); $('edHide').textContent = '文字同圖片一齊遮住：' + (ed.hide ? '開' : '關');
    var hint = $('edHint').value.trim() || text;
    $('edSearch').hidden = !hint; $('edSearch').href = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(hint);
    $('edNewCatBox').hidden = $('edCat').value !== '__new';
  }
  function openEdit(id) {
    var x = id ? db.qs.filter(function (z) { return z.id === id; })[0] : null;
    ed = { q: x || null, img: null, removeUp: false, noDef: x ? !!x.noDef : false, hide: x ? !!x.rawHide : true, cat: x ? x.cat : selCat };
    $('edTitle').textContent = x ? '編輯題目' : '新增題目';
    $('edText').value = x ? x.text : ''; $('edEra').value = x ? x.era : ''; $('edHint').value = x ? x.hint : ''; $('edNewCat').value = '';
    fillCatSelect($('edCat'), ed.cat); $('edFile').value = '';
    $('edDel').hidden = !x; $('edDel').textContent = '刪除呢條題目'; msg('edMsg', '');
    renderEdit(); showView('edit');
  }
  ['edText', 'edHint'].forEach(function (id) { $(id).addEventListener('input', renderEdit); });
  $('edCat').addEventListener('change', renderEdit);
  /* picture in: file input (tap), drag & drop (the zone or anywhere on the edit card) and paste — all go through the same shrink() → ed.img → 儲存 path */
  var MAX_FILE = 25 * 1024 * 1024;
  function takeFile(f) {
    if (!f) return;
    if (!/^image\//.test(f.type || '') && !/\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || '')) { msg('edMsg', '呢個唔係圖片檔案，請揀 PNG / JPG / WebP 圖片', true); return; }
    if (f.size > MAX_FILE) { msg('edMsg', '圖片太大（' + (f.size / 1048576).toFixed(1) + ' MB），請用 25 MB 以下嘅圖片', true); return; }
    $('edBusy').hidden = false; $('edPic').classList.add('is-busy'); msg('edMsg', '處理緊圖片…');
    shrink(f).then(function (d) { ed.img = d; ed.removeUp = false; msg('edMsg', '圖片已縮細（約 ' + Math.round(d.length * 0.75 / 1024) + ' KB）'); renderEdit(); })
      .catch(function (e) { msg('edMsg', e.message, true); })
      .then(function () { $('edBusy').hidden = true; $('edPic').classList.remove('is-busy'); });
  }
  $('edFile').addEventListener('change', function () { var f = this.files && this.files[0]; this.value = ''; takeFile(f); });
  (function () {
    var card = $('mgrEdit'), zone = $('edPic'), depth = 0;
    function hasFiles(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
    function over(on) { zone.classList.toggle('is-over', on); $('edDropTip').hidden = !on; }
    card.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; e.preventDefault(); depth++; over(true); });
    card.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!zone.classList.contains('is-over')) over(true); });
    card.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth || !card.contains(e.relatedTarget)) { depth = 0; over(false); } });
    card.addEventListener('drop', function (e) {
      if (!e.dataTransfer) return; e.preventDefault(); depth = 0; over(false);
      var fs = e.dataTransfer.files; if (!fs || !fs.length) { msg('edMsg', '拖入嚟嘅唔係檔案', true); return; }
      var f = null; for (var i = 0; i < fs.length && !f; i++) if (/^image\//.test(fs[i].type)) f = fs[i];
      takeFile(f || fs[0]);
    });
    // dropping outside must not navigate the page away
    ['dragover', 'drop'].forEach(function (n) { window.addEventListener(n, function (e) { if (e.dataTransfer && hasFiles(e) && !card.contains(e.target)) e.preventDefault(); }); });
    document.addEventListener('paste', function (e) {
      if (tab !== 'bank' || $('mgrEdit').hidden || !e.clipboardData) return;
      var items = e.clipboardData.items || [], f = null;
      for (var i = 0; i < items.length; i++) if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { f = items[i].getAsFile(); break; }
      if (f) { e.preventDefault(); takeFile(f); }
    });
  })();
  $('edDelUp').addEventListener('click', function () {
    var x = ed.q;
    if (x && x.hasDef) { ed.img = null; if (x.upload) ed.removeUp = true; ed.noDef = false; }      // 還原預設: drop the new / custom picture, show the bundled one
    else if (ed.img) ed.img = null; else ed.removeUp = true;
    renderEdit();
  });
  $('edNoDef').addEventListener('click', function () {
    var x = ed.q; if (!x) return;
    if (effPic().kind === 'nodef') ed.noDef = false;
    else { ed.noDef = true; ed.img = null; if (x.upload) ed.removeUp = true; }                     // 唔用圖片: text only
    renderEdit();
  });
  $('edHide').addEventListener('click', function () { ed.hide = !ed.hide; renderEdit(); });
  $('edBack').addEventListener('click', function () { showView('list'); });
  $('edSave').addEventListener('click', function () {
    var cat = $('edCat').value === '__new' ? $('edNewCat').value.trim() : $('edCat').value, text = $('edText').value.trim();
    if (!cat) { msg('edMsg', '請輸入類別名稱', true); return; }
    if (!text && !effPic().url) { msg('edMsg', '請輸入文字或者揀一張圖片', true); return; }
    var body = { text: text, cat: cat, era: $('edEra').value.trim(), hint: $('edHint').value.trim(), hideText: ed.hide }, path = 'question-add';
    if (ed.img) body.image = ed.img;
    if (ed.q) { path = 'question-update'; body.id = ed.q.id; body.noDef = ed.noDef; if (!ed.img && ed.removeUp) body.removeImage = true; }
    $('edSave').disabled = true; msg('edMsg', '儲存緊…');
    WWYF.admin('POST', path, body).then(function () {
      if (selCat !== cat) { page = 0; picked = {}; }
      selCat = cat; try { localStorage.setItem(CKEY, cat); } catch (x) {}
      return loadDb();
    }).then(function () { showView('list'); msg('qMsg', '已儲存「' + (text || '（圖片）') + '」'); }).catch(function (e) { fail(e, 'edMsg'); }).then(function () { $('edSave').disabled = false; });
  });
  $('edDel').addEventListener('click', function () {
    if (!ed.q || !confirmed(this, '再撳確認刪除')) return;
    WWYF.admin('POST', 'question-remove', { id: ed.q.id }).then(loadDb).then(function () { showView('list'); msg('qMsg', '已刪除'); }).catch(function (e) { fail(e, 'edMsg'); });
  });

  /* ---------- categories ---------- */
  function renderCats() {
    var info = db.catInfo || [];
    $('catList').innerHTML = info.map(function (c) {
      var ren = renamingCat === c.name;
      return '<div class="bt-catrow" data-cat="' + BT.esc(c.name) + '"><b>' + BT.esc(c.name) + '</b><small>' + c.n + ' 題 · 有圖 ' + c.pics + '</small>' +
        (ren ? '<input class="input bt-in" data-rename value="' + BT.esc(c.name) + '" maxlength="24" aria-label="新名稱" /><div class="bt-row"><button type="button" class="btn btn--ghost bt-s" data-cancel>取消</button><button type="button" class="btn btn--ghost bt-s is-on" data-save>儲存名稱</button></div>'
          : '<div class="bt-row"><button type="button" class="btn btn--ghost bt-s" data-ren>改名</button><button type="button" class="btn btn--danger bt-s bt-s--danger" data-del>刪除</button></div>') + '</div>';
    }).join('');
  }
  $('qCatsBtn').addEventListener('click', function () { renamingCat = ''; renderCats(); msg('cMsg', ''); showView('cats'); });
  $('cBack').addEventListener('click', function () { showView('list'); renderBank(); });
  $('catList').addEventListener('click', function (e) {
    var row = e.target.closest('[data-cat]'); if (!row) return;
    var name = row.getAttribute('data-cat'), b;
    if (e.target.closest('[data-ren]')) { renamingCat = name; renderCats(); }
    else if (e.target.closest('[data-cancel]')) { renamingCat = ''; renderCats(); }
    else if (e.target.closest('[data-save]')) {
      WWYF.admin('POST', 'cat-rename', { name: name, to: row.querySelector('[data-rename]').value }).then(function () { renamingCat = ''; if (selCat === name) selCat = row.querySelector('[data-rename]').value.trim(); return Promise.all([loadDb(), load()]); }).then(renderCats).catch(function (er) { fail(er, 'cMsg'); });
    } else if ((b = e.target.closest('[data-del]'))) {
      var n = (db.catInfo.filter(function (c) { return c.name === name; })[0] || {}).n || 0;
      if (!confirmed(b, '再撳確認刪除（連 ' + n + ' 題）')) return;
      WWYF.admin('POST', 'cat-remove', { name: name }).then(function (r) { if (selCat === name) selCat = ''; msg('cMsg', '已刪除「' + name + '」（' + r.removed + ' 題）'); return Promise.all([loadDb(), load()]); }).then(renderCats).catch(function (er) { fail(er, 'cMsg'); });
    }
  });
  $('cAdd').addEventListener('click', function () {
    var name = $('cNew').value.trim(); if (!name) { msg('cMsg', '請輸入類別名稱', true); return; }
    WWYF.admin('POST', 'cat-add', { name: name }).then(function () { $('cNew').value = ''; msg('cMsg', '已加入「' + name + '」'); return loadDb(); }).then(renderCats).catch(function (er) { fail(er, 'cMsg'); });
  });

  /* ---------- paste several lines ---------- */
  $('qLinesBtn').addEventListener('click', function () { fillCatSelect($('lCat'), selCat); $('lNewCatBox').hidden = $('lCat').value !== '__new'; msg('linesMsg', ''); showView('lines'); });
  $('lBack').addEventListener('click', function () { showView('list'); renderBank(); });
  $('lCat').addEventListener('change', function () { $('lNewCatBox').hidden = this.value !== '__new'; });
  $('linesGo').addEventListener('click', function () {
    var cat = $('lCat').value === '__new' ? $('lNewCat').value.trim() : $('lCat').value;
    if (!cat) { msg('linesMsg', '請輸入類別名稱', true); return; }
    WWYF.admin('POST', 'lines-add', { cat: cat, lines: $('linesText').value }).then(function (r) {
      $('linesText').value = ''; selCat = cat; picked = {}; page = 0; msg('linesMsg', '已加入 ' + r.added + ' 題到「' + cat + '」' + (r.skipped ? '（' + r.skipped + ' 題重複，已略過）' : ''));
      return loadDb();
    }).catch(function (er) { fail(er, 'linesMsg'); });
  });

  var tok = GameGroup.adminToken();
  BT.ready.then(function () { if (tok) showApp(); else showLogin(); });
  window.BT_ADMIN = { get state() { return st; }, get pending() { return pending; }, get db() { return db; }, get tab() { return tab; }, get view() { return mgrView; } };
})();
