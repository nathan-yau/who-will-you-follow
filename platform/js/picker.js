/* Character Select — ONE shared page for every game of the game night (platform). Only the theme and the
   title change with the active game (its manifest: theme + title.html).
   The roster is the shared one (GET /api/platform/roster: base characters + host-added ones, renames, removals);
   shared/characters/characters.json is only the offline fallback. Image paths come from the id (host-added
   characters are served by the API through the same path). Taken characters (/api/platform/lobby) are locked.
   加入遊戲 = join the game night (/api/platform/join) and then the active game with the same identity.
   A phone that already has a valid identity goes straight on to the active game (unless ?change=1). */
(function () {
  'use strict';
  var V = 6;            // sprite / json cache-bust
  var PER_PAGE = 5;
  var KEY = 'wwyf.character';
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
  var NATHAN = 'character_01';   // host: shown first, never joinable (easter egg)
  var Q = new URLSearchParams(location.search);
  var active = null;            // active game manifest
  var nightP = (window.GameNight ? GameNight.active() : Promise.reject()).catch(function () { return null; }).then(function (id) {
    return GameNight.manifest(id || 'who-will-you-follow').catch(function () { return null; });
  }).then(function (m) {
    active = m;
    if (!m) return m;
    if (m.usesPhones === false) { showNoPhone(m); return m; }
    document.title = '角色選擇 · ' + m.name;
    GameNight.applyTheme(m.theme);
    fetch(m.base + (m.title || 'title.html'), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (h) {
      var tb = document.querySelector('.cs-title .title-block');
      if (!h || !tb) return;
      var sparks = tb.querySelectorAll('.deco');
      tb.innerHTML = h;
      for (var i = sparks.length - 1; i >= 0; i--) tb.insertBefore(sparks[i], tb.firstChild);
    }).catch(function () {});
    return m;
  });
  function isNathan(i) { return !!(list[i] && list[i].id === NATHAN); }

  function img(id, frame) {
    var c = byId[id];
    if (window.WWYF && WWYF.charImg) return WWYF.charImg(id, frame, c);
    return '../shared/characters/' + encodeURIComponent(id) + '/' + frame + '.webp?v=' + (c && c.custom ? 'c' + (c.v || 1) : V);
  }
  var byId = {};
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
        els.nameText.textContent = c.name; els.tagline.textContent = c.tagline || '';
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
      html += '<button class="thumb' + (t ? ' taken' : '') + (c.id === NATHAN ? ' host' : '') + '" type="button" style="--i:' + k + '" data-i="' + i + '" aria-pressed="' + (i === sel) + '"' +
        (t ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(c.name) + (t ? '（已被選）' : '') + '"><img src="' + img(c.id, 'stale1') +
        '" alt="" draggable="false" />' + (c.id === NATHAN ? '<span class="thumb__star" aria-hidden="true">★</span>' : '') + (t ? '<span class="thumb__lock" aria-hidden="true">已被選</span>' : '') + '</button>';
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
    for (var k = 0; k < n; k++) { var j = (((i + dir * k) % n) + n) % n; if (!isTaken(j) && !isNathan(j)) return j; }
    return -1;
  }

  var eggEl = null, eggTimer = 0;
  function egg() {
    if (!eggEl) {
      eggEl = document.createElement('div');
      eggEl.className = 'egg abs'; eggEl.id = 'egg';
      eggEl.setAttribute('role', 'dialog'); eggEl.setAttribute('aria-modal', 'true');
      eggEl.innerHTML = '<div class="egg__card"><button class="egg__x" type="button" aria-label="關閉">×</button>' +
        '<img class="egg__img" src="' + img(NATHAN, 'stale1') + '" alt="Nathan" draggable="false" />' +
        '<p class="egg__text">咩樹，你想點</p></div>';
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
    if (isNathan(sel)) { if (!(opts && opts.dir)) egg(); } else store(list[sel].id);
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
    var me = window.WWYF && WWYF.getPlayer();
    var next = {};
    (ids || []).forEach(function (id) { if (!me || id !== me.characterId) next[id] = true; });
    var same = Object.keys(next).sort().join() === Object.keys(taken).sort().join();
    taken = next;
    if (!list.length) return;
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
    if (!window.WWYF) return Promise.resolve();
    return WWYF.platform('GET', '/lobby').then(function (r) {
      // the host switched games while this page was open: reload (new theme, or the 唔使用手機 notice, or the picker again)
      if (active && r.night && r.night.active && r.night.active !== active.id) { location.reload(); return; }
      applyTaken(r.taken);
    }).catch(function () {});
  }
  /* join the active game with the game-night identity, then open its phone page */
  function enterGame() {
    return nightP.then(function (m) {
      m = active || m;
      if (!m) throw new Error('no game');
      if (m.usesPhones === false) { showEntering(false); showNoPhone(m); return; }   // TV + host only game (大電視)
      var p = WWYF.getPlayer();
      return WWYF.requestNs(m.api, 'POST', '/join', { characterId: p.characterId }, WWYF.playerHeaders()).then(function () {
        WWYF.setPlayer({ id: p.id, token: p.token, characterId: p.characterId });
        window.location.href = m.base + m.entry.phone;
      });
    });
  }
  /* games that need no phone (manifest usesPhones: false): the picker is replaced by a short notice */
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
    e.querySelector('.nophone__s').textContent = m ? '今晚玩：' + m.name : '';
    e.hidden = false;
    document.title = (m ? m.name : '遊戲之夜') + ' · 唔使用手機';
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
    if (isNathan(sel) || list[sel].id === NATHAN) { egg(); return; }
    if (isTaken(sel)) { toast('這個角色已被選走了，請選擇其他角色'); return; }
    var c = list[sel];
    store(c.id);
    joining = true;
    els.join.classList.add('is-busy');
    els.join.setAttribute('aria-busy', 'true');
    WWYF.platform('POST', '/join', { characterId: c.id }, WWYF.playerHeaders()).then(function (r) {
      WWYF.setPlayer({ id: r.player.id, token: r.token, characterId: r.player.characterId });
      return enterGame();
    }).catch(function (e) {
      joining = false;
      els.join.classList.remove('is-busy');
      els.join.removeAttribute('aria-busy');
      if (e.status === 409) {
        toast('哎呀！「' + c.name + '」剛剛被其他玩家選走了，請換一個角色');
        refreshLobby();
      } else if (e.status === 404 || e.status === 401) {
        WWYF.forgetPlayer();   // identity gone (host removed it / new game night): try again as a new player
        toast('請再按一次「加入遊戲」');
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
      if (e.key === 'ArrowRight') select(sel + 1, { dir: 1 });
      else if (e.key === 'ArrowLeft') select(sel - 1, { dir: -1 });
    });
    els.join.addEventListener('click', doJoin);
    els.heroHit.addEventListener('click', function () { if (!els.heroHit.dataset.swiped && isNathan(sel)) egg(); });
    setInterval(function () { if (!document.hidden && !joining) refreshLobby(); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshLobby(); });
  }

  var lobbyP = refreshLobby();
  /* already joined the game night? go straight on to the active game (?change=1 = pick another character) */
  var mine = window.WWYF && WWYF.getPlayer();
  if (mine && !Q.get('change')) {
    showEntering(true);
    WWYF.platform('GET', '/me', null, WWYF.playerHeaders()).then(function () { return enterGame(); }).catch(function (e) {
      showEntering(false);
      if (e && (e.status === 404 || e.status === 401)) {
        WWYF.forgetPlayer();
        if (Q.get('removed')) setTimeout(function () { toast('你已離開遊戲，請重新選擇角色加入'); }, 300);
      } else toast('連線失敗，請稍後再試');
    });
  }
  WWYF.platform('GET', '/roster').then(function (r) { if (r.host) NATHAN = r.host; return { characters: r.characters }; }).catch(function () {
    return fetch('../shared/characters/characters.json?v=' + V, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  })
    .then(function (data) {
      list = (data && data.characters || []).filter(function (c) { return c && c.id; });
      list.forEach(function (c) { byId[c.id] = c; });
      if (!list.length) return;
      list.sort(function (a, b) {
        if (a.id === NATHAN) return -1; if (b.id === NATHAN) return 1;
        return String(a.name || '').toLowerCase().localeCompare(String(b.name || '').toLowerCase());
      });
      var me = window.WWYF && WWYF.getPlayer();
      var saved = (me && me.characterId) || load(), i = -1;
      for (var k = 0; k < list.length; k++) if (list[k].id === saved && saved !== NATHAN) { i = k; break; }
      if (i < 0) { i = freeFrom(0, 1); if (i < 0) i = 0; }
      sel = i; page = Math.floor(sel / PER_PAGE);
      renderThumbs(0);
      renderHero(false);
      bind();
      lobbyP.then(function () { applyTaken(Object.keys(taken)); });
    })
    .catch(function (err) { console.error('roster', err); });
})();
