/* The same bilingual 16:9 board for the TV and offline projector.
   Content entered by the host is always written as text. */
(function () {
  'use strict';
  const R = window.MajorityRules;
  const pad = n => String(n).padStart(2, '0');
  const star = '<path d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9" fill="currentColor"/>';
  const arrow = '<svg viewBox="0 0 69 32" aria-hidden="true"><path d="M19 3 5 16l14 13M6 16h58" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function pine(x,y,a,scale) {
    let needles = '';
    for(let i=0;i<10;i++) {
      const n=i*6, length=24-i*.9;
      needles += `<path d="M${n} 0q5 -${length/2} 19 -${length}M${n} 0q7 ${length/2} 21 ${length}" stroke="${i%2?'#67ae81':'#38765e'}"/>`;
    }
    return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${scale})" stroke-linecap="round" fill="none" stroke-width="3"><path d="M0 0H84" stroke="#c1a66a"/>${needles}</g>`;
  }
  const trim = `<svg class="mj-pine" aria-hidden="true" viewBox="0 0 180 160">
    <path d="M56 0v90M111 0v50" stroke="#e8bc73" stroke-width="1.4"/>
    <circle cx="56" cy="105" r="21" fill="#ae3046" stroke="#f6cd8a" stroke-width="2"/>
    <path d="M35 105l7 -6 7 6 7 -6 7 6 7 -6 7 6m-40 7h38" fill="none" stroke="#ffd48b" stroke-width="2"/>
    <rect x="50" y="80" width="12" height="7" rx="2" fill="#eabd73"/>
    <circle cx="111" cy="61" r="13" fill="#f4c174"/><circle cx="106" cy="56" r="3" fill="#fff7d0"/>
    <g transform="translate(121 92)">${star}</g><g transform="translate(86 140) scale(.65)">${star}</g>
    <g transform="translate(157 42) scale(.7)">${star}</g>
    ${pine(-16,12,27,1.24)}${pine(48,-8,9,1.36)}${pine(-6,34,74,1.24)}${pine(18,17,55,.75)}${pine(6,6,-4,.95)}
    <g fill="#ca3c51" stroke="#ffd88b" stroke-width="1"><circle cx="32" cy="19" r="7"/><circle cx="20" cy="26" r="6"/><circle cx="34" cy="33" r="5"/></g>
  </svg>`;
  const flecks = Array.from({length: 80}, (_, i) =>
    `<circle cx="${(i*311)%1024}" cy="${(i*739)%576}" r="${.65+i%3*.63}" fill="#fff6ce" opacity="${.17+i%4*.12}"/>`
  ).join('');
  const wallpaper = `<div class="mj-ornaments" aria-hidden="true"><svg viewBox="0 0 1024 576">${flecks}</svg>${trim}${trim}</div>`;

  function side(key) {
    const a = key === 'A';
    return `<div class="mj-panel mj-${key}" data-side="${key}">
      <div class="mj-medal">${key}</div>
      <div class="mj-value"><div class="mj-zh"></div><div class="mj-en" lang="en"></div></div>
      <div class="mj-dir">${arrow}<span>${a?'左邊 LEFT':'右邊 RIGHT'}</span></div>
    </div>`;
  }
  const sections = { warmup: 'WARM-UP', round: 'ROUND', bonus: 'BONUS' };
  const titles = { warmup: '熱身 · 不淘汰', round: '正式比賽', bonus: '後備題' };

  function footer(s) {
    const warm = s.kind === 'warmup';
    if (s.phase === 'intro') return ['估中最多人揀嘅答案！', 'Choose A or B and follow the majority.'];
    if (s.phase === 'final') return ['留到最後嘅玩家並列冠軍！', 'Everyone still in the game wins!'];
    if (s.phase === 'locked') return ['一齊走位！揀定就唔可以轉！', 'Move now! No switching!'];
    if (!s.result) return ['倒數後，一齊去 A 區或 B 區', 'Move together after the countdown.'];
    if (warm) return [(s.result === 'T' ? '平手' : s.result + ' 區人多') + '！熱身唔淘汰，全部繼續！',
      (s.result === 'T' ? 'A tie!' : s.result + ' has the majority!') + ' Everyone stays in.'];
    if (s.result === 'T') return ['平手！兩邊都晉級！', 'It’s a tie! Both sides advance.'];
    const out = s.result === 'A' ? 'B' : 'A';
    return [s.result + ' 區晉級，' + out + ' 區出局！', s.result + ' advances. ' + out + ', cheer from the sidelines!'];
  }

  function howTo(s) {
    const warm = s.counts.warmup;
    const rows = [
      ['倒數後一齊去 A 或 B 區，揀定就唔可以轉！', 'After 3, 2, 1, move left for A or right for B. No switching!'],
      [(warm ? '熱身唔淘汰。' : '') + '正式賽多數晉級，少數出局。', (warm ? 'No warm-up eliminations. Then the' : 'The') + ' majority stays in.'],
      ['平手兩邊都晉級。出局嘅朋友喺旁邊打氣！', 'Both sides advance on a tie. If you’re out, cheer from the side!'],
      [s.counts.bonus ? '玩完後備題，留低嘅玩家並列冠軍！' : '玩完最後一題，留低嘅玩家並列冠軍！',
        'After the last question, everyone still playing shares the win.']
    ];
    return '<div class="mj-guide"><div class="mj-eyebrow">HOW TO PLAY</div><h1>遊戲規則</h1><ol>' +
      rows.map(([zh,en],i) => '<li><b>' + (i+1) + '</b><div><strong>' + zh +
        '</strong><span lang="en">' + en + '</span></div></li>').join('') + '</ol></div>';
  }

  // Drive all three displays from the same server-relative deadline. A late
  // join or background tab resumes at the current digit, never a fresh three.
  function watch(s, onTick) {
    let timer;
    if (s.phase !== 'countdown') onTick(s);
    else {
      const end = performance.now() + s.remainingMs;
      const tick = () => {
        const ms = Math.max(0, end - performance.now());
        onTick({ ...s, remainingMs: ms, phase: ms ? 'countdown' : 'locked' });
        if (ms) timer = setTimeout(tick, Math.ceil(ms - (Math.ceil(ms / 1000) - 1) * 1000));
      };
      tick();
    }
    return () => clearTimeout(timer);
  }

  function render(root, s) {
    const intro = s.phase === 'intro', final = s.phase === 'final';
    const board = content => {
      root.innerHTML = '<div class="mj-board" data-phase="' + s.phase + '" data-result="' + (s.kind === 'warmup' ? '' : s.result || '') +
        '">' + wallpaper + content + '</div>';
    };
    if (s.phase === 'rules') return board(howTo(s));
    const mark = intro ? 'MAJORITY RULES' : final ? 'CONGRATULATIONS!' :
      sections[s.kind] + ' ' + pad(s.number) + ' / ' + pad(s.counts[s.kind]) + '　·　' + titles[s.kind];
    const [caption, instruction] = footer(s);
    const countdown = s.phase === 'countdown';
    const digit = s.remainingMs > 3000 ? '準備' : Math.ceil(s.remainingMs / 1000);
    const finale = '<div class="mj-prize"><span aria-hidden="true">★</span><em lang="en">Merry Christmas!</em></div>';
    board(`<div class="mj-frame">
      <div class="mj-eyebrow">${mark}</div>
      <div class="mj-ask"><h1></h1><p lang="en"></p></div>
      ${final ? finale : '<div class="mj-sides">' + side('A') + side('B') + '</div>'}
      ${countdown ? '<div class="mj-count">' + digit + '</div>' :
        '<div class="mj-rule"><strong>' + caption + '</strong><span lang="en">' + instruction + '</span></div>'}
    </div>`);
    const set = (selector, text, threshold, wrapAt) => {
      const el = root.querySelector(selector);
      el.textContent = text;
      if (text.length > threshold) el.classList.add('mj-long');
      if (wrapAt && text.length > wrapAt) el.classList.add('mj-wrap');
    };
    set('.mj-ask h1', intro ? '大多數決' : final ? '恭喜各位冠軍！' : s.question.zh, 16);
    set('.mj-ask p', intro ? 'Can you predict the crowd?' : final ? '' : s.question.en, 46);
    if (final) return;
    for (const [letter, zh, en] of [['A','左邊','Left'],['B','右邊','Right']]) {
      const key = letter.toLowerCase(), target = '.mj-' + letter;
      set(target + ' .mj-zh', intro ? zh : s.question[key], 6, 10);
      set(target + ' .mj-en', intro ? en : s.question[key+'En'], 17, 31);
      const panel = root.querySelector(target);
      if (intro) panel.querySelector('.mj-dir span').textContent = letter === 'A' ? 'A 區' : 'B 區';
      if (s.result === letter || s.result === 'T') panel.classList.add('mj-winner');
      if (s.result) {
        const status = s.kind === 'warmup' ? '繼續 · STAY' :
          s.result === 'T' || s.result === letter ? '晉級 · IN' : '出局 · OUT';
        panel.querySelector('.mj-dir').textContent = status;
      }
    }
  }

  function controls(s) {
    const out = [];
    if (s.phase !== 'intro' && !(s.phase === 'rules' && s.results.length)) out.push(['prev', s.index < 1 ? '返回' : '上一題', '←']);
    if (s.phase === 'intro') out.push(['next','遊戲規則','→']);
    if (s.phase === 'rules') out.push(['next', s.results.length ? '回顧第一題' : s.counts.warmup ? '開始熱身' : '開始比賽','→']);
    if (s.phase === 'question') out.push(['countdown','開始倒數','→']);
    if (s.phase === 'locked') out.push(['A','A 人多','A'], ['T','平手','T'], ['B','B 人多','B']);
    if (s.phase === 'result') {
      if (s.index === s.results.length - 1) out.push(['undo','收回結果','U']);
      let label = '下一題';
      if (s.index + 1 === s.total) label = '公佈冠軍';
      else if (s.number === s.counts[s.kind]) label = s.kind === 'warmup' ? '開始正式賽' : '開始後備題';
      out.push(['next',label,'→']);
    }
    if (s.phase !== 'intro') out.push(['reset',s.phase === 'final' ? '再玩一局' : '重新開始','R']);
    return out;
  }
  function command(type) {
    return R.sides.includes(type) ? { type:'reveal', side:type } : { type };
  }
  const keys = {ArrowLeft:'prev',ArrowRight:'next',PageUp:'prev',PageDown:'next',Enter:'next',' ':'next',a:'A',b:'B',t:'T',u:'undo',r:'reset'};
  function shortcut(e, stage) {
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing ||
        e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button, a')) return;
    let code = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (code === 'next' && stage.phase === 'question') code = 'countdown';
    if (controls(stage).some(([type]) => type === code)) return code;
  }
  window.MajorityShow = { render, controls, command, shortcut, watch };
})();
