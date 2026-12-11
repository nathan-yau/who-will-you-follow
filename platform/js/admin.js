/* Platform admin (遊戲之夜): login (one host PIN for every game), tonight's game (tap, tap again to confirm),
   players of the night, shared character roster (add with picture / rename / remove / restore / new picture). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TKEY = 'wwyf.admin';
  var games = [], night = null, roster = [], players = [], confirmAt = {}, polling = 0;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function token() { try { return localStorage.getItem(TKEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { if (t) localStorage.setItem(TKEY, t); else localStorage.removeItem(TKEY); } catch (e) {} }
  function img(c, f) {
    if (window.WWYF && WWYF.charImg) return WWYF.charImg(c.id || c, f || 'stale1', typeof c === 'object' ? c : null);
    return '../shared/characters/' + encodeURIComponent(c.id || c) + '/' + (f || 'stale1') + '.webp?v=' + (c.custom ? 'c' + (c.v || 1) : 6);
  }
  function msg(id, t, err) { var e = $(id); e.textContent = t; e.classList.toggle('is-err', !!err); }
  function A(method, path, data) {
    return WWYF.platformAdmin(method, path, data).catch(function (e) { if (e.status === 401) { setToken(''); showLogin(); } throw e; });
  }
  /* two-tap confirm: first tap arms the button for 3 s */
  function armed(key, el) {
    var t = Date.now();
    if (confirmAt[key] && t - confirmAt[key] < 3000) { delete confirmAt[key]; return true; }
    confirmAt[key] = t; if (el) el.classList.add('is-confirm');
    setTimeout(function () { if (confirmAt[key] === t) { delete confirmAt[key]; renderAll(); } }, 3000);
    return false;
  }

  function showLogin() { $('login').hidden = false; $('app').hidden = true; $('topRight').hidden = true; clearInterval(polling); polling = 0; }
  function showApp() { $('login').hidden = true; $('app').hidden = false; $('topRight').hidden = false; load(); if (!polling) polling = setInterval(function () { if (!document.hidden) loadPlayers(); }, 4000); }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginBtn').disabled = true; msg('loginErr', '');
    WWYF.platform('POST', '/admin/login', { password: $('pw').value }).then(function (r) { setToken(r.token); $('pw').value = ''; showApp(); })
      .catch(function (er) { msg('loginErr', er.message || '登入失敗', true); }).then(function () { $('loginBtn').disabled = false; });
  });
  $('logout').addEventListener('click', function () { setToken(''); showLogin(); });

  /* ---------- tonight's game ---------- */
  function renderGames() {
    $('games').innerHTML = games.map(function (g) {
      var on = night && night.active === g.id, conf = !!confirmAt['g:' + g.id];
      return '<div class="game' + (on ? ' is-on' : '') + (conf ? ' is-confirm' : '') + '" data-game="' + esc(g.id) + '" role="button" tabindex="0">' +
        '<span class="game__main"><span class="game__name">' + esc(g.name) + '</span><span class="game__meta">' + esc(g.players.best || (g.players.min + '–' + g.players.max)) + ' 人 · 約 ' + g.durationMin + ' 分鐘 · 主題 ' + esc(g.theme) + (g.usesPhones === false ? ' · 唔使手機' : '') + '</span>' +
        '<span class="game__links"><a href="' + esc(g.base + g.entry.admin) + '">控制台 ›</a><a href="' + esc(g.base + g.entry.tv) + '" target="_blank" rel="noopener">TV</a></span></span>' +
        (on ? '<span class="game__tag">進行中</span>' : conf ? '<span class="game__tag">再撳一次切換</span>' : '') + '</div>';
    }).join('');
  }
  $('games').addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var el = e.target.closest('.game'); if (!el) return;
    var id = el.getAttribute('data-game');
    if (night && night.active === id) return;
    if (!armed('g:' + id)) { renderGames(); return; }
    A('POST', 'night', { game: id }).then(function (r) { night = r.night; renderGames(); msg('nightMsg', '已切換：TV 同手機會喺幾秒內轉去新遊戲'); })
      .catch(function (er) { msg('nightMsg', er.message, true); });
  });

  /* ---------- players of the night ---------- */
  function charOf(id) { for (var i = 0; i < roster.length; i++) if (roster[i].id === id) return roster[i]; return { id: id, name: id }; }
  function renderPlayers() {
    $('joined').textContent = players.length; $('pCount').textContent = players.length;
    $('players').innerHTML = players.map(function (p) {
      var c = charOf(p.characterId), conf = !!confirmAt['k:' + p.id];
      return '<div class="tile"><i class="' + (p.online ? 'on' : '') + '"></i><img src="' + esc(img(c)) + '" alt="" /><span>' + esc(c.name) + '</span>' +
        '<button class="x' + (conf ? ' is-confirm' : '') + '" type="button" data-kick="' + esc(p.id) + '" aria-label="移除 ' + esc(c.name) + '">' + (conf ? '移除?' : '✕') + '</button></div>';
    }).join('') || '<p class="hint">未有玩家加入。</p>';
  }
  $('players').addEventListener('click', function (e) {
    var b = e.target.closest('[data-kick]'); if (!b) return;
    var id = b.getAttribute('data-kick');
    if (!armed('k:' + id)) { renderPlayers(); return; }
    A('POST', 'kick', { playerId: id }).then(loadPlayers).catch(function () {});
  });
  $('clearNight').addEventListener('click', function () {
    var b = $('clearNight');
    if (!armed('clear', b)) { b.textContent = '確認清除？'; return; }
    A('POST', 'clear').then(function () { loadPlayers(); }).catch(function () {});
  });

  /* ---------- character roster ---------- */
  var editing = null;
  function renderChars() {
    var live = roster.filter(function (c) { return !c.removed; }).length;
    $('cCount').textContent = live;
    $('chars').innerHTML = roster.map(function (c) {
      var host = c.id === 'character_01', conf = !!confirmAt['r:' + c.id];
      return '<div class="ch' + (c.removed ? ' is-off' : '') + '" data-id="' + esc(c.id) + '"><img src="' + esc(img(c)) + '" alt="" />' +
        '<div class="ch__main">' + (editing === c.id ? '<input class="input ch__name is-edit" id="renameIn" maxlength="24" value="' + esc(c.name) + '" />' : '<button class="ch__name" type="button" data-act="rename">' + esc(c.name) + '</button>') +
        '<span class="ch__tag">' + (host ? '主持人 · 唔可以揀' : c.custom ? '自己加入' : '原有角色') + (c.removed ? ' · 已移除' : '') + '</span>' +
        '<div class="ch__btns"><button class="chip" type="button" data-act="rename">改名</button>' +
        (c.custom ? '<button class="chip" type="button" data-act="image">換圖</button>' : '') +
        (host ? '' : c.removed ? '<button class="chip" type="button" data-act="restore">恢復</button>' : '<button class="chip chip--danger' + (conf ? ' is-confirm' : '') + '" type="button" data-act="remove">' + (conf ? '確認移除' : '移除') + '</button>') +
        '</div></div></div>';
    }).join('');
    var inp = $('renameIn');
    if (inp) { inp.focus(); inp.select(); }
  }
  function saveRename() {
    var inp = $('renameIn'); if (!inp || !editing) return;
    var id = editing, name = inp.value.trim(); editing = null;
    var c = charOf(id);
    if (!name || name === c.name) { renderChars(); return; }
    A('POST', 'character-rename', { id: id, name: name }).then(function (r) { roster = r.roster; renderChars(); msg('charMsg', '已改名：' + name); })
      .catch(function (er) { renderChars(); msg('charMsg', er.message, true); });
  }
  $('chars').addEventListener('keydown', function (e) { if (e.target.id === 'renameIn') { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') { editing = null; renderChars(); } } });
  $('chars').addEventListener('focusout', function (e) { if (e.target.id === 'renameIn') saveRename(); });
  $('chars').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var id = b.closest('.ch').getAttribute('data-id'), act = b.getAttribute('data-act');
    if (act === 'rename') { editing = id; renderChars(); return; }
    if (act === 'remove') {
      if (!armed('r:' + id)) { renderChars(); return; }
      A('POST', 'character-remove', { id: id }).then(function (r) { roster = r.roster; renderChars(); msg('charMsg', '已移除（已經用緊嘅玩家可以繼續用）'); }).catch(function (er) { msg('charMsg', er.message, true); });
    }
    if (act === 'restore') A('POST', 'character-restore', { id: id }).then(function (r) { roster = r.roster; renderChars(); }).catch(function (er) { msg('charMsg', er.message, true); });
    if (act === 'image') pickImage(function (data) {
      A('POST', 'character-image', { id: id, image: data }).then(function (r) { roster = r.roster; renderChars(); msg('charMsg', '已更換圖片'); }).catch(function (er) { msg('charMsg', er.message, true); });
    });
  });
  /* picture -> fit inside 512 x 512 (never cropped, transparency kept) -> webp (png fallback) data URL */
  function shrink(file) {
    return new Promise(function (res, rej) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return rej(new Error('請揀 PNG、JPG 或 WebP 圖片'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight));
        var w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(im, 0, 0, w, h);
        URL.revokeObjectURL(url);
        var d = cv.toDataURL('image/webp', 0.86);
        if (d.indexOf('data:image/webp') !== 0) d = cv.toDataURL('image/png');
        if (d.length * 0.75 > 400 * 1024) d = cv.toDataURL('image/webp', 0.6);
        res(d);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('讀唔到呢張圖片')); };
      im.src = url;
    });
  }
  function pickImage(cb) {
    var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp';
    f.onchange = function () { if (f.files[0]) shrink(f.files[0]).then(cb).catch(function (er) { msg('charMsg', er.message, true); }); };
    f.click();
  }
  var addData = '';
  $('addFile').addEventListener('change', function () {
    var f = $('addFile').files[0]; if (!f) return;
    shrink(f).then(function (d) { addData = d; $('addPrev').src = d; $('addPrev').hidden = false; $('addPicTxt').hidden = true; }).catch(function (er) { msg('charMsg', er.message, true); });
  });
  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('addName').value.trim();
    if (!addData) { msg('charMsg', '請先揀一張圖片', true); return; }
    if (!name) { msg('charMsg', '請輸入角色名稱', true); return; }
    $('addBtn').disabled = true;
    A('POST', 'character-add', { name: name, image: addData }).then(function (r) {
      roster = r.roster; addData = ''; $('addName').value = ''; $('addFile').value = ''; $('addPrev').hidden = true; $('addPicTxt').hidden = false;
      renderChars(); renderPlayers(); msg('charMsg', '已加入「' + name + '」，所有遊戲嘅角色選擇頁都會見到');
    }).catch(function (er) { msg('charMsg', er.message, true); }).then(function () { $('addBtn').disabled = false; });
  });

  /* ---------- folding sections ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fold]'); if (!b) return;
    var open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open)); $('fold-' + b.getAttribute('data-fold')).hidden = !open;
  });

  function renderAll() { renderGames(); renderPlayers(); renderChars(); var b = $('clearNight'); if (!confirmAt.clear) { b.textContent = '新的一晚'; b.classList.remove('is-confirm'); } }
  function loadPlayers() { return A('GET', 'players').then(function (r) { players = r.players; renderPlayers(); }).catch(function () {}); }
  function load() {
    Promise.all([GameNight.games(), WWYF.platform('GET', '/night'), A('GET', 'roster'), A('GET', 'players')]).then(function (r) {
      games = r[0]; night = r[1].night; roster = r[2].characters; players = r[3].players; renderAll();
    }).catch(function () {});
  }
  if (token()) showApp(); else showLogin();
})();
