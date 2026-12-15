/* Group selection belongs to the URL, never to a browser-wide "active group".
   Resolve the site root from this script so subdirectory deployments work too. */
(function () {
  'use strict';
  var root = new URL('../../', document.currentScript.src);
  var system = new URL('system/', root);
  function systemPage(u) {
    return u.origin === system.origin &&
      (u.pathname === system.pathname.slice(0, -1) || u.pathname.startsWith(system.pathname));
  }
  var el = document.documentElement;
  var role = el.dataset.gnRole;
  var params = new URLSearchParams(location.search);
  var code = systemPage(location) || !params.has('g') ? null : params.get('g').toLowerCase();
  if (code === 'default') code = null;
  var scoped = code !== null, redirect;
  // Old bookmarks need a new group choice. Close the client before any
  // game scripts can fetch a night or consult an old unscoped login.
  if (!scoped && !['home', 'system', 'app'].includes(role)) {
    redirect = ['admin', 'tv', 'tv-shell'].includes(role) ? system.href : root.href;
  }
  var closed = !!redirect;

  // Every shared link names a group explicitly, with no session data.
  var roles = { phone: '', tv: 'tv/', admin: 'admin/' };
  function validCode(value) { return typeof value === 'string' && /^[a-z0-9]{8}$/.test(value); }
  function link(group, role) {
    if (!Object.hasOwn(roles, role) || !validCode(group)) throw new Error('無效的群組連結');
    var u = new URL(roles[role], root);
    u.searchParams.set('g', group);
    return u.href;
  }
  var recentKey = 'tl.recent';
  function recent() {
    try {
      var entries = JSON.parse(localStorage.getItem(recentKey) || '[]');
      return entries.filter(function (g) {
        return g && validCode(g.code) && typeof g.name === 'string' && g.name.trim();
      }).slice(0, 6).map(function (g) { return { code: g.code, name: g.name.slice(0, 32) }; });
    } catch (e) { return []; }
  }
  function storeRecent(list) {
    try { localStorage.setItem(recentKey, JSON.stringify(list.slice(0, 6))); } catch (e) {}
  }
  function forget(group) {
    storeRecent(recent().filter(function (g) { return g.code !== group; }));
  }
  function remember(group) {
    if (!group || !validCode(group.code) || typeof group.name !== 'string' || !group.name.trim()) return;
    // Visiting a group's admin as a system operator should not add that group
    // to the device owner's public shortcuts.
    try { if (sessionStorage.getItem('tl.system')) return; } catch (e) { return; }
    var entries = recent().filter(function (g) { return g.code !== group.code; });
    entries.unshift({ code: group.code, name: group.name.slice(0, 32) });
    storeRecent(entries);
  }

  function url(path) {
    if (redirect) return redirect;
    var target = new URL(path, document.baseURI);
    if (scoped && target.origin === location.origin && !systemPage(target)) target.searchParams.set('g', code);
    return target.href;
  }
  function key(name, group) {
    if (group === undefined) group = code;
    return 'tl.' + (group || 'public') + '.' + name;
  }
  function apiRoot(base) {
    base = (base || '/api').replace(/\/+$/, '');
    return scoped ? base + '/groups/' + encodeURIComponent(code) : base;
  }

  function adminToken() {
    if (!scoped || closed) return '';
    try { return sessionStorage.getItem('tl.system') || localStorage.getItem(key('wwyf.admin')) || ''; }
    catch (e) { return ''; }
  }
  function setAdminToken(token) {
    if (!scoped || closed) return;
    try {
      if (token) localStorage.setItem(key('wwyf.admin'), token);
      else {
        sessionStorage.removeItem('tl.system');
        localStorage.removeItem(key('wwyf.admin'));
      }
    } catch (e) {}
  }
  // A system session can expire while the group's own session is still valid.
  // Only retry with the existing local session, never a subsequent login.
  function adminFallback(token) {
    if (!scoped || closed) return '';
    try {
      if (token && token === sessionStorage.getItem('tl.system')) return localStorage.getItem(key('wwyf.admin'));
    } catch (e) {}
    return '';
  }
  // A late 401 must not clear a replacement token issued in the meantime.
  function rejectAdminToken(token) {
    if (!scoped || closed) return '';
    try {
      if (token === sessionStorage.getItem('tl.system')) sessionStorage.removeItem('tl.system');
      if (token === localStorage.getItem(key('wwyf.admin'))) localStorage.removeItem(key('wwyf.admin'));
    } catch (e) {}
    return adminToken();
  }

  // Generated in the browser. No group links are sent to an external QR service.
  function qr(link) {
    var image = window.qrcode(0, 'M');
    image.addData(String(link));
    image.make();
    return image.createDataURL(8, 32);
  }
  function joinQR() {
    return qr(link(code, 'phone'));
  }

  function status(message) {
    if (message) el.dataset.tlStatus = message;
    else delete el.dataset.tlStatus;
    if (document.body) document.body.inert = !!message;
  }
  function close(reason) {
    if (closed) return;
    closed = true;
    // Modal dialogs render above the page, even when the rest of the UI is inert.
    document.querySelectorAll('dialog[open]').forEach(function (dialog) { dialog.close(); });
    var message = reason === 'group_disabled' ? '此群組已停用，請聯絡主持人。' : '找不到這個群組，請向主持人索取最新連結。';
    document.title = '同樂場 · 群組未能開啟';
    status(message);
  }
  function restart() {
    if (closed) return;
    closed = true;
    status('正在載入新活動…');
    location.reload();
  }
  function show(group) {
    if (!scoped || closed) return;
    status('');
    if (group && group.code === code && !['tv','app'].includes(el.dataset.gnRole)) remember(group);
    document.querySelectorAll('[data-tl-name]').forEach(function (node) {
      node.textContent = group.name;
      node.hidden = false;
    });
  }
  function loading() {
    if (!closed && el.dataset.tlStatus) status('暫時未能連線，正在重試…');
  }
  function passwordError(value) {
    if (/^[0-9]{4}$/.test(value) || (value.trim().length >= 8 && value.length <= 64)) return '';
    return '請使用 4 位數字 PIN，或 8 至 64 字的密碼（首尾空格不計入最短長度）。';
  }

  // A numeric keypad must not prevent hosts from entering an existing text password.
  function groupKeyboard(form) {
    var fields = form.querySelectorAll('input[type="password"]');
    var numeric = window.matchMedia('(any-pointer: coarse)').matches;
    function apply() {
      fields.forEach(function (input) { input.inputMode = numeric ? 'numeric' : 'text'; });
    }
    apply();
    if (!numeric) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet group-keyboard';
    button.textContent = '改用文字鍵盤';
    button.onclick = function () {
      numeric = !numeric;
      apply();
      button.textContent = numeric ? '改用文字鍵盤' : '改用數字鍵盤';
      var next = Array.from(fields).find(function (field) { return !field.value; });
      (next || fields[0]).focus();
    };
    form.prepend(button);
  }

  window.GameGroup = {
    passwordError: passwordError,
    recentKey: recentKey, clearRecent: function () { storeRecent([]); },
    root: root.href, link: link, remember: remember, forget: forget, recent: recent,
    code: code, scoped: scoped, url: url, key: key, apiRoot: apiRoot,
    adminToken: adminToken, setAdminToken: setAdminToken,
    adminFallback: adminFallback, rejectAdminToken: rejectAdminToken,
    qr: qr, joinQR: joinQR, show: show, close: close, loading: loading, restart: restart,
    get closed() { return closed; }
  };
  if (redirect) {
    el.hidden = true;
    location.replace(redirect);
    return;
  }
  if (scoped) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.setAttribute('blocking', 'render');
    css.href = new URL('platform/css/group.css?v=2', root).href;
    document.head.appendChild(css);
    status('正在連接群組…');
    if (!validCode(code)) close('unknown_group');
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (el.dataset.tlStatus) document.body.inert = true;
    if (closed) return;
    if (systemPage(location)) document.querySelectorAll('#passwordFields').forEach(groupKeyboard);
    if (scoped) {
      document.querySelectorAll('a[href]').forEach(function (a) {
        if (a.getAttribute('href').startsWith('#') || a.hasAttribute('download')) return;
        if (a.origin === location.origin && !systemPage(a)) a.href = url(a.href);
      });
      document.querySelectorAll('#loginForm, #changePassword').forEach(groupKeyboard);
    }
    document.querySelectorAll('img[data-tl-join-qr]').forEach(function (img) { img.src = joinQR(); });
  });
})();
