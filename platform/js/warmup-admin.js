/* Group host only. Each game owns its switch. Only TV reports can describe
   recently observed input paths; an idle phone may still be connected. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var paths = { rtc: '直連', rt: '即時', http: '輪詢', both: '混合', idle: '無操作' };
  var reasons = {
    no_key: '伺服器尚未設定 Ably 金鑰。設定前會使用輪詢。',
    off: '已關閉即時連線，暖場會使用輪詢。',
    no_tv: '請開啟 TV 畫面，等候連線。',
    token: '未能取得 Ably 連線憑證。',
    connect: 'TV 暫時未能連上 Ably。',
    drop: 'TV 的即時連線中斷，正在嘗試重新連線。',
    quota: 'Ably 超出配額或速率限制。',
    sdk: 'TV 未能載入 Ably 連線程式。'
  };
  var skipLabels = { cooldown: '冷卻中', popped: '等待復活', stale: '已逾時', overflow: '隊列已滿', other: '其他' };
  function serverState(b) {
    return b.ready ? '伺服器已連線' : b.joined ? '等待伺服器連線' : '伺服器待命';
  }
  var hostNames = { tv: 'TV', server: 'Netlify', hybrid: 'Hybrid' };
  var hostHints = {
    tv: '預設由主 TV 運算及計分。請用已登入的瀏覽器開啟 TV 並保持前景。',
    server: '實驗功能。Netlify 負責運算及計分。手機直接連線，TV 可隨時加入觀看。',
    hybrid: '混合模式（實驗功能）。Netlify 負責判定及計分。TV 透過 Ably 或本地直連預先顯示動作，連不上時自動使用伺服器畫面。'
  };
  function hostMode(settings) {
    return settings.server ? (settings.hybrid ? 'hybrid' : 'server') : 'tv';
  }
  // Probe only after a host explicitly applies the switch. A static fallback
  // page can also return HTTP 200 on deployments without the socket service.
  async function availableServer() {
    var options = { cache: 'no-store', credentials: 'omit' };
    if (window.AbortSignal && window.AbortSignal.timeout) options.signal = window.AbortSignal.timeout(10000);
    try {
      var response = await fetch('/warmup-live', options);
      var info = response.ok && await response.json();
      return info && info.ok === true && info.protocol === 1;
    } catch (_) { return false; }
  }
  function value(n) { return Number.isFinite(n) ? String(Math.round(n)) : '—'; }
  function pathTable(label, path) {
    if (!path) return '';
    var caption = label + ' · 收到 ' + value(path.n) + ' 次';
    if (path.n === 0) return '<p class="warmup-empty">' + caption + '</p>';
    function row(stage, count, median, tail) {
      return '<tr><th scope="row">' + stage + '</th><td>' + value(count) +
        '</td><td>' + value(median) + '</td><td>' + value(tail) + '</td></tr>';
    }
    // The total is measured per input. Adding two percentiles would be misleading.
    return '<table aria-describedby="warmupTimingHelp"><caption>' + caption + '</caption>' +
      '<thead><tr><th scope="col">階段</th><th scope="col">樣本</th><th scope="col">P50</th><th scope="col">P95</th></tr></thead><tbody>' +
      row('按掣至首幀', path.totalN, path.total50, path.total95) +
      row('按掣至接收', path.timed, path.p50, path.p95) +
      row('接收至首幀', path.frameN, path.frame50, path.frame95) + '</tbody></table>';
  }
  function renderSummary(metrics, hybrid) {
    var routes = metrics && metrics.paths, skips = metrics && metrics.skips;
    var tables = routes ? pathTable('直連（WebRTC）', routes.rtc) +
      pathTable('即時（Ably）', routes.rt) + (hybrid ? '' : pathTable('輪詢（HTTP）', routes.http)) : '';
    $('warmupTiming').hidden = !tables;
    $('warmupTimingTables').innerHTML = tables;
    $('warmupSkipped').hidden = !skips;
    $('warmupSkipReasons').innerHTML = !skips ? '' : Object.keys(skipLabels).map(function (key) {
      return '<div><dt>' + skipLabels[key] + '</dt><dd>' + value(skips[key]) + '</dd></div>';
    }).join('');
  }
  // Gameplay commands share the transport panel's authenticated refresh loop.
  // The main game keeps its own start, slide and confirmation rules.
  function battlePanel(update, ask) {
    var current, gameId, live, locked = true, draft = {};
    var catalog = window.GNPartyCatalog || { classic: { title: '自由混戰', hint: '' } };
    var gameMode;
    var topPrize = { crown: '持冠之王', soccer: '球場之星', paint: '塗色達人',
      tiles: '踏板高手', giant: '巨王之星', infection: '感染戰之星', adventure: '冒險之王' };
    var labels = { rank: '排名', awards: '獎項', both: '排名及獎項' };
    var hosts = { tv: $('battleTVHost'), server: $('battleServer'), hybrid: $('battleHybrid') };
    var fields = {
      items: $('battleItems'), music: $('battleMusic'), sound: $('battleSound'),
      fx: $('battleFx'), leaderboard: $('battleLeaderboard'),
      prank: $('battlePrank'), difficulty: $('battleDifficulty'), world: $('battleWorld'),
      bossEvery: $('battleBossEvery'), phoneView: $('battlePhoneView'), tvNames: $('battleTvNames')
    };
    var keys = Object.keys(fields);
    function available(key) {
      if (key === 'items') return gameMode === 'classic';
      if (['prank', 'difficulty', 'world', 'bossEvery', 'phoneView', 'tvNames'].includes(key)) return gameMode === 'adventure';
      return true;
    }
    function checkbox(key) { return key === 'leaderboard' || key === 'phoneView'; }
    // The flags form one choice. A poll must not drop one half of a pending
    // switch, including when the saved and proposed hosts both use Netlify.
    function showHost() {
      var saved = hostMode(current.settings);
      var selected = Object.hasOwn(draft, 'server') ? hostMode(draft) : saved;
      if (selected === saved) {
        delete draft.server;
        delete draft.hybrid;
      }
      Object.keys(hosts).forEach(function (key) { hosts[key].checked = key === selected; });
      if ($('battleServerHint').textContent !== hostHints[selected]) $('battleServerHint').textContent = hostHints[selected];
      $('battleHostChange').hidden = selected === saved;
      if (!draft.server) $('battleServerStatus').hidden = true;
    }
    Object.keys(hosts).forEach(function (key) {
      hosts[key].onchange = function () {
        if (!this.checked || this.disabled || locked) return;
        draft.server = key !== 'tv';
        draft.hybrid = key === 'hybrid';
        $('battleServerStatus').hidden = true;
        showHost();
        lock(false);
      };
    });
    var prizes = [0, 1, 2, 3, 4, 5].map(function (i) { return $('battlePrize' + i); });
    function selected() { return prizes.filter(function (el) { return el.checked; }).map(function (el) { return el.value; }); }
    function prizeOptions() {
      var n = selected().length;
      $('battlePrizes').hidden = !current || !!current.show || $('battleKind').value === 'rank';
      $('battlePrizeCount').textContent = n ? '已選 ' + n + ' / 3' : '自動';
      prizes.forEach(function (el) { el.disabled = locked || (n >= 3 && !el.checked); });
    }
    $('battleKind').onchange = prizeOptions;
    prizes.forEach(function (el) { el.onchange = prizeOptions; });
    function chooseMode() {
      var next = $('battleMode').value, show = current && current.show;
      $('battleModePanel').hidden = !!show || !live;
      $('battleMode').disabled = locked || !!show || !!(current && current.sealing);
      $('battleSwitch').disabled = $('battleMode').disabled || !catalog[next] || next === gameMode;
      $('battleModeHint').textContent = catalog[next] ? catalog[next].hint : '';
    }
    $('battleMode').onchange = chooseMode;
    $('battleSwitch').onclick = function () {
      if (!this.disabled) return command('mode', { mode: $('battleMode').value });
    };
    function hasResults() { return current.joined > 0 && (!current.rows || current.rows.length > 0); }
    function lock(disabled) {
      locked = !!disabled || !current || !live;
      chooseMode();
      prizeOptions();
      var show = !locked && current.show, last = show && show.step >= show.total - 1;
      $('battlePause').disabled = $('battleReset').disabled = $('battleKind').disabled = locked || !!show;
      $('battleShow').disabled = locked || !!show || !current.ready || !hasResults();
      $('battleNext').disabled = $('battleSkip').disabled = !show || last || !!current.sealing;
      $('battleReplay').disabled = !show || !!current.sealing;
      $('battleReturn').disabled = !show;
      keys.forEach(function (key) { fields[key].disabled = locked || !available(key); });
      var hostLocked = locked || !!current.sealing;
      Object.keys(hosts).forEach(function (key) { hosts[key].disabled = hostLocked; });
      $('battleUndo').disabled = locked || !Object.keys(draft).length;
      $('battleApply').disabled = $('battleUndo').disabled || (hostLocked && Object.hasOwn(draft, 'server'));
    }
    function command(action, extra) {
      if (locked) return;
      var body = { gameId: gameId, version: current.version, action: action };
      if (current.epoch !== undefined) body.epoch = current.epoch;
      return update({ route: 'battle', body: Object.assign(body, extra) });
    }
    $('battlePause').onclick = function () {
      if (!this.disabled) return command(current.mode === 'paused' ? 'resume' : 'pause');
    };
    $('battleReset').onclick = async function () {
      if (this.disabled) return;
      var id = gameId, revision = current.version, epoch = current.epoch;
      if (!await ask('重置暖場分數？', '目前玩法的暖場成績和連擊紀錄都會清零。其他玩法、已加入的角色和正式遊戲進度會保留。', '重置分數')) return;
      if (!this.disabled && id === gameId && revision === current.version && epoch === current.epoch) return command('reset');
    };
    $('battleShow').onclick = function () {
      if (this.disabled) return;
      var options = { kind: $('battleKind').value }, picked = selected();
      if (picked.length && options.kind !== 'rank') options.prizes = picked;
      return command('show', options);
    };
    [['battleNext', 'next'], ['battleReplay', 'replay'], ['battleSkip', 'skip'], ['battleReturn', 'resume']].forEach(function (pair) {
      $(pair[0]).onclick = function () { if (!this.disabled) return command(pair[1]); };
    });

    function levels() {
      ['Music', 'Sound'].forEach(function (name) {
        var volume = Number($('battle' + name).value);
        $('battle' + name + 'Level').textContent = volume ? volume + '%' : '靜音';
      });
    }
    function settings() {
      // Leave edited fields alone during a dashboard poll. Send only the
      // changed fields so e.g. a music adjustment cannot overwrite a new cap.
      keys.forEach(function (key) {
        if (!available(key)) { delete draft[key]; return; }
        var saved = current.settings[key];
        if (draft[key] === saved) delete draft[key];
        if (Object.hasOwn(draft, key)) return;
        if (checkbox(key)) fields[key].checked = saved;
        else fields[key].value = String(saved);
      });
      levels();
      showHost();
      var items = current.settings.items;
      var detail = gameMode === 'adventure' ? '世界、難度及畫面' :
        gameMode !== 'classic' ? '音效、特效及排行榜' : items ? '道具最多 ' + items + ' 件' : '道具已關閉';
      $('battleOptionSummary').textContent = hostNames[hostMode(current.settings)] + ' · ' + detail;
    }
    keys.forEach(function (key) {
      var field = fields[key];
      field.oninput = field.onchange = function () {
        if (locked || !available(key)) return;
        var v = checkbox(key) ? field.checked :
          ['items', 'music', 'sound', 'bossEvery'].includes(key) ? Number(field.value) : field.value;
        if (v === current.settings[key]) delete draft[key];
        else draft[key] = v;
        levels();
        lock(false);
      };
    });
    $('battleUndo').onclick = function () {
      if (this.disabled) return;
      draft = {};
      settings();
      lock(false);
    };
    $('battleForm').onsubmit = function (event) {
      event.preventDefault();
      if (!$('battleApply').disabled) return command('settings', { settings: Object.assign({}, draft) });
    };
    function clear() {
      current = gameId = gameMode = null;
      draft = {};
      $('battleHost').hidden = true;
      $('battleServerStatus').hidden = true;
      $('battleOptions').open = false;
      $('battleKind').value = 'both';
      $('battlePrizes').open = false;
      prizes.forEach(function (el) { el.checked = false; });
      lock(true);
    }
    function render(data) {
      if (!data.battle) return clear();
      if (!current || data.gameId !== gameId || current.epoch !== data.battle.epoch) clear();
      gameId = data.gameId;
      var b = current = data.battle;
      var mode = b.settings.mode || 'classic';
      if (mode !== gameMode) {
        gameMode = mode;
        $('battleMode').value = mode;
        $('battleTitle').textContent = (catalog[mode] || catalog.classic).title;
        $('battleItemsLabel').hidden = mode !== 'classic';
        $('battleAdventure').hidden = mode !== 'adventure';
        if (mode === 'adventure') $('battleOptions').open = true;
        $('battleBest').textContent = topPrize[mode] || '泡泡王';
        [1, 2, 4].forEach(function (i) {
          $('battleClassic' + i).hidden = mode !== 'classic';
          if (mode !== 'classic') prizes[i].checked = false;
        });
      }
      live = data.phase === 'lobby';
      var show = live && b.show, remote = b.settings.server;
      var photo = show && show.step >= show.total - 1;
      $('battleHost').hidden = false;
      $('battleState').textContent = !live ? (data.phase === 'howto' ? '玩法說明中' : '暖場已結束') :
        show ? (photo ? '大合照' : '播放中') : b.mode === 'paused' ? '已暫停' :
        remote ? hostNames[hostMode(b.settings)] + ' · ' + serverState(b) : b.ready ? '主 TV 暖場中' : '等待主 TV';
      $('battleJoined').textContent = value(b.joined);
      $('battleActive').textContent = value(b.active);
      $('battleCapacity').textContent = value(b.capacity);
      $('battleCapacityHint').textContent = b.capacity < 24 ? '約 20 人聚會，建議預備 24 個角色。' : '';
      $('battleNoTV').hidden = !live || b.ready || !!remote;
      $('battleControls').hidden = $('battleOptions').hidden = !live;
      $('battleMainLabel').textContent = live ? '前往玩法說明及開場控制' : '返回正式遊戲控制台';
      $('battlePlay').hidden = $('battleChoose').hidden = !!show;
      $('battlePlayback').hidden = !show;
      $('battlePause').textContent = b.mode === 'paused' ? '繼續暖場' : '暫停暖場';
      if (show) {
        $('battleKind').value = show.kind;
        $('battleStep').textContent = b.sealing ? '正在確認最後得分…' : labels[show.kind] + ' · ' +
          (photo ? '大合照' : '第 ' + (show.step + 1) + ' / ' + show.total + ' 項');
      }
      $('battleShowHint').textContent = show ? '返回暖場會保留分數。播完後由主持人決定何時開場。' :
        !b.joined ? '等候玩家加入後才可播放成績。' : remote && (!b.ready || !hasResults()) ? '等候伺服器同步成績。' :
        b.ready && !hasResults() ? '等候主 TV 傳送成績。' :
        '開始播放會暫停暖場，播完不會自動開場。';
      settings();
      lock(false);
    }
    return { clear: clear, render: render, lock: lock };
  }
  function mount(playerName, showLogin, ask) {
    var panel = $('warmupPanel'), localHint = $('warmupLocalHint').textContent;
    var battle = battlePanel(update, ask);
    var toggles = [
      { button: $('warmupOn'), route: 'realtime', on: true },
      { button: $('warmupOff'), route: 'realtime', on: false },
      { button: $('warmupLocalOn'), route: 'local', on: true },
      { button: $('warmupLocalOff'), route: 'local', on: false }
    ];
    var game, timer, version = 0;
    var lan = window.GNWarmupLAN, lanScope = null, lanSaved = false, lanEditing = false;
    var lanPanel = $('warmupLanPanel'), address = $('warmupLanAddress');
    var detect = $('warmupLanDetect'), choices = $('warmupLanChoices'), pending = null;

    function lanMessage(text, error) {
      $('warmupLanStatus').textContent = text;
      $('warmupLanStatus').classList.toggle('is-err', !!error);
    }
    function lockLan(locked) {
      address.disabled = locked;
      detect.disabled = locked || !!pending;
      $('warmupLanSave').disabled = locked || !!pending || !choices.hidden;
      $('warmupLanClear').disabled = locked || !lanSaved;
      for (var i = 0; i < choices.children.length; i++) choices.children[i].disabled = locked;
    }
    function resetSuggestions() {
      pending = null;
      choices.hidden = true;
      choices.replaceChildren();
      lockLan(address.disabled);
      lanMessage('');
    }
    function fillAddress(ip) {
      resetSuggestions();
      lanEditing = true;
      address.value = ip;
      address.setAttribute('aria-invalid', 'false');
      lanMessage('已填入地址。請確認這是 TV 使用的 Wi-Fi 或有線網絡，再按「儲存並重連」。');
    }
    function suggest(ips) {
      resetSuggestions();
      if (ips.length === 1) return fillAddress(ips[0]);
      choices.hidden = false;
      ips.forEach(function (ip) {
        var choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'chip';
        choice.textContent = ip;
        choice.onclick = function () {
          if (!address.disabled && !choices.hidden) fillAddress(ip);
        };
        choices.appendChild(choice);
      });
      lockLan(false);
      lanMessage('找到多個地址。請選擇 TV 正在使用的 Wi-Fi 或有線網絡地址，避免選用 VPN。');
    }
    detect.onclick = async function () {
      if (!lanScope || detect.disabled) return;
      resetSuggestions();
      var request = { gameId: lanScope.gameId, room: lanScope.room };
      pending = request;
      lockLan(false);
      lanMessage('正在檢查這部電腦的 IPv4 地址…');
      var result;
      try { result = await lan.detect(); } catch (_) {}
      // An edit, game change or connection update supersedes this probe.
      if (pending !== request) return;
      resetSuggestions();
      if (!lanScope || request.gameId !== lanScope.gameId || request.room !== lanScope.room || address.disabled || !visible()) return;
      if (result && result.addresses.length) return suggest(result.addresses);
      lanMessage((result && result.mdns ? '瀏覽器只提供 .local 名稱。' : '未能自動取得私人 IPv4。') +
        '請手動填寫，或在 Windows 命令提示字元執行 ipconfig，將結果貼到地址欄。我們只會填入 IPv4 地址。');
    };
    address.onpaste = function (event) {
      if (!lanScope || address.disabled || !event.clipboardData) return;
      event.preventDefault();
      var ips = lan.parse(event.clipboardData.getData('text/plain'));
      if (ips.length) return suggest(ips);
      resetSuggestions();
      lanMessage('未找到私人 IPv4。請貼上 TV 的 IPv4 地址或 ipconfig 結果，請勿使用預設閘道。', true);
    };
    function hideLan() {
      lanScope = null; lanSaved = lanEditing = false;
      lanPanel.hidden = true; lanPanel.open = false;
      address.value = '';
      resetSuggestions();
      lockLan(true);
    }
    function renderLan(data) {
      var rt = data.rt;
      if (!lan || !rt.local || !rt.on || !rt.hasKey || data.phase !== 'lobby' || !rt.localRoom) {
        hideLan();
        return;
      }
      // Re-read browser storage on a room change or expiry. Ordinary dashboard
      // refreshes must never replace an address the host is still typing.
      var changed = !lanScope || lanScope.room !== rt.localRoom || lanScope.gameId !== data.gameId;
      var saved = lan.read(data.gameId, rt.localRoom);
      if (changed || (lanSaved && !saved && !lanEditing)) {
        lanEditing = false;
        address.value = saved;
        address.setAttribute('aria-invalid', 'false');
        resetSuggestions();
      }
      lanScope = { gameId: data.gameId, room: rt.localRoom };
      lanSaved = !!saved;
      $('warmupLanMode').textContent = saved ? '已指定' : '自動';
      lanPanel.hidden = false;
      lockLan(false);
    }
    $('warmupLanForm').onsubmit = function (event) {
      event.preventDefault();
      if (!lanScope || $('warmupLanSave').disabled) return;
      var ip = address.value.trim();
      if (!lan.valid(ip)) {
        address.setAttribute('aria-invalid', 'true');
        lanMessage('請填寫有效的私人 IPv4 地址，例如 192.168.1.20。', true);
        address.focus();
        return;
      }
      return update({ route: 'local-refresh', address: ip });
    };
    $('warmupLanClear').onclick = function () {
      if (lanScope && !this.disabled) return update({ route: 'local-refresh', address: '' });
    };
    address.oninput = function () {
      lanEditing = true;
      address.setAttribute('aria-invalid', 'false');
      resetSuggestions();
    };

    function controls(rt, hybrid) {
      toggles.forEach(function (toggle) {
        toggle.button.disabled = !rt;
        var enabled = rt && (toggle.route === 'local' ? !!rt.local : rt.on);
        toggle.button.setAttribute('aria-pressed', String(enabled === toggle.on));
      });
      var hint = hybrid ? '選用功能。請在同一個已登入的瀏覽器開啟 TV，手機會透過 Ably 嘗試建立本地直連。' : localHint;
      if (rt && rt.local) {
        if (!rt.hasKey || !rt.on) {
          hint = '已儲存直連設定。請先' + (!rt.hasKey ? '設定 Ably 金鑰' : '開啟即時連線') + '，本地 WebRTC 才會生效。';
        } else if (!rt.localReady) {
          hint = '請用已登入此群組總控制台的瀏覽器開啟 TV，等候本地連線就緒。';
        } else {
          hint = hybrid ? 'TV 已就緒。手機會各自嘗試直連，未能直連時可透過 Ably 預覽動作。' :
            'TV 已就緒。手機會各自嘗試直連。不同網絡或訪客 Wi-Fi 可能阻止直連，這些玩家仍可透過 Ably 或輪詢一起玩。';
        }
      }
      $('warmupLocalHint').textContent = hint;
    }
    function renderPhones(list, hybrid) {
      var counts = { rtc: 0, rt: 0, http: 0, both: 0, idle: 0 };
      var rows = document.createDocumentFragment();
      list.forEach(function (p) {
        var via = Object.hasOwn(paths, p.via) ? p.via : 'idle';
        counts[via]++;
        var row = document.createElement('tr'), name = document.createElement('th');
        name.scope = 'row';
        name.textContent = playerName(p.id) || '角色同步中';
        var path = document.createElement('small');
        path.textContent = paths[via];
        if (via === 'http' || via === 'both') path.className = 'is-http';
        name.appendChild(path);
        row.appendChild(name);
        [p.n, p.p50, p.p95, p.queue, p.skipped].forEach(function (value) {
          var cell = row.insertCell();
          cell.textContent = Number.isFinite(value) ? Math.round(value) : '—';
        });
        rows.appendChild(row);
      });
      $('warmupPaths').textContent = Object.keys(paths).filter(function (k) {
        return !hybrid || k !== 'http';
      }).map(function (k) {
        return paths[k] + ' ' + counts[k];
      }).join(' · ');
      $('warmupRows').replaceChildren(rows);
    }
    function hybridStatus(rt) {
      if (!rt.on || !rt.hasKey) {
        return (!rt.on ? '已關閉即時連線。' : '未設定 Ably 金鑰。') + 'TV 直接顯示伺服器畫面。';
      }
      if (rt.active) return 'TV 已連上 Ably，會先預覽操作。碰撞、得分及最終位置由 Netlify 判定。';
      // Only signed-in displays may report. A public TV may still be viewing.
      if (rt.reason === 'no_tv' || !rt.reason) return '毋須主 TV。用已登入的瀏覽器開啟 TV 可查看連線效能。';
      return (reasons[rt.reason] || '暫未收到 TV 預覽資料。') + '預覽中斷時，TV 會直接顯示伺服器畫面。';
    }
    function render(data) {
      var rt = data.rt, live = data.phase === 'lobby';
      var host = data.battle ? hostMode(data.battle.settings) : 'tv';
      var hybrid = host === 'hybrid', serverOnly = host === 'server';
      // The server expires old reports. Ignore reports for the previous game.
      var report = live && !serverOnly && data.report && data.report.gameId === data.gameId && data.report;
      var metrics = report && report.metrics;
      $('warmupAbly').hidden = $('warmupLocal').hidden = serverOnly;
      $('warmupLabel').textContent = hybrid ? 'TV 動作預覽（Ably）' : '即時連線（Ably）';
      controls(serverOnly ? null : rt, hybrid);
      battle.render(data);
      if (serverOnly) hideLan();
      else renderLan(data);
      $('warmupReport').hidden = false;
      $('warmupTV').textContent = !live ? '暖場已暫停' : host !== 'tv' ? hostNames[host] + ' · ' + serverState(data.battle) : rt.active ? 'TV 已連上 Ably' :
        report ? 'TV 使用輪詢' : '等待 TV 回報';
      $('warmupTV').classList.toggle('is-live', live && (host !== 'tv' ? data.battle.ready : rt.active));
      $('warmupFPS').textContent = metrics && Number.isFinite(metrics.fps) ? Math.round(metrics.fps) + ' FPS' : '';
      $('warmupPeers').hidden = !rt.localReady || !metrics || !Number.isInteger(metrics.localPeers);
      $('warmupPeers').textContent = $('warmupPeers').hidden ? '' : '已直連 ' + metrics.localPeers + ' 部手機';
      $('warmupReason').textContent = !live ? '返回等候畫面後會再顯示連線資料。' :
        hybrid ? hybridStatus(rt) :
        serverOnly ? (data.battle.joined ? '手機直接連線至伺服器，毋須主 TV。' : '等候玩家連線後啟動，毋須主 TV。') +
          '如連線失敗，可在暖場設定選擇 TV 並套用。' :
        reasons[rt.reason] || (!metrics ? '等候 TV 傳送操作資料。' : !metrics.players.length ? '等候玩家加入。' : '');
      $('warmupHybridMetrics').hidden = !hybrid;
      renderSummary(metrics, hybrid);
      $('warmupPhones').hidden = !metrics || !metrics.players.length;
      $('warmupDiagnostics').hidden = $('warmupPhones').hidden && $('warmupSkipped').hidden && $('warmupTiming').hidden;
      if (!$('warmupPhones').hidden) renderPhones(metrics.players, hybrid);
    }

    function visible() {
      return game && panel.open && !document.hidden && !$('app').hidden && !$('overview').hidden && !GameGroup.closed;
    }
    async function update(change, notice) {
      clearTimeout(timer);
      if (!visible()) return;
      var seq = ++version;
      var headers = { 'X-Admin-Token': GameGroup.adminToken() };
      // Only opaque routing IDs go to the server. Keep the address in this
      // browser and bind it to the new room after the server accepts the reset.
      var refresh = change && change.route === 'local-refresh' && lanScope;
      var action = change && change.route === 'battle' && change.body.action;
      var interval = 4000;
      try {
        if (change) {
          battle.lock(true);
          toggles.forEach(function (toggle) { toggle.button.disabled = true; });
          resetSuggestions();
          lockLan(true);
          $('warmupMsg').textContent = action ? '正在更新暖場…' : '正在更新連線設定…';
          if (action === 'settings' && change.body.settings.server === true) {
            var status = $('battleServerStatus');
            status.hidden = false;
            status.textContent = '正在檢查伺服器連線…';
            var available = await availableServer();
            if (seq !== version || !visible()) return;
            if (!available) {
              status.textContent = '未能連接 Netlify 暖場服務。設定未套用，請稍後再試或選擇 TV。';
              return update(null, status.textContent);
            }
            status.hidden = true;
          }
        }
        var data = change
          ? await WWYF.requestNs(game.api, 'POST', '/admin/' + change.route, change.body || refresh || { on: change.on }, headers)
          : await WWYF.requestNs(game.api, 'GET', '/admin/warmup', null, headers);
        if (seq !== version || !visible()) return;
        var storageError = false;
        if (refresh) {
          if (data.gameId !== refresh.gameId || data.phase !== 'lobby' || !data.rt.localRoom || data.rt.localRoom === refresh.room) {
            throw new Error('local_room_changed');
          }
          try { lan.save(data.gameId, data.rt.localRoom, change.address); }
          catch (_) { storageError = true; }
        } else if (lanScope && (!data.rt.local || !data.rt.on) && lan.read(lanScope.gameId, lanScope.room)) {
          // Disabling local transport invalidates the room even if storage is unavailable.
          try { lan.save(lanScope.gameId, lanScope.room, ''); } catch (_) {}
        }
        render(data);
        var show = data.battle && data.battle.show;
        if (data.battle && data.battle.sealing) interval = 750;
        else if (data.phase === 'lobby' && show && show.step < show.total - 1) interval = 1000;
        $('warmupMsg').textContent = notice || (action === 'settings' ? '已套用暖場設定。' : action === 'reset' ? '已重置暖場分數。' : '');
        if (refresh && lanScope) {
          if (storageError) {
            address.value = change.address;
            lanMessage('此瀏覽器未能儲存設定。暖場會使用自動連線，請稍後再試。', true);
          } else {
            lanMessage(change.address ? '已儲存地址，手機會重新嘗試直連。' : '已清除地址，手機會重新嘗試自動連線。');
          }
        }
      } catch (e) {
        if (seq !== version || !visible()) return;
        if (e.status === 401 && !GameGroup.adminToken()) { showLogin(); return; }
        // Do not replay a command against another host's newer game state.
        if (action && e.status === 409) return update(null, '暖場狀態有變，請確認最新資料後再操作。');
        controls(null);
        battle.lock(true);
        lockLan(true);
        $('warmupReport').hidden = true;
        $('warmupMsg').textContent = refresh ? '未能更新直連設定，請稍後再試。' :
          change ? '未能確認設定，正在重新讀取。' : '未能讀取暖場資料，正在重試…';
      } finally {
        if (seq === version && visible()) timer = setTimeout(update, interval);
      }
    }
    function sync() {
      clearTimeout(timer);
      version++;
      controls(null);
      $('battleServerStatus').hidden = true;
      battle.lock(true);
      lockLan(true);
      $('warmupReport').hidden = true;
      $('warmupRows').replaceChildren();
      if (visible()) {
        $('warmupMsg').textContent = '正在讀取暖場資料…';
        update();
      }
    }
    function setGame(active) {
      var next = active && active.waitingScreen === 'bubble-battle@v2' ? active : null;
      if (!next || !game || game.api !== next.api) {
        hideLan();
        battle.clear();
        $('warmupAbly').hidden = $('warmupLocal').hidden = true;
        $('warmupDiagnostics').open = false;
        if (next) {
          $('battleMain').href = GameCatalog.destination(next, 'admin') + '#live';
          $('battleTV').href = GameCatalog.destination(next, 'tv');
        }
      }
      game = next;
      panel.hidden = !game;
      if (!game) panel.open = false;
      $('warmupGame').textContent = game ? '只套用到「' + (game.shortName || game.name) + '」' : '';
      sync();
    }
    panel.addEventListener('toggle', sync);
    document.addEventListener('visibilitychange', sync);
    toggles.forEach(function (toggle) {
      toggle.button.onclick = function () {
        if (!this.disabled && this.getAttribute('aria-pressed') !== 'true') return update(toggle);
      };
    });
    return { setGame: setGame, sync: sync };
  }
  window.WarmupAdmin = { mount: mount };
})();
