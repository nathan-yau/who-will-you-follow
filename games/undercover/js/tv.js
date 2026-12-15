/* 在座各位都係_ _ — TV. Polls GET /api/undercover/state (public: no words / roles while the game runs, except the
   role of an eliminated player). Screens: 等候畫面 (group warm-up or character roster) → 玩法說明 (shared slides) → game
   (players + speaking order, 輪流描述 / 投票中) → 投票結果 (elimination reveal) → 遊戲結束 (winner + words). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var W = 1024, H = 576;
  var stage = $('stage');
  function fit() { stage.style.setProperty('--k', String(Math.min(window.innerWidth / W, window.innerHeight / H))); }
  window.addEventListener('resize', fit); fit();

  var titleHtml = '在座各位都係<span class="ch--blank">_ _</span>';
  var wait = GNWaiting({ stage: stage, img: function (cid, f) { return UC.img(cid, f); }, qr: GameGroup.joinQR(), titleHtml: titleHtml, sub: '用手機揀好角色加入，等齊人就開始！' });
  stage.insertBefore(wait.el, stage.firstChild);
  var howto = GNHowto($('howto'), UC.howto);

  var last = null, view = '', resultKey = '', overKey = '', gridKey = '';

  function card(p, opts) {
    opts = opts || {};
    return '<div class="uc-card' + (opts.cls ? ' ' + opts.cls : '') + '" data-cid="' + UC.esc(p.characterId) + '">' +
      (opts.n ? '<i class="uc-card__n">' + opts.n + '</i>' : '') +
      '<img src="' + UC.esc(UC.img(p.characterId)) + '" alt="" draggable="false" />' + UC.nameHtml(p.characterId) +
      (opts.stamp ? '<span class="gn-stamp' + (opts.good ? ' gn-stamp--good' : '') + '">' + opts.stamp + '</span>' : '') + '</div>';
  }
  function sizeGrid(n) {
    var AW = 968, AH = 450, gap = n > 12 ? 10 : 14, best = 0;
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols);
      var cw = Math.min((AW - gap * (cols - 1)) / cols, ((AH - gap * (rows - 1)) / rows) * 0.8, 160);
      if (cw > best) best = cw;
    }
    var g = $('grid');
    g.style.setProperty('--cw', Math.floor(best) + 'px');
    g.style.setProperty('--ch', Math.floor(best * 1.25) + 'px');
    g.style.setProperty('--gap', gap + 'px');
  }
  function renderGame(s) {
    var inG = s.players.filter(function (p) { return p.inGame; });
    var alive = inG.filter(function (p) { return p.alive; }).sort(function (a, b) { return a.order - b.order; });
    var out = inG.filter(function (p) { return !p.alive; });
    $('round').textContent = '第 ' + s.round + ' 輪';
    $('aliveN').textContent = alive.length;
    var voting = s.step === 'vote';
    $('step').textContent = voting ? '投票時間' : s.step === 'result' ? '投票結果' : '輪流描述';
    $('hint').textContent = voting ? '用手機投票，揀出你覺得係臥底嘅人！' : '跟住次序，每人用一句說話描述你嘅詞語～';
    GNVote.meter($('vote'), voting && s.vote ? s.vote : null);
    var key = s.gameId + '|' + s.round + '|' + s.step + '|' + inG.map(function (p) { return p.id + (p.alive ? 1 : 0) + p.order + p.characterId; }).join(',');
    if (key === gridKey) return;
    gridKey = key;
    sizeGrid(inG.length);
    $('grid').innerHTML = alive.map(function (p) { return card(p, { n: voting ? 0 : p.order }); }).join('') +
      out.map(function (p) {
        // the player just voted out keeps the role hidden behind the reveal card until the host moves on
        var hide = s.step === 'result' && s.result && s.result.out && s.result.out.characterId === p.characterId;
        return card(p, { cls: 'is-out', stamp: p.outRole && !hide ? UC.ROLE[p.outRole] : '出局', good: p.outRole === 'civ' && !hide });
      }).join('');
  }
  function renderResult(s) {
    var r = s.result, key = s.gameId + '|' + r.round;
    if (key === resultKey) return;
    resultKey = key;
    var c = $('resultCard');
    if (r.out) {
      c.innerHTML = '<img src="' + UC.esc(UC.img(r.out.characterId)) + '" alt="" draggable="false" /><h2>' + UC.nameHtml(r.out.characterId) + ' 出局！</h2><p>佢嘅身份係……</p>';
      GNReveal.pop(c);
      setTimeout(function () { if (resultKey === key) GNReveal.stamp(c, UC.ROLE[r.out.role] || '', r.out.role === 'civ' ? 'good' : ''); }, 1400);
    } else {
      c.innerHTML = '<p class="uc-result__big">' + (r.none ? '無人投票' : '平手！') + '</p><p>今輪無人出局</p>';
      GNReveal.pop(c);
    }
    $('tally').innerHTML = (r.tally || []).map(function (t) {
      return '<li><img src="' + UC.esc(UC.img(t.characterId)) + '" alt="" />' + UC.nameHtml(t.characterId) + ' <b>' + t.n + '</b> 票</li>';
    }).join('');
  }
  function renderOver(s) {
    var o = s.over, key = s.gameId;
    if (key === overKey) return;
    overKey = key;
    $('overTitle').textContent = o.winner === 'uc' ? '臥底勝利！' : '平民勝利！';
    $('overWords').innerHTML = '平民詞語：<b>' + UC.esc(o.civWord) + '</b>　　臥底詞語：<b class="uc">' + UC.esc(o.ucWord) + '</b>';
    $('overUc').innerHTML = (o.uc || []).map(function (cid) { return card({ characterId: cid }); }).join('');
    GNReveal.pop($('overTitle'));
    GNConfetti.burst(stage, 90, ['#ff5fa2', '#ffd23f', '#4de1ff', '#4de1a8', '#c9a7e8']);
  }

  function apply(s, sent) {
    last = s;
    var v = s.screen === 'howto' ? 'howto' : s.phase === 'lobby' ? 'lobby' : 'game';
    wait.show(v === 'lobby');
    if (v === 'lobby') wait.update(s, sent);
    if (v === 'howto') howto.show(s.howto); else howto.hide();
    $('game').hidden = v !== 'game' || (s.phase === 'over' && !!s.over);
    $('result').hidden = !(v === 'game' && s.phase === 'play' && s.step === 'result' && s.result);
    $('over').hidden = !(v === 'game' && s.phase === 'over' && s.over);
    if (v === 'game') renderGame(s);
    if (!$('result').hidden) renderResult(s);
    if (!$('over').hidden) renderOver(s); else overKey = '';
    if (v !== view) { view = v; document.body.setAttribute('data-view', v); }
  }

  var timer = 0, fails = 0, busy = false;
  function poll() {
    if (busy || document.hidden) return;
    clearTimeout(timer); busy = true;
    var sent = performance.now();
    WWYF.request('GET', '/state').then(function (s) { fails = 0; $('conn').hidden = true; apply(s, sent); })
      .catch(function () { fails++; if (fails > 2) $('conn').hidden = false; })
      .then(function () {
        busy = false;
        if (document.hidden) return;
        timer = setTimeout(poll, last && last.phase === 'lobby' && last.screen === 'lobby' ? 700 : 1000);
      });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  UC.ready.then(poll);

  window.UC_TV = {
    get state() { return last; }, get view() { return view; },
    get grid() { return Array.prototype.map.call(document.querySelectorAll('#grid .uc-card'), function (e) { return { cid: e.getAttribute('data-cid'), out: e.classList.contains('is-out'), n: (e.querySelector('.uc-card__n') || {}).textContent || '' }; }); },
    get result() { return $('result').hidden ? null : $('resultCard').textContent; },
    get over() { return $('over').hidden ? null : { title: $('overTitle').textContent, words: $('overWords').textContent }; },
    get rt() { return wait.host.transport; }, get warmup() { return wait.host.metrics(); },
    get bubbles() { return wait.engine ? Object.keys(wait.engine.bubbles).length : 0; }
  };
})();
