/* The public front door never boots the original group or requests a directory.
   A personal link or QR goes straight to the group hub instead. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const home = $('home');
  if (!home || document.documentElement.dataset.gnRole !== 'home') return;

  const icons = {
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    next: 'm9 6 6 6-6 6',
    plus: 'M4 12h16M12 4v16',
    close: 'M6 6l12 12M6 18 18 6',
    recent: 'M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4 0v4l3.5 2'
  };
  const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[name] + '"/></svg>';

  // Only fixed labels and our own SVG paths are rendered here. Group data below
  // is local to this device and is inserted as text.
  home.innerHTML = `
    <header class="home-hero">
      <h1><i class="gn-spark-l" aria-hidden="true"></i>同樂場<i class="gn-spark-r" aria-hidden="true"></i></h1>
      <p>叫齊朋友，一齊玩！</p>
    </header>
    <div class="home-body">
      <section class="home-card" aria-labelledby="joinTitle">
        <h2 id="joinTitle"><i data-gn-art="mark" aria-hidden="true"></i>加入群組</h2>
        <form id="homeJoin" novalidate>
          <label for="groupCode">輸入主持人提供的 8 位群組碼</label>
          <input id="groupCode" type="text" autocomplete="off" autocorrect="off" autocapitalize="none"
            enterkeyhint="go" spellcheck="false" required placeholder="英文字母或數字" aria-describedby="entryError" />
          <p id="entryError" role="alert"></p>
          <button id="joinGame" class="home-action" type="submit">加入遊戲 ${icon('arrow')}</button>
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
        <a id="legacyGroup">原有群組</a>
        <a id="hostAccess">主持人與 TV</a>
        <a id="systemLogin">總管理員</a>
      </nav>
    </div>
  `;

  const system = new URL('system/', GameGroup.root).href;
  $('createGroup').href = system + '#create';
  $('hostAccess').href = system;
  $('systemLogin').href = system + '#login';
  $('legacyGroup').href = GameGroup.link('default', 'phone');

  const input = $('groupCode');
  const button = $('joinGame');
  const error = $('entryError');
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

  async function enter(code) {
    if (checking) return;
    if (!/^[a-z0-9]{8}$/.test(code)) {
      feedback('請輸入 8 位英文字母或數字。');
      input.focus();
      return;
    }
    input.value = code;
    feedback('');
    checking = input.readOnly = button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(WWYF.root + '/groups/' + code + '/platform/night', {
        cache: 'no-store', credentials: 'omit', signal: controller.signal
      });
      if (response.status === 404) return feedback('找不到群組，請核對群組碼。');
      if (response.status === 403) return feedback('此群組已停用，請聯絡主持人。');
      if (!response.ok) throw new Error('unavailable');
      const { night } = await response.json();
      if (night?.group?.code !== code) throw new Error('invalid group');
      location.assign(GameGroup.link(code, 'phone'));
    } catch (_) {
      feedback('暫時未能連線，請稍後再試。');
    } finally {
      clearTimeout(timer);
      checking = input.readOnly = button.disabled = false;
      button.removeAttribute('aria-busy');
      if (error.textContent) input.focus();
    }
  }

  $('homeJoin').onsubmit = event => {
    event.preventDefault();
    enter(codeFrom(input.value));
  };

  function renderRecent() {
    const groups = GameGroup.recent().filter(group => group.code !== 'default');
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
  window.addEventListener('pageshow', e => { if (e.persisted) renderRecent(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderRecent(); });
})();
