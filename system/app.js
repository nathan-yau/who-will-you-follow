/* Public group directory and platform-wide administration. The system session lives in this tab only. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = { phone: '玩家加入', tv: 'TV 投影', admin: '主持人控制台' };
  const systemKey = 'tl.system', recentKey = 'tl.created';
  const publicSubtitle = $('subtitle').textContent;
  let token = '', groups = [], editing, mode, loading = false;
  let loadId = 0;
  try { token = sessionStorage.getItem(systemKey) || ''; } catch (_) {}

  GameTheme.onChange(pack => { $('mascot').src = GameAPI.iconUrl(pack.iconStyle, '01'); });

  // Do not send a system token on public group creation or login.
  function request(method, path, body, restricted) {
    const headers = restricted ? { 'X-Admin-Token': token } : {};
    return WWYF.requestNs('system', method, path, body, headers);
  }

  function errorText(error) {
    return error.status ? error.message : '未能連線，請檢查網絡後再試。';
  }

  function logout(note) {
    try { sessionStorage.removeItem(systemKey); } catch (_) {}
    token = '';
    groups = [];
    editing = null;
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    $('search').value = '';
    $('saved').textContent = '';
    $('pageError').textContent = note || '';
    showPage();
  }

  function report(error, output) {
    if (token && error.status === 401) logout('總管理員登入已過期，請重新登入。');
    else output.textContent = errorText(error);
  }

  function showPage() {
    const admin = !!token;
    $('openLogin').hidden = $('entry').hidden = admin;
    $('systemLogout').hidden = $('directory').hidden = !admin;
    $('title').textContent = admin ? '總管理員' : '開個群組，一起玩！';
    $('subtitle').textContent = admin ? '可直接進入各群組控制台，管理群組名稱、密碼及使用權限。' : publicSubtitle;
    document.title = (admin ? '總管理員' : '群組入口') + ' · 同樂場';
    if (admin) loadGroups();
    else {
      // Only show shortcuts while the local host session exists. This is never a list of all groups.
      try {
        const saved = JSON.parse(localStorage.getItem(recentKey) || '[]');
        groups = saved.filter(g => /^[a-z0-9]{8}$/.test(g.code) && localStorage.getItem(GameGroup.key('wwyf.admin', g.code)));
      } catch (_) { groups = []; }
      $('directory').hidden = groups.length === 0;
      renderGroups();
    }
  }

  function remember(group, hostToken) {
    // A system administrator must not retain access through a new host session after signing out.
    if (token || !hostToken) return;
    GameGroup.remember(group);
    try {
      localStorage.setItem(GameGroup.key('wwyf.admin', group.code), hostToken);
      groups.unshift({ code: group.code, name: group.name });
      localStorage.setItem(recentKey, JSON.stringify(groups.slice(0, 10)));
      $('directory').hidden = false;
      renderGroups();
    } catch (_) { /* The host can still use the group password. */ }
  }

  async function loadGroups() {
    const session = token, id = ++loadId;
    $('saved').textContent = '';
    $('pageError').textContent = '';
    $('refresh').disabled = loading = true;
    renderGroups();
    try {
      const result = await request('GET', '/groups', null, true);
      if (session === token && id === loadId) groups = result.groups.filter(g => /^[a-z0-9]{8}$/.test(g.code));
    } catch (e) {
      if (session === token && id === loadId) report(e, $('pageError'));
    } finally {
      if (session === token && id === loadId) {
        $('refresh').disabled = loading = false;
        renderGroups();
      }
    }
  }

  function renderGroups() {
    const query = $('search').value.trim().toLowerCase();
    $('listTitle').textContent = token ? '全部群組 · ' + groups.length : '這部裝置建立的群組';
    $('search').hidden = $('refresh').hidden = !token;
    $('groups').replaceChildren();
    groups.forEach(group => {
      if (query && !(group.name + ' ' + group.code).toLowerCase().includes(query)) return;
      const item = $('groupRow').content.firstElementChild.cloneNode(true);
      const action = key => item.querySelector('[data-action="' + key + '"]');
      item.dataset.code = group.code;
      item.querySelector('h3').textContent = group.name;
      item.querySelector('.code').textContent = group.code;
      const badge = item.querySelector('.status');
      badge.textContent = !token ? '' : group.disabled ? '已停用' : '使用中';
      badge.classList.toggle('danger', !!group.disabled);
      action('enter').href = GameGroup.link(group.code, 'admin');
      action('enter').hidden = action('share').hidden = !!group.disabled;
      action('share').onclick = () => share(group, false);
      action('edit').hidden = !token;
      action('edit').onclick = event => {
        const options = item.querySelector('.actions');
        options.hidden = !options.hidden;
        event.currentTarget.setAttribute('aria-expanded', String(!options.hidden));
      };
      action('rename').onclick = () => edit('rename', group);
      action('password').onclick = () => edit('password', group);
      action('toggle').textContent = group.disabled ? '啟用' : '停用';
      action('toggle').classList.toggle('danger', !group.disabled);
      action('toggle').onclick = () => {
        editing = group;
        $('confirmTitle').textContent = (group.disabled ? '重新啟用' : '停用') + '「' + group.name + '」？';
        $('confirmNote').textContent = group.disabled ? '主持人和玩家可以再次使用原來的群組連結。'
          : '所有玩家及主持人將無法使用這個群組。群組資料會保留，日後可重新啟用。';
        $('toggleActive').textContent = group.disabled ? '確定啟用' : '確定停用';
        $('toggleActive').className = group.disabled ? 'primary' : 'danger';
        $('confirm').showModal();
      };
      $('groups').append(item);
    });
    $('empty').textContent = $('groups').childElementCount ? '' : loading && token ? '載入中…' : query ? '找不到相符的群組' : '';
  }

  function edit(kind, group) {
    mode = kind;
    editing = group;
    const create = kind === 'create', rename = kind === 'rename';
    $('editorTitle').textContent = create ? '建立群組' : rename ? '更改群組名稱' : '重設主持人密碼';
    $('editorNote').textContent = create ? '群組名稱和群組碼會在首頁公開，玩家可直接加入。請妥善保管主持人密碼。'
      : rename ? '新名稱會在首頁顯示。原有的群組碼和連結會繼續有效。'
        : '「' + group.name + '」現有的主持人將被登出，之後須使用新密碼登入。';
    $('nameFields').hidden = $('groupName').disabled = kind === 'password';
    $('passwordFields').hidden = $('groupPassword').disabled = $('groupConfirm').disabled = rename;
    $('groupName').value = group ? group.name : '';
    $('saveGroup').textContent = create ? '建立群組' : rename ? '儲存名稱' : '確定重設密碼';
    $('editor').showModal();
    (kind === 'password' ? $('groupPassword') : $('groupName')).focus();
  }

  async function update(change) {
    const result = await request('POST', '/update', { code: editing.code, ...change }, true);
    const description = change.name ? '已更改名稱' : change.password ? '已重設主持人密碼' : change.disabled ? '已停用' : '已啟用';
    $('saved').textContent = '「' + result.group.name + '」' + description;
    groups = groups.map(group => group.code === result.group.code ? result.group : group);
    renderGroups();
  }

  async function copyText(value, label) {
    $('manualCopy').hidden = true;
    try {
      await navigator.clipboard.writeText(value);
      $('copyStatus').textContent = '已複製' + label;
    } catch (_) {
      $('copyStatus').textContent = '請選取下方文字並複製';
      $('manualCopy').value = value;
      $('manualCopy').hidden = false;
      $('manualCopy').select();
    }
  }

  function share(group, created) {
    $('shareTitle').textContent = created ? '群組已建立' : '分享群組';
    $('shareName').textContent = group.name;
    $('shareCode').textContent = group.code;
    $('copyCode').onclick = () => copyText(group.code, '群組碼');
    $('shareTip').textContent = created ? '請保存群組碼和主持人連結。玩家可以掃碼加入，無須密碼。' : '玩家可掃碼加入，主持人請使用專用連結。';
    $('manualCopy').hidden = true;
    $('copyStatus').textContent = '';
    $('openAdmin').href = GameGroup.link(group.code, 'admin');
    let qr;
    try { qr = GameGroup.qr(GameGroup.link(group.code, 'phone')); }
    catch (_) { $('shareTip').textContent = '請保存群組碼，並複製下方連結邀請玩家。'; }
    $('qr').hidden = !qr;
    if (qr) $('qr').src = qr;
    $('links').replaceChildren();
    Object.keys(labels).forEach(key => {
      const row = document.createElement('div');
      const anchor = document.createElement('a');
      const copy = document.createElement('button');
      anchor.href = GameGroup.link(group.code, key);
      anchor.textContent = labels[key] + ' ↗';
      copy.textContent = '複製連結';
      copy.dataset.copy = key;
      copy.setAttribute('aria-label', '複製' + labels[key] + '連結');
      copy.onclick = () => copyText(anchor.href, labels[key] + '連結');
      row.append(anchor, copy);
      $('links').append(row);
    });
    $('share').showModal();
  }

  // Keep each form open on failure. Clear credentials as soon as a dialog closes.
  function submit(id, action) {
    const form = $(id), dialog = form.closest('dialog'), output = form.querySelector('.error');
    const buttons = form.querySelectorAll('button');
    let busy = false;
    dialog.oncancel = event => { if (busy) event.preventDefault(); };
    dialog.onclose = () => { output.textContent = ''; form.reset(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      output.textContent = '';
      buttons.forEach(b => { b.disabled = true; });
      try { await action(output); }
      catch (e) { report(e, output); }
      finally {
        buttons.forEach(b => { b.disabled = false; });
        busy = false;
      }
    };
  }

  submit('systemLogin', async output => {
    const result = await request('POST', '/login', { password: $('systemPassword').value });
    try { sessionStorage.setItem(systemKey, result.token); }
    catch (_) { output.textContent = '請先允許瀏覽器使用分頁儲存空間。'; return; }
    token = result.token;
    groups = [];
    $('login').close();
    showPage();
  });

  submit('settings', async output => {
    const name = $('groupName').value.trim(), password = $('groupPassword').value;
    if (mode !== 'password' && !name) { output.textContent = '請輸入群組名稱。'; return; }
    if (mode !== 'rename') {
      const error = GameGroup.passwordError(password);
      if (error) { output.textContent = error; return; }
      if ($('groupConfirm').value !== password) { output.textContent = '兩次輸入的密碼不同。'; return; }
    }
    if (mode === 'create') {
      const result = await request('POST', '/groups', { name, password });
      remember(result.group, result.token);
      $('editor').close();
      share(result.group, true);
      if (token) loadGroups();
    } else {
      await update(mode === 'rename' ? { name } : { password });
      $('editor').close();
    }
  });

  submit('confirmAction', async () => {
    await update({ disabled: !editing.disabled });
    $('confirm').close();
  });

  // The public chooser never reads the admin directory or the saved host list.
  const picker = $('groupPicker'), browse = $('browseGroups'), codeField = $('groupCode');
  const search = $('groupSearch'), refresh = $('reloadGroups'), status = $('pickerStatus');
  const results = $('joinableGroups');
  let choices = [], directoryRequest, checking = false;

  async function publicRead(path, controller) {
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(WWYF.root + path, {
        cache: 'no-store', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) throw Object.assign(new Error(), { status: response.status });
      return await response.json();
    } finally { clearTimeout(timeout); }
  }
  function selection(name) {
    $('entryError').textContent = '';
    codeField.removeAttribute('aria-invalid');
    $('groupChoice').textContent = name || '選擇現有群組';
    $('changeGroup').hidden = !name;
    browse.classList.toggle('chosen', !!name);
    $('codeLabel').textContent = name ? '已選群組碼' : '或輸入群組碼';
  }
  function renderChoices() {
    const query = search.value.trim().toLowerCase();
    const matches = choices.filter(g => g.name.toLowerCase().includes(query) || g.code.includes(query));
    status.textContent = matches.length ? '可加入的群組（' + matches.length + '）'
      : query ? '找不到相符的群組' : '暫時沒有可加入的群組';
    results.replaceChildren();
    results.scrollTop = 0;
    for (const { code, name } of matches) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      if (code === codeField.value.trim().toLowerCase()) button.setAttribute('aria-current', 'true');
      button.innerHTML = '<img alt="" loading="lazy" width="44" height="44"><span><strong dir="auto"></strong><small></small></span>' +
        '<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>';
      const animal = String(2 + parseInt(code, 36) % 59).padStart(2, '0');
      button.querySelector('img').src = GameAPI.iconUrl('auto', animal);
      button.querySelector('strong').textContent = name;
      button.querySelector('small').textContent = code;
      button.onclick = () => {
        codeField.value = code;
        selection(name);
        picker.close();
      };
      row.append(button);
      results.append(row);
    }
  }
  async function loadChoices() {
    if (token || directoryRequest || !picker.open) return;
    const controller = directoryRequest = new AbortController();
    refresh.disabled = search.readOnly = true;
    results.replaceChildren();
    status.textContent = '正在載入群組…';
    try {
      const data = await publicRead('/system/joinable', controller);
      if (controller !== directoryRequest || !picker.open) return;
      choices = data.groups.filter(g => g && !g.disabled && typeof g.name === 'string' && g.name.trim() &&
        typeof g.code === 'string' && /^[a-z0-9]{8}$/.test(g.code));
      renderChoices();
      search.readOnly = false;
    } catch (_) {
      if (controller === directoryRequest) status.textContent = '未能載入，請再試。';
    } finally {
      if (controller === directoryRequest) {
        directoryRequest = null;
        refresh.disabled = false;
      }
    }
  }
  browse.onclick = () => {
    if (token || checking) return;
    search.value = '';
    picker.showModal();
    loadChoices();
  };
  picker.onclose = () => {
    if (picker.open) return;
    directoryRequest?.abort();
    directoryRequest = null;
  };
  refresh.onclick = loadChoices;
  search.oninput = renderChoices;
  codeField.oninput = () => selection('');
  $('entry').onsubmit = async event => {
    event.preventDefault();
    if (token || checking) return;
    const role = event.submitter?.value || 'phone';
    let code = codeField.value.trim();
    // Accept an invitation as a code only. Never navigate to a pasted URL.
    try {
      const url = new URL(code);
      code = url.origin === location.origin ? url.searchParams.get('g') || '' : '';
    } catch (_) { /* plain group code */ }
    code = code.toLowerCase();
    if (!/^[a-z0-9]{8}$/.test(code)) {
      $('entryError').textContent = '請輸入 8 位群組碼或本站邀請連結。';
      codeField.setAttribute('aria-invalid', 'true');
      codeField.focus();
      return;
    }
    codeField.value = code;
    codeField.removeAttribute('aria-invalid');
    $('entryError').textContent = '';
    checking = codeField.readOnly = true;
    const buttons = $('entry').querySelectorAll('button');
    buttons.forEach(b => { b.disabled = true; });
    $('entry').setAttribute('aria-busy', 'true');
    try {
      const { night } = await publicRead('/groups/' + code + '/platform/night', new AbortController());
      if (night?.group?.code !== code) throw new Error();
      if (!token && !document.querySelector('dialog[open]')) location.assign(GameGroup.link(code, role));
    } catch (e) {
      if (e.status === 403 || e.status === 404) {
        selection('');
        codeField.setAttribute('aria-invalid', 'true');
        $('entryError').textContent = e.status === 403 ? '此群組已停用，請聯絡主持人。' : '找不到群組，請核對群組碼。';
      } else $('entryError').textContent = '暫時未能連線，請稍後再試。';
    } finally {
      checking = codeField.readOnly = false;
      buttons.forEach(b => { b.disabled = false; });
      $('entry').removeAttribute('aria-busy');
    }
  };
  $('newGroup').onclick = () => edit('create');
  $('openLogin').onclick = () => $('login').showModal();
  $('systemLogout').onclick = () => logout();
  $('refresh').onclick = loadGroups;
  $('search').oninput = () => { $('saved').textContent = ''; renderGroups(); };
  document.querySelectorAll('.close').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });
  function openHash() {
    if (location.hash === '#create') edit('create');
    if (location.hash === '#login' && !token) $('login').showModal();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  showPage();
  openHash();
  window.addEventListener('hashchange', openHash);
  // Returning from a host console via the back button can restore a page after logout.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { token = sessionStorage.getItem(systemKey) || ''; } catch (_) { token = ''; }
    $('share').close();
    if (token) showPage(); else logout();
  });
})();
