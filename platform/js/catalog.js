/* Static, versioned manifests. Registry order, lifecycle capabilities and entries
   all originate in the corresponding game folder. No active state lives here. */
(function () {
  'use strict';
  var ROOT = GameGroup.root, catalog, manifests = Object.create(null);
  function json(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function registry() {
    if (!catalog) catalog = json(ROOT + 'games/registry.json?v=3').catch(function (e) { catalog = null; throw e; });
    return catalog;
  }
  function manifest(id) {
    if (!manifests[id]) {
      var base = ROOT + 'games/' + id + '/';
      manifests[id] = json(base + 'manifest.json?v=3').then(function (m) {
        if (m.id !== id || !m.entry) throw new Error('無效的遊戲資料');
        m.base = base;
        return m;
      }).catch(function (e) { delete manifests[id]; throw e; });
    }
    return manifests[id];
  }
  function games() {
    return registry().then(function (r) {
      return Promise.all(r.games.map(function (g) {
        return manifest(g.id).then(function (m) { return Object.assign({}, m, g); });
      }));
    });
  }

  function destination(game, role) {
    if (!game.entry[role]) throw new Error('遊戲未提供這個畫面');
    return GameGroup.url(new URL(game.entry[role], game.base).href);
  }
  async function title(game, node) {
    if (!node) return;
    node.dataset.gameTitle = game.id;
    // Discard the old heading immediately, even if the next title file fails.
    const overlay = Array.from(node.querySelectorAll('.deco'));
    const heading = document.createElement('h1'), line = document.createElement('span');
    heading.className = 'title title--zh';
    heading.id = 'title';
    line.className = 'title__line title__line--1';
    line.textContent = game.shortName || game.name;
    heading.appendChild(line);
    node.replaceChildren(...overlay, heading);
    try {
      const res = await fetch(new URL(game.title || 'title.html', game.base), { cache: 'no-cache' });
      const markup = res.ok && await res.text();
      if (!markup || node.dataset.gameTitle !== game.id) return;
      const template = document.createElement('template');
      template.innerHTML = markup;
      node.replaceChildren(...overlay, template.content);
    } catch (_) { /* The text fallback still identifies the game. */ }
  }
  window.GameCatalog = { registry, manifest, games, destination, title };
})();
