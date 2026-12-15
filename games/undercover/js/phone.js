/* 在座各位都係_ _ — phone. Polls GET /api/undercover/me: own word only (never the role) while the game runs. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var me = WWYF.getPlayer();
  if (!me) { location.replace(GameGroup.url('../../../characters/')); return; }
  var last = null, panelKey = '', overKey = '', wordShown = false, hideT = 0, voting = false;

  function toast(t) { var e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { e.hidden = true; }, 2600); }
  function gone() { WWYF.clearPlayer(); location.replace(GameGroup.url('../../../characters/?removed=1')); }

  var controls = GNBattlePhone($('pad'), {
    avatar: UC.img, name: UC.name,
    onError: function (e) { if (e.status === 404 || e.status === 401) gone(); }
  });
  var pad = GNWarmup.phone(controls);

  function showMe(cid) {
    if ($('meImg').getAttribute('data-cid') === cid) return;
    $('meImg').setAttribute('data-cid', cid);
    $('meImg').src = $('heroImg').src = UC.img(cid);
    $('meName').dataset.ucName = cid;
    $('meName').textContent = UC.name(cid);
  }
  WWYF.onRoster(function (data, namesChanged) {
    // Preserve an unconfirmed vote while updating the labels in place.
    var vote = last && last.vote;
    if (!namesChanged || !vote || !vote.candidates) return;
    document.querySelectorAll('.gn-pick__c > span').forEach(function (node, i) {
      if (vote.candidates[i]) node.textContent = UC.name(vote.candidates[i].characterId);
    });
  });
  function setWord(on) {
    wordShown = on;
    clearTimeout(hideT);
    if (on) { GNReveal.flip($('word')); hideT = setTimeout(function () { setWord(false); }, 6000); }
    else $('word').classList.remove('is-flipped');
  }
  $('word').addEventListener('click', function () { setWord(!wordShown); });

  function panel(key, html, after) {
    if (key === panelKey) return;
    panelKey = key;
    $('panel').innerHTML = html;
    if (after) after();
  }
  function renderPanel(r) {
    var res = r.result;
    if (r.inGame && !r.alive && r.step !== 'result') return panel('out', '<p class="ph-out">你已出局</p><p class="ph-hint">繼續留意 TV，睇下邊個係臥底！</p>');
    if (r.step === 'vote' && r.vote) {
      var v = r.vote;
      if (!r.alive) return panel('vout', '<p class="ph-out">你已出局</p><p class="ph-hint">其他人投緊票…</p>');
      if (v.voted || !v.open) {
        var t = v.target && v.candidates.filter(function (c) { return c.id === v.target; })[0];
        return panel('voted' + v.voted + (v.target || ''), '<p class="ph-big">' + (v.voted ? '已投票 ✓' : '投票已結束') + '</p>' +
          (t ? '<img class="ph-resimg" src="' + UC.esc(UC.img(t.characterId)) + '" alt="" /><p class="ph-hint">你投咗 ' + UC.nameHtml(t.characterId) + '</p>' : '') + '<p class="ph-hint">等其他人投票…</p>');
      }
      return panel('vote' + r.round + v.candidates.map(function (c) { return c.id; }).join(','), '<div class="ph-votebox"><p class="ph-big">邊個係臥底？ <span class="ph-time" id="vt"></span></p><div id="pick"></div></div>', function () {
        var dl = v.remain == null ? null : Date.now() + v.remain;
        GNCountdown.bind($('vt'), function () { return dl == null ? null : dl - Date.now(); });
        var n = v.candidates.length;
        $('pick').style.setProperty('--pw', (n > 12 ? 64 : n > 8 ? 72 : 88) + 'px');
        GNVote.picker($('pick'), { candidates: v.candidates, img: function (c) { return UC.img(c); }, name: UC.name, onPick: function (id) {
          if (voting) return;
          voting = true;
          WWYF.request('POST', '/vote', { target: id }, WWYF.playerHeaders()).then(function () { toast('已投票！'); poll(); })
            .catch(function (e) { toast(e.message || '投票失敗'); poll(); }).then(function () { voting = false; });
        } });
      });
    }
    if (r.step === 'result' && res) {
      if (res.out) return panel('res' + res.round, '<img class="ph-resimg" src="' + UC.esc(UC.img(res.out.characterId)) + '" alt="" /><p class="ph-big">' + UC.nameHtml(res.out.characterId) + ' 出局</p><p class="ph-hint">身份請睇 TV！</p>' + (r.inGame && !r.alive ? '<p class="ph-out">你已出局</p>' : ''));
      return panel('res' + res.round, '<p class="ph-big">' + (res.none ? '無人投票' : '平手！') + '</p><p class="ph-hint">今輪無人出局</p>');
    }
    panel('desc' + r.round, '<p class="ph-big">輪流描述</p><p class="ph-hint">跟住 TV 上嘅發言次序，<br>用一句說話描述你嘅詞語。</p>');
  }
  function renderOver(r) {
    var o = r.over, key = r.gameId;
    if (overKey === key) return;
    overKey = key;
    $('overTitle').textContent = o.winner === 'uc' ? '臥底勝利！' : '平民勝利！';
    $('overMe').textContent = o.role ? '你係' + UC.ROLE[o.role] + (o.won ? '，你贏咗！🎉' : '，下次再嚟過！') : '';
    $('overWords').innerHTML = '平民詞語：<b>' + UC.esc(o.civWord) + '</b><br>臥底詞語：<b>' + UC.esc(o.ucWord) + '</b>';
    if (o.won) GNConfetti.burst($('app'), 50, ['#ff5fa2', '#ffd23f', '#4de1ff', '#4de1a8']);
  }

  function apply(r, sent) {
    last = r;
    showMe(r.player.characterId);
    if (r.player.characterId !== me.characterId) { me.characterId = r.player.characterId; WWYF.setPlayer(me); }
    var lobby = r.phase === 'lobby';
    var spectator = !lobby && !r.inGame;
    $('wait').hidden = !(lobby || spectator);
    $('game').hidden = lobby || spectator || r.phase === 'over';
    $('over').hidden = !(r.phase === 'over' && r.over);
    var howto = r.screen === 'howto';
    if (howto || !lobby) controls.exit(false);
    pad.update(r, sent);
    $('waitText').innerHTML = spectator ? '遊戲進行中' : howto ? '請睇 TV 玩法說明' : '等待其他玩家加入<span class="dots"><i>.</i><i>.</i><i>.</i></span>';
    if (spectator) $('waitHint').textContent = '呢一場已經開始咗，下一場就可以一齊玩！';
    else if (howto) $('waitHint').textContent = '主持人會逐頁講解玩法～';
    else if (lobby) $('waitHint').textContent = '已加入遊戲，請留意主持人的指示。';
    if (!$('game').hidden) {
      $('round').textContent = '第 ' + r.round + ' 輪' + (r.inGame && !r.alive ? ' · 你已出局' : '');
      $('wordText').textContent = r.word || '';
      renderPanel(r);
    } else { panelKey = ''; if (wordShown) setWord(false); }
    if (!$('over').hidden) renderOver(r); else overKey = '';
  }

  var timer = 0;
  function poll() {
    clearTimeout(timer);
    var sent = performance.now();
    WWYF.me().then(function (r) { apply(r, sent); }).catch(function (e) { if (e.status === 404 || e.status === 401) gone(); })
      .then(function () { if (!document.hidden) timer = setTimeout(poll, last && last.step === 'vote' ? 1000 : 1500); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  UC.ready.then(poll);
  window.UC_PHONE = { get state() { return last; }, get panel() { return $('panel').textContent; }, get wordShown() { return wordShown; } };
})();
