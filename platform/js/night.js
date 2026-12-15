/* One shared night for the hub, sign-in, phones, TVs and host controls.
   Game responses advertise changes. Screens without a game poll check the night directly. */
(function () {
  'use strict';
  var script = document.currentScript;
  var ROOT = new URL('../../', script.src).href;
  var GAME = script.dataset.game || '', ROLE = script.dataset.role || '';
  // A direct legacy photo-pick URL also works entirely offline.
  if (document.documentElement.dataset.gnRole === 'home' || (ROLE === 'app' && !GameGroup.scoped)) return;
  var current, checking, navigating;
  var listeners = new Set(), pendingRevision = -1;
  function notify(fn, next, prev) {
    // A failure in one optional module must not block the rest of the screen.
    try { fn(next, prev); } catch (error) { console.error(error); }
  }
  function go(n) {
    if (!GAME || GAME === n.active || (ROLE !== 'tv' && ROLE !== 'phone') || navigating) return;
    if (ROLE === 'phone') {
      navigating = true;
      location.replace(GameGroup.url(ROOT + 'characters/?auto=1'));
      return;
    }
    navigating = true;
    GameCatalog.manifest(n.active).then(function (m) {
      if (current.active !== n.active) { navigating = false; go(current); return; }
      location.replace(GameCatalog.destination(m, 'tv'));
    }).catch(function () { navigating = false; setTimeout(function () { go(current); }, 2000); });
  }
  function accept(n) {
    if (!n || !n.active || GameGroup.closed) return current;
    if (current && GameGroup.scoped && n.generation !== current.generation) {
      // Mini-game timers, team identities and in-flight polls belong to the old activity.
      if (n.generation > current.generation) GameGroup.restart();
      return current;
    }
    if (current && (n.revision < current.revision || (n.revision === current.revision &&
        (!GameGroup.scoped || n.group.name === current.group.name)))) return current;
    var prev = current;
    current = n;
    GameGroup.show(n.group);
    if (!prev || n.theme !== prev.theme || n.scheme !== prev.scheme) GameTheme.apply(n.theme);
    go(n);
    listeners.forEach(function (fn) { notify(fn, n, prev); });
    return current;
  }
  function refresh() {
    if (!checking) {
      checking = GameAPI.platform('GET', '/night').then(function (r) {
        return accept(r.night);
      }).finally(function () {
        checking = null;
        // A game poll can see a newer revision than the in-flight night read.
        var again = pendingRevision;
        pendingRevision = -1;
        if (again >= 0 && (!current || again > current.revision)) sync();
      });
    }
    return checking;
  }
  function sync() { if (!document.hidden && !GameGroup.closed) refresh().catch(GameGroup.loading); }
  GameAPI.onNight(function (active, revision, data) {
    if (data) accept(data);
    else if (!current || revision > current.revision || (revision == null && active !== current.active)) {
      if (checking && Number.isInteger(revision)) pendingRevision = Math.max(revision, pendingRevision);
      else sync();
    }
  });
  window.GameNight = {
    root: ROOT, game: GAME, role: ROLE, registry: GameCatalog.registry, games: GameCatalog.games, manifest: GameCatalog.manifest, themes: GameTheme.catalog,
    refresh: refresh, get current() { return current; },
    active: function () { return (current ? Promise.resolve(current) : refresh()).then(function (n) { return n.active; }); },
    onChange: function (fn) {
      listeners.add(fn);
      if (current) notify(fn, current, null);
      return function () { listeners.delete(fn); };
    }
  };
  GameNight.ready = refresh().catch(function () { GameGroup.loading(); return null; });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', function (e) { if (e.persisted) sync(); });
  if (!GAME || ROLE === 'admin') setInterval(sync, 4000);
  // TV also displays the group name. Renaming the group doesn't change the game revision.
  else if (GameGroup.scoped && ROLE === 'tv') setInterval(sync, 15000);
})();
