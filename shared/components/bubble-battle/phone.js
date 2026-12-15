/* The same thumb controls for both games. Dynamic text is always plain text.
   The pad supplies just this player's public row and the TV's ceremony. */
(function () {
  'use strict';
  var items = {
    shield: ['護盾', '可以擋一次撞擊'],
    speed: ['加速', '移動速度提升'],
    star: ['幸運星', '下次擊破多 1 分']
  };
  function text(el, value) {
    if (el.textContent !== String(value)) el.textContent = value;
  }
  function animate(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
  function touchPhone() {
    return navigator.maxTouchPoints > 0 && (!window.matchMedia || window.matchMedia('(pointer: coarse)').matches);
  }
  function landscape() { return window.innerWidth > window.innerHeight; }
  function needsTurn(mode) {
    var def = window.GNPartyCatalog && window.GNPartyCatalog[mode];
    return !!(def && def.landscape && touchPhone() && !landscape());
  }
  // The main game must remain interactive. Only a genuine lobby exit can
  // request this brief hint, including a direct navigation to the next page.
  var portrait = null;
  function dismiss() {
    if (!portrait) return;
    clearTimeout(portrait.timer);
    window.removeEventListener('resize', rotated);
    portrait.remove(); portrait = null;
  }
  function rotated() { if (!landscape()) dismiss(); }
  function suggestPortrait() {
    if (!landscape() || !touchPhone() || portrait) return;
    portrait = document.createElement('aside');
    portrait.id = 'bbPortrait';
    portrait.innerHTML = '<span role="status">請將手機轉返直向，繼續遊戲。</span>' +
      '<button type="button" aria-label="關閉提示">×</button>';
    portrait.querySelector('button').addEventListener('click', dismiss);
    document.body.appendChild(portrait);
    portrait.timer = setTimeout(dismiss, 8000);
    window.addEventListener('resize', rotated);
  }
  function marker() { return GameGroup.key('gn.warmup.portrait'); }
  if (typeof document !== 'undefined' && !document.getElementById('pad') && window.GameGroup) {
    try {
      var expires = Number(sessionStorage.getItem(marker()));
      sessionStorage.removeItem(marker());
      if (expires > Date.now()) suggestPortrait();
    } catch (_) { /* private storage may be unavailable */ }
  }
  function ceremony(show, row) {
    if (!show || !show.scenes.length || !row) return { title: '請望 TV', note: '暖場頒獎中，等候主持人指示。' };
    // Never use the full list to announce a future winner. Keep previous
    // personal results during the photo, including tied ranks.
    var announced = show.scenes.slice(0, show.step + 1);
    var current = announced[announced.length - 1];
    var mine = announced.filter(function (s) { return s.ids.indexOf(row.id) !== -1; });
    var award = mine.find(function (s) { return s.type === 'award'; });
    var placed = show.kind !== 'awards' && mine.find(function (s) { return s.type === 'rank'; });
    var ranked = show.kind !== 'awards' && row.rank && (placed || current.type === 'photo');
    return {
      title: award ? award.title : placed ? placed.title : '請望 TV',
      note: [ranked ? '第 ' + row.rank + ' 名' : '', award && award.reason].filter(Boolean).join(' · ') ||
        (current.type === 'photo' ? '多謝參與暖場！' : '留意 TV 公布結果。'),
      medal: !!(award || placed), celebrate: mine.indexOf(current) !== -1 && current.type !== 'photo'
    };
  }
  // Trusted SVG artwork only. No TV, roster or player text enters the icons.
  // A consistent animal silhouette links the carried player to the throw arc.
  var bunny = '<path d="M-8 0C-12-14-5-15-3-3h6C5-15 12-14 8 0c8 13-24 13-16 0Z" fill="#fff9eb"/><path d="M-4 3v.4M4 3v.4"/>';
  var art = {
    adventure: '<path fill="#ffcc5d" d="M9 5v38M9 7Q18 1 26 7T42 7l-5 10 5 10q-8 5-16 0T9 27"/><path d="M3 43h14M18 16l4 4 7-7"/>',
    hands: '<g transform="translate(24 16)">' + bunny + '</g><path fill="#fff9e5" d="m8 42-4-18q0-6 5-3l5 10q7-5 7 7v4Zm32 0 4-18q0-6-5-3l-5 10q-7-5-7 7v4Z"/>',
    put: '<g transform="translate(14 28)">' + bunny + '</g><path fill="#fff" d="M31 6h8v17h6L35 34 25 23h6Z"/><path d="M4 42h40"/>',
    toss: '<g transform="translate(14 34) rotate(-18)">' + bunny + '</g><path d="M6 16Q24-5 41 17" stroke-dasharray="3 6"/><path fill="#ffdc69" d="M30 21 42 12l2 15Z"/>',
    lob: '<g transform="translate(24 35)">' + bunny + '</g><path d="M6 25v12m36-14v12"/><path fill="#ffdc69" d="M12 14 24 3l12 11Z"/>',
    escape: '<g transform="translate(24 23) scale(1.18)">' + bunny + '</g><path d="m9 9-6 8 4 6-4 7m36-21 6 8-4 6 4 7"/>',
    push: '<path fill="#fff9e5" d="m7 32-4-8q-1-6 5-4l4 5V12q2-5 6-2V7q3-5 6 1v3q4-3 6 2v5q6-2 6 3v6q0 5-6 11v5H13v-5Z"/><path d="M18 10v9m6-9v9m6-3v5M12 25q6 0 8 6M38 5l6 5-6 5"/>',
    float: '<circle cx="22" cy="28" r="16" fill="#a4eeff"/><g transform="translate(22 29) scale(.9)">' + bunny + '</g><circle cx="40" cy="9" r="5" fill="#fff"/>',
    rescue: '<path d="M7 21q-6-7 1-13m5 11q-4-4 0-8m28 10q6-7-1-13m-5 11q4-4 0-8"/><path fill="white" d="M9 33h30l-4-15q-2-10-11-10t-11 10Z"/><path d="M24 15v12m-6-6h12M6 34v7h36v-7" fill="#ff7e68"/>',
    counter: '<path d="M6 9Q16 8 24 3q7 5 18 6-2 25-18 35Q9 34 6 9Z" fill="#ffe38e"/><path fill="#fff" d="M17 32V22h-5l12-11 12 11h-6v10Z"/>',
    press: '<path d="M5 42v-7h38v7Z" fill="#fff"/><path d="M9 35v-5q0-6 7-6h16q7 0 7 6v5Z" fill="#ff7067"/><path fill="#fff" d="M19 4h10v6h6L24 20 13 10h6Z"/>',
    stone: '<path d="m5 19 22 1m-24 9h25M8 38h11"/><path fill="#becaff" d="M25 8h10l10 11-2 14-11 7-15-7-3-13Z"/><path d="M15 21h12l7-12m-7 12 4 9 12 2"/>',
    climb: '<path d="M40 4v40h-9V4ZM5 30l10-9 10 9M5 16 15 6l10 10M15 22v20"/>',
    star: '<path d="m24 3 7 13 14 2-10 11 2 15-13-7-13 7 2-15L3 18l14-2Z" fill="#ffda52"/><path d="M19 21v4m10-4v4"/>',
    boots: '<path d="m3 15 7 2m-8 9h7m-4 9 3-1"/><path fill="#fff5e1" d="M16 6h19l-5 18q14-1 14 14l-8 4H12l-2-5Z"/><path d="M16 14h16M12 35h31M16 22l7 2-7 2" fill="#ff9446"/>',
    magnet: '<g transform="rotate(29 24 24)"><path fill="#ff827c" d="M6 6h11v19a7 7 0 0 0 14 0V6h11v19a18 18 0 0 1-36 0Z"/><path d="M6 6h11v9H6ZM31 6h11v9H31Z" fill="#fff"/></g>',
    heart: '<path d="M24 43Q-3 23 5 11q8-11 19 0 11-11 19 0 8 12-19 32Z" fill="#ff7989"/><path d="M24 16v14m-7-7h14" stroke="white" stroke-width="5"/>',
    fruit: '<path fill="#ff7c63" d="M24 15Q9 8 6 21T14 42l10-1 10 1q13-13 7-24-5-8-17-3Z"/><path fill="#70edac" d="M25 13Q26 0 40 5q-4 10-15 8Z"/><path d="M24 17q0-9-7-12m-4 20 2-4"/>',
    feather: '<path d="M9 38C9 21 15 10 39 4q6 11-2 21l-10 2 5 3q-9 10-23 8Z" fill="#fff"/><path d="M4 44 30 16M14 32l-1-9m8 2v-8"/>',
    ice: '<path d="M5 18 24 3l19 15-8 21-11 6-11-6Z" fill="#8be8ff"/><path d="m5 18 10 4L24 3l9 19 10-4M15 22h18l-9 23Z" fill="#defaff"/>',
    giantFruit: '<path d="M10 22Q8 37 24 44q15-7 14-22Q35 11 24 17 12 11 10 22Z" fill="#ff8557"/><path d="M3 14V4h10M45 14V4H35M24 17Q18 7 27 4"/><path d="M17 30h14m-7-7v14" stroke="white" stroke-width="4"/>',
    glove: '<path fill="#8bdfff" d="M12 38V25q-4-16 7-16 8 0 10 12 8-8 10 1t-10 16Z"/><path d="M12 36h18v7H12Z" fill="#fff"/><circle cx="36" cy="8" r="5" fill="#d9f6ff"/><circle cx="7" cy="30" r="4" fill="#fff"/>',
    seed: '<path d="M24 39V19Q7 25 4 8q16-2 20 11Q27 4 45 6q-1 17-21 13" fill="#7cec93"/><path d="M9 40q13-20 30 0Z" fill="#ffb268"/>',
    tornado: '<path d="M4 18 24 6l20 12Z" fill="#c895ff"/><path d="M6 18v5h36v-5Z" fill="#fff"/><path d="M8 30h30m-24 6h18m-12 6h6"/>',
    morph: '<path d="M24 15Q8 7 6 23q0 21 18 21t18-21q-2-16-18-8Z" fill="#d092ff"/><path d="M24 14Q14 3 31 3q4 7-7 11Z" fill="#79e59d"/><path d="m24 18 3 7 8 3-8 3-3 7-3-7-8-3 8-3Z" fill="#fff"/>',
    wait: '<path d="M8 5h32M8 43h32M12 6c0 12 3 12 12 18-10 5-12 8-12 18h24q0-13-12-18Q36 18 36 6Z" fill="#fff9ea"/><path d="M18 37h12l-6-6Z" fill="currentColor"/>',
    danger: '<path d="M4 41 24 5l20 36Z" fill="#ff914f"/><path d="M24 19v8m0 7v.2" stroke-width="5"/>',
    pack: '<path d="M16 12V9q0-5 8-5t8 5v3"/><rect x="7" y="11" width="34" height="33" rx="9" fill="#fff7d7"/><path d="M14 42V30h20v12M19 20h10m-5-5v10"/>',
    chat: '<path d="M5 23C5 12 13 6 24 6s19 6 19 17-7 17-19 17l-6-1-9 5 1-11q-5-4-5-10Z"/><path d="M15 22v1m9-1v1m9-1v1" stroke-width="5"/>',
    eye: '<path d="M3 24Q24-5 45 24 24 53 3 24Z"/><circle cx="24" cy="24" r="7"/><path class="bbp-slash" d="M7 5 41 43"/>',
    dash: '<path d="M4 14h11M2 23h10M6 33h7"/><path fill="#fff7be" d="M24 4h16L29 19h13L15 45l6-19h-8Z"/>',
    dodge: '<path d="M3 17h9M5 27h6M10 36h5"/><path fill="#fff" d="M28 4q8 5 16 5-1 25-18 34Q10 33 13 9q8 0 15-5Z"/><path d="m20 22 5 6 11-13"/>',
    bump: '<path fill="#ffe270" d="m7 7 14 6 7-10 3 12 13-3-8 11 9 8-13 1-1 12-10-8-12 4 3-12-10-7 11-3Z"/><path d="m23 18 3 8m1 5 .2.2"/>',
    kick: '<path d="M3 11h10M2 21h6M4 34h7"/><circle cx="28" cy="24" r="17" fill="white"/><path d="m27 16 7 6-3 8h-9l-2-9Z" fill="currentColor"/><path d="m27 16 1-8m6 14 10-2m-13 10 6 7m-15-7-4 7m2-16-7-2"/>',
    pass: '<circle cx="12" cy="32" r="9" fill="white"/><path d="m10 28 6 3-4 5-4-4Z" fill="currentColor"/><path d="M10 17Q20-1 38 12" stroke-dasharray="3 6"/><path d="M39 10 43 25 28 19Z" fill="currentColor"/>',
    spray: '<g transform="rotate(-22 19 27)"><path d="M14 17v-6h9v6m-13 5h18M11 36h16"/><rect x="9" y="17" width="20" height="26" rx="5" fill="#fff"/><path d="M9 23h20M9 36h20"/><path fill="#ffc246" d="M19 26q8 8 0 8-7 0 0-8Z"/></g><path d="m24 10 5-5m1 10 11-2m-12 7 9 3"/>',
    roll: '<circle cx="24" cy="24" r="9" fill="white"/><path d="M9 14a18 18 0 1 1-3 14"/><path fill="currentColor" d="M6 6 4 19l13-1Z"/>',
    jump: '<path d="M9 44h29M6 33v-7m36 7v-7"/><g transform="translate(24 29) scale(1.05)">' + bunny + '</g><path d="M13 11 24 3l11 8" stroke-width="4.5"/>',
    wave: '<path d="M9 8q-13 16 0 32M16 14q-8 10 0 20m23-26q13 16 0 32m-7-26q8 10 0 20"/><path fill="#ffe270" d="m24 15 6 9-6 9-6-9Z"/>',
    guard: '<path fill="white" d="M24 3Q31 8 42 9 40 35 24 44 8 35 6 9 16 8 24 3Z"/><path d="M24 15v15m-7.5-7.5h15" stroke-width="5"/>',
    antidote: '<g transform="rotate(40 24 24)"><rect x="14" y="4" width="20" height="40" rx="10" fill="white"/><path d="M14 24h20v10a10 10 0 0 1-20 0Z" fill="#ffb774"/><path d="M20 11v6"/></g>',
    crown: '<path d="m5 13 10 8 9-15 9 15 10-8-5 23H10Z" fill="#ffce56"/><path d="M12 42h24m-12-18v4"/>',
    tiles: '<path fill="#ffe28a" d="m4 16 20-9 20 9-20 9Z"/><path d="M4 16v13l20 11 20-11V16M24 25v15M30 10l-6 6 5 2-5 7"/>',
    giant: '<circle cx="26" cy="22" r="18" fill="#ffce56"/><circle cx="9" cy="37" r="6" fill="white"/><path d="M19 19v1m13-1v1m-10 6q4 5 8 0"/>',
    infection: '<path d="M24 3v42M3 24h42M9 9l30 30M9 39 39 9"/><circle cx="24" cy="24" r="15" fill="#8de38b"/><path d="M17 20v2m12-3v1m-6 9h2"/>',
    classic: '<circle cx="17" cy="30" r="12" fill="white"/><circle cx="31" cy="17" r="13" fill="#8ee6ff"/><path d="M25 17q1-6 7-6M11 30q1-5 5-5"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 48 48" aria-hidden="true" class="bbp-glyph">' + art[name] + '</svg>';
  }
  var powers = {
    '護盾': 'guard', '飛靴': 'boots', '磁石': 'magnet', '愛心': 'heart', '水果': 'fruit',
    '羽毛斗篷': 'feather', '冰晶': 'ice', '巨型果實': 'giantFruit', '泡泡手套': 'glove',
    '魔法種子': 'seed', '雷電鞋': 'dash', '旋風帽': 'tornado', '變身果': 'morph'
  };
  var moves = {
    '再按滑翔': 'feather', '再按升空': 'tornado', '再按攀牆': 'climb', '再按衝刺': 'dash',
    '撞擊': 'bump', '拋果': 'fruit', '開掣': 'press', '飛石': 'stone', '反擊': 'counter', '護盾': 'guard'
  };
  // A stick or time change mustn't recreate artwork every frame.
  function glyph(node, name) {
    if (node.getAttribute('data-icon') === name) return;
    node.setAttribute('data-icon', name);
    node.innerHTML = name ? icon(name) : '';
  }
  function clockFace(id) {
    return '<svg viewBox="0 0 100 100" class="bbp-meter" aria-hidden="true">' +
      '<circle id="' + id + '" cx="50" cy="50" r="46" pathLength="100" transform="rotate(-90 50 50)"/></svg>';
  }
  var controls = {
    adventure: ['adventure', 'jump', 'push', 'jump', 'dash'],
    classic: ['classic', 'dash', 'dodge', 'dash', 'dodge'],
    crown: ['crown', 'bump', 'dodge', 'dash', 'dodge'],
    soccer: ['kick', 'kick', 'pass', 'kick', 'kick'],
    paint: ['spray', 'spray', 'roll', 'cast', 'dodge'],
    tiles: ['tiles', 'jump', 'dash', 'jump', 'dash'],
    giant: ['giant', 'bump', 'guard', 'dash', 'guard'],
    infection: ['infection', 'dash', 'guard', 'dash', 'guard']
  };
  function artwork(mode, status) {
    if (mode === 'soccer' && !/帶球/.test(status)) return ['kick', 'dash', 'dodge', 'dash', 'dodge'];
    var set = controls[mode].slice();
    if (mode === 'giant' && /^王 /.test(status)) { set[2] = 'wave'; set[4] = 'cast'; }
    if (mode === 'infection' && /感染者|綠站|解毒/.test(status)) { set[2] = 'antidote'; set[4] = 'cast'; }
    return set;
  }
  var phrases = ['救命啊！', '等埋我！', '跟住我！', '拋我上去！', '一齊跳！', '多謝！',
    '你做咩呀！', '唔好推我！', '我錯咗啦！', '哈哈哈！', '再嚟一次！', '你等住！'];
  // Two arcs leave clear space for the close button in the middle.
  function chatChoice(phrase, i) {
    var rad = (i * 30 - 75) * Math.PI / 180;
    return '<button type="button" id="bbSay' + (i + 1) + '" class="bbp-say" style="left:' +
      (50 + 50 * Math.cos(rad)).toFixed(2) + '%;top:' + (50 + 50 * Math.sin(rad)).toFixed(2) +
      '%">' + phrase + '</button>';
  }
  window.GNBattlePhone = function (root, options) {
    root.innerHTML = `
      <canvas id="bbAdventure" aria-hidden="true"></canvas>
      <div class="bbp-shell">
        <header class="bbp-header">
          <span id="bbEmblem"></span><h1 id="bbTitle">泡泡大戰</h1>
          <span id="bbContext" class="bbp-voice"></span>
          <button id="bbChat" class="bbp-tool" type="button" aria-label="快捷對話" aria-haspopup="dialog" aria-controls="bbQuickChat" aria-keyshortcuts="T">${icon('chat')}</button>
          <button id="bbEye" class="bbp-tool" type="button" aria-label="顯示個人畫面" aria-pressed="true" aria-keyshortcuts="V">${icon('eye')}</button>
          <button id="bbHelp" type="button" aria-label="玩法與設定" aria-haspopup="dialog" aria-controls="bbSettings">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M13 3h6l1 3 2 1 3-1 3 5-2 3v4l2 3-3 5-3-1-2 1-1 3h-6l-1-3-2-1-3 1-3-5 2-3v-4l-2-3 3-5 3 1 2-1Z"/>
              <circle cx="16" cy="16" r="4.5"/>
            </svg>
          </button>
        </header>
        <section class="bbp-id">
          <div class="bbp-portrait">
            <button id="find" type="button" aria-label="喺 TV 搵返自己">
              <img id="bbAvatar" alt="" draggable="false" />
              <span id="bbLocator" aria-hidden="true">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
                <span id="bbFindHint"></span>
              </span>
            </button>
            <span id="bbGain" aria-hidden="true"></span>
            <svg id="bbMedal" viewBox="0 0 80 94" aria-hidden="true" hidden>
              <path d="M25 51 12 90l17-7 8 9 7-38M54 51l14 39-17-7-8 9-7-38" fill="#dd6854" stroke="#8d3f31" stroke-width="3" stroke-linejoin="round"/>
              <circle cx="40" cy="36" r="33" fill="#ffcb4c" stroke="#8c5516" stroke-width="4"/>
              <circle cx="40" cy="36" r="26" fill="none" stroke="#fff2ab" stroke-width="3"/>
              <path d="m40 15 6 13 15 2-11 11 3 14-13-7-13 7 3-14-11-11 15-2Z" fill="#fff9d9" stroke="#af6319" stroke-width="2.5" stroke-linejoin="round"/>
            </svg>
          </div>
          <div class="bbp-line">
            <h2 id="bbName" dir="auto"></h2>
            <span class="bbp-score"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/></svg><b id="bbScore"></b><span class="bbp-voice"> 分</span></span>
          </div>
          <span id="bbViewStatus" role="status" hidden></span>
          <span id="bbPower" role="img" hidden><span id="bbPowerIcon"></span>${clockFace('bbPowerTime')}</span>
          <div class="bbp-state">
            <span id="bbSide"><i id="bbColor" hidden></i><b id="bbTeam" class="bbp-voice"></b></span>
            <div class="bbp-details">
              <strong role="status" id="bbStatus"></strong><span id="bbTime"></span>
              <p id="bbNote"></p>
            </div>
          </div>
        </section>
        <div class="bbp-controls">
          <button type="button" id="dodge" data-action="dodge" class="bbp-action bbp-b">
            <small aria-hidden="true">B</small>
            <svg class="bbp-timer" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="bbp-ring" cx="50" cy="50" r="47" pathLength="100" transform="rotate(-90 50 50)"/>
            </svg>
            ${icon('dodge')}<span class="bbp-voice">避開啊</span>
          </button>
          <button type="button" id="dash" data-action="dash" class="bbp-action bbp-a">
            <small aria-hidden="true">A</small>
            ${icon('dash')}<span class="bbp-voice">衝過去</span>
            <span class="bbp-charges" aria-hidden="true"><i></i><i></i></span>
          </button>
          <button type="button" id="stick" aria-label="拖動搖桿移動，亦可用方向鍵或 WASD">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="44" stroke-dasharray=".55 2.33"/>
              <path d="m45 15 5-6 5 6m-10 70 5 6 5-6M15 45l-6 5 6 5m70-10 6 5-6 5"/>
            </svg>
            <span id="bbKnob"></span>
          </button>
          <div class="bbp-buttons">
            <button type="button" id="bbItem" class="bbp-action" aria-keyshortcuts="I" hidden>
              <span id="bbIconItem"></span><span id="bbItemName" class="bbp-voice"></span>
            </button>
            <button type="button" id="actionC" class="bbp-action" aria-keyshortcuts="L">
              <small aria-hidden="true">C</small><span id="bbIconC"></span><span id="bbC" class="bbp-voice"></span>
            </button>
            <button type="button" id="actionB" class="bbp-action bbp-b" aria-keyshortcuts="K">
              <small aria-hidden="true">B</small><span id="bbIconB"></span><span id="bbB" class="bbp-voice"></span>
              ${clockFace('bbCharge')}${clockFace('bbReadyB')}
            </button>
            <button type="button" id="actionA" class="bbp-action bbp-a" aria-keyshortcuts="J">
              <small aria-hidden="true">A</small><span id="bbIconA"></span><span id="bbA" class="bbp-voice"></span>
              <span id="bbEscape" aria-hidden="true" hidden><i></i><i></i><i></i></span>
            </button>
          </div>
          <div id="bbRotate" role="status" hidden>
            <svg viewBox="0 0 72 64" aria-hidden="true">
              <rect x="7" y="22" width="58" height="32" rx="6"/>
              <path d="M57 35v6M17 15Q32-2 52 12m-1-8 2 9-10 1"/>
            </svg>
            <strong>請將手機橫放</strong><p><span id="bbRotateMode">足球</span>要橫向玩。畫面冇轉？<br>請解除手機嘅直向鎖定。</p>
          </div>
        </div>
      </div>
      <dialog id="bbQuickChat" aria-label="快捷對話">
        <div class="bbp-wheel">${phrases.map(chatChoice).join('')}
          <button id="bbChatClose" type="button" autofocus><span aria-hidden="true">×</span>取消</button>
        </div>
      </dialog>
      <dialog id="bbSettings" aria-labelledby="bbHelpTitle">
        <header><h2 id="bbHelpTitle">玩法與設定</h2><button id="bbClose" type="button" aria-label="返回遊戲" autofocus>×</button></header>
        <div class="bbp-help-body">
          <div class="bbp-info">
            <strong id="bbHelpMode"></strong>
            <div id="bbLegend"></div>
            <p id="bbRules"></p>
            <p id="bbGuide"></p>
            <p id="bbCarry"></p>
            <p>撳頭像可以喺 TV 搵返自己。</p>
          </div>
          <div>
            <div class="bbp-numbers">
              <span id="bbJoined"></span>
              <span class="bbp-record">連擊 <b id="bbCombo"></b></span>
              <span class="bbp-record">最佳 <b id="bbBest"></b></span>
            </div>
            <div id="bbNameChoice" hidden>
              <div id="bbNameLabel">手機名牌</div>
              <div role="group" aria-labelledby="bbNameLabel">
                <button type="button" id="bbNamesFocus" aria-pressed="true">自己附近</button>
                <button type="button" id="bbNamesAll" aria-pressed="false">全場</button>
                <button type="button" id="bbNamesOff" aria-pressed="false">隱藏</button>
              </div>
            </div>
            <div id="bbResponse" class="bbp-measure"></div>
            <div class="bbp-options">
              <button type="button" id="bbPersonalSound" aria-pressed="false">個人音效</button>
              <button type="button" id="bbBuzz" aria-pressed="true">震動</button>
              <button type="button" id="bbMotion" aria-pressed="false">減少動畫</button>
            </div>
          </div>
        </div>
      </dialog>`;
    var get = function (id) { return root.querySelector('#' + id); };
    var dash = get('dash'), dodge = get('dodge'), find = get('find');
    var avatar = get('bbAvatar'), medal = get('bbMedal'), gain = get('bbGain');
    var stick = get('stick'), knob = get('bbKnob'), a = get('actionA'), bButton = get('actionB');
    var pips = dash.querySelectorAll('i'), buzz = get('bbBuzz'), motion = get('bbMotion');
    var menu = get('bbSettings'), help = get('bbHelp');
    var eye = get('bbEye'), chat = get('bbChat'), wheel = get('bbQuickChat'), say;
    var carry = get('actionC'), itemButton = get('bbItem'), charge = get('bbCharge');
    var escape = get('bbEscape'), power = get('bbPower'), powerTime = get('bbPowerTime');
    var iconA = get('bbIconA'), iconB = get('bbIconB'), iconC = get('bbIconC'), iconItem = get('bbIconItem');
    var aimUp = false, aimLeft = false;
    var view, adventure, info, personal = true, showScene = false, infoKey = '', amount = -1;
    var nameMode = 'focus', nameChoices = { focus: get('bbNamesFocus'), all: get('bbNamesAll'), off: get('bbNamesOff') };
    var actor = window.GNCharacterMotion && window.GNCharacterMotion.attach(avatar, { size: 128 });
    var previous = null, sceneKey = '', layout = '', wasPlaying = true, wasPopped = false;
    var set = controls.classic, loop = '', moving = false, aiming = false;
    function pressed(el) { return el.getAttribute('aria-pressed') === 'true'; }
    function toggle(el) { el.setAttribute('aria-pressed', String(!pressed(el))); }
    function closeWheel() { if (wheel.open) wheel.close(); }
    function closeHelp() { closeWheel(); if (menu.open) menu.close(); }
    var sounds=get('bbPersonalSound'), audio, noteAt = 0, vibrationAt = 0;
    function unlockAudio() {
      if (!window.AudioContext || !pressed(sounds) || !adventure) return;
      try {
        if (!audio) audio=new window.AudioContext();
        if (audio.state==='suspended') audio.resume().catch(function(){});
      } catch (_) { /* The control must work even when audio is blocked. */ }
    }
    // Keep taps local and immediate. A score, stomp or hit plays only on
    // confirmed feedback, at most one personal chime per 65 ms.
    function cue(kind) {
      if (!adventure || !adventure.playing) return;
      if (navigator.vibrate && pressed(buzz) && ['hit','stomp','rescue','score','warning'].includes(kind)) {
        var stamp=performance.now();
        if (stamp-vibrationAt>240) {
          vibrationAt=stamp;
          try { navigator.vibrate(kind==='hit'?[22,35,28]:kind==='score'?9:24); } catch (_) {}
        }
      }
      if (!pressed(sounds) || !audio || audio.state!=='running') return;
      var tune={jump:[280,645,.106],land:[125,87,.065],stomp:[520,960,.11],
        warning:[530,280,.18],magic:[456,1080,.19],score:[890,1140,.09],hit:[245,95,.13],rescue:[420,880,.2]}[kind];
      var t=audio.currentTime;
      if (!tune || (kind!=='jump'&&t<noteAt)) return;
      noteAt=t+.065;
      var oscillator=audio.createOscillator(), gain=audio.createGain();
      oscillator.type=kind==='land'?'sine':'triangle';
      oscillator.frequency.setValueAtTime(tune[0],t);
      oscillator.frequency.exponentialRampToValueAtTime(tune[1],t+tune[2]);
      gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.06,t+.005);
      gain.gain.exponentialRampToValueAtTime(.0001,t+tune[2]);
      oscillator.connect(gain);gain.connect(audio.destination);
      oscillator.start(t);oscillator.stop(t+tune[2]+.01);
    }
    sounds.addEventListener('click', function () {
      toggle(sounds); unlockAudio();
      if (pressed(sounds)) cue('jump');
      try { localStorage.setItem('gn.warmup.adventure.sound',pressed(sounds)?'1':'0'); } catch (_) {}
    });
    try { sounds.setAttribute('aria-pressed',String(localStorage.getItem('gn.warmup.adventure.sound')==='1')); } catch (_) {}
    function showPower(symbol, label, remaining) {
      power.hidden = !symbol;
      if (!symbol) return;
      glyph(get('bbPowerIcon'), symbol);
      if (power.getAttribute('aria-label') !== label) power.setAttribute('aria-label', label);
      var offset = 100 - Math.max(0, Math.min(100, Math.round((remaining || 0) * 100)));
      if (powerTime.style.strokeDashoffset !== String(offset)) powerTime.style.strokeDashoffset = String(offset);
    }
    // Keep the visual key in Settings. Labels are text nodes, never HTML
    // assembled from packets or player names.
    function legend() {
      var panel = get('bbLegend');
      panel.replaceChildren();
      function entry(name, label) {
        var row = document.createElement('span');
        row.innerHTML = icon(name);
        row.append(label);
        panel.appendChild(row);
      }
      if (!root.classList.contains('bbp-party')) {
        entry('dash','A 衝刺'); entry('dodge','B 閃避');
        return;
      }
      entry(iconA.getAttribute('data-icon'), 'A ' + get('bbA').textContent);
      if (!bButton.hidden) entry(iconB.getAttribute('data-icon'), 'B ' + get('bbB').textContent);
      if (!adventure) return;
      if (!carry.hidden) {
        entry('hands', 'C 抱起'); entry('put', 'C 放低');
        entry('toss', '左右拋'); entry('lob', '向上拋');
      }
      if (!itemButton.hidden) entry(iconItem.getAttribute('data-icon'), get('bbItemName').textContent);
      if (info && info.ready) {
        var tip = info.goal || (info.power && window.GNAdventureWorld && window.GNAdventureWorld.hints[info.power - 6]);
        if (tip) {
          var line = document.createElement('p');
          line.textContent = tip;
          panel.appendChild(line);
        }
      }
    }
    function openHelp() {
      legend();
      if (adventure && view && view.latency) {
        var stats=view.latency(), local=stats.local, remote=stats.returning;
        text(get('bbResponse'), local.n ? '跳躍中位時間　手機 '+local.p50+' ms'+
          (remote.n?(adventure.b.settings.server?' · 伺服器回傳 ':' · TV 回傳 ')+remote.p50+' ms':'') : '跳躍後可查看手機反應時間');
      }
      if (!menu.open) menu.showModal();
    }
    // Secondary touches do not dispatch click while the other thumb steers.
    function tap(button, fn) {
      button.addEventListener('pointerdown', function (e) {
        if (e.isPrimary === false && e.button === 0) { e.preventDefault(); fn(); }
      });
      button.addEventListener('click', fn);
    }
    tap(help, openHelp);
    var preference = 'gn.warmup.adventure.names';
    function chooseNames(key) {
      if (!Object.hasOwn(nameChoices, key)) return;
      nameMode = key;
      Object.keys(nameChoices).forEach(function (k) {
        nameChoices[k].setAttribute('aria-pressed', String(k === key));
      });
      if (view && view.showNames) view.showNames(key);
    }
    try { chooseNames(localStorage.getItem(preference)); } catch (_) {}
    Object.keys(nameChoices).forEach(function (key) {
      tap(nameChoices[key], function () {
        chooseNames(key);
        try { localStorage.setItem(preference, key); } catch (_) {}
      });
    });
    tap(eye, function () {
      if (!adventure || eye.disabled) return;
      personal = !personal;
      syncAdventure();
    });
    tap(chat, function () { if (adventure && !chat.disabled && !wheel.open) wheel.showModal(); });
    tap(get('bbChatClose'), closeWheel);
    var choices = phrases.map(function (_, i) {
      var choice = get('bbSay' + (i + 1));
      tap(choice, function () {
        if (!wheel.open) return;
        closeWheel();
        if (say) say(i + 1);
      });
      return choice;
    });
    wheel.addEventListener('click', function (e) { if (e.target === wheel) closeWheel(); });
    wheel.addEventListener('keydown', function (e) {
      if (e.code === 'KeyT') { e.preventDefault(); e.stopPropagation(); closeWheel(); return; }
      var step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.code];
      if (step) {
        e.preventDefault();
        var index = choices.indexOf(e.target);
        choices[(index < 0 ? 0 : index + step + choices.length) % choices.length].focus();
      }
    });
    get('bbClose').addEventListener('click', closeHelp);
    menu.addEventListener('click', function (e) {
      if (e.target !== menu) return;
      var r = menu.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeHelp();
    });
    menu.addEventListener('touchmove', function (e) { e.stopPropagation(); }, { passive: true });
    buzz.hidden = !navigator.vibrate;
    buzz.addEventListener('click', function () { toggle(buzz); });
    motion.addEventListener('click', function () {
      toggle(motion);
      root.classList.toggle('bbp-still', pressed(motion));
      if (actor) actor.still(pressed(motion));
    });
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) motion.click();

    function locomotion() {
      if (adventure && info && info.ready && info.pose) return;
      var next = moving ? 'run' : 'idle';
      if (loop === next) return;
      loop = next;
      if (actor) actor.play(loop, true);
    }
    function perform(action) {
      if (actor) actor.play(action, false);
      if (!actor || !actor.painted) animate(find, 'bbp-hop');
    }
    function reset() {
      closeHelp();
      stopAdventure();
      previous = null; sceneKey = loop = ''; aiming = moving = wasPopped = false;
      if (actor) actor.stop();
      find.classList.remove('bbp-left');
      gain.classList.remove('bbp-gain');
    }
    var localB=0, remoteB=0, lastTap=0;
    function rateB() {
      return adventure && !(info&&info.boss) && adventure.b.settings.prank==='chaos'?340:560;
    }
    function readyB(now) {
      if(!adventure || (info && info.bubble))return true;
      if(info && (info.finished||info.carried||info.held))return false;
      return now>=Math.max(localB,remoteB);
    }
    function waitB(now) {
      if(!adventure || (info && info.bubble))return;
      localB=now+rateB();lastTap=now;
      bButton.classList.add('bbp-recover');
      bButton.style.setProperty('--bb-wait',rateB()+'ms');
    }
    function stopAdventure() {
      if (!adventure) return;
      adventure = info = null;
      localB=remoteB=lastTap=0;
      bButton.classList.remove('bbp-recover','bbp-warning');
      carry.classList.remove('bbp-near');
      if(audio){audio.close().catch(function(){});audio=null;}
      root.classList.remove('bbp-arena');
      if (view) view.stop();
      closeWheel();
      showScene = false; personal = true; amount = -1;
      get('bbViewStatus').hidden = true;
      eye.classList.remove('bbp-waiting');
      escape.hidden = true;
      power.hidden = true;
      bButton.hidden = false;
      charge.style.strokeDashoffset = '100';
      root.classList.remove('bbp-trail', 'bbp-world');
      itemButton.hidden = true;
      text(get('bbCarry'), '');
    }
    function carryLabel() {
      if (!adventure) return;
      var held = info && info.ready ? info.held : /抱緊隊友/.test(adventure.status);
      text(get('bbC'), held ? (aiming ? '拋出' : '放低') : '抱起');
      glyph(iconC, !held ? 'hands' : !aiming ? 'put' : aimUp ? 'lob' : 'toss');
      iconC.classList.toggle('bbp-mirror', !!(held && aiming && !aimUp && aimLeft));
    }
    // View packets are more frequent than battle snapshots. Only redraw
    // the small bits of the HUD that really changed, even with the eye off.
    function updateInfo(next) {
      if (!adventure) return;
      var old = info;
      info = next;
      if (next && next.ready && next.pose) {
        if (old && old.ready && old.pose!==next.pose && ['land','hit','rescue'].includes(next.pose)) cue(next.pose);
        if (next.stomp && !(old && old.stomp)) cue('stomp');
        if (next.facing && (!moving || next.carried ||
            ['push','toss','hit','tumble','climb','escape','rescue'].includes(next.pose))) {
          find.classList.toggle('bbp-left', next.facing < 0);
        }
        if (actor && (!old || next.pose !== old.pose)) {
          if (['idle','walk','run','jog','sprint','carried','carry','bubble','duck','charge','balance','float'].includes(next.pose)) {
            loop = next.pose; actor.play(loop, true);
          } else actor.play(next.pose, false);
        }
      }
      var fresh = next && next.ready;
      if(fresh){
        var time=performance.now();
        if(next.bubble || !old || next.zone!==old.zone || next.boss!==old.boss){
          remoteB=0;localB=0;lastTap=0;
        }
        // A late echo of our own release must not start a second cooldown.
        if(next.wait>0 && (!lastTap || time-lastTap>rateB()+450))remoteB=time+next.wait;
        if(!next.wait)remoteB=0;
        bButton.classList.toggle('bbp-recover',!readyB(time));
        bButton.classList.toggle('bbp-warning',!!next.warning);
        carry.classList.toggle('bbp-near',!!next.canLift);
        if(next.warning&&!(old&&old.warning))cue('warning');
        if(next.power&&(!old||old.power!==next.power))cue('magic');
      }
      if (old && old.pose && (!fresh || !next.pose)) locomotion();
      var filled = fresh ? Math.round(Math.min(1, Math.max(0, next.charge || 0)) * 30) : 0;
      if (filled !== amount) {
        amount = filled;
        charge.style.strokeDashoffset = String(Math.round(100 - filled * 100 / 30));
      }
      var key = fresh ? [next.world, next.zone, next.held, next.carried, next.escape, next.item, next.boss, next.goal, next.bubble, next.chat,next.action,next.jump,next.finished,next.power,next.powerLeft,next.powerTenths,next.warning].join('|') : 'TV';
      if (infoKey === key) return;
      infoKey = key;
      var watching = !!(showScene && fresh);
      // The eye is a preference. A green eye means that this player has
      // actually received a full frame from the current TV.
      var waiting = showScene && !watching || !!adventure.connection;
      var notice = get('bbViewStatus');
      notice.hidden = !waiting;
      eye.classList.toggle('bbp-waiting', waiting);
      if (waiting) {
        var message = adventure.connection || (adventure.b.settings.server ? '正在連接遊戲畫面' :
          !adventure.b.leader ? '等候主持人登入並開啟 TV' :
          adventure.realtime === false ? '即時連線未就緒' :
          next && next.ready === false ? '正在重新連接畫面' : '正在連接遊戲畫面');
        text(notice, message);
        if (showScene) eye.setAttribute('aria-label', message + '，切換至手掣模式');
      } else if (watching) eye.setAttribute('aria-label', '只顯示手掣');
      root.classList.toggle('bbp-world', watching);
      root.classList.toggle('bbp-arena', !!(watching && next.boss));
      var status = adventure.status, bubble = fresh ? next.bubble : /救援泡泡/.test(status);
      var coop = adventure.b.settings.prank === 'coop' || (fresh && next.boss);
      var item = fresh ? next.item : (status.match(/護盾|飛靴|磁石|愛心|羽毛斗篷|冰晶|巨型果實|泡泡手套|魔法種子|雷電鞋|旋風帽|變身果/) || [])[0];
      var carried = fresh ? next.carried : /被抱起/.test(status);
      itemButton.hidden = !item || !!bubble || !!carried;
      if (item) glyph(iconItem, powers[item] || 'pack');
      glyph(iconA, bubble ? 'float' : carried ? 'escape' : (fresh && moves[next.jump]) || 'jump');
      glyph(iconB, bubble ? 'rescue' : (fresh && moves[next.action]) || (coop ? 'bump' : 'push'));
      bButton.hidden = !!carried || (fresh ? !!next.held : /抱緊隊友/.test(status));
      escape.hidden = !carried;
      if (carried) escape.setAttribute('data-count', String((fresh && next.escape) || 0));
      text(get('bbItemName'), item || '');
      text(get('bbA'), bubble ? '飄近' : carried ? '掙脫 ×3' : (fresh && next.jump) || '跳躍');
      text(get('bbB'), bubble ? '求救' : (fresh && next.action) || (coop ? '出擊' : '推人'));
      carryLabel();
      carry.hidden = !!bubble || !!carried || !!(fresh && next.boss);
      var zone = fresh && next.world ? (next.zone ? '第 ' + next.zone + ' 關 · ' : '') + next.world : '';
      var phrase = fresh ? phrases[next.chat - 1] : '';
      var powerName=fresh && window.GNAdventure && window.GNAdventure.items[next.power];
      var ttl=fresh && (next.powerTenths == null ? next.powerLeft * 10 : next.powerTenths);
      showPower(adventure.playing && ttl && powers[powerName], powerName,
        ttl / (fresh && (next.power === 2 || next.power === 3) ? 60 : 80));
      if(powerName&&next.powerLeft){
        var hint=window.GNAdventureWorld && window.GNAdventureWorld.hints[next.power-6];
        zone=(next.powerLeft>=7&&hint?hint:powerName)+' '+next.powerLeft+'s';
      }
      if(fresh&&next.finished)zone='過關！等埋隊友';
      text(get('bbContext'), watching ? (bubble ? '救援泡泡' : carried ? '被抱起' : next.goal || zone || '一齊打大王') :
        phrase || (fresh && (next.goal || (next.powerLeft ? zone : ''))) || (showScene ? '請先睇 TV' : '手掣模式'));
      text(get('bbTeam'), status || zone || '請睇 TV');
    }
    function syncAdventure() {
      var b = adventure.b, allowed = b.settings.phoneView !== false;
      if (!view && window.GNAdventureView) view = window.GNAdventureView(get('bbAdventure'), options.avatar, updateInfo);
      var visible = !!(allowed && personal && view && adventure.playing);
      // Compact controller packets have no scenery. Wait for the next full
      // frame instead of exposing the old canvas on re-enable.
      if (visible && !showScene) info = null;
      showScene = visible;
      eye.disabled = !allowed || !view;
      eye.setAttribute('aria-pressed', String(showScene));
      eye.setAttribute('aria-label', !allowed ? '主持人已關閉個人畫面' : showScene ? '只顯示手掣' : '顯示個人畫面');
      infoKey = '';
      get('bbNameChoice').hidden = !showScene;
      if (view) {
        if (view.showNames) view.showNames(nameMode);
        view.sync(b, adventure.id, showScene);
      }
      updateInfo(info);
    }
    function status(s, def, turn) {
      var b = s.battle, r = s.row, playing = !b || (!b.sealing && b.mode === 'play');
      var popped = !!(playing && r && r.popUntil > s.now);
      var safe = playing && !popped && r && r.safeUntil > s.now;
      var item = playing && r && items[r.item] && r.itemUntil > s.now && items[r.item];
      var title = '', note = '', end = 0, hasMedal = false;
      root.classList.toggle('bbp-popped', popped);
      root.classList.toggle('bbp-safe', !!safe);
      root.classList.toggle('bbp-paused', !playing);
      if (wasPlaying && !playing) closeHelp();
      wasPlaying = playing;
      if (!playing) {
        var prize = !b.sealing && b.mode === 'show' && ceremony(b.show, r);
        title = prize ? prize.title : '暖場暫停';
        note = prize ? prize.note : '請望 TV，留意主持人指示。';
        hasMedal = prize && prize.medal;
        var key = prize && b.show && [b.show.start, b.show.step].join('/');
        if (prize && prize.celebrate && sceneKey !== key) {
          animate(medal, 'bbp-win');
          perform('win');
        }
        sceneKey = key;
      } else if (popped) {
        title = '復活中'; end = r.popUntil;
        if (!wasPopped) perform('hit');
      } else if (r && r.resting) {
        title = def ? '郁一郁搖桿返場' : '撳掣返場';
      } else if (def) {
        if (safe) { title = '保護中'; end = r.safeUntil; }
        if (r && previous && r.status !== previous.status) {
          if (/^掉落/.test(r.status) && !/^掉落/.test(previous.status)) perform('fall');
          else if (/^被擊退/.test(r.status)) perform('hit');
          else if (/^勝出/.test(r.status)) perform('win');
        }
      } else if (safe) {
        title = '復活保護'; end = r.safeUntil;
      } else if (item) {
        title = item[0]; note = item[1]; end = r.itemUntil;
      } else if (r && r.combo > 1) title = r.combo + ' 連擊';
      if (playing) sceneKey = '';
      wasPopped = popped;
      if (!playing || turn) power.hidden = true;
      else if (!b || !b.settings || b.settings.mode !== 'adventure') {
        var state = r && r.status || '', tag = '', duration = 0;
        if (popped) { tag = 'wait'; duration = 800; }
        else if (r && r.resting) tag = 'wait';
        else if (safe) { tag = 'guard'; duration = 1200; }
        else if (item) {
          tag = { shield: 'guard', speed: 'dash', star: 'star' }[r.item];
          duration = r.item === 'speed' ? 3000 : 5000;
        } else if (/^持冠|^王 /.test(state)) tag = 'crown';
        else if (/帶球|準備接球/.test(state)) tag = 'kick';
        else if (/^勝出/.test(state)) tag = 'star';
        else if (/快跳|被擊退/.test(state)) tag = 'danger';
        else if (/下輪|掉落/.test(state)) tag = 'wait';
        else if (/護盾/.test(state)) tag = 'guard';
        else if (/感染者|綠站|解毒/.test(state)) tag = 'infection';
        showPower(tag, title || state, duration && (end - s.now) / duration);
      }
      get('bbSide').hidden = !(def && playing && !popped && !turn && !(r && r.resting));
      medal.toggleAttribute('hidden', !hasMedal);
      text(get('bbStatus'), title);
      text(get('bbNote'), note);
      text(get('bbTime'), end ? (Math.ceil((end - s.now) / 100) / 10).toFixed(1) + ' 秒' : '');
      get('bbLocator').hidden = !playing || turn;
      get('bbLocator').classList.toggle('bbp-wait', s.findMs > 0);
      text(get('bbFindHint'), s.findMs ? Math.ceil(s.findMs / 1000) : '');
    }
    function render(s) {
      var b = s.battle, r = s.row, p = s.player || {};
      var mode = (b && b.settings && b.settings.mode) || 'classic';
      var connection = s.serverState && s.serverState !== 'ready' && b.mode === 'play' && !b.sealing ?
        (s.serverState === 'connecting' ? '正在連接遊戲伺服器' : '連線中斷，正在重試') : '';
      if (mode !== 'adventure') {
        stopAdventure();
        get('bbNameChoice').hidden = true;
        get('bbViewStatus').hidden = !connection;
        if (connection) text(get('bbViewStatus'), connection);
      }
      var def = mode !== 'classic' && window.GNPartyCatalog && window.GNPartyCatalog[mode];
      var turn = needsTurn(mode) && b.mode === 'play' && !b.sealing;
      var next = artwork(mode, (r && r.status) || '');
      var key = mode + '/' + next[2] + (mode === 'adventure' ? '/' + b.settings.prank : '');
      if (key !== layout) {
        layout = key; set = next;
        root.classList.toggle('bbp-party', !!def);
        glyph(get('bbEmblem'),set[0]);
        glyph(iconA,set[1]);
        glyph(iconB,set[2]);
        var title = def ? def.title : '泡泡大戰';
        text(get('bbTitle'), title); text(get('bbHelpMode'), title);
        text(get('bbRotateMode'), mode === 'adventure' ? title : '足球');
        root.setAttribute('aria-label', title);
        text(get('bbRules'), mode === 'soccer' ? '靠近足球帶球，推搖桿瞄準。帶球時射門或傳球，無球時衝刺或閃避。' :
          def ? def.hint : '右掣衝向附近對手，左掣側身避開。每秒最多衝兩次。');
        text(get('bbGuide'), def ? (touchPhone() ? '左手推搖桿移動，右手撳 A 或 B 出招。' :
          '方向鍵或 WASD 移動，J 撳 A，K 撳 B。') : '左邊嘅冷卻圈轉滿就可以再避。');
        if (mode === 'adventure') {
          text(get('bbGuide'), '推盡搖桿加速，反向煞車。A 長按高跳，踩敵時按住可以彈高。空中向下重壓，貼牆按 A 蹬牆跳。B 輕推，長按放手大力推。變成泡泡時，A 飄近隊友，B 求救。');
          text(get('bbCarry'), '行近隊友撳 C 抱起，再撳 C 放低，推住搖桿就會拋出。被抱起時連撳 A 三次可以掙脫。' +
            (b.settings.prank === 'coop' ? '想隊友抱你？先撳「拋我上去！」，隊友要喺 5 秒內撳 C。' : '打大王時唔可以整蠱隊友。') +
            (touchPhone() ? '撳對話掣叫隊友幫手。' : '方向鍵移動，J／K／L 出招，I 用道具，T 對話，V 切換畫面。'));
        }
      }
      root.classList.toggle('bbp-turn', turn);
      a.classList.toggle('bbp-danger', !!(mode === 'tiles' && r && /快跳/.test(r.status)));
      get('bbRotate').hidden = !turn;
      if (def) {
        var chasing = mode === 'soccer' && set[1] === 'dash';
        if (mode !== 'adventure') {
          var skill = {wave:'震波', antidote:'解毒', guard:'護盾'}[set[2]];
          text(get('bbA'), chasing ? '衝刺' : def.a);
          text(get('bbB'), chasing ? '閃避' : skill || def.b);
          text(get('bbTeam'), (r && r.status) || '準備中');
        }
        var swatch = get('bbColor');
        swatch.hidden = !(r && /^#[a-f0-9]{6}$/i.test(r.color));
        if (!swatch.hidden) {
          swatch.style.backgroundColor = r.color;
          var team = mode === 'paint' || mode === 'soccer' ? ((r.status || '').match(/[紅藍黃綠]/) || [''])[0] : '';
          swatch.setAttribute('data-team', team);
        }
      }
      var count = s.joined || (b && b.rows.length);
      var src = options.avatar(p.characterId);
      if (avatar.getAttribute('src') !== src) avatar.src = src;
      locomotion();
      text(get('bbJoined'), count ? count + ' 人已加入' : '自由暖場');
      var name = (r && r.name) || p.nickname || options.name(p.characterId);
      text(get('bbName'), name);
      text(get('bbScore'), r ? r.score : '–');
      text(get('bbCombo'), r ? r.combo : '–');
      text(get('bbBest'), r ? r.best : '–');
      if (previous && r && r.score > previous.score && b.mode === 'play') {
        text(gain, '+' + (r.score - previous.score));
        animate(gain, 'bbp-gain');
        if (mode==='adventure') cue('score');
      }
      pips.forEach(function (pip, i) { pip.classList.toggle('spent', !s.charges[i]); });
      dash.setAttribute('aria-label', '衝過去，尚有 ' + s.charges.filter(Boolean).length + ' 次');
      status(s, def, turn);
      if (mode === 'adventure') {
        var playing = b.mode === 'play' && !b.sealing && !turn;
        if (connection && adventure && !adventure.connection) {
          if (view) view.stop();
          info = null;
        }
        adventure = { b: b, id: p.id, status: r && r.status || '', playing: playing,
          realtime: s.realtime, connection: connection };
        root.classList.toggle('bbp-trail', playing);
        if (!playing) closeWheel();
        syncAdventure();
      }
      previous = r;
    }
    return {
      dash: dash, dodge: dodge, find: find, render: render, onError: options.onError, menu: menu,
      actionA: a, actionB: bButton, stick: stick, needsTurn: needsTurn,
      actionC: carry, chat: chat, chatMenu: wheel, eye: eye, item: itemButton,
      readyB: readyB, waitB: waitB,
      setChatHandler: function (fn) { say = fn; },
      onScene: function (packet) { if (adventure && view) view.receive(packet); },
      predict: function (kind, x, y, stamp) {
        if (!adventure) return;
        unlockAudio();
        if (kind==='a' && !(info && (info.bubble || info.carried))) cue('jump');
        if (view) view.input(kind,x,y,stamp);
      },
      onInput: function (kind, x, y) { if (adventure && view) view.input(kind, x, y); },
      onHold: function (kind, down) {
        (kind === 'a' ? a : bButton).classList.toggle('bbp-held', down);
      },
      direction: function (x, y) {
        moving = !!(x || y);
        var magnitude = Math.max(100, Math.hypot(x, y));
        aiming = Math.abs(x) / magnitude > .12 || y / magnitude < -.3;
        aimUp = y / magnitude < -.48;
        aimLeft = x < 0;
        carryLabel();
        if (Math.abs(x) > 10 && !(adventure && info && info.carried)) find.classList.toggle('bbp-left', x < 0);
        stick.classList.toggle('bbp-steer', moving);
        knob.style.transform = 'translate(' + (x * .52) + '%, ' + (y * .52) + '%)';
        locomotion();
      },
      exit: function (navigating) {
        if (root.hidden || !landscape() || !touchPhone()) return;
        if (!navigating) { suggestPortrait(); return; }
        try { sessionStorage.setItem(marker(), String(Date.now() + 15000)); } catch (_) {}
      },
      vibration: function () { return pressed(buzz); },
      reset: reset,
      onVisibility: function (active, quiet) {
        if (active || quiet) dismiss();
        if (!active) reset();
        root.hidden = !active;
        document.body.classList.toggle('bbp-active', active);
        if (options.onVisibility) options.onVisibility(active, quiet);
      },
      feedback: function (btn, accepted, action) {
        btn.classList.remove('is-hit', 'is-wait');
        animate(btn, accepted ? 'is-hit' : 'is-wait');
        if (accepted && adventure) {
          if (action === 'a') perform(info && info.carried ? 'escape' : info && info.bubble ? 'bubble' : 'leap');
          else if (action === 'b') perform(info && info.bubble ? 'wave' : 'charge');
          else if (action === 'c') perform(info && info.held ? 'toss' : 'carry');
          else if (action === 'item') perform('use');
          else if (action === 'chat') perform('wave');
          else if (action === 'find') perform('jump');
          return;
        }
        if (accepted) perform(action === 'a' ? set[3] : action === 'b' ? set[4] : action === 'find' ? 'jump' :
          action);
      }
    };
  };
})();
