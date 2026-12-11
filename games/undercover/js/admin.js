/* 在座各位都係_ _ — host console (compact, phone-first). Same host PIN / token as the 遊戲之夜 page. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TKEY = 'wwyf.admin';
  var DURS = [0, 20, 30, 45, 60, 90], AUTOS = [0, 6, 10, 15];
  var st = null, dur = 0, ucCount = 1, cfgDirty = false, timer = 0, busy = false, confirmEl = null, confirmT = 0;

  function msg(id, t, err) { var e = $(id); e.textContent = t || ''; e.classList.toggle('is-err', !!err); }
  function setToken(t) { try { localStorage.setItem(TKEY, t); } catch (e) {} }
  function showLogin() { $('login').hidden = false; $('app').hidden = true; $('topRight').hidden = true; clearTimeout(timer); }
  function showApp() { $('login').hidden = true; $('app').hidden = false; $('topRight').hidden = false; load(); }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginBtn').disabled = true; msg('loginErr', '');
    WWYF.platform('POST', '/admin/login', { password: $('pw').value }).then(function (r) { setToken(r.token); $('pw').value = ''; showApp(); })
      .catch(function (er) { msg('loginErr', er.message || '登入失敗', true); }).then(function () { $('loginBtn').disabled = false; });
  });

  /* two-tap confirm for destructive buttons */
  function confirmed(el, label) {
    if (confirmEl === el) { clearTimeout(confirmT); el.classList.remove('is-confirm'); el.textContent = el._label; confirmEl = null; return true; }
    if (confirmEl) { confirmEl.classList.remove('is-confirm'); confirmEl.textContent = confirmEl._label; }
    confirmEl = el; el._label = el._label || el.textContent; el.textContent = label || '再撳確認'; el.classList.add('is-confirm');
    confirmT = setTimeout(function () { el.classList.remove('is-confirm'); el.textContent = el._label; confirmEl = null; }, 3000);
    return false;
  }
  function act(path, data, okMsg) {
    if (busy) return Promise.resolve();
    busy = true; msg('flowMsg', '');
    return WWYF.admin('POST', path, data).then(function () { if (okMsg) msg('flowMsg', okMsg); })
      .catch(function (e) { if (e.status === 401) showLogin(); else msg('flowMsg', e.message || '操作失敗', true); })
      .then(function () { busy = false; return load(); });
  }

  function status(s) {
    var m = s.meta, v = s.vote, r = s.result;
    if (m.screen === 'howto') return '玩法說明中 <small>（TV 顯示緊）</small>';
    if (m.phase === 'lobby') return '等候畫面 <small>· 已加入 ' + s.players.length + ' 人</small>';
    if (m.phase === 'over') return '遊戲結束：' + (m.winner === 'uc' ? '臥底勝利' : '平民勝利');
    var t = '第 ' + m.round + ' 輪 · ';
    if (m.step === 'describe') return t + '輪流描述';
    if (m.step === 'vote' && v) return t + (v.open ? '投票中' : '已封票') + ' <small>' + v.voted + ' / ' + v.total + (v.remain != null && v.open ? ' · 剩 ' + Math.ceil(v.remain / 1000) + ' 秒' : '') +
      (v.missing && v.missing.length ? ' · 未投：' + v.missing.map(UC.name).join('、') : '') + '</small>';
    if (m.step === 'result' && r) return t + (r.out ? UC.name(r.out.characterId) + ' 出局（' + UC.ROLE[r.out.role] + '）' : r.none ? '無人投票' : '平手，無人出局') +
      (m.pending ? ' <small>· 勝負已分，撳「公佈勝負」</small>' : '');
    return t;
  }
  function render(s) {
    st = s;
    var m = s.meta, play = m.phase === 'play', how = m.screen === 'howto';
    $('nPlayers').textContent = s.players.length;
    $('status').innerHTML = status(s);
    $('bDeal').hidden = play;
    $('bDeal').textContent = m.phase === 'over' ? '再發牌' : '發牌開始';
    $('bVote').hidden = $('bDur').hidden = !(play && m.step === 'describe');
    $('bVoteEnd').hidden = !(play && m.step === 'vote');
    $('bNext').hidden = !(play && m.step === 'result');
    $('bNext').textContent = m.pending ? '公佈勝負' : '下一輪';
    $('bHowto').textContent = how ? '關閉玩法說明' : '玩法說明';
    $('howtoRow').hidden = !how;
    if (how && m.howto) {
      $('hPage').textContent = (m.howto.page + 1) + ' / ' + m.howto.pages;
      $('hAuto').textContent = '自動：' + (m.howto.auto ? m.howto.auto.sec + ' 秒' : '關');
    }
    if (!cfgDirty && document.activeElement !== $('civWord') && document.activeElement !== $('ucWord')) {
      $('civWord').value = s.config.civWord; $('ucWord').value = s.config.ucWord; ucCount = s.config.ucCount;
    }
    $('ucCount').textContent = '臥底 ' + ucCount + ' 人';
    $('players').innerHTML = s.players.slice().sort(function (a, b) { return (a.order || 99) - (b.order || 99); }).map(function (p) {
      var info = p.inGame ? '<b class="' + p.role + '">' + UC.ROLE[p.role] + '</b> · ' + UC.esc(p.word) + (p.alive ? '' : ' · 出局') : (m.phase === 'lobby' ? '等候中' : '觀戰');
      return '<div class="tile' + (p.inGame && !p.alive ? ' is-out' : '') + '"><i class="' + (p.online ? 'on' : '') + '"></i>' +
        '<img src="' + UC.esc(UC.img(p.characterId)) + '" alt="" />' + (p.inGame && p.alive && p.order ? '<span class="n">' + p.order + '</span>' : '') +
        '<div><span>' + UC.esc(UC.name(p.characterId)) + '</span><small>' + info + '</small></div>' +
        '<button class="x" type="button" data-kick="' + UC.esc(p.id) + '" aria-label="移除">✕</button></div>';
    }).join('') || '<p class="hint">未有玩家。叫大家用手機掃 TV 上嘅 QR code 加入。</p>';
  }
  function load() {
    clearTimeout(timer);
    return WWYF.admin('GET', 'state').then(render).catch(function (e) { if (e.status === 401) showLogin(); else msg('flowMsg', '連線失敗，重試中…', true); })
      .then(function () { if (!$('app').hidden) timer = setTimeout(load, st && st.vote && st.vote.open ? 1500 : 3000); });
  }

  $('bDeal').addEventListener('click', function () {
    if (st && st.meta.phase === 'over' && !confirmed(this, '再撳發新牌')) return;
    act('deal', {}, '已發牌！叫大家睇手機嘅詞語');
  });
  $('bDur').addEventListener('click', function () { dur = DURS[(DURS.indexOf(dur) + 1) % DURS.length]; this.textContent = '時限：' + (dur ? dur + ' 秒' : '不限'); });
  $('bVote').addEventListener('click', function () { act('vote', { duration: dur }); });
  $('bVoteEnd').addEventListener('click', function () { if (confirmed(this, '再撳結束')) act('vote-end'); });
  $('bNext').addEventListener('click', function () { act('next'); });
  $('bHowto').addEventListener('click', function () { act('howto', { action: st && st.meta.screen === 'howto' ? 'exit' : 'enter' }); });
  $('hPrev').addEventListener('click', function () { act('howto', { action: 'prev' }); });
  $('hNext').addEventListener('click', function () { act('howto', { action: 'next' }); });
  $('hAuto').addEventListener('click', function () {
    var cur = st && st.meta.howto && st.meta.howto.auto ? st.meta.howto.auto.sec : 0, nx = AUTOS[(AUTOS.indexOf(cur) + 1) % AUTOS.length];
    act('howto', nx ? { action: 'auto', sec: nx } : { action: 'auto', on: false });
  });
  $('bReset').addEventListener('click', function () { if (confirmed(this, '再撳開新一場')) act('reset', {}, '已開新一場（玩家保留）'); });
  $('ucCount').addEventListener('click', function () { ucCount = ucCount % 3 + 1; cfgDirty = true; this.textContent = '臥底 ' + ucCount + ' 人'; });
  ['civWord', 'ucWord'].forEach(function (id) { $(id).addEventListener('input', function () { cfgDirty = true; }); });
  $('saveCfg').addEventListener('click', function () {
    WWYF.admin('POST', 'config', { civWord: $('civWord').value, ucWord: $('ucWord').value, ucCount: ucCount })
      .then(function () { cfgDirty = false; msg('cfgMsg', '已儲存'); load(); })
      .catch(function (e) { if (e.status === 401) showLogin(); else msg('cfgMsg', e.message || '儲存失敗', true); });
  });
  $('players').addEventListener('click', function (e) {
    var b = e.target.closest('[data-kick]');
    if (!b || !confirmed(b, '移除?')) return;
    act('kick', { playerId: b.getAttribute('data-kick') }, '已移除');
  });

  var tok = ''; try { tok = localStorage.getItem(TKEY) || ''; } catch (e) {}
  UC.ready.then(function () { if (tok) showApp(); else showLogin(); });
})();
