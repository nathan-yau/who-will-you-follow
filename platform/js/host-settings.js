/* Game, entry, theme and warm-up are one versioned draft. Only Apply publishes. */
'use strict';
window.HostSettings = {
  mount: function ({ request, ask, onActive, msg, esc }) {
    const $ = id => document.getElementById(id);
    const entry = HostJoin.mount($('nightMode')), icon = HostUI.icon;
    let games = [], night, selected, warmups, saving = false;
    function previewTheme() {
      var id = $('nightTheme').value, preview = $('nightScene');
      preview.hidden = true;
      GameTheme.pack(id).then(function (pack) {
        if ($('nightTheme').value !== id) return;
        preview.src = pack.assets['tv-bg'];
        preview.hidden = false;
      }).catch(function () {
        if ($('nightTheme').value === id) msg('nightMsg', '未能載入完整主題，請稍後重試。', true);
      });
    }
    function updateControls() {
      if (!selected || !night) return;
      var mode = $('nightMode').value;
      var changed = selected.id !== night.active || mode !== night.joinMode || $('nightTheme').value !== night.theme ||
        ($('nightWarmup').value || 'none') !== (night.warmup || 'none');
      $('nightTheme').disabled = saving;
      entry.setDisabled(saving);
      $('nightWarmup').disabled = saving || !selected.waitingScreen;
      $('publishActions').hidden = !changed && !saving;
      $('revertGame').disabled = saving;
      $('openGame').hidden = changed || saving;
      $('nightApply').disabled = saving || !changed;
      $('nightApply').textContent = saving ? '套用中…' : '套用設定';
      var previous = night.modes[selected.id];
      var hint = selected.entryHints?.[mode] || HostJoin.hint(mode);
      $('nightHint').textContent = HostJoin.clears(previous, mode)
        ? '更改後會清空原有隊伍登記，保留個人角色。' + hint
        : hint;
    }
    function selectGame(g) {
      selected = g;
      const options = $('nightWarmup');
      options.replaceChildren();
      $('warmupField').hidden = !g.waitingScreen;
      if (g.waitingScreen) {
        options.add(new Option(warmups[g.waitingScreen].label, g.waitingScreen));
        options.add(new Option('靜態等候（不玩小遊戲）', 'none'));
        options.value = night.warmups?.[g.id] || g.waitingScreen;
      }
      entry.reset(g.joinModes, night.modes[g.id], g);
      $('games').querySelectorAll('[data-game]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.game === g.id));
        b.closest('.game').classList.toggle('is-on', b.dataset.game === g.id);
      });
      updateControls();
    }

    function renderGames() {
      if (!games.length || !night) return;
      var running = games.find(function (g) { return g.id === night.active; });
      if (!running) throw new Error('未能載入主遊戲');
      const label = warmups[night.warmup]?.label || '';
      $('currentGame').textContent = '目前 · ' + running.shortName;
      $('openGame').href = GameCatalog.destination(running, 'admin');
      onActive(running, night, label);
      $('games').innerHTML = games.map(function (g) {
        return '<div class="game"><button type="button" class="game__choice" data-game="' + esc(g.id) + '" aria-pressed="false">' +
          '<i class="game-symbol">' + icon(g.icon || 'game') + '</i>' +
          '<span class="game-main"><span class="game__name">' + esc(g.shortName || g.name) + '</span>' +
          '<span class="game__meta">' + esc(g.players.best) + ' 人 · 約 ' + g.durationMin + ' 分鐘</span></span></button>' +
          '<span class="game__links"><a href="' + esc(GameCatalog.destination(g, 'admin')) + '" aria-label="' + esc(g.shortName) + '控制台" title="控制台">' + icon('settings') + '</a><a data-tv href="' + esc(GameCatalog.destination(g, 'tv')) + '" target="_blank" rel="noopener" aria-label="開啟' + esc(g.shortName) + ' TV" title="開啟 TV">' + icon('tv') + '</a></span></div>';
      }).join('');
      // Platform sessions belong to this tab. Keep every TV entry here
      // without copying credentials to persistent storage or the URL.
      let tvTarget = '_blank';
      try { if (sessionStorage.getItem('tl.system')) tvTarget = '_self'; } catch (_) {}
      document.querySelectorAll('#battleTV, #hostTools a:not([data-app]), #games a[data-tv]').forEach(function (a) {
        a.target = tvTarget;
      });
      selectGame(selected || running || games[0]);
    }
    function syncNight(n) {
      if (!games.length || !n || (night && n.revision <= night.revision)) return;
      night = n;
      selected = null;
      $('nightTheme').value = n.theme;
      previewTheme();
      renderGames();
    }
    GameNight.onChange(function (n) { if (!$('app').hidden) syncNight(n); });
    $('games').addEventListener('click', function (e) {
      var b = e.target.closest('[data-game]');
      if (!b || saving) return;
      if (selected && selected.id === b.dataset.game) return;
      selectGame(games.find(function (g) { return g.id === b.dataset.game; }));
      msg('nightMsg', '');
    });
    $('nightTheme').addEventListener('change', previewTheme);
    ['nightTheme', 'nightMode', 'nightWarmup'].forEach(function (id) {
      $(id).addEventListener('change', function () { msg('nightMsg', ''); updateControls(); });
    });
    $('revertGame').onclick = function () {
      $('nightTheme').value = night.theme;
      previewTheme();
      selectGame(games.find(function (g) { return g.id === night.active; }));
      msg('nightMsg', '');
    };
    $('nightApply').addEventListener('click', async function () {
      if (!night || !selected || saving) return;
      var mode = $('nightMode').value;
      var change = { warmup: $('nightWarmup').value || 'none', game: selected.id, joinMode: mode, theme: $('nightTheme').value, expectedRevision: night.revision };
      if (HostJoin.clears(night.modes[selected.id], mode) &&
          !await ask('更改加入方式？', '現有隊伍登記會清空，玩家需重新入隊。個人角色會保留。', '確認更改')) return;
      saving = true; updateControls();
      try {
        await GameTheme.pack(change.theme).catch(function () { throw new Error('主題素材清單未完整載入，請稍後重試。'); });
        var result = await request('POST', 'night', change);
        syncNight(result.night);
        msg('nightMsg', '已套用。手機、TV 及控制台會自動更新。');
      } catch (e) {
        if (e.code === 'stale_night') await GameNight.refresh().catch(function () {});
        msg('nightMsg', e.message, true);
      } finally { saving = false; updateControls(); }
    });

    function initialize(list, themes, registry, state) {
      games = list;
      warmups = registry.warmupCatalog;
      $('nightTheme').replaceChildren();
      Object.entries(themes.themes).forEach(function ([key, theme]) {
        theme.versions.forEach(function (version) {
          const label = theme.label + (theme.versions.length > 1 ? ' ' + version : '');
          $('nightTheme').add(new Option(label, key + '@' + version));
        });
      });
      night = null;
      syncNight(state);
    }
    return { initialize };
  }
};
