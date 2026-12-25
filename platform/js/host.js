/* Shared host navigation. The game owns its controls and state. Switching views
   only hides their containing panels, so inputs, timers and game requests survive. */
(function () {
  'use strict';
  var paths = {
    home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
    play: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z M10 8.5v7l5-3.5Z',
    gift: 'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C11 1 4 1 5 5Q5 8 12 8C13 1 20 1 19 5Q19 8 12 8Z',
    users: 'M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M16 4a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v1',
    settings: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m-6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    list: 'M4 6h.1M4 12h.1M4 18h.1M9 6h12M9 12h12M9 18h12',
    flag: 'M5 21V4c5-4 9 4 15 0v11c-6 4-10-4-15 0',
    tv: 'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM8 21h8m-4-4v4',
    chart: 'M4 20h17M5 16v-4m7 4V4m7 12V8',
    grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z',
    trophy: 'M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v6m-4 0h8',
    edit: 'm4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1ZM14 5l5 5',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18m0 4v5l4 2',
    cards: 'M3 14 2 6l11-3 1 4M6 8h15v13H6Zm4 4h7m-7 5h4',
    ballot: 'm8 6 3 3 6-6M7 9H5l-3 5v6h20v-6l-3-5h-2M2 14h20',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M9 9c0-4 6-4 6 0 0 3-3 2-3 5m0 3v.1',
    paw: 'M5 17q0-2 4-6a4 4 0 0 1 6 0q4 4 4 6c0 6-5 3-7 3s-7 3-7-3ZM2 9a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0m5-4a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0m7 0a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0m5 4a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0',
    game: 'M7 5h10c4 0 5 9 5 12s-2 4-4 2l-3-3H9l-3 3c-2 2-4 1-4-2S3 5 7 5Zm-2 6h5M7.5 8.5v5M15 12h.1M18 10h.1',
    back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', arrow: 'M4 12h16m-6-6 6 6-6 6',
    external: 'M6 18 18 6M7 6h11v11', more: 'M5 12h.2m6.8 0h.2m6.8 0h.2',
    photo: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm-2 13 5-4 4 4 5-6 4 4M8 8h.1',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5', close: 'M6 6l12 12M6 18 18 6',
    reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8', plus: 'M5 12h14M12 5v14'
  };
  function icon(name) {
    return '<svg class="host-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      (name === 'more' ? 3.6 : 1.85) + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + (paths[name] || paths.grid) + '"/></svg>';
  }
  function mount(options) {
    var root = document.getElementById(options.root), pages = root.querySelectorAll('[data-host-page]');
    var nav = document.createElement('nav'), active;
    var buttons = new Map();
    nav.className = 'host-nav';
    nav.setAttribute('aria-label', '主持人導覽');
    options.tabs.forEach(function (tab) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.hostGo = tab.id;
      b.innerHTML = icon(tab.icon);
      b.appendChild(document.createTextNode(tab.label));
      buttons.set(tab.id, b);
      nav.appendChild(b);
    });
    root.classList.add('host-workspace');
    root.appendChild(nav);
    root.querySelectorAll('[data-host-icon]').forEach(function (n) { n.innerHTML = icon(n.dataset.hostIcon); });
    var back = document.querySelector('.top__back:not(.top__tv)');
    if (back) {
      // A host can prepare other games, but the projection follows only the active one.
      var notice = document.createElement('a');
      notice.href = GameGroup.url(back.href + '#games');
      notice.id = 'inactive';
      notice.className = 'host-inactive';
      notice.hidden = true;
      notice.innerHTML = '此遊戲未啟用，前往總控制台切換' + icon('next');
      root.prepend(notice);
      GameNight.onChange(function (night) {
        notice.hidden = night.active === document.documentElement.dataset.gnGame;
      });
      // Keep the group visible even in compact game-specific consoles.
      if (GameGroup.scoped) {
        var heading = document.querySelector('.top h1'), caption = document.createElement('small');
        var originalTitle = document.title;
        caption.className = 'host-group-name';
        heading.prepend(caption);
        var username = document.querySelector('#loginForm [name="username"]');
        if (username) username.value = GameGroup.code;
        GameNight.onChange(function (night) {
          caption.textContent = night.group.name;
          heading.title = night.group.name + ' · ' + GameGroup.code;
          document.title = night.group.name + ' · ' + originalTitle;
        });
      }
      back.setAttribute('aria-label', '返回總控制台');
      back.innerHTML = icon('back') + '<span>總控制台</span>';
    }
    function go(id) {
      if (!buttons.has(id)) return;
      var previous = active;
      var focused = document.activeElement.closest('[data-host-page]');
      active = id;
      root.dataset.hostView = id;
      pages.forEach(function (p) { p.hidden = p.dataset.hostPage !== id; });
      buttons.forEach(function (b, key) {
        if (id === key) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
      if (previous !== undefined) {
        // Replace only the fragment. Browser Back still returns to the general admin.
        try { history.replaceState(history.state, '', '#' + id); } catch (e) {}
        window.scrollTo(0, 0);
        if (focused && focused.hidden) buttons.get(id).focus({ preventScroll: true });
      }
      if (options.onChange && previous !== id) options.onChange(id, previous);
    }
    root.addEventListener('click', function (event) {
      var b = event.target.closest('[data-host-go]');
      if (b && !b.disabled) go(b.dataset.hostGo);
    });
    function fromLocation() {
      var hash = location.hash.slice(1);
      go(buttons.has(hash) ? hash : options.defaultTab || options.tabs[0].id);
    }
    window.addEventListener('hashchange', fromLocation);
    fromLocation();
    return { go: go, get active() { return active; } };
  }
  // The same group or system credentials work on every host page.
  function bindLogin(onSuccess) {
    const form = document.getElementById('loginForm'), input = document.getElementById('pw');
    const button = document.getElementById('loginBtn'), error = document.getElementById('loginErr');
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      error.textContent = '';
      try {
        const result = await GameAPI.platform('POST', '/admin/login', { password: input.value });
        GameGroup.setAdminToken(result.token);
        input.value = '';
      } catch (err) {
        error.textContent = err.status === 401 ? '密碼錯誤，請再試一次' : err.message || '登入失敗';
        input.select();
        return;
      } finally {
        button.disabled = false;
      }
      onSuccess();
    });
  }
  window.HostUI = { mount: mount, icon: icon, bindLogin: bindLogin };
})();
