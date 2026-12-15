/* The avatar gallery, animation frames and roster subscription share a single
   cache per page. Keep the existing game client methods as public aliases. */
(function () {
  'use strict';
  var SELF_ROOT = GameGroup.root, ROOT = GameAPI.root, platform = GameAPI.platform;
  /* Character IDs stay fixed. The assigned animal and the style can both
     change during a game. Fixed gallery previews use iconUrl directly. */
  var rosterState, rosterRequest, watching = false;
  var characters = Object.create(null), rosterListeners = [], iconListeners = [];
  function iconStyle(style) {
    if (!style || style === 'auto') return GameTheme.iconStyle();
    return /^[a-z][a-z0-9-]*$/.test(style) ? style : 'meadow';
  }
  function activeStyle() { return iconStyle(rosterState && rosterState.iconStyle); }
  function assigned(id, c) {
    var item = characters[id] || c;
    if (item && item.iconId) return item.iconId;
    return /^character_\d\d$/.test(id) ? id.slice(-2) : null;
  }
  function spriteId(id) {
    var icon = assigned(id);
    return icon && activeStyle() === 'meadow' && +icon <= 20 ? 'character_' + icon : '';
  }
  // The generated sprite fit table describes only the original meadow art.
  function spriteDx(id) {
    var slot = spriteId(id);
    return slot && window.wwyfSpriteDx ? window.wwyfSpriteDx(slot) : 0;
  }
  function spriteBox(id) {
    var slot = spriteId(id);
    return slot && window.wwyfSpriteBox ? window.wwyfSpriteBox(slot) : [0.09, 0.09, 0.91, 0.91];
  }
  function iconUrl(style, icon, frame) {
    var path = SELF_ROOT + 'shared/characters/';
    style = iconStyle(style);
    if (style === 'meadow' && +icon <= 20) {
      if (icon === '05' && frame === 'hit1') frame = 'hit2'; // original hit1 is outline-only
      return path + 'character_' + icon + '/' + (frame || 'stale1') + '.webp?v=6';
    }
    return path + 'icons/' + style + '/' + icon + '.webp';
  }
  function charImg(id, frame, c) {
    frame = frame || 'stale1';
    c = characters[id] || c;
    var icon = assigned(id, c), src;
    if (icon) src = iconUrl(activeStyle(), icon, frame);
    else if (c && c.custom) {
      // Read-only fallback for old rosters with more characters than slots.
      src = ROOT + '/platform/char-img/' + encodeURIComponent(id) + '/' + frame + '.webp?v=c' + (c.v || 1);
    } else {
      // The first game state can arrive before a newly added character's roster row.
      src = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
    }
    // A fragment preserves the role + requested frame in generated markup, even
    // when a static preset shares one file for idle, running and hit frames.
    return src + '#gn-char=' + encodeURIComponent(id) + '/' + frame;
  }
  function notify(listeners, value, detail) {
    listeners.forEach(function (fn) { try { fn(value, detail); } catch (e) { console.error(e); } });
  }
  function syncIcons() {
    document.querySelectorAll('img[data-gn-character],img[src*="#gn-char="]').forEach(function (node) {
      var current = node.getAttribute('src') || '';
      var binding = /#gn-char=([\w-]+)\/(\w+)$/.exec(current);
      var id = node.dataset.gnCharacter || (binding && binding[1]);
      if (!id) return;
      var src = charImg(id, node.dataset.gnFrame || (binding && binding[2]));
      if (current === src) return;
      node.src = src;
      notify(iconListeners, node, id);
    });
  }
  function setRoster(data) {
    var list = data.characters || data.roster;
    if (!Array.isArray(list)) return rosterState;
    var revision = Number.isInteger(data.iconRevision) ? data.iconRevision : -1;
    if (rosterState && revision <= rosterState.iconRevision) return rosterState;
    var namesChanged = !rosterState || list.some(function (c) {
      return !characters[c.id] || characters[c.id].name !== c.name;
    });
    rosterState = {
      characters: list, iconRevision: revision, iconStyle: data.iconStyle || 'auto',
      host: data.host || (rosterState && rosterState.host) || 'character_01'
    };
    characters = Object.create(null);
    list.forEach(function (c) { characters[c.id] = c; });
    syncIcons();
    notify(rosterListeners, rosterState, namesChanged);
    return rosterState;
  }
  function readRoster() {
    if (!rosterRequest) {
      rosterRequest = platform('GET', '/roster?all=1').catch(function (err) {
        if (rosterState) return rosterState;
        if (GameGroup.scoped) throw err;
        return fetch(SELF_ROOT + 'shared/characters/characters.json', { cache: 'no-cache' }).then(function (r) {
          if (!r.ok) throw err;
          return r.json();
        });
      }).then(setRoster).finally(function () { rosterRequest = null; });
    }
    return rosterRequest;
  }
  // Only pages using avatars subscribe. Skip hidden tabs and coalesce lookups
  // shared by the picker, team form and games.
  function watchRoster() {
    if (watching) return;
    watching = true;
    function refresh() {
      if (!document.hidden) readRoster().catch(function () {});
    }
    setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
  }
  function roster(all) {
    watchRoster();
    return readRoster().then(function (data) {
      if (all) return data;
      return Object.assign({}, data, { characters: data.characters.filter(function (c) { return !c.removed; }) });
    });
  }
  function onRoster(fn) {
    watchRoster();
    rosterListeners.push(fn);
    if (rosterState) fn(rosterState, true);
    else readRoster().catch(function () {});
  }
  if (window.GameTheme) GameTheme.onChange(function () {
    if (!rosterState || rosterState.iconStyle === 'auto') syncIcons();
  });

  Object.assign(GameAPI, {
    roster: roster, setRoster: setRoster, onRoster: onRoster,
    iconUrl: iconUrl, charImg: charImg, spriteDx: spriteDx, spriteBox: spriteBox,
    onIcon: function (fn) { iconListeners.push(fn); }
  });
})();
