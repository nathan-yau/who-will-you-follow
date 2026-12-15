/* One warm-up lifecycle for any game's phone and TV. A game feeds its own lobby
   snapshots. Only the selected activity may start its controller or transport.
   Keep one instance per adapter so switching back never doubles event handlers. */
(function () {
  'use strict';
  var activities = new Map();
  function register(id, activity) {
    if (!id || id === 'none' || !activity || activities.has(id) ||
        typeof activity.phone !== 'function' || typeof activity.tv !== 'function') {
      throw new Error('Invalid warm-up: ' + id);
    }
    activities.set(id, activity);
  }
  register('bubble-battle@v2', {
    phone: function (options) { return GNPad(options); },
    tv: function (options) { return GNWarmupTV(options); }
  });

  // A quiet lobby still shows each joined character. No physics or input
  // transport is needed. The group roster supplies names, never role data.
  function quietRoster(options) {
    var field = options.bubLayer.parentElement;
    var list = document.createElement('div'), names = new Map(), key = '';
    list.className = 'gn-quiet-roster';
    field.appendChild(list);
    WWYF.onRoster(function (data, namesChanged) {
      if (!namesChanged) return;
      names = new Map(data.characters.map(function (c) { return [c.id, c.name]; }));
      list.querySelectorAll('figcaption').forEach(function (label) {
        label.textContent = names.get(label.dataset.character) || '';
      });
    });
    return function (players) {
      field.classList.toggle('is-quiet', !!players);
      var next = players ? players.map(function (p) { return p.characterId; }).join(',') : '';
      if (next === key) return;
      key = next;
      list.replaceChildren();
      if (!players || !players.length) return;
      // Maximize square tiles inside the shared 1024 × 576 stage below the QR.
      var size = 0;
      for (var cols = 1; cols <= players.length; cols++) {
        var rows = Math.ceil(players.length / cols);
        size = Math.max(size, Math.min(948 / cols, 392 / rows) - 8);
      }
      list.style.setProperty('--tile', Math.min(152, Math.floor(size)) + 'px');
      players.forEach(function (p) {
        var card = document.createElement('figure'), img = document.createElement('img');
        var label = document.createElement('figcaption');
        img.alt = '';
        img.src = options.img(p.characterId, 'stale1');
        label.dataset.character = p.characterId;
        label.textContent = names.get(p.characterId) || '';
        card.append(img, label);
        list.appendChild(card);
      });
    };
  }

  function mount(role, options) {
    var instances = new Map(), active = null, selected, last, roster, previousQuiet;
    function show(controller, quiet) {
      if (role === 'phone' && active === controller && quiet === previousQuiet) return;
      previousQuiet = quiet;
      if (active && active !== controller) active.stop();
      active = controller;
      if (role === 'tv') {
        if (quiet && !roster) roster = quietRoster(options);
        if (roster) roster(quiet ? last.state.players || [] : null);
      } else {
        options.dash.hidden = options.dodge.hidden = !active;
        if (options.onVisibility) options.onVisibility(!!active, quiet);
      }
    }
    function stop() {
      last = null;
      show(null, false);
    }
    function update(state, sent) {
      if (!state.gameId || state.phase !== 'lobby' || state.screen === 'howto' || state.revealed) {
        stop();
        return;
      }
      last = { state: state, sent: sent };
      if (!selected) return;
      if (!activities.has(selected)) { show(null, true); return; }
      if (!instances.has(selected)) instances.set(selected, activities.get(selected)[role](options));
      show(instances.get(selected), false);
      active.update(state, sent);
    }
    show(null, false);
    GameNight.onChange(function (night) {
      var next = night.active === GameNight.game ? night.warmup : null;
      if (selected === next) return;
      var initial = selected === undefined;
      selected = next;
      if (!selected) { stop(); return; }
      if (last && (initial || !activities.has(selected))) update(last.state, last.sent);
      // Do not reuse an old local room, ticket or input tail when re-enabling.
      // The game's next normal poll supplies a fresh lobby snapshot.
      else stop();
    });
    return {
      update: update, stop: stop,
      act: function (kind, event) { return !!active && typeof active.act === 'function' && active.act(kind, event); },
      get engine() { return active && active.engine; },
      get transport() { return active ? active.transport : 'off'; },
      metrics: function () { return active && typeof active.metrics === 'function' ? active.metrics() : null; }
    };
  }
  window.GNWarmup = {
    register: register,
    phone: function (options) { return mount('phone', options); },
    tv: function (options) { return mount('tv', options); }
  };
})();
