/* Host dashboard: login, live player list (poll every 2 s), role assignment. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SHORT = { '真正領袖': '真領袖', '假領袖': '假領袖', '真領袖支持者': '真支持', '假領袖支持者': '假支持', '平民': '平民' };
  var CIV = '平民';
  function short(r) { return r ? (SHORT[r] || r) : '未分配'; }   // null only comes from the old backend
  var ROLE_COLORS = { '真正領袖': 'var(--r-true)', '假領袖': 'var(--r-fake)', '真領袖支持者': 'var(--r-tsup)', '假領袖支持者': 'var(--r-fsup)', '平民': 'var(--r-civ)' };
  var chars = {};
  var state = null;
  var timer = 0;
  var lastSig = '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var img = WWYF.charImg, nameRevision = 0;
  function charName(id) { return (chars[id] && chars[id].name) || id; }
  var token = GameGroup.adminToken, setToken = GameGroup.setAdminToken;

  var tt = 0;
  function toast(msg, bad) {
    var el = $('toast'); el.textContent = msg; el.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(tt); tt = setTimeout(function () { el.className = 'toast' + (bad ? ' bad' : ''); }, 2800);
  }
  function fail(e) {
    if (e.status === 401) { logout('登入已過期，請重新登入'); return; }
    toast(e.message || '操作失敗', true);
  }

  /* ---------- auth ---------- */
  function showLogin(msg) {
    clearInterval(timer);
    $('dash').hidden = true; $('topRight').hidden = true; $('login').hidden = false;
    $('loginErr').textContent = msg || '';
    setTimeout(function () { $('pw').focus(); }, 50);
  }
  function logout(msg) { setToken(null); state = null; lastSig = ''; showLogin(msg); }
  HostUI.bindLogin(start);
  $('logout').addEventListener('click', function () { logout(''); });

  /* ---------- polling ---------- */
  function sync(ok) { $('sync').hidden = ok; }
  function refresh() {
    return WWYF.admin('GET', 'state').then(function (s) {
      state = s; fetchedAt = Date.now(); overlay(); sync(true);
      render();
    }).catch(function (e) {
      if (e.status === 401) { logout('登入已過期，請重新登入'); return; }
      sync(false);
    });
  }
  function start() {
    lastScreen = null;
    setLocked(true);
    if (typeof loadContent === 'function') setTimeout(loadContent, 0);
    $('login').hidden = true; $('dash').hidden = false; $('topRight').hidden = false;
    refresh();
    clearInterval(timer);
    timer = setInterval(function () { if (!document.hidden) refresh(); }, 2000);
  }

  /* ---------- render ---------- */
  function render() {
    if (!state) return;
    var s = state;
    renderFakeLabels();
    $('joined').textContent = s.players.length;
    $('online').textContent = s.players.filter(function (p) { return p.online; }).length;

    // no player cap; 平民 is unlimited. Summary: special roles in use / their limits. Red text only when over a limit.
    var warn = [];
    specials().forEach(function (r) {
      var n = s.assigned[r] || 0, max = s.roles[r] || 0;
      if (n > max) warn.push('「' + short(r) + '」超出上限 ' + n + '/' + max);
    });
    $('warnings').innerHTML = warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
    function sum(list, src) { return list.reduce(function (a, r) { return a + (+src[r] || 0); }, 0); }
    var L = s.leaderRoles, S = specials().filter(function (r) { return L.indexOf(r) < 0; });
    $('sumJoined').textContent = s.players.length;
    $('sumLeaders').textContent = sum(L, s.assigned); $('sumLeadersMax').textContent = sum(L, s.roles);
    $('sumSup').textContent = sum(S, s.assigned); $('sumSupMax').textContent = sum(S, s.roles);

    $('prepStatus').textContent = s.players.length ? s.players.length + ' 位玩家已加入' : '等候玩家加入';
    $('prepSummary').textContent = '領袖 ' + sum(L, s.assigned) + '/' + sum(L, s.roles) + ' · 支持者 ' + sum(S, s.assigned) + '/' + sum(S, s.roles);
    renderRoleCfg();
    renderGrid();
    renderFsPick();
    renderPhase();
    renderReveal();
    renderRt();
  }

  /* ---------- 即時連線 (Ably) switch + status ---------- */
  var RT_WHY = {
    no_key: '未設定 ABLY_API_KEY（Netlify 環境變數）', off: '主持人已關閉即時連線', started: '遊戲已開始（只用於等候大廳）',
    no_tv: 'TV 未連上 Ably（未開 TV 或連線中）', token: '取得 Ably token 失敗', connect: '連唔到 Ably', drop: 'Ably 連線中斷',
    quota: 'Ably 配額／速率已用盡', sdk: '載入唔到 Ably SDK'
  };
  function renderRt() {
    var r = state && state.rt;
    if (!r) return;
    [].forEach.call(document.querySelectorAll('#rtSeg .seg__btn'), function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-rt') === 'on') === !!r.on));
    });
    $('rtMode').textContent = r.active ? '使用中 Ably' : '輪詢 (後備)';
    $('rtWhy').textContent = r.active ? '' : '· ' + (RT_WHY[r.reason] || r.reason || '');
    $('rtDot').className = 'dot' + (r.active ? ' on' : '');
  }
  $('rtSeg').addEventListener('click', function (e) {
    var b = e.target.closest('.seg__btn');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    var on = b.getAttribute('data-rt') === 'on';
    act(b, function () {
      return WWYF.admin('POST', 'realtime', { on: on }).then(function (r) {
        if (state) state.rt = r.rt;
        toast(on ? '即時連線已開啟' : '已切換至輪詢');
      });
    });
  });

  /* ---------- TV／遊戲 section ---------- */
  var warmupTitle = '', warmupCatalog;
  function updateWaitingMode(night) {
    if (!night || !warmupCatalog) return;
    var id = night.warmups[document.documentElement.dataset.gnGame];
    warmupTitle = warmupCatalog[id]?.label || '';
    $('rtSeg').hidden = $('rtNote').hidden = !warmupTitle;
    if (state) renderPhase();
  }
  function confirmLobby() {
    var note = warmupTitle ? 'TV 會重新顯示' + warmupTitle + '，手機按鈕會重新啟用。' : 'TV 會顯示已加入的玩家和 QR Code。';
    return confirm('回到等候狀態？\n\n' + note);
  }
  function renderPhase() {
    var started = !!(state && state.meta && state.meta.phase === 'started');
    var sc = curScreen(), rnd = SCREEN_NAMES[sc] && sc !== 'lobby' ? SCREEN_NAMES[sc] : '';
    var phase = started ? rnd || '遊戲開始' : '等候中 · ' + (warmupTitle || '靜態等候');
    if ($('phaseText').textContent !== phase) $('phaseText').textContent = phase;
    followScreen(sc);
    $('startGame').hidden = started;
    $('hwEnter').classList.toggle('btn--primary', started);
    $('hwEnter').classList.toggle('btn--ghost', !started);
    $('toLobby').hidden = !started;
    $('phaseDot').classList.toggle('on', !started);
    $('phaseDot').classList.toggle('live', started);
    $('tvNote').textContent = warmupTitle
      ? (started ? '回到等候畫面可重新參與' + warmupTitle + '。' : '玩家可在手機操作 TV 上的' + warmupTitle + '。開始遊戲後會暫停熱身。')
      : (started ? '回到等候畫面會顯示玩家名單和 QR Code。' : 'TV 顯示已加入的玩家和 QR Code，等齊人就可以開始。');
    $('startGame').disabled = started;
    if (started) disarm();
    $('toLobby').disabled = !started;
    renderSeg();
    renderGoR1();
    renderVote();
    renderQuiz();
    renderFinal();
    renderHowto();
  }

  /* 開始 Round 1 (flow: 等候 → 身份揭曉 → Round 1): shown once the reveal stage has started, until a round is on the TV.
     Everyone revealed (done == total > 0) -> prominent, one tap. Otherwise locked with 「X / N 已揭曉」; a tap arms
     「仍然開始」 and a second tap within 3 s overrides (someone's phone died). Uses admin/screen r1, which also ends
     the reveal stage (players can still re-view their own card). */
  var r1Arm = false, r1ArmT = 0;
  function r1Disarm() { clearTimeout(r1ArmT); r1ArmT = 0; r1Arm = false; renderGoR1(); }
  function renderGoR1() {
    if (!state || !state.meta) return;
    var m = state.meta, cur = curScreen(), b = $('goR1');
    var show = !!m.revealed && m.phase === 'started' && !/^r[123]$/.test(cur) && segPending !== 'r1';
    $('r1go').hidden = !show;
    if (!show) { if (r1Arm) { clearTimeout(r1ArmT); r1Arm = false; } return; }
    var done = state.players.filter(function (p) { return p.seen; }).length, total = state.players.length;
    var ready = total > 0 && done === total;
    if (ready && r1Arm) { clearTimeout(r1ArmT); r1Arm = false; }
    $('r1Done').textContent = done; $('r1Total').textContent = total;
    $('r1go').classList.toggle('is-ready', ready);
    b.classList.toggle('is-locked', !ready);
    b.classList.toggle('is-armed', !ready && r1Arm);
    b.removeAttribute('aria-disabled');   // locked is still tappable (arms the override), so not disabled for AT
    b.disabled = total === 0;
    b.textContent = ready ? '開始 Round 1' : r1Arm ? '仍然開始' : '提早開始 Round 1';
    b.title = ready ? '所有玩家都已揭曉身份：TV 切換到 Round 1，首次公開領袖' : '還有玩家未揭曉：按一下再按「仍然開始」可強制開始';
  }
  $('goR1').addEventListener('click', function () {
    if (!state || this.disabled) return;
    var b = this, ready = !b.classList.contains('is-locked');
    if (!ready && !r1Arm) { r1Arm = true; clearTimeout(r1ArmT); r1ArmT = setTimeout(r1Disarm, 3000); renderGoR1(); return; }
    clearTimeout(r1ArmT); r1Arm = false;
    segPending = 'r1'; renderSeg(); renderGoR1();
    WWYF.admin('POST', 'screen', { screen: 'r1' }).then(function (r) {
      if (state && state.meta) { state.meta.phase = r.phase; state.meta.tvScreen = r.screen; }
      toast('Round 1 開始！TV 正在公開領袖');
    }).catch(fail).then(function () { segPending = null; renderPhase(); renderReveal(); return refresh(); });
  });

  /* TV 畫面 segmented control: 等候 / Round 1–3 (POST admin/screen; a round implies 開始遊戲) */
  var SCREEN_NAMES = { lobby: '等候', r1: 'Round 1', r2: 'Round 2', r3: 'Round 3', reveal: '身份揭曉', final: '最終揭曉', ending: '結局', howto: '玩法說明' };
  var segPending = null, segArm = null, segArmT = 0;
  function curScreen() {
    var m = state && state.meta;
    if (!m || m.phase !== 'started') return 'lobby';
    return SCREEN_NAMES[m.tvScreen] && m.tvScreen !== 'lobby' ? m.tvScreen : 'start';   // 'start' = 遊戲開始 placeholder
  }
  function renderSeg() {
    var cur = segPending || curScreen();
    [].forEach.call(document.querySelectorAll('#tvSeg .seg__btn'), function (b) {
      var sc = b.dataset.screen, armed = segArm === sc;
      b.setAttribute('aria-pressed', String(sc === cur));
      b.classList.toggle('is-armed', armed);
      b.textContent = armed ? '再按確認' : SCREEN_NAMES[sc];   // (身份揭曉 has its own section: no button is pressed)
      b.disabled = !!segPending;
    });
  }
  function segDisarm() { clearTimeout(segArmT); segArmT = 0; segArm = null; renderSeg(); }
  $('tvSeg').addEventListener('click', function (e) {
    var b = e.target.closest('.seg__btn'); if (!b || b.disabled) return;
    var sc = b.dataset.screen, cur = curScreen();
    if (sc === cur) { segDisarm(); return; }
    if (sc === 'lobby') {
      segDisarm();
      if (!confirmLobby()) return;
    } else if (cur === 'lobby' && segArm !== sc) {   // a round from the waiting room also starts the game: two taps
      segArm = sc; clearTimeout(segArmT); segArmT = setTimeout(segDisarm, 3000); renderSeg();
      return;
    }
    clearTimeout(segArmT); segArm = null; segPending = sc; renderSeg();
    WWYF.admin('POST', 'screen', { screen: sc }).then(function (r) {
      if (state && state.meta) { state.meta.phase = r.phase; state.meta.tvScreen = r.screen; }
      toast(sc === 'lobby' ? '已回到等候' : 'TV 已切換到 ' + SCREEN_NAMES[sc]);
    }).catch(fail).then(function () { segPending = null; renderPhase(); return refresh(); });
  });
  var armT = 0;
  function disarm() {
    clearTimeout(armT); armT = 0;
    var b = $('startGame'); b.classList.remove('is-armed'); b.textContent = '開始遊戲';
  }
  $('startGame').addEventListener('click', function () {
    var b = this;
    if (!b.classList.contains('is-armed')) {            // first tap arms, second tap (within 3 s) confirms
      b.classList.add('is-armed'); b.textContent = '再按一次確認';
      clearTimeout(armT); armT = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    act(b, function () { return WWYF.admin('POST', 'start').then(function () { toast('遊戲已開始！'); }); }).then(renderPhase);
  });
  $('toLobby').addEventListener('click', function () {
    if (!confirmLobby()) return;
    act(this, function () { return WWYF.admin('POST', 'lobby').then(function () { toast('已回到等候'); }); }).then(renderPhase);
  });

  /* ---------- 投票 (in TV／遊戲) + 投票結果 section ----------
     Round picker defaults to the round on the TV (tap another to override); the time limit cycles 30/45/60/90/無限 and is
     remembered on this device. 開始投票 = one tap (restarting a round that already has votes asks first: its ballots are
     cleared); 結束投票 = two taps. Live: 投票中 · 剩 mm:ss · 已投票 X / N, then 已封票 (everyone voted) / 已結束. */
  var VROUNDS = ['r1', 'r2', 'r3'], VLABEL = { r1: 'Round 1', r2: 'Round 2', r3: '最後投票' };
  var VDUR_KEY = GameGroup.key('wwyf.admin.voteDur'), voteDur = 45, votePick = null, votePickScreen = '', fetchedAt = 0;
  try { var vd = localStorage.getItem(VDUR_KEY); if (vd != null && [30, 45, 60, 90, 0].indexOf(+vd) >= 0) voteDur = +vd; } catch (e) {}
  var vEndArm = false, vEndArmT = 0, vBusy = false;
  function durText(d) { return d ? '時限 ' + d + ' 秒' : '時限 無限'; }
  function mmss(ms) { var x = Math.max(0, Math.ceil(ms / 1000)); return ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + (x % 60)).slice(-2); }
  function openVote() {   // the round whose vote is open right now (or null)
    var m = state && state.meta, v = m && m.vote && state.votes && state.votes[m.vote];
    if (!v || !v.open) return null;
    var left = v.remain == null ? null : v.remain - (Date.now() - fetchedAt);
    if (left != null && left <= 0) return null;   // past the deadline: the next poll confirms it closed
    return { round: m.vote, v: v, left: left };
  }
  function renderVote() {
    if (!state) return;
    var m = state.meta || {}, started = m.phase === 'started', revealed = !!m.revealed;
    var sc = curScreen(), def = VROUNDS.indexOf(sc) >= 0 ? sc : (VROUNDS.indexOf(m.vote) >= 0 ? m.vote : 'r1');
    if (votePickScreen !== sc) { votePickScreen = sc; votePick = null; }
    var ov = openVote(), pick = ov ? ov.round : (votePick || def);
    [].forEach.call(document.querySelectorAll('#voteSeg .seg__btn'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.round === pick));
      b.disabled = !!ov || vBusy;
    });
    var dur = $('voteDur');
    dur.textContent = durText(ov ? ov.v.duration : voteDur);
    dur.disabled = !!ov || vBusy;
    var go = $('voteGo'), can = started && revealed;
    go.disabled = vBusy || (!ov && !can);
    go.classList.toggle('btn--primary', !ov); go.classList.toggle('btn--danger', !!ov);
    go.classList.toggle('is-armed', !!ov && vEndArm);
    go.textContent = ov ? (vEndArm ? '再按確認結束' : '結束投票') : '開始投票';
    if (!ov && vEndArm) vEndDisarm(true);
    var txt, dot = '', lv = state.votes && m.vote && state.votes[m.vote];
    if (ov) { txt = '投票中 · ' + (ov.left == null ? '不限時' : '剩 ' + mmss(ov.left)) + ' · ' + ov.v.voted + ' / ' + ov.v.total + ' 已投'; dot = 'live'; }   // the round = the pressed seg button
    else if (!can) txt = started ? '身份揭曉後才能投票' : '開始遊戲並完成身份揭曉後才能投票';
    else if (lv && (lv.sealed || lv.endedAt)) { txt = VLABEL[m.vote] + (lv.sealed ? ' 已封票' : ' 已結束') + ' · ' + lv.voted + ' / ' + lv.total; dot = 'done'; }
    else txt = '未開始';
    $('voteText').textContent = txt;
    $('voteDot').className = 'dot' + (dot ? ' v-' + dot : '');
    $('voteBox').classList.toggle('is-open', !!ov);
    renderTally(ov ? ov.round : pick);
    renderSpeak();
    renderVotes();
  }
  // 跟隨人數 per leader for a round: live while its vote is open, final after it closed (admin only)
  var tallySig = '';
  function renderTally(r) {
    var V = state.votes || {}, v = V[r] || (state.meta && V[state.meta.vote]), el = $('voteTally');
    if (v && !V[r]) r = state.meta.vote;
    if (!v) { el.hidden = true; tallySig = ''; return; }
    var T = v.tally || {};
    var sig = JSON.stringify([r, v.open, v.sealed, T, v.leaders, nameRevision]);
    el.hidden = false;
    if (sig === tallySig) return;
    tallySig = sig;
    el.innerHTML = '<b>' + VLABEL[r] + ' 跟隨人數</b><span class="vt-st' + (v.open ? ' is-live' : '') + '">' + (v.open ? '即時' : '最終') + '</span>' +
      (v.leaders || []).map(function (l, i) {
        if (!l) return '';
        return '<span class="vt-n" data-cid="' + esc(l.characterId) + '" style="--c:' + (SLOT_COLORS[state.leaderLabels[i]] || '#eee') + '"><img alt="" src="' + img(l.characterId) + '">' + esc(charName(l.characterId)) + ' <em>' + (T[l.id] | 0) + '</em></span>';
      }).join('');
  }

  /* 發言 timer (the round on the TV): tap the chip to cycle 30/60/90/120/不限; 開始發言 / 結束發言 */
  var SDUR_KEY = GameGroup.key('wwyf.admin.speakDur'), speakDur = 60, sBusy = false;
  try { var sd = localStorage.getItem(SDUR_KEY); if (sd != null && [30, 60, 90, 120, 0].indexOf(+sd) >= 0) speakDur = +sd; } catch (e) {}
  function speakNow() {
    var sp = state && state.speak;
    if (!sp) return null;
    var left = sp.state === 'live' && sp.remain != null ? sp.remain - (Date.now() - fetchedAt) : null;
    var st = sp.state === 'live' && left != null && left <= 0 ? 'done' : sp.state;
    return { sp: sp, state: st, left: left };
  }
  function renderSpeak() {
    if (!state) return;
    var m = state.meta || {}, on = VROUNDS.indexOf(curScreen()) >= 0 && m.phase === 'started';
    var x = speakNow(), live = !!(x && x.state === 'live');
    var dur = $('speakDur');
    dur.textContent = (live ? x.sp.duration : speakDur) ? '發言 ' + (live ? x.sp.duration : speakDur) + ' 秒' : '發言 不限時';
    dur.disabled = live || sBusy;
    var go = $('speakGo');
    go.disabled = sBusy || !on;
    go.textContent = live ? '結束發言' : '開始發言';
    go.classList.toggle('btn--primary', !live); go.classList.toggle('btn--danger', live);
    var t, dot = '';
    if (!on) t = 'TV 切到 Round 畫面後可計時發言';
    else if (live) { t = VLABEL[x.sp.round] + ' 發言中 · ' + (x.left == null ? '不限時' : '剩 ' + mmss(x.left)); dot = 'live'; }
    else if (x && x.state === 'done') { t = VLABEL[x.sp.round] + ' 發言結束 · 提問時間'; dot = 'done'; }
    else t = '未開始';
    $('speakText').textContent = t;
    $('speakDot').className = 'dot' + (dot ? ' v-' + dot : '');
    $('speakBox').classList.toggle('is-open', live);
  }
  $('speakDur').addEventListener('click', function () {
    var L = (state && state.speakDurations) || [30, 60, 90, 120, 0];
    speakDur = L[(L.indexOf(speakDur) + 1) % L.length];
    try { localStorage.setItem(SDUR_KEY, String(speakDur)); } catch (e) {}
    renderSpeak();
  });
  $('speakGo').addEventListener('click', function () {
    if (!state || sBusy) return;
    var x = speakNow(), live = !!(x && x.state === 'live'), r = curScreen();
    sBusy = true; renderSpeak();
    (live ? WWYF.admin('POST', 'speak-end', { round: x.sp.round }).then(function () { toast('發言結束'); })
      : WWYF.admin('POST', 'speak', { round: r, duration: speakDur }).then(function () { toast(VLABEL[r] + ' 發言開始！' + (speakDur ? speakDur + ' 秒' : '不限時')); }))
      .catch(fail).then(function () { sBusy = false; return refresh(); }).then(renderVote);
  });
  setInterval(function () { var x = state && !document.hidden && speakNow(); if (x && x.sp.state === 'live') renderSpeak(); }, 500);
  function vEndDisarm(quiet) { clearTimeout(vEndArmT); vEndArmT = 0; vEndArm = false; if (!quiet) renderVote(); }
  $('voteSeg').addEventListener('click', function (e) {
    var b = e.target.closest('.seg__btn'); if (!b || b.disabled) return;
    votePick = b.dataset.round; renderVote();
  });
  $('voteDur').addEventListener('click', function () {
    var L = (state && state.voteDurations) || [30, 45, 60, 90, 0];
    voteDur = L[(L.indexOf(voteDur) + 1) % L.length];
    try { localStorage.setItem(VDUR_KEY, String(voteDur)); } catch (e) {}
    renderVote();
  });
  $('voteGo').addEventListener('click', function () {
    if (!state || vBusy) return;
    var ov = openVote(), b = this;
    if (ov) {
      if (!vEndArm) { vEndArm = true; clearTimeout(vEndArmT); vEndArmT = setTimeout(function () { vEndDisarm(); }, 3000); renderVote(); return; }
      vEndDisarm(true); vBusy = true; renderVote();
      WWYF.admin('POST', 'vote-end').then(function () { toast(VLABEL[ov.round] + ' 投票已結束'); })
        .catch(fail).then(function () { vBusy = false; return refresh(); }).then(renderVote);
      return;
    }
    var m = state.meta || {}, sc = curScreen();
    var pick = votePick || (VROUNDS.indexOf(sc) >= 0 ? sc : (VROUNDS.indexOf(m.vote) >= 0 ? m.vote : 'r1'));
    var prev = state.votes && state.votes[pick];
    if (prev && prev.voted && !confirm('重新開始「' + VLABEL[pick] + '」投票？\n\n這一輪之前的 ' + prev.voted + ' 張票會被清除。')) return;
    vBusy = true; renderVote();
    WWYF.admin('POST', 'vote', { round: pick, duration: voteDur }).then(function () {
      toast(VLABEL[pick] + ' 投票開始！' + (voteDur ? voteDur + ' 秒' : '不限時'));
    }).catch(fail).then(function () { vBusy = false; return refresh(); }).then(renderVote);
  });
  setInterval(function () { if (state && !document.hidden && openVote()) renderVote(); }, 500);

  var vrSig = '', vrOpen = {};
  function renderVotes() {
    var s = state, V = s.votes || {}, K = (s.meta && s.meta.knocks) || {};
    var byId = {}; s.players.forEach(function (p) { byId[p.id] = p; });
    var rounds = VROUNDS.filter(function (r) { return V[r]; });
    var cur = s.meta && s.meta.vote;
    $('vrSum').textContent = rounds.length ? rounds.map(function (r) { return VLABEL[r] + ' ' + V[r].voted + '/' + V[r].total + (V[r].open ? '（投票中）' : V[r].sealed ? '（封票）' : ''); }).join(' · ') : '尚未投票';
    var sig = JSON.stringify([V, K, nameRevision, s.players.map(function (p) { return [p.id, p.characterId]; })].map(function (x) { return x; }), function (k, v) { return k === 'remain' ? undefined : v; });
    if (sig === vrSig) return;
    vrSig = sig;
    function who(id, cid) { var p = byId[id]; cid = cid || (p && p.characterId); return '<span class="vr__who"><img alt="" src="' + img(cid) + '">' + esc(charName(cid)) + '</span>'; }
    $('vrList').innerHTML = rounds.map(function (r) {
      var v = V[r], open = vrOpen[r] != null ? vrOpen[r] : r === cur;
      var rows = (v.leaders || []).map(function (l, i) {
        if (!l) return '';
        var lp = byId[l.id], tag = lp && lp.role === '真正領袖' ? '<b class="vr__true">真</b>' : '<b class="vr__fake">假</b>';
        var voters = v.ballots.filter(function (x) { return x.target === l.id; });
        return '<div class="vr__row" style="--c:' + (SLOT_COLORS[s.leaderLabels[i]] || '#d8d2c0') + '"><span class="vr__lead">' + tag + who(l.id, l.characterId) + '<em>跟隨 ' + voters.length + ' 人</em></span>' +
          '<span class="vr__voters">' + (voters.map(function (x) { return who(x.voter); }).join('') || '<i class="vr__none">—</i>') + '</span></div>';
      }).join('');
      var voted = {}; v.ballots.forEach(function (x) { voted[x.voter] = 1; });
      var none = s.players.filter(function (p) { return s.leaderRoles.indexOf(p.role) < 0 && !voted[p.id]; });
      if (none.length) rows += '<div class="vr__row vr__row--none"><span class="vr__lead">未投票 <em>' + none.length + '</em></span><span class="vr__voters">' + none.map(function (p) { return who(p.id); }).join('') + '</span></div>';
      var k = K[r], kn = '';
      if (k) {
        var fk = byId[k.fake];
        kn = '<div class="vr__knock">🚪 私下敲門 ' + new Date(k.at).toLocaleTimeString('zh-Hant', { hour: '2-digit', minute: '2-digit' }) + '：' +
          (k.targets.length ? k.targets.map(function (id) { return who(id) + (k.seen && k.seen[id] ? '<small>已讀</small>' : '<small>未讀</small>'); }).join('') +
            '<span class="vr__fk">（都投給假領袖 ' + (fk ? who(fk.id) : '?') + '）</span>' : '<span class="vr__fk">沒有可敲門的人</span>') + '</div>';
      }
      var st = v.open ? '投票中' : v.sealed ? '已封票' : '已結束';
      return '<details class="vr__round" data-round="' + r + '"' + (open ? ' open' : '') + '><summary><span class="vr__title">' + VLABEL[r] + '</span><span class="vr__st' + (v.open ? ' is-open' : '') + '">' + st + ' · ' + v.voted + ' / ' + v.total + '</span></summary>' + rows + kn + '</details>';
    }).join('') || '<p class="empty">還沒有任何投票</p>';
  }
  $('vrList').addEventListener('toggle', function (e) {
    var d = e.target; if (d && d.dataset && d.dataset.round) vrOpen[d.dataset.round] = d.open;
  }, true);

  /* ---------- 身份揭曉 section: start (two taps) / end the stage; X/N players have tapped 揭曉 ---------- */
  var rvArmT = 0, rvSig = '';
  function rvInfo() {
    var s = state, m = s.meta || {};
    var stage = m.phase === 'started' && m.tvScreen === 'reveal';
    var done = s.players.filter(function (p) { return p.seen; }).length;
    return { stage: stage, revealed: !!m.revealed, done: done, total: s.players.length };
  }
  function rvDisarm() {
    clearTimeout(rvArmT); rvArmT = 0;
    var b = $('rvStart'); b.classList.remove('is-armed');
    if (state) renderReveal();
  }
  function renderReveal() {
    if (!state) return;
    var r = rvInfo(), b = $('rvStart');
    $('rvDone').textContent = r.done; $('rvTotal').textContent = r.total;
    $('rvText').textContent = r.stage ? '進行中' : r.revealed ? '已結束（身分可重看）' : '未開始';
    $('rvDot').classList.toggle('rv-on', r.stage);
    $('rvDot').classList.toggle('on', !r.stage && r.revealed);
    $('rvBar').style.width = (r.total ? Math.round(100 * r.done / r.total) : 0) + '%';
    $('rvNote').textContent = r.stage
      ? '玩家請在手機揭曉身份。只有主持人可見進度。'
      : r.revealed ? '玩家可隨時重看身份。更改身份後，該玩家需要再次揭曉。'
        : '先到「玩家」分配身份。開始後，玩家在手機查看自己的身份，TV 只顯示提示。';
    b.hidden = r.stage;
    $('rvEnd').hidden = !r.stage;
    if (!b.classList.contains('is-armed')) b.textContent = r.stage ? '揭曉進行中' : r.revealed ? '再次開始揭曉' : '開始身份揭曉';
    b.disabled = r.stage;
    $('rvEnd').disabled = !r.stage;
    var sig = JSON.stringify([state.players.map(function (p) { return [p.id, p.characterId, p.seen]; }), nameRevision]);
    if (sig === rvSig) return;
    rvSig = sig;
    $('rvList').innerHTML = state.players.map(function (p) {
      var n = esc(charName(p.characterId));
      return '<span class="rv' + (p.seen ? ' done' : '') + '" title="' + n + (p.seen ? ' · 已揭曉' : ' · 未揭曉') + '"><img src="' + img(p.characterId) + '" alt="' + n + '" loading="lazy" /></span>';
    }).join('');
  }
  $('rvStart').addEventListener('click', function () {
    var b = this; if (!state) return;
    if (!b.classList.contains('is-armed')) {           // first tap arms, second tap (within 3 s) confirms
      var anySpecial = state.players.some(function (p) { return p.role && p.role !== CIV; });
      b.classList.add('is-armed'); b.textContent = anySpecial ? '再按一次確認' : '尚未分配身分！再按確認';
      clearTimeout(rvArmT); rvArmT = setTimeout(rvDisarm, 3000);
      return;
    }
    rvDisarm();
    act(b, function () {
      return WWYF.admin('POST', 'reveal-stage', { on: true }).then(function () { toast('身份揭曉開始！請玩家看手機'); });
    }).then(render);
  });
  $('rvEnd').addEventListener('click', function () {
    act(this, function () {
      return WWYF.admin('POST', 'reveal-stage', { on: false }).then(function () { toast('身份揭曉已結束（玩家仍可重看身分）'); });
    }).then(render);
  });

  var SLOT_COLORS = { A: '#a9cf8f', B: '#f5ab9b', C: '#f2c46e', D: '#9fbedd' };   // TV leader-card pastels, a bit stronger
  function supTag(p, s) {
    var l = p.supports && s.players.filter(function (q) { return q.id === p.supports && q.role === '假領袖'; })[0];
    var txt = l ? '→' + esc(charName(l.characterId)) : '→—';
    return '<span class="sup" lang="en" style="--c:' + ROLE_COLORS['假領袖'] + '" title="' + (l ? '暗中支持 假領袖 ' + esc(charName(l.characterId)) : '未配對（沒有假領袖）') + '">' + txt + '</span>';
  }
  function renderGrid() {
    var s = state;
    $('empty').hidden = s.players.length > 0;
    var sig = JSON.stringify([s.players.map(function (p) { return [p.id, p.characterId, p.nickname, p.role, p.leader, p.online, p.supports]; }), s.roles, nameRevision]);
    if (sig === lastSig) return;
    lastSig = sig;
    var html = '';
    s.players.forEach(function (p) {
      var isLeader = p.role && s.leaderRoles.indexOf(p.role) >= 0;
      var name = esc(charName(p.characterId));
      html += '<div class="pc' + (p.role ? '' : ' unassigned') + (p.online ? '' : ' off') + (pend[p.id] ? ' saving' : '') + '" data-id="' + esc(p.id) + '" title="' + name + (p.nickname ? '（' + esc(p.nickname) + '）' : '') + (p.online ? '' : ' · 離線') + '">' +
        '<div class="pc__icon"><img src="' + img(p.characterId) + '" alt="" loading="lazy" />' + (p.online ? '' : '<i class="pc__off" aria-label="離線"></i>') +
          // leaders: a colour dot = their card's position/colour on the TV round screens (tap to move); no letter is ever shown
          (isLeader ? '<button class="badge" type="button" data-act="leader" style="--c:' + (SLOT_COLORS[p.leader] || '#d8d2c0') + '" title="TV 領袖卡位置／顏色（點一下切換）" aria-label="TV 領袖卡位置 ' + (state.leaderLabels.indexOf(p.leader) + 1 || '?') + '（點一下切換）"></button>' : '') +
          // 假領袖支持者: the fake leader the server paired them with (admin-only, read-only)
          (p.role === '假領袖支持者' ? supTag(p, s) : '') + '</div>' +
        '<span class="pc__name" lang="en">' + name + '</span>' +
        '<button class="pill' + (p.role ? '' : ' pill--none') + '" type="button" data-act="role" style="--c:' + (p.role ? ROLE_COLORS[p.role] : '#b9b4a4') + '" aria-label="' + name + ' 身分：' + esc(p.role || '未分配') + '（點一下切換）">' + esc(short(p.role)) + '</button>' +
        '<button class="kick" type="button" data-act="kick" title="移出玩家" aria-label="移出 ' + name + '"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2 2 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>' +
        '</div>';
    });
    $('grid').innerHTML = html;
    filterPlayers();
  }

  /* ---------- 假領袖支持者 → 假領袖: the host picks who each fake supporter backs (server default = automatic pairing) ---------- */
  var fsSig = '';
  function renderFsPick() {
    var s = state, box = $('fsPick');
    var fakes = s.players.filter(function (p) { return p.role === '假領袖'; });
    var sups = s.players.filter(function (p) { return p.role === '假領袖支持者'; });
    var revealed = !!(s.meta && s.meta.revealed);
    box.hidden = !sups.length || !fakes.length;
    $('pairEmpty').hidden = !box.hidden;
    var sig = JSON.stringify([fakes.map(function (p) { return [p.id, p.characterId, p.leader]; }), sups.map(function (p) { return [p.id, p.characterId, p.supports]; }), revealed, nameRevision]);
    if (box.hidden || sig === fsSig) return;
    fsSig = sig;
    box.classList.toggle('is-done', revealed);
    $('fsNote').textContent = revealed ? '身份已揭曉，已鎖定' : '點選更改（預設為自動配對）';
    $('fsList').innerHTML = sups.map(function (sp) {
      var n = esc(charName(sp.characterId));
      return '<div class="fsp__row" data-id="' + esc(sp.id) + '"><span class="fsp__who" title="' + n + '"><img src="' + img(sp.characterId) + '" alt="" loading="lazy" /><b lang="en">' + n + '</b></span>' +
        '<span class="fsp__arrow" aria-hidden="true">支持</span><span class="fsp__opts" role="radiogroup" aria-label="' + n + ' 支持的假領袖">' +
        fakes.map(function (l) {
          var ln = esc(charName(l.characterId)), on = sp.supports === l.id;
          return '<button class="fsp__opt' + (on ? ' is-on' : '') + '" type="button" role="radio" aria-checked="' + on + '" data-leader="' + esc(l.id) + '"' + (revealed ? ' disabled' : '') +
            ' style="--c:' + (SLOT_COLORS[l.leader] || '#d8d2c0') + '" title="' + ln + '"><img src="' + img(l.characterId) + '" alt="" loading="lazy" /><span lang="en">' + ln + '</span></button>';
        }).join('') + '</span></div>';
    }).join('');
  }
  $('fsList').addEventListener('click', function (e) {
    var b = e.target.closest('.fsp__opt'); if (!b || b.disabled || !state) return;
    if (locked) { nudge(b); return; }
    if (b.classList.contains('is-on')) return;
    touchLock();
    var row = b.closest('.fsp__row'), id = row.getAttribute('data-id'), lid = b.getAttribute('data-leader');
    var sp = state.players.find(function (q) { return q.id === id; }), l = state.players.find(function (q) { return q.id === lid; });
    row.querySelectorAll('.fsp__opt').forEach(function (x) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    WWYF.admin('POST', 'supports', { playerId: id, leaderId: lid }).then(function () {
      toast((sp ? charName(sp.characterId) : '') + ' 改為支持 ' + (l ? charName(l.characterId) : ''));
    }).catch(fail).then(function () { fsSig = ''; lastSig = ''; return refresh(); });
  });

  /* ---------- actions ---------- */
  function act(btn, fn) {
    btn.disabled = true;
    for (var k in saveTimers) clearTimeout(saveTimers[k]);
    pend = {};
    return fn().then(refresh).catch(fail).then(function () { btn.disabled = false; });
  }
  /* ---------- tap-to-cycle roles & leader letters (optimistic, saved via API) ---------- */
  var CYCLE = ['平民', '真領袖支持者', '假領袖支持者', '假領袖', '真正領袖'];   // no "unassigned": everyone always has a role
  function specials() { return state.roleOrder.filter(function (r) { return r !== CIV; }); }
  var pend = {};                       // playerId -> {role, leader} not yet confirmed by the server
  var saveTimers = {};
  var saveChain = Promise.resolve();
  function isLeaderRole(r) { return !!r && state.leaderRoles.indexOf(r) >= 0; }
  function recount() {
    var a = {}; state.roleOrder.forEach(function (r) { a[r] = 0; });
    state.players.forEach(function (p) { if (p.role) a[p.role] = (a[p.role] || 0) + 1; });
    state.assigned = a;
  }
  function overlay() {               // keep optimistic values visible across polls until saved
    if (!state) return;
    state.players.forEach(function (p) { var o = pend[p.id]; if (o) { p.role = o.role; p.leader = o.leader; } });
    recount();
  }
  function usedLetters(exceptId) {
    var u = {};
    state.players.forEach(function (q) { if (q.id !== exceptId && isLeaderRole(q.role) && q.leader) u[q.leader] = 1; });
    return u;
  }
  function nextRole(p) {
    var i = CYCLE.indexOf(p.role);       // -1 (old backend's null) -> starts at 平民
    for (var k = 1; k <= CYCLE.length; k++) {
      var r = CYCLE[(i + k + CYCLE.length) % CYCLE.length];
      if (r === CIV) return CIV;         // 平民 has no limit
      var others = state.players.filter(function (q) { return q.id !== p.id && q.role === r; }).length;
      if (others < (state.roles[r] || 0)) return r;
    }
    return CIV;
  }
  function apply(p, role, leader) {
    pend[p.id] = { role: role, leader: leader };
    p.role = role; p.leader = leader;
    recount(); lastSig = ''; render();
    clearTimeout(saveTimers[p.id]);
    saveTimers[p.id] = setTimeout(function () { save(p.id); }, 350);   // coalesce quick multi-taps into one save
  }
  function save(id) {
    var sent = pend[id]; if (!sent) return;
    var body = { playerId: id, role: sent.role };
    if (isLeaderRole(sent.role) && sent.leader) body.leader = sent.leader;
    saveChain = saveChain.then(function () {
      return WWYF.admin('POST', 'role', body).then(function () {
        if (pend[id] === sent) delete pend[id];
      }).catch(function (err) {
        if (pend[id] === sent) delete pend[id];   // revert to the server's value
        fail(err);
      }).then(function () { lastSig = ''; return refresh(); });
    });
  }
  function cycleRole(p) {
    var role = nextRole(p), leader = null;
    if (isLeaderRole(role)) {
      var u = usedLetters(p.id);
      leader = isLeaderRole(p.role) && p.leader && !u[p.leader] ? p.leader
        : (state.leaderLabels.filter(function (l) { return !u[l]; })[0] || null);
    }
    apply(p, role, leader);
  }
  function cycleLetter(p) {
    var u = usedLetters(p.id), L = state.leaderLabels, i = L.indexOf(p.leader);
    for (var k = 1; k <= L.length; k++) {
      var l = L[(i + k + L.length) % L.length];
      if (!u[l]) { if (l !== p.leader) apply(p, p.role, l); else toast('其他領袖卡位置都已被使用'); return; }
    }
  }

  /* ---------- lock (UI only): default locked, auto re-lock after 30 s without role taps ---------- */
  var LOCK_MS = 30000, locked = true, lockAt = 0, lockTick = 0;
  function setLocked(v) {
    locked = v;
    clearInterval(lockTick);
    if (!v) { lockAt = Date.now() + LOCK_MS; lockTick = setInterval(lockUi, 500); }
    lockUi();
  }
  function lockUi() {
    var b = $('lock'), left = Math.ceil((lockAt - Date.now()) / 1000);
    if (!locked && left <= 0) { setLocked(true); return; }
    $('grid').classList.toggle('is-locked', locked);
    b.classList.toggle('is-open', !locked);
    b.setAttribute('aria-pressed', String(!locked));
    $('lockIcon').textContent = locked ? '🔒' : '🔓';
    $('lockText').textContent = locked ? '已鎖定' : left + ' 秒後鎖定';
  }
  function touchLock() { if (!locked) lockAt = Date.now() + LOCK_MS; lockUi(); }
  var hintT = 0;
  function nudge(el) {
    [el, $('lock')].forEach(function (x) { x.classList.remove('shake'); void x.offsetWidth; x.classList.add('shake'); });
    var h = $('lockHint'); h.classList.add('show');
    clearTimeout(hintT); hintT = setTimeout(function () { h.classList.remove('show'); }, 1300);
  }
  $('lock').addEventListener('click', function () { setLocked(!locked); });

  $('grid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b || !state) return;
    var card = b.closest('.pc'), id = card.getAttribute('data-id');
    var p = state.players.find(function (q) { return q.id === id; }); if (!p) return;
    if (locked) { nudge(b); return; }
    var act = b.getAttribute('data-act');
    if (act === 'role') { touchLock(); cycleRole(p); }
    else if (act === 'leader') { touchLock(); cycleLetter(p); }
    else if (act === 'kick') {
      if (!confirm('確定要把「' + charName(p.characterId) + '」移出遊戲嗎？\n該玩家需要重新選擇角色加入。')) return;
      card.classList.add('busy');
      WWYF.admin('POST', 'kick', { playerId: id }).then(function () { toast('已移出玩家'); lastSig = ''; return refresh(); }).catch(fail);
    }
  });
  $('random').addEventListener('click', function () {
    var b = this;
    if (state && state.players.some(function (p) { return p.role && p.role !== CIV; }) && !confirm('重新隨機分配會覆蓋目前所有身分，確定嗎？')) return;
    act(b, function () {
      return WWYF.admin('POST', 'random').then(function (r) {
        lastSig = '';
        var msg = r.special != null
          ? '已隨機分配 ' + r.special + ' 個特殊身分' + (r.civilians ? '，其餘 ' + r.civilians + ' 位為平民' : '')
          : '已隨機分配 ' + r.assigned + ' 位玩家';                     // old backend response
        if (r.special != null && r.missingRoles) {
          var miss = Object.keys(r.missing || {}).map(function (k) { return short(k) + '×' + r.missing[k]; }).join('、');
          msg += '（人數不足，未分配：' + (miss || r.missingRoles + ' 個特殊身分') + '）';
        }
        toast(msg, !!r.missingRoles);
      });
    });
  });
  $('clear').addEventListener('click', function () {
    if (!confirm('確定要把所有玩家重設為平民嗎？')) return;
    act(this, function () { return WWYF.admin('POST', 'clear-roles').then(function () { lastSig = ''; toast('已全部重設為平民'); }); });
  });
  $('reset').addEventListener('click', function () {
    if (!confirm('開始新一場？\n\n會清空所有玩家與身分，大家需要重新選角色加入。')) return;
    act(this, function () { return WWYF.admin('POST', 'reset').then(function (r) { lastSig = ''; toast('新的一場已開始'); }); }).then(renderPhase);
  });


  /* ---------- Round 3 問答: live control (admin/quiz-open · quiz-close · quiz-reset) ---------- */
  var QDURS = [0, 5, 8, 10, 20, 30, 45, 60, 90];   // per-question answer time (0 = 不限時); default 10 s
  var QDUR_KEY = GameGroup.key('wwyf.admin.quizDur'), qzCloseArm = false, qzCloseT = 0, quizDur = 10, qzPick = null, qzWasOpen = null, qzNext = false, qzBusy = false, qzResetArm = false, qzResetT = 0;
  try { var qd = localStorage.getItem(QDUR_KEY); if (qd != null && QDURS.indexOf(+qd) >= 0) quizDur = +qd; } catch (e) {}
  var ABCD = 'ABCD';
  function quizOpenNow() {
    var z = state && state.quiz, q = z && z.q;
    if (!q || !q.open) return null;
    var left = q.remain != null ? q.remain - (Date.now() - fetchedAt) : null;
    return { q: q, left: left };
  }
  function qzDefaultPick(z) {
    if (z.q && z.q.open) return z.q.index;
    var i = (z.states || []).indexOf('none');
    return i >= 0 ? i : (z.q ? z.q.index : 0);
  }
  // after a question closes by itself (everyone answered / timer ran out) keep its result on screen,
  // but aim 開始 at the next unplayed question so a tap never silently becomes 重新開始 (which wipes that result)
  function qzGoIdx(z) { return qzNext && qzPick != null && z.states && z.states[qzPick] !== 'none' ? qzDefaultPick(z) : qzPick; }
  var qzLastButtons = '';
  function renderQuiz() {
    var z = state && state.quiz;
    if (!z) return;
    var on = curScreen() === 'r3', open = quizOpenNow(), N = z.total || 5;
    if (!open && qzWasOpen != null && qzPick === qzWasOpen) qzNext = true;
    if (open) qzNext = false;
    qzWasOpen = open ? open.q.index : null;
    if (open) qzPick = open.q.index;
    if (qzPick == null || qzPick >= N) qzPick = qzDefaultPick(z);
    var st = z.states || [], res = z.results || {};
    var segH = st.map(function (x, i) {
      var result = res[i], label = x === 'ok' ? '成功' : x === 'fail' ? '未達標' : x === 'open' || x === 'closing' ? '作答中' : '未開始';
      return '<button type="button" class="qz-dot ' + x + (i === qzPick ? ' is-pick' : '') + '" data-i="' + i + '" aria-pressed="' + (i === qzPick) + '"' +
        (open || qzBusy ? ' disabled' : '') + '><b>' + (i + 1) + '</b>' + label + (result ? '<br>' + result.pct + '%' : '') + '</button>';
    }).join('');
    // Do not replace controls under the host's finger on every timer tick.
    if (segH !== qzLastButtons) { $('qzSegBtns').innerHTML = segH; qzLastButtons = segH; }
    // the question shown: the live / last one if it is the pick, otherwise a preview from the saved content
    var q = z.q && z.q.index === qzPick ? z.q : null, html = '';
    var pv = !q && content && content.r3 && content.r3.questions[qzPick];
    if (q || pv) {
      var text = q ? q.q : pv.q, opts = q ? q.options : pv.options, ans = q ? q.answer : pv.answer;
      html = '<div class="qz-cur__q">第 ' + (qzPick + 1) + ' 題：' + esc(text) + (q ? '' : ' <small style="color:#9a927f;font-weight:500">（預覽）</small>') + '</div><div class="qz-cur__opts">' +
        opts.map(function (o, i) { return '<span' + (i === ans ? ' class="is-ans"' : '') + '>' + ABCD[i] + '. ' + esc(o) + (i === ans ? ' ✓' : '') + '</span>'; }).join('') + '</div>';
      var L = q && (q.live || q.result);
      if (L) {
        var thr = (q.result && q.result.threshold) || z.threshold;
        html += '<div class="qz-cur__res">已作答 <b>' + (L.answered != null ? L.answered : (res[qzPick] || {}).answered) + '</b> / ' + L.total + ' · 答對 <b>' + L.correct + '</b> 人（<b>' + L.pct + '%</b>，門檻 ' + thr + '%）' +
          (q.result ? ' · <span class="' + (q.result.success ? 'ok">成功' : 'fail">未達標') + '</span>' : '') + '</div>' +
          '<div class="qz-bar"><i style="width:' + Math.min(100, L.pct) + '%"></i><em style="left:' + thr + '%"></em></div>';
      }
    }
    // 所有人都必須作答: who still has to answer (admin only; names = character name + nickname)
    if (q && q.open && q.missing) {
      html += '<div class="qz-miss' + (q.missing.length ? '' : ' is-done') + '"><b>' + (q.missing.length ? '未作答 ' + q.missing.length + ' 人：' : '全部已作答') + '</b>' +
        q.missing.map(function (m) { var c = chars[m.characterId]; return '<span>' + esc((c && c.name) || m.characterId) + (m.nickname ? '（' + esc(m.nickname) + '）' : '') + '</span>'; }).join('') + '</div>';
    } else if (q && !q.open && q.auto) html += '<div class="qz-miss is-done"><b>全部已作答，自動結束</b></div>';
    if ($('qzCur').innerHTML !== html) $('qzCur').innerHTML = html;
    var dur = $('qzDur');
    var dsh = open ? open.q.duration : quizDur;
    dur.textContent = dsh ? '作答 ' + dsh + ' 秒' : '作答 不限時';
    dur.disabled = !!open || qzBusy;
    var go = $('qzGo');
    go.disabled = qzBusy || (!on && !open);
    var gi = qzGoIdx(z), redo = !open && st[gi] && st[gi] !== 'none';
    if (!open) qzCloseArm = false;
    var nMiss = open && open.q.missing ? open.q.missing.length : 0;
    go.textContent = open ? (qzCloseArm ? '再按一次結束（' + nMiss + ' 人未作答）' : '結束作答') : (redo ? '重新開始第 ' : '開始第 ') + (gi + 1) + ' 題';
    go.classList.toggle('is-armed', !!open && qzCloseArm);
    go.classList.toggle('btn--primary', !open); go.classList.toggle('btn--danger', !!open);
    var t, dot = '';
    if (open) { t = '第 ' + (open.q.index + 1) + ' 題作答中 · ' + (open.left == null ? '不限時' : '剩 ' + mmss(open.left)) + (open.q.live ? ' · 已作答 ' + open.q.live.answered + '/' + open.q.live.total : ''); dot = 'live'; }
    else if (!on) t = 'TV 切到 Round 3 後可開始問答';
    else t = z.unlocked ? '已解鎖最後的線索！' : z.lost ? '已不能解鎖最後的線索' : '成功 ' + z.solved + ' / ' + z.need + ' 題';
    $('qzLiveText').textContent = t;
    $('qzLiveDot').className = 'dot' + (dot ? ' v-' + dot : '');
    $('qzSum').textContent = open ? '第 ' + (open.q.index + 1) + ' 題作答中' : z.unlocked ? '已解鎖 · 成功 ' + z.solved + ' 題' : st.some(function (x) { return x !== 'none'; }) ? '成功 ' + z.solved + ' / ' + z.need : '未開始';
    $('qzDot').className = 'dot' + (open ? ' v-live' : z.unlocked ? ' on' : '');
    $('qzNote').textContent = (on ? '' : '先在「回合」切到 Round 3。') + '非領袖玩家答對率達 ' + z.threshold + '% 即過關，成功 ' + z.need + ' 題解鎖線索。';
    $('qzReset').textContent = qzResetArm ? '再按一次確認重設' : '重設問答進度';
    $('qzReset').classList.toggle('is-armed', qzResetArm);
  }
  $('qzSegBtns').addEventListener('click', function (e) {
    var b = e.target.closest('[data-i]'); if (!b || b.disabled) return;
    qzPick = +b.dataset.i; qzNext = false; renderQuiz();
  });
  $('qzDur').addEventListener('click', function () {
    var L = (state && state.quiz && state.quiz.durations) || QDURS;
    quizDur = L[(L.indexOf(quizDur) + 1) % L.length];
    try { localStorage.setItem(QDUR_KEY, String(quizDur)); } catch (e) {}
    renderQuiz();
  });
  $('qzGo').addEventListener('click', function () {
    if (!state || this.disabled) return;
    var open = quizOpenNow(), st = (state.quiz && state.quiz.states) || [], i = qzGoIdx(state.quiz || {});
    // 結束作答 = two taps while someone still has to answer (the question closes by itself once everyone answered)
    if (open && open.q.missing && open.q.missing.length && !qzCloseArm) {
      qzCloseArm = true; clearTimeout(qzCloseT); qzCloseT = setTimeout(function () { qzCloseArm = false; renderQuiz(); }, 3000); renderQuiz(); return;
    }
    clearTimeout(qzCloseT); qzCloseArm = false;
    if (!open && st[i] && st[i] !== 'none' && !confirm('第 ' + (i + 1) + ' 題已經答過，要重新作答嗎？\n（會清除這一題之前的答案和結果）')) return;
    qzBusy = true; renderQuiz();
    (open ? WWYF.admin('POST', 'quiz-close').then(function (r) {
      var res = r.q && r.q.result; toast('第 ' + (r.q.index + 1) + ' 題結束：' + (res ? (res.success ? '成功！' : '未達標') + ' 答對 ' + res.pct + '%' : ''));
      qzPick = null;
    }) : WWYF.admin('POST', 'quiz-open', { index: i, duration: quizDur }).then(function () { toast('第 ' + (i + 1) + ' 題開始作答！' + (quizDur ? quizDur + ' 秒' : '不限時')); }))
      .then(refresh).catch(fail).then(function () { qzBusy = false; renderQuiz(); });
  });
  $('qzReset').addEventListener('click', function () {
    if (!qzResetArm) { qzResetArm = true; clearTimeout(qzResetT); qzResetT = setTimeout(function () { qzResetArm = false; renderQuiz(); }, 3000); renderQuiz(); return; }
    clearTimeout(qzResetT); qzResetArm = false;
    act(this, function () { return WWYF.admin('POST', 'quiz-reset').then(function () { qzPick = null; toast('問答進度已重設'); }); });
  });
  setInterval(function () { if (state && !document.hidden && quizOpenNow()) renderQuiz(); }, 500);

  /* ---------- 玩法說明 (POST admin/howto {action: enter | exit | next | prev | auto {on, sec}}) — only before 身份揭曉 ---------- */
  var hwBusy = false;
  // 自動播放 (server-timed): state.howto.auto = {on, sec, left}; between 2 s refreshes the slide is projected locally from fetchedAt
  function hwLive(h) {
    var a = h.auto || {}, n = h.pages || 8;
    if (!h.on || !a.on || !a.sec) return { page: h.page | 0, frac: 0 };
    var ms = a.sec * 1000, el = (ms - (a.left || ms)) + Math.max(0, Date.now() - (h._at || fetchedAt));
    return { page: ((h.page | 0) + Math.floor(el / ms)) % n, frac: (el % ms) / ms };
  }
  function renderHowto() {
    var h = state && state.howto;
    if (!h) return;
    var on = !!h.on, n = h.pages || 8, a = h.auto || {}, auto = on && !!a.on, lv = hwLive(h), pg = lv.page;
    $('hwEnter').disabled = hwBusy || on || !h.allowed;
    $('HowtoTitle').textContent = on ? '玩法說明' : '遊戲準備';
    $('hwEnter').hidden = on || !h.allowed;
    $('hwExit').hidden = !on;
    $('slideControls').hidden = !on;
    $('prepPlayers').hidden = on;
    $('hwExit').disabled = hwBusy || !on;
    $('hwPrev').disabled = hwBusy || !on || pg <= 0;
    $('hwNext').disabled = hwBusy || !on || (pg >= n - 1 && !auto);
    $('hwPage').textContent = on ? '第 ' + (pg + 1) + ' / ' + n + ' 頁' : '— / ' + n;
    $('hwSum').textContent = on ? '第 ' + (pg + 1) + ' / ' + n + ' 頁' + (auto ? ' · 自動' : '') : h.allowed ? '未開始' : '身份已揭曉';
    $('hwDot').className = 'dot' + (on ? ' v-live' : '');
    [].forEach.call(document.querySelectorAll('#hwAuto [data-auto]'), function (b) { b.setAttribute('aria-pressed', String((b.dataset.auto === 'on') === auto)); b.disabled = hwBusy || !on; });
    [].forEach.call(document.querySelectorAll('#hwAuto [data-sec]'), function (b) { b.setAttribute('aria-pressed', String(+b.dataset.sec === (a.sec || 10))); b.disabled = hwBusy || !on; });
    $('hwBar').hidden = !auto;
    $('hwBarFill').style.width = auto ? (lv.frac * 100).toFixed(1) + '%' : '0';
    $('hwNote').textContent = !h.allowed ? '玩法說明只可在身份揭曉之前播放。'
      : auto ? '每 ' + a.sec + ' 秒自動換頁，播完會循環播放。'
      : on ? '正在 TV 播放。結束說明後會返回上一個畫面。'
      : curScreen() === 'lobby' ? (warmupTitle ? '開始遊戲會暫停熱身。' : '') + '可以先在 TV 播放玩法說明。'
      : '可在 TV 播放玩法說明，或直接前往身份揭曉。';
  }
  function hwDo(action, msg, extra) {
    hwBusy = true; renderHowto();
    var body = { action: action };
    for (var k in extra || {}) body[k] = extra[k];
    return WWYF.admin('POST', 'howto', body).then(function (r) {
      if (state && state.howto) {
        state.howto.on = r.screen === 'howto'; state.howto._at = Date.now();
        if (r.howto) { state.howto.page = r.howto.page; state.howto.auto = r.howto.auto; }
      }
      if (msg) toast(msg);
    }).catch(fail).then(function () { hwBusy = false; renderPhase(); return refresh(); });
  }
  [].forEach.call(document.querySelectorAll('#hwAuto [data-auto]'), function (b) {
    b.addEventListener('click', function () { if (!this.disabled && this.getAttribute('aria-pressed') !== 'true') hwDo('auto', this.dataset.auto === 'on' ? '自動播放已開始' : '自動播放已停止', { on: this.dataset.auto === 'on' }); });
  });
  [].forEach.call(document.querySelectorAll('#hwAuto [data-sec]'), function (b) {
    b.addEventListener('click', function () { if (!this.disabled && this.getAttribute('aria-pressed') !== 'true') hwDo('auto', '', { sec: +this.dataset.sec }); });
  });
  setInterval(function () { var h = state && state.howto; if (h && h.on && h.auto && h.auto.on && !document.hidden && !hwBusy) renderHowto(); }, 250);
  $('hwEnter').addEventListener('click', function () { if (!this.disabled) hwDo('enter', 'TV 已顯示玩法說明'); });
  $('hwExit').addEventListener('click', function () { if (!this.disabled) hwDo('exit', '玩法說明已結束'); });
  $('hwPrev').addEventListener('click', function () { if (!this.disabled) hwDo('prev'); });
  $('hwNext').addEventListener('click', function () { if (!this.disabled) hwDo('next'); });

  /* ---------- 最終揭曉 (POST admin/final {action: enter | flip | supporter | all | reset | votes}) ---------- */
  var fnBusy = false, fnArm = null, fnArmT = 0;
  function fnName(cid) { var c = chars[cid]; return (c && c.name) || cid || '?'; }
  function renderFinal() {
    var f = state && state.final;
    if (!f) return;
    var on = curScreen() === 'final', started = state.meta && state.meta.phase === 'started' && state.meta.revealed;
    var L = (f.leaders || []).filter(Boolean), nf = L.filter(function (l) { return l.flipped; }).length;
    $('fnEnter').disabled = fnBusy || on || !started;
    $('fnEnter').hidden = on || curScreen() === 'ending';
    $('fnVotes').setAttribute('aria-pressed', String(!!f.votes));
    $('fnVotes').textContent = (f.votes ? '✓ ' : '') + '顯示最後投票結果';
    $('fnVotes').disabled = fnBusy || !started;
    $('fnVotes').title = f.voteReady ? '' : '最後投票（Round 3）未結束：TV 暫時不會顯示票數';
    var dis = fnBusy || !on;
    var html = L.map(function (l) {
      var sup = l.supporters || [], fake = l.role !== '真正領袖';
      var supTxt = sup.map(function (q) { return esc(fnName(q.characterId)) + (q.nickname ? '（' + esc(q.nickname) + '）' : ''); }).join('、');
      var b2 = !l.flipped ? '' : !sup.length ? '<button class="btn btn--ghost fn-t__b" type="button" disabled>沒有支持者</button>'
        : l.suppRevealed ? '<button class="btn btn--ghost fn-t__b is-done" type="button" disabled>已揭曉支持者</button>'
        : '<button class="btn btn--primary fn-t__b" type="button" data-act="supporter" data-id="' + l.id + '"' + (dis ? ' disabled' : '') + '>揭曉支持者</button>';
      return '<div class="fn-t' + (l.flipped ? ' is-flipped' : '') + (fake ? ' is-fake' : ' is-true') + '">' +
        '<p class="fn-t__n"><b>' + esc(fnName(l.characterId)) + '</b>' + (l.nickname ? '<small>（' + esc(l.nickname) + '）</small>' : '') + '</p>' +
        '<p class="fn-t__r"><span class="fn-t__role">' + esc(l.role) + '</span>' + (sup.length ? '<small>支持者：' + supTxt + '</small>' : '<small>沒有支持者</small>') + '</p>' +
        '<div class="fn-t__btns">' + (l.flipped ? '<button class="btn btn--ghost fn-t__b is-done" type="button" disabled>已翻開</button>'
          : '<button class="btn btn--primary fn-t__b" type="button" data-act="flip" data-id="' + l.id + '"' + (dis ? ' disabled' : '') + '>翻卡</button>') + b2 + '</div></div>';
    }).join('') || '<p class="tvnote">未有領袖。</p>';
    if ($('fnTiles').innerHTML !== html) $('fnTiles').innerHTML = html;
    $('fnAll').disabled = dis || nf >= L.length;
    $('fnAll').textContent = fnArm === 'all' ? '再按一次全部翻開' : '全部翻開';
    $('fnAll').classList.toggle('is-armed', fnArm === 'all');
    $('fnReset').disabled = fnBusy || !started;
    $('fnReset').textContent = fnArm === 'reset' ? '再按一次確認重設' : '重設揭曉';
    $('fnReset').classList.toggle('is-armed', fnArm === 'reset');
    $('fnSum').textContent = on ? '已翻開 ' + nf + ' / ' + L.length : nf ? '已翻開 ' + nf + ' / ' + L.length + '（TV 不在最終揭曉）' : '未開始';
    $('fnDot').className = 'dot' + (on ? ' v-live' : '');
    // 結局: 顯示結局 once the final vote is closed (two taps while the 真正領袖 card is still face-down); 返回揭曉 goes back
    var en = f.ending || {}, endOn = curScreen() === 'ending', res = en.result;
    $('fnEnding').disabled = fnBusy || !started || !en.ready || endOn;
    $('fnEnding').textContent = endOn ? 'TV 顯示結局中' : fnArm === 'ending' ? '真正領袖未翻開，再按一次' : '顯示結局';
    $('fnEnding').classList.toggle('is-armed', fnArm === 'ending');
    $('fnBack').hidden = !endOn; $('fnBack').disabled = fnBusy;
    $('fnEnd').classList.toggle('is-on', endOn);
    $('fnTiles').hidden = endOn;
    $('fnAll').hidden = endOn;
    var rh = !en.ready ? '最後投票（Round 3）結束後才可顯示結局。'
      : res ? (endOn ? 'TV 及手機正顯示：' : '預覽（只限主持人）：') + '<b>' + res.x + ' / ' + res.n + '</b> 人（約 ' + res.pct + '%）跟隨真正領袖 → <b class="' + (res.win ? 'is-win">勝利' : 'is-lose">假領袖勝出') + '</b>（門檻 ' + res.threshold + '%）' +
        (!en.trueFlipped && !endOn ? '<br>真正領袖的卡未翻開：顯示結局需按兩次。' : '') +
        (endOn && en.t && res.resultAt > en.t ? '<br>TV 點票中…手機約 ' + Math.ceil((res.resultAt - en.t) / 1000) + ' 秒後顯示結果。' : '') : '';
    if ($('fnEndRes').innerHTML !== rh) $('fnEndRes').innerHTML = rh;
    if (endOn && res) $('fnSum').textContent = '結局：' + (res.win ? '勝利' : '假領袖勝出');
    if (endOn) $('fnDot').className = 'dot v-live';
    $('fnNote').textContent = !started ? '請先完成身份揭曉。'
      : endOn ? '按「返回揭曉」可回到領袖卡。'
      : on ? '可任意翻開領袖卡，再揭曉該領袖的支持者。'
      : '最後投票後，按「進入最終揭曉」再逐張翻卡。';
  }
  function fnDo(body, msg) {
    fnBusy = true; renderFinal();
    return WWYF.admin('POST', 'final', body).then(function (r) {
      if (state) { state.final = r.final; if (state.meta && (body.action === 'enter' || body.action === 'ending')) { state.meta.tvScreen = r.screen; } }
      if (msg) toast(msg);
    }).catch(fail).then(function () { fnBusy = false; renderPhase(); return refresh(); });
  }
  function fnDisarm() { clearTimeout(fnArmT); fnArm = null; renderFinal(); }
  function fnTwoTap(k) {
    if (fnArm !== k) { fnArm = k; clearTimeout(fnArmT); fnArmT = setTimeout(fnDisarm, 3000); renderFinal(); return false; }
    clearTimeout(fnArmT); fnArm = null; return true;
  }
  $('fnEnter').addEventListener('click', function () { if (!this.disabled) fnDo({ action: 'enter' }, 'TV 已切換到最終揭曉'); });
  $('fnEnding').addEventListener('click', function () {
    if (this.disabled) return;
    var en = (state.final && state.final.ending) || {};
    if (!en.trueFlipped && !fnTwoTap('ending')) return;
    fnDo({ action: 'ending' }, 'TV 已顯示結局');
  });
  $('fnBack').addEventListener('click', function () { if (!this.disabled) fnDo({ action: 'enter' }, '已返回最終揭曉'); });
  $('fnVotes').addEventListener('click', function () { if (!this.disabled) fnDo({ action: 'votes', on: !(state.final && state.final.votes) }); });
  $('fnAll').addEventListener('click', function () { if (!this.disabled && fnTwoTap('all')) fnDo({ action: 'all' }, '全部翻開！'); });
  $('fnReset').addEventListener('click', function () { if (!this.disabled && fnTwoTap('reset')) fnDo({ action: 'reset' }, '最終揭曉已重設'); });
  $('fnTiles').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
    var l = ((state.final && state.final.leaders) || []).filter(Boolean).find(function (x) { return x.id === b.dataset.id; });
    fnDo({ action: b.dataset.act, playerId: b.dataset.id }, l ? fnName(l.characterId) + (b.dataset.act === 'flip' ? ' 已翻卡' : ' 的支持者已揭曉') : '');
  });

  /* ---------- 遊戲內容 editor (GET / POST admin/content; kept across games) ---------- */
  var content = null, ctDirty = false;
  function ctQs() {
    var h = '';
    for (var i = 0; i < 5; i++) {
      h += '<div class="ct-q" data-q="' + i + '"><div class="ct-q__head">第 ' + (i + 1) + ' 題<span>選中的圓點 = 正確答案</span></div>' +
        '<input class="ct__in" data-f="q" maxlength="90" placeholder="題目" aria-label="第 ' + (i + 1) + ' 題題目" />' +
        '<div class="ct-q__opts">' + [0, 1, 2, 3].map(function (j) {
          return '<div class="ct-opt"><label><input type="radio" name="ans' + i + '" value="' + j + '" aria-label="第 ' + (i + 1) + ' 題正確答案 ' + ABCD[j] + '" />' + ABCD[j] + '</label>' +
            '<input class="ct__in" data-o="' + j + '" maxlength="30" aria-label="選項 ' + ABCD[j] + '" placeholder="選項 ' + ABCD[j] + '" /></div>';
        }).join('') + '</div></div>';
    }
    $('ctQs').innerHTML = h;
    $('ctQuestionNav').innerHTML = Array.from($('ctQs').children, function (_, i) {
      return '<button type="button" data-pane="' + i + '" aria-label="第 ' + (i + 1) + ' 題">' + (i + 1) + '</button>';
    }).join('');
  }
  function ctMarkAns() {
    [].forEach.call(document.querySelectorAll('.ct-q'), function (qe) {
      [].forEach.call(qe.querySelectorAll('.ct-opt'), function (oe) { oe.classList.toggle('is-ans', oe.querySelector('input[type=radio]').checked); });
    });
  }
  function ctFill(c) {
    content = c;
    var m2 = c.r2.mystery, fk = m2.fakes || [];
    $('ctMyst').value = m2.all || ''; $('ctMystT').value = m2.true || '';
    $('ctMystF1').value = fk[0] || ''; $('ctMystF2').value = fk[1] || ''; $('ctMystF3').value = fk[2] || '';
    ctMarkEx(); renderFakeLabels();
    $('ctPct').value = c.r3.threshold; $('ctNeed').value = c.r3.need; $('ctClue').value = c.r3.clue || '';
    $('ctEnd').value = (c.end && c.end.threshold) || 70;
    c.r3.questions.forEach(function (q, i) {
      var qe = document.querySelector('.ct-q[data-q="' + i + '"]'); if (!qe) return;
      qe.querySelector('[data-f=q]').value = q.q;
      q.options.forEach(function (o, j) { qe.querySelector('[data-o="' + j + '"]').value = o; });
      var r = qe.querySelector('input[type=radio][value="' + q.answer + '"]'); if (r) r.checked = true;
    });
    ctMarkAns(); ctSetDirty(false); $('ctErr').textContent = '';
    $('ctSum').textContent = '答對率 ' + c.r3.threshold + '% · 成功 ' + c.r3.need + ' 題 · 勝利門檻 ' + ((c.end && c.end.threshold) || 70) + '%';
  }
  // 「例子」 tags: a Round 2 field still holding the built-in example text
  var ctExamples = null;
  function ctMarkEx() {
    var e = ctExamples, v = { all: $('ctMyst').value.trim(), true: $('ctMystT').value.trim(), f0: $('ctMystF1').value.trim(), f1: $('ctMystF2').value.trim(), f2: $('ctMystF3').value.trim() };
    [].forEach.call(document.querySelectorAll('.ct__ex'), function (el) {
      var k = el.getAttribute('data-ex'), d = !e ? null : k.charAt(0) === 'f' ? (e.fakes || [])[+k.slice(1)] : e[k];
      el.hidden = !(d && v[k] === d);
    });
  }
  // 假領袖詞語 1–3: labelled with the character holding it once roles are assigned (state.fakeWords), else by slot
  /* only as many 假領袖詞語 inputs as configured 假領袖 (max 3); hidden ones keep their saved value (sent unchanged) */
  function renderFakeLabels() {
    var fw = (state && state.fakeWords) || [];
    var nf = state && state.roles ? Math.max(1, Math.min(3, state.roles['假領袖'] || 0)) : 3;
    for (var i = 0; i < 3; i++) {
      var el = $('ctFakeL' + (i + 1)); if (!el) continue;
      var t = '假領袖詞語 ' + (i + 1) + (fw[i] ? '（' + charName(fw[i]) + '）' : '');
      if (el.textContent !== t) el.textContent = t;
      var lbl = el.parentNode, inp = $('ctMystF' + (i + 1)), hide = i >= nf;
      if (lbl.hidden !== hide) { lbl.hidden = hide; inp.hidden = hide; }
    }
  }
  /* ---------- 身份人數 (POST admin/config): 真正領袖 + 假領袖 = the leader cards on the TV (max 4); locked once roles are revealed ---------- */
  var RC = [['真正領袖', '真領袖'], ['假領袖', '假領袖'], ['真領袖支持者', '真支持'], ['假領袖支持者', '假支持']], rcKey = '', rcBusy = false;
  function leaderNum() { var n = state && state.leaderSlots; return ['', '一', '兩', '三', '四'][n] || (n ? String(n) : '四'); }
  function rcRange(r, c) {
    var max = state.maxLeaders || 4, tl = c['真正領袖'] || 0, fl = c['假領袖'] || 0;
    if (r === '真正領袖') return [1, 1];   // the game has exactly one 真正領袖 (knock, final reveal, ending all assume it)
    if (r === '假領袖') return [1, Math.max(1, max - tl)];
    return [0, 4];
  }
  function renderRoleCfg() {
    var c = state.roles || {}, off = !!(state.meta && state.meta.revealed) || rcBusy;
    var k = RC.map(function (x) { return c[x[0]]; }).join(',') + (off ? '#off' : '');
    if (k === rcKey) return;
    rcKey = k;
    $('roleCfg').innerHTML = RC.map(function (x) {
      var n = c[x[0]] || 0, rg = rcRange(x[0], c);
      return '<span class="rc__i"><span>' + x[1] + '</span><button class="rc__b" type="button" data-rc="' + x[0] + '" data-d="-1" aria-label="' + x[0] + ' 減一"' + (off || n <= rg[0] ? ' disabled' : '') + '>−</button>' +
        '<b>' + n + '</b><button class="rc__b" type="button" data-rc="' + x[0] + '" data-d="1" aria-label="' + x[0] + ' 加一"' + (off || n >= rg[1] ? ' disabled' : '') + '>+</button></span>';
    }).join('') + (state.meta && state.meta.revealed ? '<span class="rc__note">身份已揭曉：人數已鎖定（新一場可再改）</span>' : '');
  }
  $('roleCfg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-rc]'); if (!b || b.disabled || !state || rcBusy) return;
    var c = {}; RC.forEach(function (x) { c[x[0]] = state.roles[x[0]] || 0; });
    var r = b.getAttribute('data-rc'), rg = rcRange(r, c), n = c[r] + (+b.getAttribute('data-d'));
    if (n < rg[0] || n > rg[1]) return;
    c[r] = n; rcBusy = true; rcKey = ''; renderRoleCfg();
    WWYF.admin('POST', 'config', { roles: c }).then(function () { toast('身份人數已更新：領袖 ' + (c['真正領袖'] + c['假領袖']) + ' 位'); })
      .catch(fail).then(function () { rcBusy = false; rcKey = ''; lastSig = ''; return refresh(); });
  });
  function ctSetDirty(d) { ctDirty = d; $('ctForm').classList.toggle('is-dirty', d); $('ctSave').textContent = d ? '儲存內容 *' : '儲存內容'; }
  function ctRead() {
    var qs = [].map.call(document.querySelectorAll('.ct-q'), function (qe) {
      var r = qe.querySelector('input[type=radio]:checked');
      return { q: qe.querySelector('[data-f=q]').value.trim(), options: [0, 1, 2, 3].map(function (j) { return qe.querySelector('[data-o="' + j + '"]').value.trim(); }), answer: r ? +r.value : -1 };
    });
    return { r2: { mystery: { all: $('ctMyst').value.trim(), true: $('ctMystT').value.trim(), fakes: [$('ctMystF1').value.trim(), $('ctMystF2').value.trim(), $('ctMystF3').value.trim()] } }, r3: { threshold: +$('ctPct').value, need: +$('ctNeed').value, clue: $('ctClue').value.trim(), questions: qs }, end: { threshold: +$('ctEnd').value } };
  }
  function loadContent() {
    return WWYF.admin('GET', 'content').then(function (r) { if (r.examples) ctExamples = r.examples.r2; if (!ctDirty) ctFill(r.content); else content = r.content; renderQuiz(); }).catch(function (e) { if (e.status === 401) fail(e); });
  }
  ctQs();
  $('ctForm').addEventListener('input', function () { ctSetDirty(true); ctMarkAns(); ctMarkEx(); });
  $('ctForm').addEventListener('change', ctMarkAns);
  $('ctForm').addEventListener('invalid', function (e) {
    var panel = e.target.closest('[data-editor]');
    if (panel) showEditor(panel.dataset.editor);
  }, true);
  $('ctUndo').addEventListener('click', function () { if (content) ctFill(content); });
  $('ctForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('ctSave'), body = ctRead();
    // Save the whole form. Surface any error in its actual pane, including
    // edits made in a previous question before the host switched pages.
    function invalid(id, label) {
      showEditor('words'); $(id).focus();
      $('ctErr').textContent = label + '不可留空';
    }
    if (!body.r2.mystery.all) return invalid('ctMyst', '神秘描述');
    if (!body.r2.mystery.true) return invalid('ctMystT', '真領袖詞語');
    if (!body.r2.mystery.fakes[0]) return invalid('ctMystF1', '假領袖詞語 1');
    for (var i = 0; i < body.r3.questions.length; i++) {
      var q = body.r3.questions[i], missing = q.options.indexOf('');
      if (q.q && missing < 0 && q.answer >= 0) continue;
      showEditor('questions'); showQuestion(String(i));
      var selector = !q.q ? '[data-f=q]' : missing >= 0 ? '[data-o="' + missing + '"]' : '[type=radio]';
      $('ctQs').children[i].querySelector(selector).focus();
      $('ctErr').textContent = '第 ' + (i + 1) + ' 題' + (!q.q || missing >= 0 ? '的題目或選項未填' : '未選正確答案');
      return;
    }
    b.disabled = true;
    WWYF.admin('POST', 'content', body).then(function (r) { if (r.examples) ctExamples = r.examples.r2; ctFill(r.content); toast('遊戲內容已儲存'); renderQuiz(); })
      .catch(function (err) { $('ctErr').textContent = err.message || '儲存失敗'; fail(err); }).then(function () { b.disabled = false; });
  });

  /* Navigation is strictly local. A new TV phase selects a useful control
     panel, but repeated state polls never undo the host's manual selection. */
  var host = HostUI.mount({
    root: 'dash', defaultTab: 'live',
    tabs: [
      { id: 'live', label: '現場', icon: 'play' },
      { id: 'players', label: '玩家', icon: 'users' },
      { id: 'content', label: '內容', icon: 'book' },
      { id: 'votes', label: '票況', icon: 'chart' }
    ]
  });
  function panes(id, attribute, initial) {
    var group = $(id);
    var panels = $('dash').querySelectorAll('[' + attribute + ']');
    function select(key) {
      panels.forEach(function (p) { p.hidden = p.getAttribute(attribute) !== key; });
      group.querySelectorAll('[data-pane]').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.dataset.pane === key));
      });
    }
    group.addEventListener('click', function (e) {
      var button = e.target.closest('[data-pane]');
      if (button) select(button.dataset.pane);
    });
    select(initial);
    return select;
  }
  var showStage = panes('stageNav', 'data-stage', 'howto');
  panes('playerNav', 'data-player-pane', 'roster');
  var showEditor = panes('contentNav', 'data-editor', 'words');
  var showQuestion = panes('ctQuestionNav', 'data-q', '0');
  $('dash').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ww-link]');
    if (!b) return;
    host.go('live');
    showStage(b.dataset.wwLink);
    $('stageNav').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  });
  var lastScreen;
  function followScreen(sc) {
    if (lastScreen === sc) return;
    lastScreen = sc;
    $('stageArt').dataset.screen = sc;
    var stage = 'howto';
    if (sc === 'reveal' || (sc === 'start' && state.meta.revealed)) stage = 'reveal';
    if (sc === 'r1' || sc === 'r2' || sc === 'r3') stage = 'tv';
    if (sc === 'r3' && !openVote()) stage = 'quiz';
    if (sc === 'ending' || sc === 'final') stage = 'final';
    showStage(stage);
  }
  function filterPlayers() {
    if (!state) return;
    var query = $('playerSearch').value.trim().toLowerCase(), count = 0;
    var rows = $('grid').children;
    state.players.forEach(function (p, i) {
      var match = [charName(p.characterId), p.nickname, short(p.role), p.role].join(' ').toLowerCase().includes(query);
      rows[i].hidden = !match;
      if (match) count++;
    });
    $('noneFound').hidden = !state.players.length || count > 0;
  }
  $('playerSearch').addEventListener('input', filterPlayers);

  /* ---------- boot ---------- */
  WWYF.onRoster(function (d, namesChanged) {
    if (!namesChanged) return;
    d.characters.forEach(function (c) { chars[c.id] = c; });
    nameRevision++; lastSig = ''; render();
  });
  GameNight.onChange(function (night) {
    if (warmupCatalog) updateWaitingMode(night);
    else GameCatalog.registry().then(function (registry) {
      warmupCatalog = registry.warmupCatalog;
      updateWaitingMode(GameNight.current);
    }).catch(function () { /* Game controls remain usable without the display label. */ });
  });
  if (token()) start(); else showLogin('');
})();
