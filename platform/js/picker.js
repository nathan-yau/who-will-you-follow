/* Shared sign-in: the active game supplies the title. Team and individual
   forms sit on the same scene and transition with the night theme.
   The roster is the shared one (GET /api/platform/roster: base characters + host-added ones, renames, removals);
   The shared client resolves the icon set, assignments and offline fallback. Taken characters are locked.
   加入遊戲 = join the event (/api/platform/join) and then the active game with the same identity.
   In team mode the same identity continues to the team chooser instead of a game-specific join.
   A phone with a valid identity skips the picker unless ?change=1. */
(function () {
  'use strict';
  var PER_PAGE = 5;
  var KEY = GameGroup.key('wwyf.character');
  var POLL_MS = 4000;
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    f1: $('f1'), f2: $('f2'), sprite: $('sprite'), name: $('name'), nameText: $('nameText'),
    tagline: $('tagline'), row: $('thumbRow'), thumbs: $('thumbs'), dots: $('dots'),
    prev: $('prev'), next: $('next'), join: $('join'), heroHit: $('heroHit'), toast: $('toast')
  };
  var list = [];
  var sel = 0;          // selected index
  var page = 0;         // thumbnail page shown
  var taken = {};       // characterId -> true (taken by someone else)
  var joining = false;
  var HOST_ID = null;   // A reserved host never counts as a playable character.
  var Q = new URLSearchParams(location.search);
  var teamNight = null;  // entry mode + team epoch captured when the picker opened
  var active = null;            // active game manifest
  var registration;
  var nicknameEdited = false;
  function showNickname(player) {
    document.querySelector('section.ready').hidden = true;
    var input = $('nickname');
    input.addEventListener('input', function () { nicknameEdited = true; });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) input.blur();
    });
    if (!player || !Q.get('change')) return;
    GameAPI.platform('GET', '/me', null, GameAPI.playerHeaders()).then(function (r) {
      if (!nicknameEdited && !joining && r.player.id === player.id) input.value = r.player.nickname || '';
    }).catch(function () { /* leaving an untouched field out preserves the existing nickname */ });
  }
  function showTeams(player) {
    $('characterPage').hidden = true;
    if (Q.has('change')) {
      var url = new URL(location.href);
      url.searchParams.delete('change');
      history.replaceState(null, '', url);
    }
    GameTeams.mount(teamNight, active, player);
  }
  function isHost(i) { return !!(list[i] && list[i].id === HOST_ID); }

  var img = GameAPI.charImg;
  function pages() { return Math.max(1, Math.ceil(list.length / PER_PAGE)); }
  function store(id) { try { localStorage.setItem(KEY, id); } catch (e) {} }
  function load() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function isTaken(i) { return !!(list[i] && taken[list[i].id]); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var toastTimer = 0;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 2600);
  }

  function teamPrompt(full) {
    var changing = Q.get('change') === 'team';
    var hint = document.querySelector('.ready__title');
    hint.lang = 'zh-Hant';
    hint.textContent = full ? '角色已滿' : changing ? '更換角色' : '每人入隊';
    document.querySelector('.ready').setAttribute('aria-label', hint.textContent);
    document.querySelector('.ready__text').innerHTML = full ? '等候有角色可選後，<br>再重新載入。' :
      changing ? '更換角色後，<br>你仍會留在原來的隊伍。' : '下一步選擇隊伍，<br>用角色名稱加入。';
    document.querySelector('.cs-sub').textContent = full ? '目前所有角色都已被選走' :
      changing ? '為你的隊伍選擇新角色' : '第 1 步 / 共 2 步　選擇你的角色';
    els.join.querySelector('.btn__label').textContent = full ? '重新載入角色' :
      changing ? '確認角色' : '下一步　選隊伍';
  }
  function preload(i) {
    var c = list[(i + list.length) % list.length];
    if (!c) return;
    [img(c.id, 'stale1'), img(c.id, 'stale2')].forEach(function (u) { var im = new Image(); im.src = u; });
  }

  function renderHero(animate) {
    var c = list[sel];
    els.f1.src = img(c.id, 'stale1');
    els.f2.src = img(c.id, 'stale2');
    els.f1.alt = c.name;
    if (animate) {
      els.sprite.classList.remove('pop'); void els.sprite.offsetWidth; els.sprite.classList.add('pop');
      [els.name, els.tagline].forEach(function (e) { e.classList.add('out'); });
      setTimeout(function () {
        if (list[sel] === c) {
          els.nameText.textContent = c.name; els.tagline.textContent = c.tagline || '';
        }
        [els.name, els.tagline].forEach(function (e) { e.classList.remove('out'); });
      }, 140);
    } else {
      els.nameText.textContent = c.name; els.tagline.textContent = c.tagline || '';
    }
    preload(sel + 1); preload(sel - 1);
  }

  function renderThumbs(dir) {
    var start = page * PER_PAGE;
    var html = '';
    for (var k = 0; k < PER_PAGE && start + k < list.length; k++) {
      var i = start + k, c = list[i], t = isTaken(i);
      html += '<button class="thumb' + (t ? ' taken' : '') + (c.id === HOST_ID ? ' host' : '') + '" type="button" style="--i:' + k + '" data-i="' + i + '" aria-pressed="' + (i === sel) + '"' +
        (t ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(c.name) + (t ? '（已被選）' : '') + '"><img src="' + img(c.id, 'stale1') +
        '" alt="" draggable="false" />' + (c.id === HOST_ID ? '<span class="thumb__star" aria-hidden="true">★</span>' : '') + (t ? '<span class="thumb__lock" aria-hidden="true">已被選</span>' : '') + '</button>';
    }
    els.row.innerHTML = html;
    if (dir) {
      els.row.classList.add(dir > 0 ? 'enter-r' : 'enter-l');
      void els.row.offsetWidth;
      els.row.classList.remove('enter-r', 'enter-l');
    }
    var d = '';
    for (var p = 0; p < pages(); p++) {
      d += '<button class="dot" type="button" data-p="' + p + '" aria-label="第 ' + (p + 1) + ' 頁 Page ' + (p + 1) + '"' +
        (p === page ? ' aria-current="true"' : '') + '></button>';
    }
    els.dots.innerHTML = d;
  }

  function markSelected() {
    var bs = els.row.querySelectorAll('.thumb');
    for (var j = 0; j < bs.length; j++) bs[j].setAttribute('aria-pressed', String(+bs[j].getAttribute('data-i') === sel));
  }

  /** next free index from i in direction dir (i itself included); -1 if all taken */
  function freeFrom(i, dir) {
    var n = list.length;
    for (var k = 0; k < n; k++) { var j = (((i + dir * k) % n) + n) % n; if (!isTaken(j) && !isHost(j)) return j; }
    return -1;
  }

  var eggEl = null, eggTimer = 0;
  function egg() {
    if (!eggEl) {
      eggEl = document.createElement('div');
      eggEl.className = 'egg abs'; eggEl.id = 'egg';
      eggEl.setAttribute('role', 'dialog'); eggEl.setAttribute('aria-modal', 'true');
      eggEl.innerHTML = '<div class="egg__card"><button class="egg__x" type="button" aria-label="關閉">×</button>' +
        '<img class="egg__img" src="' + img(HOST_ID, 'stale1') + '" alt="主持人" draggable="false" />' +
        '<p class="egg__text">咩樹，你想點</p></div>';
      if (GameGroup.scoped) eggEl.querySelector('.egg__text').textContent = '這是主持人的角色，請選擇其他角色。';
      eggEl.addEventListener('click', function () { eggEl.classList.remove('show'); });
      document.querySelector('.cs-stage').appendChild(eggEl);
    }
    eggEl.classList.remove('show'); void eggEl.offsetWidth; eggEl.classList.add('show');
  }

  function select(i, opts) {
    var n = list.length; if (!n) return;
    var dir = opts && opts.dir || 0;
    i = ((i % n) + n) % n;
    if (isTaken(i)) {
      if (!dir) { toast('「' + list[i].name + '」已被其他玩家選走了'); return; }
      i = freeFrom(i, dir);
      if (i < 0) { toast('所有角色都已被選走了'); return; }
    }
    var changed = i !== sel;
    if (!dir) dir = i > sel ? 1 : -1;
    sel = i;
    if (isHost(sel)) { if (!(opts && opts.dir)) egg(); } else store(list[sel].id);
    var p = Math.floor(sel / PER_PAGE);
    if (p !== page) { page = p; renderThumbs(dir); } else { markSelected(); }
    if (changed || (opts && opts.force)) renderHero(true);
  }

  function goPage(p, dir) {
    var n = pages();
    p = ((p % n) + n) % n;
    if (p === page) return;
    page = p;
    renderThumbs(dir || 1);
  }

  /* horizontal swipe (pointer events; vertical scrolling is disabled on this page) */
  function swipe(el, onLeft, onRight) {
    var x0 = null, y0 = 0, t0 = 0, id = null;
    el.addEventListener('pointerdown', function (e) { x0 = e.clientX; y0 = e.clientY; t0 = Date.now(); id = e.pointerId; });
    el.addEventListener('pointerup', function (e) {
      if (x0 === null || e.pointerId !== id) return;
      var dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2 && Date.now() - t0 < 900) {
        el.dataset.swiped = '1'; setTimeout(function () { delete el.dataset.swiped; }, 50);
        if (dx < 0) onLeft(); else onRight();
      }
    });
    el.addEventListener('pointercancel', function () { x0 = null; });
  }

  /* ---- backend: taken characters ---- */
  function applyTaken(ids) {
    var me = window.GameAPI && GameAPI.getPlayer();
    var next = {};
    (ids || []).forEach(function (id) { if (!me || id !== me.characterId) next[id] = true; });
    var same = Object.keys(next).sort().join() === Object.keys(taken).sort().join();
    taken = next;
    if (!list.length) return;
    if (teamNight && !same) teamPrompt(freeFrom(0, 1) < 0);
    if (isTaken(sel)) {
      var j = freeFrom(sel, 1);
      if (j >= 0) {
        var name = list[sel].name;
        select(j, { dir: 1 });
        toast('「' + name + '」已被選走，已為你換成「' + list[sel].name + '」');
      }
      renderThumbs(0);
    } else if (!same) {
      renderThumbs(0);
    }
  }
  function refreshLobby() {
    if (!window.GameAPI || $('characterPage').hidden) return Promise.resolve();
    return GameAPI.platform('GET', '/lobby').then(function (r) {
      if (!$('characterPage').hidden) applyTaken(r.taken);
    }).catch(function () {});
  }
  /* Only the shared entrance decides which type of registration is needed. */
  var noPhone = false;
  function showNoPhone(m) {
    noPhone = true;
    var e = document.getElementById('nophone');
    if (!e) {
      e = document.createElement('div'); e.id = 'nophone'; e.className = 'nophone'; e.setAttribute('role', 'status');
      e.innerHTML = '<div class="nophone__card"><svg class="nophone__tv" viewBox="0 0 64 56" aria-hidden="true"><rect x="4" y="6" width="56" height="38" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M22 52h20M32 44v8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M26 18l14 7-14 7z" fill="currentColor"/></svg><p class="nophone__t"></p><p class="nophone__s"></p></div>';
      document.querySelector('.cs-app').appendChild(e);
    }
    e.querySelector('.nophone__t').textContent = (m && m.phoneNotice) || '呢隻遊戲唔使用手機，睇電視就得';
    e.querySelector('.nophone__s').textContent = m ? '目前遊戲 · ' + m.name : '';
    e.hidden = false;
    document.title = (m ? m.name : '同樂場') + ' · 唔使用手機';
  }
  function showEntering(on) {
    var e = document.getElementById('entering');
    if (!e && on) {
      e = document.createElement('div'); e.id = 'entering'; e.className = 'entering abs';
      e.innerHTML = '<p class="entering__card">正在進入遊戲…</p>';
      document.querySelector('.cs-stage').appendChild(e);
    }
    if (e) e.hidden = !on;
  }

  function doJoin() {
    if (joining || !list[sel]) return;
    if (noPhone) return;
    if (teamNight && freeFrom(0, 1) < 0) return location.reload();
    if (isHost(sel) || list[sel].id === HOST_ID) { egg(); return; }
    if (isTaken(sel)) { toast('這個角色已被選走了，請選擇其他角色'); return; }
    var c = list[sel];
    store(c.id);
    joining = true;
    els.join.classList.add('is-busy');
    els.join.setAttribute('aria-busy', 'true');
    var nickname = !teamNight && (nicknameEdited || $('nickname').value) ? $('nickname').value.trim() : undefined;
    GameEntry.choose(registration, c.id, nickname).then(function (player) {
      if (teamNight) return showTeams(player);
      return GameEntry.enter(registration, active);
    }).catch(function (e) {
      joining = false;
      els.join.classList.remove('is-busy');
      els.join.removeAttribute('aria-busy');
      if (e.code === 'night_changed' || e.code === 'stale_team') return location.reload();
      if (e.status === 409) {
        toast('哎呀！「' + c.name + '」剛剛被其他玩家選走了，請換一個角色');
        refreshLobby();
      } else if (e.status === 404 || e.status === 401) {
        GameAPI.forgetPlayer();   // identity gone (host removed it / new event): try again as a new player
        toast(teamNight ? '請重新選擇角色。' : '請再按一次「加入遊戲」');
      } else {
        toast('連線失敗，請稍後再試');
      }
    });
  }

  function bind() {
    els.prev.addEventListener('click', function () { select(sel - 1, { dir: -1 }); });
    els.next.addEventListener('click', function () { select(sel + 1, { dir: 1 }); });
    els.row.addEventListener('click', function (e) {
      if (els.thumbs.dataset.swiped) return;
      var b = e.target.closest('.thumb'); if (!b) return;
      select(+b.getAttribute('data-i'));
    });
    els.dots.addEventListener('click', function (e) {
      var b = e.target.closest('.dot'); if (!b) return;
      var p = +b.getAttribute('data-p'); goPage(p, p > page ? 1 : -1);
    });
    swipe(els.heroHit, function () { select(sel + 1, { dir: 1 }); }, function () { select(sel - 1, { dir: -1 }); });
    swipe(els.thumbs, function () { goPage(page + 1, 1); }, function () { goPage(page - 1, -1); });
    document.addEventListener('keydown', function (e) {
      if ($('characterPage').hidden || joining || e.target === $('nickname')) return;
      if (e.key === 'ArrowRight') select(sel + 1, { dir: 1 });
      else if (e.key === 'ArrowLeft') select(sel - 1, { dir: -1 });
    });
    els.join.addEventListener('click', doJoin);
    els.heroHit.addEventListener('click', function () { if (!els.heroHit.dataset.swiped && isHost(sel)) egg(); });
    setInterval(function () { if (!document.hidden && !joining) refreshLobby(); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshLobby(); });
  }

  function startCharacters(resume) {
    var lobbyP = refreshLobby();
    /* already joined the event? go straight on to the active game (?change=1 = pick another character) */
    if (resume) {
      showEntering(true);
      GameEntry.enter(registration, active, true).catch(function (e) {
        showEntering(false);
        if (e && (e.status === 404 || e.status === 401)) {
          GameAPI.forgetPlayer();
          if (Q.get('removed')) setTimeout(function () { toast('你已離開遊戲，請重新選擇角色加入'); }, 300);
        } else toast('連線失敗，請稍後再試');
      });
    }
    var bound = false, rosterKey;
    GameAPI.onRoster(function (data) {
      if ($('characterPage').hidden) return;
      HOST_ID = data.host;
      var next = data.characters.filter(function (c) { return c.id && !c.removed; });
      var key = JSON.stringify([HOST_ID, next.map(function (c) { return [c.id, c.name, c.tagline]; })]);
      // Image-only updates already applied in place. Preserve the browsed page and focus.
      if (key === rosterKey) return;
      rosterKey = key;
      // Keep watching the roster even when the host is the only visible entry.
      var playable = next.some(function (c) { return c.id !== HOST_ID; });
      $('rosterWait').hidden = playable;
      $('nicknameField').hidden = $('nickname').disabled = !playable || !!teamNight;
      els.prev.disabled = els.next.disabled = els.join.disabled = !playable;
      if (!playable) {
        list = [];
        sel = page = 0;
        if (eggEl) eggEl.classList.remove('show');
        $('rosterWaitTitle').textContent = '等候主持人開放角色';
        $('rosterWaitHint').hidden = false;
        els.nameText.textContent = els.tagline.textContent = '';
        els.row.innerHTML = els.dots.innerHTML = '';
        return;
      }
      var me = GameAPI.getPlayer(), current = list[sel] && list[sel].id;
      var saved = current || (me && me.characterId) || load();
      list = next.sort(function (a, b) {
        if (a.id === HOST_ID) return -1; if (b.id === HOST_ID) return 1;
        return String(a.name || '').toLowerCase().localeCompare(String(b.name || '').toLowerCase());
      });
      var i = list.findIndex(function (c) { return c.id === saved && saved !== HOST_ID; });
      if (i < 0 || isTaken(i)) i = freeFrom(0, 1);
      sel = Math.max(i, 0); page = Math.floor(sel / PER_PAGE);
      if (teamNight) teamPrompt(freeFrom(0, 1) < 0);
      renderThumbs(0);
      renderHero(false);
      if (!bound) {
        bound = true; bind();
        lobbyP.then(function () { applyTaken(Object.keys(taken)); });
      }
    });
  }
  function open(n) {
    GameNight.manifest(n.active).then(function (m) {
      if (active || GameEntry.changed(n, GameNight.current)) return;
      active = m;
      registration = n;
      document.documentElement.classList.remove('join-pending');
      var player = GameAPI.getPlayer();
      var step = GameEntry.firstStep(n.joinMode, player, Q.get('change'));
      if (step === 'notice') return showNoPhone(m);
      $('titleFallback').textContent = m.shortName || m.name;
      GameCatalog.title(m, document.querySelector('.cs-title .title-block'));
      if (n.joinMode === 'captain') return GameTeams.mount(n, m);
      if (n.joinMode === 'team') {
        teamNight = n;
        if (step === 'teams') return showTeams(player);
        teamPrompt(false);
      }
      if (n.joinMode === 'individual') showNickname(player);
      document.title = '角色選擇 · ' + m.name;
      $('characterPage').hidden = false;
      startCharacters(step === 'resume');
    }).catch(function () {
      $('joinLoading').textContent = '暫時未能載入，正在重試…';
      setTimeout(function () { if (!active) open(GameNight.current); }, 3000);
    });
  }
  GameNight.onChange(function (n, prev) {
    if (prev && GameEntry.changed(prev, n)) {
      location.reload(); return;
    }
    if (!active) open(n);
  });
  GameNight.ready.then(function (n) { if (!n) $('joinLoading').textContent = '連線失敗，正在重試…'; });
})();
