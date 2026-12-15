/* 大電視 — TV sound. Audio only: nothing here ever draws a number or a clock.
   BGM (loops while a team is playing), SFX for 答中 / 跳過, a soft tick in the last 10 s of a turn, a fanfare with the rank page.
   Switches + volume come from the game settings (config.audioMusic / audioSfx / audioVol, sent in the public state as `audio`).
   Browsers keep audio locked until the page has had a click / key press / tap: unlock() runs on the cover's 開始 button (and on the first
   click anywhere); while it is locked every call fails silently (no errors, no console noise). Audio comes from the active theme. */
(function () {
  'use strict';
  var BGM_GAIN = 0.45;                       // the music sits well below the effects, so people can still talk
  var cfg = { music: true, sfx: true, vol: 50 };
  var unlocked = false, bgmWant = false, bgmOn = false, fadeT = 0;
  var log = [];                              // what really played (for the tests): { k:'bgm'|'sfx', name }
  var els = {};
  function el(id) { return els[id] || (els[id] = document.getElementById(id)); }
  function vol() { return Math.min(1, Math.max(0, cfg.vol / 100)); }
  function safe(fn) { try { var r = fn(); if (r && typeof r.catch === 'function') r.catch(function () {}); } catch (e) {} }

  function applyBgmVolume() { var a = el('aBgm'); if (a) safe(function () { a.volume = Math.min(1, vol() * BGM_GAIN); }); }
  function fadeTo(target, ms, done) {
    var a = el('aBgm'); if (!a) return;
    clearInterval(fadeT);
    var from = a.volume, steps = Math.max(1, Math.round(ms / 50)), i = 0;
    fadeT = setInterval(function () {
      i++; safe(function () { a.volume = Math.min(1, Math.max(0, from + (target - from) * (i / steps))); });
      if (i >= steps) { clearInterval(fadeT); if (done) done(); }
    }, 50);
  }
  function syncBgm() {
    var a = el('aBgm'); if (!a || !a.getAttribute('src')) return;
    var play = bgmWant && cfg.music && cfg.vol > 0 && unlocked;
    if (play && !bgmOn) {
      bgmOn = true; safe(function () { a.volume = 0; return a.play(); });
      log.push({ k: 'bgm', name: 'start' });
      fadeTo(Math.min(1, vol() * BGM_GAIN), 600);
    } else if (!play && bgmOn) {
      bgmOn = false; log.push({ k: 'bgm', name: 'stop' });
      fadeTo(0, 400, function () { if (!bgmOn) safe(function () { a.pause(); }); });
    } else if (play) {
      clearInterval(fadeT); applyBgmVolume();
    }
  }
  /* play one effect now (the clip restarts if it is still sounding) */
  function sfx(name) {
    var a = el('aSfx_' + name);
    if (!a || !cfg.sfx || cfg.vol <= 0 || !unlocked) return false;
    safe(function () { a.currentTime = 0; a.volume = vol(); return a.play(); });
    log.push({ k: 'sfx', name: name });
    return true;
  }
  /* call from a user gesture: lets the browser play sound from now on */
  function unlock() {
    if (unlocked) return;
    var ids = ['aBgm', 'aSfx_ok', 'aSfx_skip', 'aSfx_tick', 'aSfx_fanfare'];
    ids.forEach(function (id) {
      var a = el(id); if (!a || (id === 'aBgm' && (bgmWant || bgmOn))) return;   // never pause a track that is about to play
      safe(function () {
        a.muted = true; var r = a.play();
        var back = function () { a.pause(); a.currentTime = 0; a.muted = false; };
        if (r && r.then) r.then(back, function () { a.muted = false; }); else back();
      });
    });
    unlocked = true;
    var h = document.getElementById('audioHint'); if (h) h.hidden = true;
    syncBgm();
  }
  function configure(a) {
    if (!a) return;
    cfg = { music: a.music !== false, sfx: a.sfx !== false, vol: typeof a.vol === 'number' ? Math.min(100, Math.max(0, a.vol)) : 50 };
    var h = document.getElementById('audioHint'); if (h) h.hidden = unlocked || !(cfg.music || cfg.sfx) || cfg.vol <= 0;
    syncBgm();
  }
  function bgm(on) { bgmWant = !!on; syncBgm(); }

  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { unlock(); }, { once: false, passive: true }); });

  // A changed src stops playback. Resume only if this turn wants music and the user already unlocked it.
  var lastTrack = '';
  GameTheme.onChange(function () {
    var track = GameTheme.asset('audio-bgm');
    if (track === lastTrack) return;
    lastTrack = track;
    clearInterval(fadeT);
    bgmOn = false;
    syncBgm();
  });

  window.BT_AUDIO = {
    unlock: unlock, configure: configure, bgm: bgm, sfx: sfx,
    get state() { var a = el('aBgm'); return { unlocked: unlocked, music: cfg.music, sfx: cfg.sfx, vol: cfg.vol, bgmWanted: bgmWant, bgmPlaying: bgmOn, bgmVolume: a ? a.volume : null, bgmPaused: a ? a.paused : null, loop: a ? a.loop : null }; },
    get log() { return log.slice(); }, clearLog: function () { log.length = 0; }
  };
})();
