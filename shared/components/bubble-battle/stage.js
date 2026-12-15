/* Presentation is separate from the simulation. All text is untrusted, even
   names on a frozen award sheet. No scene ever starts the main game. */
(function () {
  'use strict';
  function el(parent, tag, cls, text) {
    var node = document.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    parent.appendChild(node);
    return node;
  }
  // Keep the controller's text (including the arrows and colour-independent
  // team symbols) intact. Never treat a player's name as markup.
  var teams = { '●': 'is-red', '◆': 'is-blue', '▲': 'is-yellow', '✚': 'is-green' };
  var highlights = {
    paint: /[●◆▲✚][紅藍黃綠] \d+%/g,
    soccer: /紅隊 → \d+|\d+ ← 藍隊/g,
    crown: /◆[◆◇]|\d+ 秒/g,
    tiles: /剩下 \d+ 人|\d+ 秒/g,
    giant: /\d+ \/ \d+|\d+ 秒/g,
    infection: /倖存 \d+|感染 \d+|\d+ 秒/g,
    adventure: /第\s*\d+\s*關|\d+\s*\/\s*\d+|\d+\s*(?:秒|人|米|分|%)/g
  };
  window.GNPartyHUD = function (summary, mode, text) {
    var pattern = highlights[mode];
    if (!pattern) { summary.textContent = text; return; }
    var parts = document.createDocumentFragment(), last = 0;
    for (var match of text.matchAll(pattern)) {
      var part = match[0], at = match.index, cls = '';
      if (mode === 'paint') cls = teams[part[0]];
      if (mode === 'soccer') cls = part[0] === '紅' ? 'is-red' : 'is-blue';
      if (mode === 'infection' && part[0] === '感') cls = 'is-red';
      parts.append(text.slice(last, at));
      el(parts, 'b', cls, part);
      last = at + part.length;
    }
    parts.append(text.slice(last));
    summary.replaceChildren(parts);
  };
  function audio() {
    var ctx, timer, master, settings, audible = false, last = {}, i = 0, playing = false;
    var music = [262,330,392,440,392,330,294,330,247,294,392,440,392,294,247,294];
    function note(f, end, length, gain, delay) {
      if (!ctx || !audible || !gain || ctx.state !== 'running' || document.hidden) return;
      var t = ctx.currentTime + (delay || 0), oscillator = ctx.createOscillator(), v = ctx.createGain();
      oscillator.frequency.setValueAtTime(f, t);
      oscillator.frequency.exponentialRampToValueAtTime(end, t + length);
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain, t + 0.009);
      v.gain.exponentialRampToValueAtTime(0.0001, t + length);
      oscillator.connect(v); v.connect(master);
      oscillator.start(t); oscillator.stop(t + length + 0.02);
    }
    function schedule() {
      clearInterval(timer);
      if (master) master.gain.value = audible ? 1 : 0;
      if (!ctx || !settings || !settings.music || !playing || !audible) return;
      timer = setInterval(function () {
        var f = music[i++ % music.length];
        note(f, f, 0.48, settings.music / 1800);
        if (i % 4 === 1) note(f / 2, f / 2, 0.8, settings.music / 2300);
      }, 400);
    }
    function unlock() {
      if (!settings || !window.AudioContext) return;
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain(); master.connect(ctx.destination); schedule();
      }
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    }
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    function sound(kind) {
      if (!ctx || !settings || !audible || !settings.sound) return;
      var t = performance.now(), v = settings.sound / 850;
      var notes = {
        pop: [490, 155, 0.12, 105], perfect: [720, 1080, 0.19, 130],
        pickup: [450, 900, 0.16, 140], respawn: [390, 530, 0.1, 360],
        bounce: [270, 210, 0.09, 300], push: [220, 420, 0.08, 330],
        dodge: [530, 250, 0.07, 230], shield: [510, 800, 0.12, 260]
      };
      if (kind === 'show') {
        [523, 659, 784, 1046].forEach(function (f, index) { note(f, f, 0.54, v, 0.095 * index); });
        return;
      }
      var n = notes[kind];
      if (!n || t - (last[kind] || 0) < n[3]) return;
      last[kind] = t;
      note(n[0], n[1], n[2], v * (n[3] > 200 ? 0.32 : 1));
    }
    return {
      sound: sound,
      enable: function (v) { if (audible !== v) { audible = v; schedule(); } },
      play: function (v) { if (playing !== v) { playing = v; schedule(); } },
      configure: function (s) { settings = s; schedule(); },
      stop: function () { audible = playing = false; settings = null; schedule(); }
    };
  }

  window.GNBattleStage = function (o) {
    var stage = o.bubLayer.parentElement.parentElement, music = audio();
    var board = el(stage, 'ol', 'bb-leaders'), cover = el(stage, 'section', 'bb-curtain');
    var last = '', key = '', config, medallions = [];
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    function still() { return !!(reduced && reduced.matches); }
    function updateMotion() {
      medallions.forEach(function (motion) { motion.still(still()); });
    }
    board.setAttribute('aria-label', '暖場排行榜');
    cover.setAttribute('aria-live', 'polite');
    board.hidden = cover.hidden = true;
    function avatar(parent, p, cls) {
      var im = el(parent, 'img', cls);
      im.alt = ''; im.src = o.img(p.characterId, 'stale1');
      return im;
    }
    // Only one of the live podium and ceremony is visible at a time.
    function animateAvatar(img, size, action) {
      if (!window.GNCharacterMotion) return;
      var actor = window.GNCharacterMotion.attach(img, { size: size });
      actor.still(still()); actor.play(action, true);
      if (!medallions.length && reduced && reduced.addEventListener) reduced.addEventListener('change', updateMotion);
      medallions.push(actor);
    }
    function clearActors() {
      if (reduced && reduced.removeEventListener) reduced.removeEventListener('change', updateMotion);
      medallions.forEach(function (motion) { motion.stop(); });
      medallions.length = 0;
    }
    function clearScene() {
      last = '';
      clearActors();
      cover.replaceChildren();
    }
    function top(rows) {
      var winners = rows.filter(function (r) { return r.score > 0 && r.rank <= 3; }).slice(0, 3);
      board.hidden = !config.leaderboard || !winners.length;
      var k = JSON.stringify(winners.map(function (p) { return [p.id, p.name, p.characterId, p.score, p.rank]; }));
      if (board.hidden) {
        if (last) { last = ''; clearActors(); board.replaceChildren(); }
        return;
      }
      if (k === last) return;
      clearActors(); board.replaceChildren(); last = k;
      winners.forEach(function (p) {
        var row = el(board, 'li', 'bb-leader');
        row.dataset.rank = p.rank;
        el(row, 'b', '', p.rank);
        animateAvatar(avatar(row, p, ''), 48, 'idle');
        el(row, 'span', '', p.name);
        el(row, 'strong', '', p.score);
      });
    }
    function confetti() {
      var paper = el(cover, 'div', 'bb-confetti');
      for (var i = 0; i < 30; i++) {
        var bit = el(paper, 'i', '');
        bit.style.left = (i * 37 % 101) + '%';
        bit.style.animationDelay = ((i * 17 % 43) / 35) + 's';
      }
    }
    function scene(d) {
      music.play(d.mode === 'play');
      var show = d.show;
      var next = d.mode + (show ? '-' + show.start + '-' + show.step + '-' + show.kind : '');
      if (next === key) return;
      key = next;
      clearScene();
      cover.hidden = d.mode === 'play';
      if (cover.hidden) return;
      board.hidden = true;
      cover.dataset.scene = show ? show.scenes[show.step].type : 'pause';
      if (!show) {
        el(cover, 'h2', 'bb-pause-card', '暖場暫停中');
        return;
      }
      var current = show.scenes[show.step], photo = current.type === 'photo';
      var rows = current.ids.map(function (id) { return d.rows.find(function (p) { return p.id === id; }); }).filter(Boolean);
      var title = window.GNPartyCatalog && GNPartyCatalog[config.mode];
      el(cover, 'div', 'bb-ribbon', (title && config.mode !== 'classic' ? title.title : '泡泡大戰') +
        '　•　' + (current.type === 'rank' ? '排行榜' : current.type === 'award' ? '特別獎' : '全場喝采'));
      el(cover, 'h2', 'bb-showtitle', current.title);
      var group = el(cover, 'div', 'bb-honours');
      var cols = rows.length <= 5 ? Math.max(1, rows.length) : Math.ceil(Math.sqrt(rows.length * 2.7));
      group.style.setProperty('--cols', cols);
      group.style.setProperty('--rows', Math.ceil(rows.length / cols) || 1);
      group.style.setProperty('--size', Math.floor(Math.min(248, 862 / cols, 268 / (Math.ceil(rows.length / cols) || 1))) + 'px');
      rows.forEach(function (p, i) {
        var card = el(group, 'article', 'bb-honour');
        card.style.animationDelay = Math.min(i * 60, 490) + 'ms';
        var disk = el(card, 'div', 'bb-medallion');
        var im = avatar(disk, p, '');
        animateAvatar(im, 160, 'win');
        if (current.rank === 1) el(disk, 'span', 'bb-crown', '♛');
        var label = el(card, 'div', 'bb-honour__label');
        el(label, 'strong', '', p.name);
        if (!photo) el(label, 'span', '', current.reason || p.score + ' 分');
      });
      if (!rows.length) el(cover, 'p', 'bb-empty-show', '今次未有得獎紀錄');
      if (photo || current.rank === 1) confetti();
      var dots = el(cover, 'div', 'bb-showdots');
      show.scenes.forEach(function (_, i) { el(dots, 'i', i === show.step ? 'is-current' : ''); });
      if (!photo || rows.length) music.sound('show');
    }
    return {
      top: top, scene: scene, audible: music.enable, sound: music.sound,
      settings: function (s) {
        config = s; cover.dataset.fx = s.fx; music.configure(s);
        updateMotion();
      },
      stop: function () {
        key = last = ''; board.hidden = cover.hidden = true;
        board.replaceChildren(); clearScene(); music.stop();
      }
    };
  };
})();
