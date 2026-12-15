/* The public front door loads the group picker only on demand.
   A personal link or QR goes straight to the group hub instead. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const home = $('home');
  if (!home || document.documentElement.dataset.gnRole !== 'home') return;

  const icons = {
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    next: 'm9 6 6 6-6 6',
    group: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM17 5a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    refresh: 'M20 10a8 8 0 1 0-.7 6M20 4v6h-6',
    plus: 'M4 12h16M12 4v16',
    close: 'M6 6l12 12M6 18 18 6',
    recent: 'M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4 0v4l3.5 2'
  };
  const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[name] + '"/></svg>';

  // Only fixed labels and our own SVG paths are rendered here. Group data
  // from the server and from local history is inserted as text.
  home.innerHTML = `
    <header class="home-hero">
      <h1><i class="gn-spark-l" aria-hidden="true"></i>同樂場<i class="gn-spark-r" aria-hidden="true"></i></h1>
      <p>叫齊朋友，一齊玩！</p>
    </header>
    <div class="home-body">
      <section class="home-card" aria-labelledby="joinTitle">
        <h2 id="joinTitle"><i data-gn-art="mark" aria-hidden="true"></i>加入群組</h2>
        <button type="button" class="home-action" id="browseGroups" aria-haspopup="dialog" aria-controls="groupPicker">
          ${icon('group')} 選擇現有群組 ${icon('next')}
        </button>
        <form id="homeJoin" novalidate>
          <label for="groupCode">或輸入群組碼</label>
          <div class="code-row">
            <input id="groupCode" type="text" autocomplete="off" autocorrect="off" autocapitalize="none"
              enterkeyhint="go" spellcheck="false" required placeholder="8 位群組碼或邀請連結" aria-describedby="entryError" />
            <button id="joinGame" class="home-action" type="submit">加入 ${icon('arrow')}</button>
          </div>
          <p id="entryError" role="alert"></p>
        </form>
        <a id="createGroup" class="home-action">${icon('plus')} 建立群組</a>
        <section id="recentPanel" aria-labelledby="recentTitle" hidden>
          <div class="recent-head">
            <h3 id="recentTitle">${icon('recent')} 最近使用的群組</h3>
            <button id="clearRecent" type="button" title="清除此裝置上的最近紀錄">清空紀錄</button>
          </div>
          <ul id="recentGroups"></ul>
          <button id="moreRecent" type="button" aria-controls="recentGroups" hidden></button>
        </section>
      </section>
      <nav aria-label="其他入口">
        <a id="hostAccess">主持人與 TV</a>
        <a id="systemLogin">總管理員</a>
      </nav>
    </div>
    <dialog id="groupPicker" aria-labelledby="pickerTitle">
      <header>
        <h2 id="pickerTitle">${icon('group')} 選擇群組</h2>
        <button id="closePicker" type="button" aria-label="關閉" autofocus>${icon('close')}</button>
      </header>
      <label class="group-search">
        ${icon('search')}
        <input type="search" id="groupSearch" placeholder="搜尋群組名稱或群組碼" aria-label="搜尋群組名稱或群組碼"
          autocomplete="off" spellcheck="false" autocapitalize="none" aria-controls="joinableGroups" />
      </label>
      <div class="picker-tools">
        <p id="pickerStatus" role="status"></p>
        <button id="reloadGroups" type="button">${icon('refresh')} 重新整理</button>
      </div>
      <ul id="joinableGroups" aria-label="可加入的群組"></ul>
    </dialog>
  `;

  const system = new URL('system/', GameGroup.root).href;
  $('createGroup').href = system + '#create';
  $('hostAccess').href = system;
  $('systemLogin').href = system + '#login';

  const input = $('groupCode');
  const button = $('joinGame');
  const error = $('entryError');
  const picker = $('groupPicker');
  const search = $('groupSearch');
  const results = $('joinableGroups');
  const status = $('pickerStatus');
  const refresh = $('reloadGroups');
  let groups = [], directoryRequest, joinRequest;
  let checking = false, expanded = false;

  function feedback(message) {
    error.textContent = message;
    input.setAttribute('aria-invalid', String(!!message));
  }
  input.oninput = () => feedback('');

  // A pasted invite is just an alternative way to supply the code.
  // Navigation always uses a locally constructed link.
  function codeFrom(value) {
    const text = value.trim();
    try {
      const url = new URL(text);
      if (url.origin === location.origin) return (url.searchParams.get('g') || '').toLowerCase();
    } catch (_) { /* plain group code */ }
    return text.toLowerCase();
  }

  async function enter(code, fromPicker = false) {
    if (checking) return;
    if (!/^[a-z0-9]{8}$/.test(code)) {
      feedback('請輸入 8 位英文字母或數字。');
      input.focus();
      return;
    }
    if (!fromPicker) input.value = code;
    feedback('');
    checking = input.readOnly = button.disabled = $('browseGroups').disabled = true;
    button.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    if (fromPicker) {
      joinRequest = controller;
      status.textContent = '正在加入…';
      results.setAttribute('aria-busy', 'true');
      search.readOnly = refresh.disabled = true;
    }
    const report = message => {
      if (fromPicker) status.textContent = message;
      else feedback(message);
    };
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(WWYF.root + '/groups/' + code + '/platform/night', {
        cache: 'no-store', credentials: 'omit', signal: controller.signal
      });
      if (response.status === 404 || response.status === 403) {
        if (fromPicker) {
          groups = groups.filter(g => g.code !== code);
          renderGroups();
        }
        return report(response.status === 403 ? '此群組已停用，請聯絡主持人。' : '找不到群組，請核對群組碼。');
      }
      if (!response.ok) throw new Error('unavailable');
      const { night } = await response.json();
      if (night?.group?.code !== code) throw new Error('invalid group');
      if (!controller.signal.aborted && (!fromPicker || picker.open)) location.assign(GameGroup.link(code, 'phone'));
    } catch (_) {
      report('暫時未能連線，請稍後再試。');
    } finally {
      clearTimeout(timer);
      joinRequest = null;
      checking = input.readOnly = button.disabled = $('browseGroups').disabled = false;
      button.removeAttribute('aria-busy');
      if (fromPicker) {
        search.readOnly = refresh.disabled = false;
        results.removeAttribute('aria-busy');
      }
      if (error.textContent) input.focus();
    }
  }

  $('homeJoin').onsubmit = event => {
    event.preventDefault();
    enter(codeFrom(input.value));
  };

  function renderGroups() {
    const query = search.value.trim().toLowerCase();
    const matches = groups.filter(g => g.name.toLowerCase().includes(query) || g.code.includes(query));
    status.textContent = matches.length ? '可加入的群組（' + matches.length + '）'
      : query ? '找不到相符的群組' : '暫時沒有可加入的群組';
    results.replaceChildren();
    results.scrollTop = 0;
    for (const { code, name } of matches) {
      const row = document.createElement('li');
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.innerHTML = '<img alt="" loading="lazy" width="44" height="44"><span><strong dir="auto"></strong><small></small></span>' + icon('next');
      // Keep a group's illustration stable as the list is searched or reordered.
      const animal = String(2 + parseInt(code, 36) % 59).padStart(2, '0');
      choose.querySelector('img').src = WWYF.iconUrl('auto', animal);
      choose.querySelector('strong').textContent = name;
      choose.querySelector('small').textContent = code;
      choose.onclick = () => enter(code, true);
      row.append(choose);
      results.append(row);
    }
  }

  async function loadGroups() {
    if (directoryRequest || checking) return;
    const controller = new AbortController();
    directoryRequest = controller;
    const timer = setTimeout(() => controller.abort(), 10000);
    refresh.disabled = true;
    search.readOnly = true;
    results.replaceChildren();
    status.textContent = '正在載入群組…';
    try {
      const response = await fetch(WWYF.root + '/system/joinable', {
        cache: 'no-store', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) throw new Error('unavailable');
      const data = await response.json();
      if (directoryRequest !== controller) return;
      groups = data.groups.filter(g => g && typeof g.name === 'string' && g.name.trim() &&
        typeof g.code === 'string' && /^[a-z0-9]{8}$/.test(g.code));
      renderGroups();
      search.readOnly = false;
    } catch (_) {
      if (directoryRequest === controller) status.textContent = '未能載入，請再試。';
    } finally {
      clearTimeout(timer);
      if (directoryRequest === controller) {
        directoryRequest = null;
        refresh.disabled = false;
      }
    }
  }
  $('browseGroups').onclick = () => {
    search.value = '';
    picker.showModal();
    loadGroups();
  };
  $('closePicker').onclick = () => picker.close();
  picker.onclose = () => {
    if (picker.open) return;
    directoryRequest?.abort();
    directoryRequest = null;
    joinRequest?.abort();
  };
  refresh.onclick = loadGroups;
  search.oninput = renderGroups;

  function renderRecent() {
    const groups = GameGroup.recent();
    const list = $('recentGroups');
    const more = $('moreRecent');
    list.replaceChildren();
    $('recentPanel').hidden = groups.length === 0;
    if (groups.length <= 3) expanded = false;
    more.hidden = groups.length <= 3;
    more.setAttribute('aria-expanded', String(expanded));
    more.textContent = expanded ? '收起' : '查看全部 ' + groups.length + ' 個群組';
    groups.slice(0, expanded ? groups.length : 3).forEach(group => {
      const item = document.createElement('li');
      item.dataset.code = group.code;
      const link = document.createElement('a');
      link.href = GameGroup.link(group.code, 'phone');
      link.innerHTML = '<strong></strong><small></small>' + icon('next');
      link.querySelector('strong').textContent = group.name;
      link.querySelector('small').textContent = group.code;
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        input.value = group.code;
        enter(group.code);
      };
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.title = '從最近使用移除「' + group.name + '」';
      remove.setAttribute('aria-label', remove.title);
      remove.innerHTML = icon('close');
      remove.onclick = () => {
        const next = item.nextElementSibling || item.previousElementSibling;
        GameGroup.forget(group.code);
        renderRecent();
        const row = next && Array.from(list.children).find(li => li.dataset.code === next.dataset.code);
        (row?.querySelector('a') || input).focus();
      };
      item.append(link, remove);
      list.append(item);
    });
  }
  $('clearRecent').onclick = () => {
    if (!window.confirm('清除此裝置的最近紀錄？群組和遊戲進度會保留。')) return;
    GameGroup.clearRecent();
    renderRecent();
    input.focus();
  };
  $('moreRecent').onclick = () => { expanded = !expanded; renderRecent(); };
  renderRecent();
  window.addEventListener('storage', e => { if (!e.key || e.key === GameGroup.recentKey) renderRecent(); });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    renderRecent();
    if (picker.open) loadGroups();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderRecent(); });
})();
