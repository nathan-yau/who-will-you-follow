/* Platform admin (同樂場): login (one host PIN for every game), game, theme and registration,
   players of the night, shared character roster (add / rename / remove / restore / swap preset icons). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var token = GameGroup.adminToken, setToken = GameGroup.setAdminToken;
  var night = null, roster = [], hostCharacter, players = [], polling = 0;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function img(c, f) { return WWYF.charImg(c.id, f || 'stale1', c); }
  function msg(id, t, err) { var e = $(id); e.textContent = t; e.classList.toggle('is-err', !!err); }
  function A(method, path, data) {
    return WWYF.platformAdmin(method, path, data).catch(function (e) { if (e.status === 401 && !token()) showLogin(); throw e; });
  }
  var updateGroup = HostGroup.mount(A);
  var icon = HostUI.icon, hasTeams = false, teamCount = 0;
  var warmup = WarmupAdmin.mount(function (id) {
    var player = players.find(function (p) { return p.id === id; });
    return player && charOf(player.characterId).name;
  }, showLogin, ask);
  var nav = HostUI.mount({
    root: 'app', defaultTab: 'home', onChange: warmup.sync,
    tabs: [
      { id: 'home', label: '總覽', icon: 'home' },
      { id: 'games', label: '遊戲設定', icon: 'game' },
      { id: 'players', label: '玩家', icon: 'users' },
      { id: 'characters', label: '角色', icon: 'paw' }
    ]
  });
  $('menuButton').innerHTML = icon('more');
  $('menuButton').onclick = function () { $('hostMenu').showModal(); };
  $('closeMenu').onclick = function () { $('hostMenu').close(); };
  function ask(title, detail, action) {
    var dialog = $('hostConfirm');
    $('confirmTitle').textContent = title;
    $('confirmDetail').textContent = detail;
    $('doAction').textContent = action;
    dialog.returnValue = '';
    return new Promise(function (resolve) {
      dialog.addEventListener('close', function () { resolve(dialog.returnValue === 'yes'); }, { once: true });
      dialog.showModal();
    });
  }
  $('cancelAction').onclick = function () { $('hostConfirm').close(); };
  $('doAction').onclick = function () { $('hostConfirm').close('yes'); };

  function showLogin() {
    document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    $('login').hidden = false; $('app').hidden = true; $('topRight').hidden = true;
    warmup.setGame(null);
    clearInterval(polling); polling = 0;
  }
  function showApp() { updateGroup(GameNight.current); $('login').hidden = true; $('app').hidden = false; $('topRight').hidden = false; load(); if (!polling) polling = setInterval(function () { if (!document.hidden) { loadPlayers(); loadTeams(); } }, 4000); }
  HostUI.bindLogin(showApp);
  $('logout').addEventListener('click', function () { setToken(''); showLogin(); nav.go('home'); });

  var teamRequest = 0;
  var modeNames = GameEntry.labels, teamMode = GameEntry.teamMode;
  var settings = HostSettings.mount({ request: A, ask: ask, onActive: showActiveGame, msg: msg, esc: esc });
  function playerView(teams) {
    teams = !!teams && hasTeams;
    $('playerViews').hidden = !hasTeams;
    $('secTeams').hidden = !teams;
    $('secPlayers').hidden = teams;
    $('playerViews').querySelectorAll('[data-people]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(teams === (b.dataset.people === 'teams')));
    });
  }
  $('playerViews').onclick = function (e) {
    var button = e.target.closest('[data-people]');
    if (button) playerView(button.dataset.people === 'teams');
  };
  $('peopleMetric').addEventListener('click', function () { playerView(hasTeams); });
  var emptyRosterView;
  function updateStats() {
    var online = players.filter(function (p) { return p.online; }).length;
    var available = roster.filter(function (c) { return !c.removed && c.id !== hostCharacter; }).length;
    $('pCount').textContent = players.length;
    $('tCount').textContent = teamCount;
    $('onlineCount').textContent = '已選角 ' + players.length + ' · 在線 ' + online;
    $('peopleLabel').textContent = hasTeams ? '已入隊' : '已選角';
    $('joined').textContent = hasTeams ? teamCount : players.length;
    $('onlineSummary').textContent = hasTeams ? '個人角色 ' + players.length + ' 人' : online + ' 人在線';
    $('roleCapacity').textContent = available;
    emptyRosterView = available || !catalog ? '' : roster.length > 1 ? 'list' : 'add';
    $('styleSummary').textContent = emptyRosterView
      ? (emptyRosterView === 'list' ? '恢復玩家角色' : '＋ 新增玩家角色')
      : iconStyle === 'auto' ? '跟隨活動主題' : (catalog ? catalog.styles[iconStyle].label : '');
  }
  function showActiveGame(game, state, warmupLabel) {
    night = state;
    $('warmupName').textContent = warmupLabel;
    warmup.setGame(warmupLabel ? game : null);
    $('activeTitle').textContent = game.shortName || game.name;
    $('activeMode').textContent = modeNames[night.joinMode] + ' · 約 ' + game.durationMin + ' 分鐘';
    $('themeSummary').textContent = $('nightTheme').selectedOptions[0].textContent;
    $('activeAdmin').href = GameCatalog.destination(game, 'admin');
    $('activeAdmin').removeAttribute('aria-disabled');
    hasTeams = teamMode(night.joinMode);
    teamCount = 0;
    $('teamRoster').replaceChildren();
    $('teamSummary').textContent = '載入中…';
    playerView(hasTeams);
    updateStats();
    loadTeams();
  }
  async function loadTeams() {
    var seq = ++teamRequest, visible = night && teamMode(night.joinMode);

    if (!visible || $('app').hidden) return;
    try {
      var r = await A('GET', 'teams');
      if (seq !== teamRequest || r.teamEpoch !== night.teamEpoch) return;
      teamCount = r.members.length; updateStats();
      $('teamSummary').textContent = modeNames[r.mode] + ' · ' + r.members.length + ' 人';
      $('teamRoster').innerHTML = r.teams.map(function (t) {
        var members = r.members.filter(function (p) { return p.teamIndex === t.index; });
        return '<div class="team-row"><strong>' + esc(t.name) + ' · ' + t.count + '</strong>' +
          members.map(function (p) {
            return '<button type="button" class="chip" data-member="' + esc(p.id) + '">'+esc(p.name)+' ×</button>';
          }).join('') + '</div>';
      }).join('');
      msg('teamMsg', (r.mode === 'team' ? '按名字旁的「×」只會取消入隊，玩家仍保留角色。' : '') + '可在遊戲控制台調整隊名和隊數。');
    } catch (e) { if (seq === teamRequest) msg('teamMsg', '未能更新隊伍，正在重試…', true); }
  }
  $('teamRoster').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-member]');
    if (!b) return;
    var epoch = night.teamEpoch;
    if (!await ask('取消「' + b.textContent.slice(0, -2) + '」的入隊登記？', '只會移除這筆隊伍登記，已選取的個人角色會保留。', '移除登記')) return;
    A('POST', 'team-kick', { id: b.dataset.member, teamEpoch: epoch }).then(loadTeams)
      .catch(function (err) { msg('teamMsg', err.message, true); });
  });

  /* ---------- players of the night ---------- */
  function charOf(id) { for (var i = 0; i < roster.length; i++) if (roster[i].id === id) return roster[i]; return { id: id, name: id }; }
  var lastPlayers;
  function renderPlayers() {
    updateStats();
    var html = players.map(function (p) {
      var c = charOf(p.characterId), nickname = p.nickname || '';
      return '<div class="player-entry" data-match="' + esc((c.name + ' ' + nickname).toLowerCase()) + '"><img src="' + esc(img(c)) + '" alt="" /><div><strong>' + esc(c.name) + '</strong>' +
        '<small class="' + (p.online ? 'online' : '') + '">' + (p.online ? '在線' : '離線') +
        (nickname && nickname !== c.name ? ' · ' + esc(nickname) : '') + '</small></div>' +
        '<button class="chip chip--danger" data-kick="' + esc(p.id) + '" aria-label="移除 ' + esc(c.name) + '">移出</button></div>';
    }).join('');
    if (html !== lastPlayers) {
      $('players').innerHTML = html;
      lastPlayers = html;
    }
    filterPlayers();
  }
  $('players').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-kick]'); if (!b) return;
    var id = b.dataset.kick, name = b.closest('.player-entry').querySelector('strong').textContent;
    if (!await ask('移出「' + name + '」？', '這位玩家會離開所有遊戲，釋放角色並取消入隊登記。', '移出玩家')) return;
    try {
      await A('POST', 'kick', { playerId: id });
      loadPlayers(); loadTeams();
    } catch (err) { msg('systemMsg', err.message, true); }
  });
  $('clearNight').addEventListener('click', async function () {
    $('hostMenu').close();
    var name = GameNight.current?.group?.name || '同樂場';
    if (!await ask('為「' + name + '」開始新活動？', '只會清空本組的玩家、隊伍登記和三款遊戲的進度。保留主題、加入方式、角色和題庫。', '確認清空')) return;
    $('clearNight').disabled = true;
    try {
      await A('POST', 'clear');
      await Promise.all([loadPlayers(), loadTeams()]);
      nav.go('home');
      msg('systemMsg', '已開始新活動。');
    } catch (err) { msg('systemMsg', err.message, true); }
    finally { $('clearNight').disabled = false; }
  });

  /* ---------- shared characters and preset artwork ---------- */
  var iconStyle = 'auto', revision = -1, catalog, editing, changing, pendingEdit = false;
  var owners = new Map(), picker = $('iconPicker'), watching = false;

  function styleForNight() {
    return iconStyle !== 'auto' ? iconStyle : GameTheme.iconStyle(night && night.theme);
  }
  function setRoster(data) {
    if (data.iconRevision < revision) return;
    revision = data.iconRevision;
    roster = data.characters || data.roster;
    if (data.host) hostCharacter = data.host;
    iconStyle = data.iconStyle;
    owners = new Map(roster.filter(function (c) { return c.iconId; }).map(function (c) { return [c.iconId, c]; }));
    WWYF.setRoster(data);
    $('heroAvatar').src = img(charOf(hostCharacter));
    $('heroAvatar').hidden = false;
    renderPlayers();
    renderChars();
  }
  function updateRoster(data) {
    if ($('app').hidden || data.iconRevision <= revision) return;
    $('editAdded').hidden = true;
    msg('charMsg', '');
    setRoster(data);
    if (picker.open) {
      showGrid();
      msg('iconSelection', '角色資料已更新，請重新選擇頭像。', true);
    }
  }

  async function saveCharacter(action, body, success) {
    if (pendingEdit) return;
    pendingEdit = true;
    $('iconConfirm').disabled = $('addBtn').disabled = true;
    $('secChars').setAttribute('aria-busy', 'true');
    $('editAdded').hidden = true;
    msg('charMsg', '');
    try {
      var result = await A('POST', 'character-' + action, body);
      setRoster(result);
      msg('charMsg', success(result));
    } catch (err) {
      if (err.code === 'stale_roster' || err.code === 'icons_full') {
        try {
          setRoster(await A('GET', 'roster'));
          if (picker.open) showGrid();
        } catch (refreshError) { err = refreshError; }
      }
      if (action === 'rename') renderChars();
      msg(picker.open ? 'iconSelection' : 'charMsg', err.message, true);
    } finally {
      pendingEdit = false;
      $('secChars').removeAttribute('aria-busy');
      $('iconConfirm').disabled = !changing || !changing.choice;
      $('addBtn').disabled = !catalog || owners.size >= catalog.icons.length;
    }
  }

  /* Load the optional artwork catalog separately so hosts can always run a game. */
  function loadCatalog() {
    fetch('../shared/characters/icons/catalog.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      catalog = data;
      var styles = $('iconStyles');
      styles.innerHTML = ['auto'].concat(Object.keys(catalog.styles)).map(function (key) {
        var label = key === 'auto' ? '跟隨活動主題' : catalog.styles[key].label;
        var samples = key === 'auto' ? '' : catalog.icons.slice(0, 3).map(function (icon) {
          return '<img alt="" loading="lazy" src="' + esc(WWYF.iconUrl(key, icon.id)) + '" />';
        }).join('');
        return '<button type="button" data-style="' + esc(key) + '"><span class="icon-sample" aria-hidden="true">' +
          samples + '</span>' + esc(label) + '</button>';
      }).join('');
      renderChars();
    }).catch(function () {
      msg('charMsg', '暫時未能載入頭像圖庫，請重新整理頁面。', true);
    });
  }

  // Keep the active page through polling, and clamp it when a search or a removal shortens the list.
  function pager(prefix) {
    var page = 0;
    var wide = window.matchMedia('(min-width: 720px)');
    var short = window.matchMedia('(max-height: 740px)');
    function refresh() {
      var query = $(prefix + 'Search').value.trim().toLowerCase();
      var rows = Array.from($(prefix + 's').querySelectorAll('[data-match]'));
      var matches = rows.filter(function (row) { return row.dataset.match.includes(query); });
      var size = wide.matches ? 12 : short.matches ? 4 : 6;
      var total = Math.ceil(matches.length / size);
      page = Math.max(0, Math.min(total - 1, page));
      var visible = new Set(matches.slice(page * size, (page + 1) * size));
      rows.forEach(function (row) { row.hidden = !visible.has(row); });
      $(prefix + 'Pages').hidden = total < 2;
      $(prefix + 'Index').textContent = (page + 1) + ' / ' + Math.max(total, 1);
      $(prefix + 'Prev').disabled = page === 0;
      $(prefix + 'Next').disabled = page >= total - 1;
      if (prefix === 'char') {
        $('noChars').hidden = !!matches.length || !rows.length;
      } else {
        $('kickNote').hidden = !matches.length;
        $('playersEmpty').hidden = !!matches.length;
        $('playersEmpty').textContent = rows.length ? '找不到符合的玩家。' : '還未有玩家選角。';
      }
    }
    $(prefix + 'Search').addEventListener('input', function () { page = 0; refresh(); });
    wide.addEventListener('change', refresh);
    short.addEventListener('change', refresh);
    $(prefix + 'Prev').onclick = function () { page--; refresh(); window.scrollTo(0, 0); };
    $(prefix + 'Next').onclick = function () { page++; refresh(); window.scrollTo(0, 0); };
    return refresh;
  }
  var filterChars = pager('char'), filterPlayers = pager('player');
  var addTab = $('characterViews').querySelector('[data-char-view="add"]');
  function characterView(view) {
    $('characterViews').querySelectorAll('button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.charView === view));
    });
    $('secChars').querySelectorAll('[data-char-pane]').forEach(function (p) {
      p.hidden = p.dataset.charPane !== view;
    });
    $('editAdded').hidden = true;
    msg('charMsg', '');
  }
  $('characterViews').onclick = function (e) {
    var b = e.target.closest('[data-char-view]');
    if (b && !b.hidden && !pendingEdit) characterView(b.dataset.charView);
  };
  $('battleAddCharacter').onclick = function () {
    if (!pendingEdit) characterView(addTab.hidden ? 'list' : 'add');
  };
  $('roleMetric').onclick = function () {
    if (!pendingEdit && emptyRosterView) characterView(emptyRosterView);
  };
  function renderChars() {
    updateStats();
    $('cCount').textContent = roster.filter(function (c) { return !c.removed; }).length;
    if (catalog) {
      var free = catalog.icons.length - owners.size;
      addTab.hidden = free <= 0;
      if (addTab.hidden && addTab.getAttribute('aria-pressed') === 'true') characterView('list');
      $('battleAddCharacter').innerHTML = addTab.hidden ? icon('paw') + '管理角色' : icon('plus') + '新增角色';
      $('iconRemaining').textContent = free > 0 ? '未使用 ' + free + ' / ' + catalog.icons.length : '已分配全部 ' + catalog.icons.length + ' 款頭像';
      $('charGuide').hidden = !addTab.hidden && !emptyRosterView;
      $('charGuide').textContent = emptyRosterView === 'add'
        ? '目前只有主持人。請按「新增角色」讓玩家選角加入，手機畫面會自動更新。'
        : emptyRosterView === 'list' ? '目前沒有可選的玩家角色。按「恢復」即可讓玩家選角加入。'
        : '按名稱可改名，按頭像可交換。已移除的角色可按「恢復」重新開放。';
      $('addBtn').disabled = pendingEdit || free <= 0;
      $('iconHint').textContent = '新角色會隨機獲派未使用的頭像。按頭像可自行更換，或與其他角色交換。';
      $('iconStyles').querySelectorAll('[data-style]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.style === iconStyle));
      });
    }
    if ($('renameIn') && editing) return; // keep an unfinished rename through a roster refresh
    $('chars').innerHTML = roster.map(function (c) {
      var host = c.id === hostCharacter;
      var badge = host ? '主持人專用' : c.custom ? '自訂角色' : '原有角色';
      var canChange = catalog && c.iconId;
      var animal = canChange && catalog.icons.find(function (icon) { return icon.id === c.iconId; });
      var match = (c.name + ' ' + (animal ? animal.label : '')).toLowerCase();
      return '<div class="ch' + (c.removed ? ' is-off' : '') + '" data-id="' + esc(c.id) + '" data-match="' + esc(match) + '">' +
        '<button class="ch__pic" type="button" data-act="icon" aria-haspopup="dialog" aria-label="更換「' + esc(c.name) +
        '」的頭像"' + (canChange ? '' : ' disabled') + '><img loading="lazy" src="' + esc(img(c)) + '" alt="" />' +
        (canChange ? '<i class="change-mark" aria-hidden="true">' + icon('edit') + '</i>' : '') + '</button>' +
        '<div class="ch__main">' + (editing === c.id ? '<input class="input ch__name is-edit" id="renameIn" aria-label="角色名稱" maxlength="24" value="' + esc(c.name) + '" />' : '<button class="ch__name" type="button" data-act="rename">' + esc(c.name) + '</button>') +
        '<span class="ch__tag">' + badge + (c.removed ? ' · 已移除' : '') + '</span>' +
        '<div class="ch__btns"><button class="chip" type="button" data-act="rename">改名</button>' +
        (host ? '' : c.removed ? '<button class="chip" type="button" data-act="restore">恢復</button>' : '<button class="chip chip--danger" type="button" data-act="remove">移除</button>') +
        '</div></div></div>';
    }).join('');
    filterChars();
    var inp = $('renameIn');
    if (inp) { inp.focus(); inp.select(); }
  }

  $('iconStyles').addEventListener('click', function (e) {
    var b = e.target.closest('[data-style]');
    if (!b || b.dataset.style === iconStyle || pendingEdit) return;
    var style = b.dataset.style;
    saveCharacter('style', { iconStyle: style, expectedRevision: revision }, function () {
      b.focus({ preventScroll: true });
      return style === 'auto' ? '角色頭像已跟隨活動主題。' : '所有角色已套用「' + catalog.styles[style].label + '」。';
    });
  });

  function selectIcon(key) {
    changing.choice = key;
    var target = charOf(changing.id), owner = owners.get(key);
    var icon = catalog.icons.find(function (item) { return item.id === key; });
    $('iconGrid').querySelectorAll('[data-icon]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.icon === key));
    });
    $('iconConfirm').disabled = !key || pendingEdit;
    $('iconConfirm').textContent = owner ? '確認交換' : '確認更換';
    msg('iconSelection', !key ? '選擇新頭像，或點選其他角色的頭像來交換。' :
      owner ? '「' + target.name + '」與「' + owner.name + '」將會交換頭像。' :
        '為「' + target.name + '」換上「' + icon.label + '」。');
  }
  function filterIcons(filter) {
    $('iconFilters').querySelectorAll('[data-filter]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
    });
    $('iconGrid').querySelectorAll('[data-icon]').forEach(function (b) {
      b.hidden = filter === 'free' ? !!b.dataset.owner : filter === 'used' ? !b.dataset.owner || b.disabled : false;
    });
    $('iconGrid').scrollTop = 0;
    selectIcon(null);
  }
  function showGrid() {
    var target = charOf(changing.id), style = styleForNight(), grid = $('iconGrid');
    changing.revision = revision;
    $('iconCurrent').src = img(target);
    $('iconPickerTitle').textContent = '更換「' + target.name + '」的頭像';
    $('iconPickerStyle').textContent = catalog.styles[style].label + ' · ' + catalog.icons.length + ' 款頭像';
    grid.dataset.style = style;
    grid.innerHTML = catalog.icons.map(function (icon) {
      var owner = owners.get(icon.id), mine = owner && owner.id === target.id;
      var label = mine ? '使用中' : owner ? owner.name + (owner.removed ? '（已隱藏）' : '') : icon.label;
      var title = icon.label + (mine ? '，使用中' : owner ? '，與「' + label + '」交換' : '，未使用');
      return '<button type="button" data-icon="' + esc(icon.id) + '" data-owner="' + esc(owner && owner.id) +
        '" title="' + esc(title) + '" aria-label="' + esc(title) + '"' + (mine ? ' disabled' : '') +
        '><img alt="" src="' + esc(WWYF.iconUrl(style, icon.id)) + '" /><span>' + esc(label) + '</span></button>';
    }).join('');
    var counts = { all: catalog.icons.length, free: catalog.icons.length - owners.size, used: owners.size - 1 };
    $('iconFilters').querySelectorAll('[data-filter]').forEach(function (b) {
      var count = counts[b.dataset.filter];
      b.disabled = count === 0;
      b.textContent = ({all:'全部', free:'未使用', used:'可交換'})[b.dataset.filter] + ' ' + count;
    });
    filterIcons('all');
  }
  $('iconFilters').addEventListener('click', function (e) {
    var b = e.target.closest('[data-filter]');
    if (b && !pendingEdit) filterIcons(b.dataset.filter);
  });
  $('iconGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-icon]');
    if (b && !b.disabled && !pendingEdit) selectIcon(b.dataset.icon);
  });
  $('iconConfirm').addEventListener('click', function () {
    if (!changing || !changing.choice || pendingEdit) return;
    var owner = owners.get(changing.choice);
    saveCharacter('icon', { id: changing.id, iconId: changing.choice, expectedRevision: changing.revision }, function () {
      picker.close();
      return owner ? '已交換兩個角色的頭像。' : '已更換頭像。';
    });
  });
  $('iconCancel').addEventListener('click', function () { if (!pendingEdit) picker.close(); });
  picker.addEventListener('cancel', function (event) { if (pendingEdit) event.preventDefault(); });
  picker.addEventListener('close', function () {
    if (!changing) return;
    var button = $('chars').querySelector('[data-id="' + CSS.escape(changing.id) + '"] [data-act="icon"]');
    if (!$('editAdded').hidden && $('editAdded').dataset.id === changing.id) button = $('editAdded');
    changing = null;
    if (button) button.focus({ preventScroll: true });
  });
  GameTheme.onChange(function () {
    if (picker.open && iconStyle === 'auto') showGrid();
  });

  function saveRename() {
    var inp = $('renameIn'); if (!inp || !editing) return;
    var id = editing, name = inp.value.trim(); editing = null;
    if (!name || name === charOf(id).name) { renderChars(); return; }
    saveCharacter('rename', { id: id, name: name }, function () {
      loadTeams();
      return '已改名為「' + name + '」。';
    });
  }
  $('chars').addEventListener('keydown', function (e) {
    if (e.target.id !== 'renameIn' || e.isComposing) return;
    if (e.key === 'Enter') saveRename();
    if (e.key === 'Escape') { editing = null; renderChars(); }
  });
  $('chars').addEventListener('focusout', function (e) { if (e.target.id === 'renameIn') saveRename(); });
  $('chars').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-act]'); if (!b || pendingEdit) return;
    var id = b.closest('.ch').dataset.id, act = b.dataset.act;
    if (act === 'rename') { editing = id; renderChars(); return; }
    if (act === 'remove') {
      if (!await ask('移除「' + charOf(id).name + '」？', '這個角色會暫停接受新玩家加入。已選角的玩家不受影響，頭像會保留供恢復使用。', '移除角色')) return;
      saveCharacter('remove', { id: id }, function () { return '已移除角色，正在使用的玩家可以繼續使用。'; });
    }
    if (act === 'restore') saveCharacter('restore', { id: id }, function () { return '已恢復角色。'; });
    if (act === 'icon') openPicker(id);
  });
  function openPicker(id) {
    if (pendingEdit) return;
    changing = { id: id };
    showGrid();
    picker.showModal();
  }
  $('editAdded').addEventListener('click', function () { openPicker(this.dataset.id); });
  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('editAdded').hidden = true;
    var name = $('addName').value.trim();
    if (!name) { msg('charMsg', '請輸入角色名稱。', true); return; }
    saveCharacter('add', { name: name, tagline: $('addTagline').value.trim() }, function (result) {
      var c = charOf(result.id), icon = catalog.icons.find(function (item) { return item.id === c.iconId; });
      $('addForm').reset();
      $('charSearch').value = '';
      filterChars();
      $('addedAvatar').src = img(c);
      $('editAdded').dataset.id = c.id;
      $('editAdded').hidden = false;
      return '已新增「' + name + '」，獲派「' + icon.label + '」頭像。';
    });
  });

  function loadPlayers() { return A('GET', 'players').then(function (r) { players = r.players; renderPlayers(); }).catch(function () {}); }
  // Optional standalone apps should never block the game settings from loading.
  function loadHostTools() {
    GameNight.registry().then(function (r) {
      return Promise.all((r.apps || []).map(function (app) {
        return GameNight.manifest(app.id).catch(function () { return null; });
      }));
    }).then(function (apps) {
      var tools = $('hostTools');
      tools.querySelectorAll('[data-app]').forEach(function (a) { a.remove(); });
      apps.forEach(function (m) {
        if (!m || !m.entry || !m.entry.app) return;
        var a = document.createElement('a');
        a.dataset.app = m.id; a.href = GameGroup.url(m.base + m.entry.app);
        a.target = '_blank'; a.rel = 'noopener';
        a.innerHTML = icon('photo') + esc(m.shortName || m.name) + icon('external');
        tools.appendChild(a);
      });
    });
  }
  function load() {
    Promise.all([GameNight.games(), GameNight.refresh(), A('GET', 'roster'), A('GET', 'players'), GameNight.themes(), GameNight.registry()]).then(function (r) {
      if ($('app').hidden) return;
      players = r[3].players;
      settings.initialize(r[0], r[4], r[5], GameNight.current || r[1]);
      setRoster(r[2]);
      msg('systemMsg', '');
      if (!watching) { WWYF.onRoster(updateRoster); watching = true; }
      if (!catalog) loadCatalog();
      loadHostTools();
    }).catch(function (e) {
      if (!$('app').hidden) {
        msg('systemMsg', '未能載入設定，正在重試…', true);
        setTimeout(function () { if (!$('app').hidden) load(); }, 5000);
      }
    });
  }
  if (token()) showApp(); else showLogin();
})();
