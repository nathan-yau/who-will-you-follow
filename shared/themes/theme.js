/* The only theme loader. Each registered version owns its artwork, styles and
   sound. Existing game state stays mounted while the next pack loads. */
(function () {
  'use strict';
  var root = new URL('./', document.currentScript.src), el = document.documentElement;
  var portal = ['home', 'system'].includes(el.dataset.gnRole);
  var key = portal ? 'tl.portal-theme' : GameGroup.key('gn.theme.v2');
  var catalogInfo, catalogRequest, active, wanted, pending, retry;
  var listeners = [], manifests = Object.create(null);
  function read(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('Theme HTTP ' + r.status);
      return r.json();
    });
  }
  function catalog() {
    if (!catalogRequest) catalogRequest = read(new URL('registry.json?v=4', root)).then(function (data) {
      catalogInfo = data;
      return data;
    }).catch(function (e) {
      catalogRequest = null; throw e;
    });
    return catalogRequest;
  }
  function iconStyle(spec) {
    var name = (spec || el.dataset.theme || '').split('@')[0];
    var info = catalogInfo && catalogInfo.themes[name];
    return info && info.iconStyle || 'meadow';
  }
  function pack(spec) {
    if (manifests[spec]) return manifests[spec];
    return manifests[spec] = catalog().then(function (registry) {
      var parts = spec.split('@'), info = registry.themes[parts[0]];
      if (parts.length !== 2 || !info || !info.versions.includes(parts[1])) throw new Error('Unknown theme');
      var base = new URL(parts[0] + '/' + parts[1] + '/', root);
      return read(new URL('pack.json', base)).then(function (data) {
        var assets = Object.create(null);
        registry.requiredAssets.forEach(function (name) {
          if (!data.assets[name]) throw new Error(spec + ' missing ' + name);
        });
        Object.keys(data.assets).forEach(function (name) {
          var file = data.assets[name];
          if (!/^[a-z0-9-]+$/.test(name) || !/^(img|fonts|audio)\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file))
            throw new Error('Invalid pack asset ' + name);
          assets[name] = new URL(file, base).href;
        });
        return { id: spec, name: parts[0], scheme: info.scheme, iconStyle: iconStyle(spec), assets: assets, css: new URL('theme.css?v=3', base).href };
      });
    }).catch(function (e) { delete manifests[spec]; throw e; });
  }
  function asset(name) { return active && active.assets[name] || ''; }
  function sync(container) {
    if (!active || !container) return;
    function update(node) {
      var url = asset(node.dataset.gnAsset);
      if (url && node.src !== url) node.src = url;
    }
    if (container.dataset && container.dataset.gnAsset) update(container);
    container.querySelectorAll('[data-gn-asset]').forEach(update);
  }
  function activate(p, link) {
    var old = document.getElementById('gn-theme');
    var style = el.style;
    if (active) Object.keys(active.assets).forEach(function (name) {
      if (!(name in p.assets)) style.removeProperty('--gn-asset-' + name);
    });
    Object.keys(p.assets).forEach(function (name) {
      style.setProperty('--gn-asset-' + name, 'url("' + p.assets[name] + '")');
    });
    active = p;
    pending = null;
    el.dataset.theme = p.name;
    el.dataset.gnScheme = p.scheme;
    link.media = 'all';
    if (old) old.remove();
    link.id = 'gn-theme';
    sync(document);
    var bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = getComputedStyle(el).getPropertyValue('--gn-bg').trim();
    try { localStorage.setItem(key, p.id); } catch (e) {}
    listeners.forEach(function (fn) { try { fn(p); } catch (e) { console.error(e); } });
  }
  function apply(spec) {
    if (!spec || spec === wanted) return;
    clearTimeout(retry);
    if (pending) { pending.remove(); pending = null; }
    wanted = spec;
    if (active && active.id === spec) return;
    function failed(e) {
      if (spec !== wanted) return;
      if (pending) { pending.remove(); pending = null; }
      console.warn('Unable to load theme', spec, e);
      retry = setTimeout(function () { wanted = null; apply(spec); }, 4000);
    }
    pack(spec).then(function (p) {
      if (spec !== wanted || (pending && pending.href === p.css)) return;
      var link = document.createElement('link');
      pending = link;
      link.rel = 'stylesheet'; link.href = p.css; link.media = 'not all';
      link.onload = function () { if (link === pending) activate(p, link); };
      link.onerror = function () { if (link === pending) failed('stylesheet'); };
      document.head.insertBefore(link, document.getElementById('gn-surfaces'));
    }).catch(failed);
  }
  window.GameTheme = {
    apply: apply, iconStyle: iconStyle, asset: asset, sync: sync, catalog: catalog, pack: pack,
    onChange: function (fn) { listeners.push(fn); if (active) fn(active); }
  };
  document.addEventListener('DOMContentLoaded', function () { sync(document); });
  function boot() {
    catalog().then(function (r) {
      if (wanted) return;
      var spec;
      try { spec = localStorage.getItem(key); } catch (e) {}
      var parts = (spec || '').split('@'), info = r.themes[parts[0]];
      apply(parts.length === 2 && info && info.versions && info.versions.includes(parts[1]) ? spec : r.default);
    }).catch(function () { if (!wanted) setTimeout(boot, 4000); });
  }
  // A downloaded projector bundle has its own local styles and no HTTP server.
  if (location.protocol === 'file:' && document.currentScript.hasAttribute('data-offline-pack')) return;
  boot();
  // The local photo tool also works without a event API.
  if (el.dataset.gnRole === 'app') window.addEventListener('storage', function (e) {
    if (e.key === key && e.newValue) apply(e.newValue);
  });
})();
