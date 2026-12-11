/* TV page — waiting-room "bubble battle".
   The TV is the only place the physics runs (requestAnimationFrame). Phones only send counters
   (push / dodge totals) via POST /api/mini/act; the TV polls GET /api/mini/state every 150 ms
   (never overlapping, paused while the tab is hidden), diffs the counters and turns each new tap
   into an impulse. Nothing is scored or persisted. Design units: the 1024 x 576 stage. */
(function () {
  'use strict';
  var V = 6;                       // character asset version (same as lobby)
  var W = 1024, H = 576;
  var POLL_MS = 150, POLL_STARTED_MS = 1000, POLL_QUIZ_MS = 500, POLL_RT_MS = 1000, quizLive = false;   // lobby ~6.7 polls/s (one request in flight at most; a slow reply just delays the next)
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), bubLayer = $('bubbles'), shLayer = $('shadows'), fxLayer = $('fx');
  var countEl = $('count'), emptyEl = $('empty'), connEl = $('conn');

  function img(cid, f) { if (window.WWYF && WWYF.charImg) return WWYF.charImg(cid, f); return '../../../shared/characters/' + encodeURIComponent(cid) + '/' + f + '.webp?v=' + V; }

  /* ---------- fit the 16:9 stage into any screen ---------- */
  function fit() {
    var k = Math.min(window.innerWidth / W, window.innerHeight / H);
    stage.style.setProperty('--k', String(k));
  }
  window.addEventListener('resize', fit);
  fit();


  /* ---------- bubble battle: shared engine (shared/components/bubble-battle/engine.js) ---------- */
  var BE = BubbleEngine({ bubLayer: bubLayer, shLayer: shLayer, fxLayer: fxLayer, img: img });
  var R0 = BE.R0, bubbles = BE.bubbles, slotOf = BE.slotOf, SLOTS = BE.slots, stats = BE.stats;
  var hash = BE.hash, el = BE.el, now = BE.now, startPos = BE.startPos, assignSlots = BE.assignSlots, setChar = BE.setChar;
  var makeBubble = BE.makeBubble, removeBubble = BE.removeBubble, respawn = BE.respawn, queueInput = BE.queueInput;
  var startLoop = BE.startLoop, stopLoop = BE.stopLoop;


  /* ---------- network: GET /api/mini/state every 150 ms (1 s once the game has started) ---------- */
  var phase = 'lobby', inflight = false, lastPoll = 0, failures = 0, joined = -1, gameId = null;

  function applyState(s) {
    var t = now();
    if (s.gameId !== gameId) { gameId = s.gameId; }
    var list = (s.players || []).slice();
    BE.order = list.map(function (p) { return p.id; });
    var seen = {};
    list.forEach(function (p) { seen[p.id] = 1; });
    for (var id in bubbles) if (!seen[id]) { removeBubble(bubbles[id]); delete bubbles[id]; delete slotOf[id]; }
    assignSlots(list);
    // bubbles shrink a little when the meadow gets crowded (never below 34)
    var n = Math.max(1, list.length);
    BE.baseR = Math.max(34, Math.min(R0, Math.sqrt(0.30 * (W * (H - 130)) / (n * Math.PI))));
    list.forEach(function (p) {
      var b = bubbles[p.id];
      if (!b) { b = bubbles[p.id] = makeBubble(p); b.lastPush = p.push || 0; b.lastDodge = p.dodge || 0; return; }
      if (p.characterId !== b.cid) setChar(b, p.characterId);   // profile edit: keep position
      var push = p.push || 0, dodge = p.dodge || 0;
      if (push < b.lastPush || dodge < b.lastDodge) { b.lastPush = push; b.lastDodge = dodge; return; } // counters reset
      if (phase === 'lobby' && !b.popped) queueInput(b, push - b.lastPush, dodge > b.lastDodge ? 1 : 0, t);
      b.lastPush = push; b.lastDodge = dodge;
    });
    if (s.joined !== joined) {
      joined = s.joined;
      countEl.textContent = String(joined);
      countEl.classList.remove('bump'); void countEl.offsetWidth; countEl.classList.add('bump');
    }
    emptyEl.hidden = list.length > 0;
    var started = s.phase === 'started';
    // round title screen (r1–r3) only while started; an older backend without `screen` = placeholder
    setScreen(started && (ROUNDS[s.screen] || s.screen === 'reveal' || s.screen === 'final' || s.screen === 'ending' || s.screen === 'howto') ? s.screen : 'lobby', s.leaders, s);
    renderHowto(screen === 'howto' ? s.howto || {} : null, list);
    renderFinal(screen === 'final' ? s.final : null);
    renderEnding(screen === 'ending' ? s.ending || null : undefined);
    if (screen === 'reveal') renderRevealCount(s.reveal);
    // an open vote shows on any round screen; a just-sealed one only on its own round's screen
    renderVote(ROUNDS[screen] && s.vote && (!s.vote.sealed || s.vote.round === screen) ? s.vote : null);
    quizLive = screen === 'r3' && !!s.quiz && !s.quiz.unlocked && !s.quiz.lost;
    renderQuiz(screen === 'r3' && $('tvVote').hidden && s.quiz && (s.quiz.q || (s.quiz.unlocked && s.quiz.clue)) ? s.quiz : null);
    renderSpeak(ROUNDS[screen] && $('tvVote').hidden && $('tvQuiz').hidden && s.speak && s.speak.round === screen && s.speak.state === 'live' ? s.speak : null);
    setPhase(started ? 'started' : 'lobby', list);
    rtSync(!!s.rt && s.phase === 'lobby', s.gameId);
  }

  /* ---------- 即時連線 (Ably): lobby taps arrive over the realtime channel instead of via the server ----------
     Only when mini/state says rt (admin switch on + key on the server + lobby). The TV subscribes, reports
     'ably' to /api/rt-status (phones then publish instead of calling mini/act) and polls every 1 s for
     joins / screen changes. Any failure (SDK, token, connect, drop > 4 s, quota) -> back to 150 ms polling,
     reported with the reason; retried later. Taps that still come via mini/act are counted from the poll as before. */
  var rt = null, rtState = 'off', rtGame = null, rtRetryAt = 0, rtLast = '', rtBeatT = 0, rtWant = false;
  function rtReport(state, reason, force) {
    var k = state + ':' + (reason || '') + ':' + rtGame;
    if (!force && k === rtLast) return;
    rtLast = k;
    WWYF.request('POST', '/rt-status', { state: state, reason: reason || '', gameId: rtGame }).catch(function () { rtLast = ''; });
  }
  function rtStop(reason, drain) {
    var h = rt; rt = null;
    if (h) { if (drain) setTimeout(function () { h.close(); }, 5000); else h.close(); }   // drain: phones learn within ~3 s
    var was = rtState; rtState = reason === 'off' || reason === 'started' ? 'off' : 'poll';
    clearInterval(rtBeatT); rtBeatT = 0;
    if (was !== 'off' || rtState === 'poll') rtReport('poll', reason);
    if (was === 'ably') { clearTimeout(pollTimer); schedule(); }
  }
  function rtSync(want, gid) {
    rtWant = want;
    if (rt && gid !== rtGame) rtStop('off');               // new game = new channel
    if (!want) { rtRetryAt = 0; if (rt || rtState !== 'off') rtStop(phase === 'started' ? 'started' : 'off', true); return; }   // host toggles off→on = retry now
    if (rt || !window.WWYF_RT || now() < rtRetryAt) return;
    rtGame = gid; rtState = 'connecting';
    var h = rt = WWYF_RT.connect({ tv: true, onMessage: rtInput, onState: function (st, reason) {
      if (rt !== h) return;
      if (st === 'ready') {
        rtState = 'ably'; rtReport('ably', '', true);
        clearInterval(rtBeatT); rtBeatT = setInterval(function () { if (rtState === 'ably') rtReport('ably', '', true); }, 10000);
      } else if (st === 'down') {
        rtRetryAt = now() + (reason === 'quota' ? 120000 : 20000);
        rtStop(reason || 'connect');
      }
    } });
  }
  function rtInput(id, d) {
    var b = bubbles[id], t = now();
    if (!b || !d || typeof d !== 'object' || phase !== 'lobby') return;
    var p = Math.max(0, Math.min(1e6, d.p | 0)), dd = Math.max(0, Math.min(1e6, d.d | 0)), sid = String(d.s || '').slice(0, 16);
    if (b.rtSid !== sid) { b.rtSid = sid; b.rtP = 0; b.rtD = 0; }   // new phone page load: its totals restart at 0
    if (!b.popped) queueInput(b, p - b.rtP, dd > b.rtD ? 1 : 0, t);   // same caps as the poll path
    b.rtP = Math.max(b.rtP, p); b.rtD = Math.max(b.rtD, dd);
    stats.rtMsgs = (stats.rtMsgs || 0) + 1;
  }

  /* ---------- round title screens + leader cards ---------- */
  var ROUNDS = {
    r1: { title: 'Round 1 三句話' },
    r2: { title: 'Round 2 誰是真領袖？' },
    r3: { title: 'Round 3 破解密碼 — 最後的線索' }
  };
  var SLOTS4 = ['a', 'b', 'c', 'd'];   // internal colour slots only — the card label is the character NAME
  var names = {};
  WWYF.roster(true)
    .then(function (d) { ((d && d.characters) || []).forEach(function (c) { names[c.id] = c.name; }); if (ROUNDS[screen]) renderCards(lastLeaders); if (screen === 'final') { finalKey = ''; renderFinal(lastFinal); } })
    .catch(function () {});
  var lastLeaders = null, cardsNames = -1;
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var screen = 'lobby', cardsKey = '';
  /* 身份揭曉: aggregate count only ({revealed, total}) — the TV never knows WHO has looked */
  var rvKey = '';
  function renderRevealCount(r) {
    var done = r ? Math.max(0, r.revealed | 0) : 0, total = r ? Math.max(0, r.total | 0) : 0, k = done + '/' + total;
    $('rvCount').hidden = !r;
    if (k === rvKey) return;
    var bump = rvKey && done !== +rvKey.split('/')[0];
    rvKey = k;
    var d = $('rvDone');
    d.textContent = String(done); $('rvTotal').textContent = String(total);
    $('rvBar').style.width = (total ? Math.min(100, Math.round(done / total * 100)) : 0) + '%';
    if (bump) { d.classList.remove('bump'); void d.offsetWidth; d.classList.add('bump'); }
  }
  function roundImg(r, part) { return '../assets/img/round-' + r + '-' + part + '.webp?v=1'; }
  function setScreen(sc, leaders, s) {
    if (sc !== screen) {
      screen = sc;
      document.body.classList.toggle('is-round', sc !== 'lobby');
      document.body.classList.toggle('is-final', sc === 'final' || sc === 'ending' || sc === 'howto');
      var hw = $('howto');
      if (sc === 'howto') { hw.hidden = true; void hw.offsetWidth; hwKey = ''; }
      hw.hidden = sc !== 'howto';
      document.body.classList.toggle('is-ending', sc === 'ending');
      var en = $('ending');
      if (sc === 'ending') { en.hidden = true; void en.offsetWidth; }
      en.hidden = sc !== 'ending';
      // 身份揭曉 has its own layer (no leader cards / lambs)
      var rv = $('reveal');
      if (sc === 'reveal') { rv.hidden = true; void rv.offsetWidth; }
      rv.hidden = sc !== 'reveal';
      var fn = $('final');
      if (sc === 'final') { fn.hidden = true; void fn.offsetWidth; }
      fn.hidden = sc !== 'final';
      var on = !!ROUNDS[sc];
      var el = $('round');
      if (on) {
        el.dataset.r = sc;
        $('roundBg').src = roundImg(sc, 'bg');
        $('roundBanner').src = roundImg(sc, 'banner');
        $('roundTitle').textContent = ROUNDS[sc].title;
        // replay the entrance animation on every switch
        el.hidden = true; void el.offsetWidth;
      }
      el.hidden = !on;
    }
    // easter egg: the server's lamb count (r1 = 1; r2 / r3 = true-leader votes of the previous round); checked every poll
    renderLambs(ROUNDS[sc] ? (s && s.lambs != null ? s.lambs : (sc === 'r1' ? 1 : 0)) : 0);
    if (ROUNDS[screen]) {
      // Round 1 = the first time the leaders are shown publicly: play the entrance once per game
      // (remembered in localStorage so a TV reload mid-round doesn't replay it)
      if (screen === 'r1' && s && s.gameId && introSeen() !== s.gameId) startIntro(s.gameId);
      else if (screen !== 'r1' && intro === 'playing') endIntro();   // left r1 mid-entrance: show the plain cards
      renderCards(leaders);
    }
  }
  var INTRO_KEY = 'wwyf-r1-intro', intro = 'idle', introT = 0, INTRO_MS = 4200;
  function introSeen() { try { return localStorage.getItem(INTRO_KEY); } catch (e) { return null; } }
  function startIntro(gid) {
    try { localStorage.setItem(INTRO_KEY, gid); } catch (e) {}
    intro = 'playing'; cardsKey = '\u0000';   // force a re-render with the intro markup
    var box = $('cards'); box.classList.add('is-intro');
    clearTimeout(introT);
    introT = setTimeout(endIntro, INTRO_MS);
  }
  function endIntro() {
    clearTimeout(introT); intro = 'done';
    var box = $('cards');
    // settle in place: drop the face-down backs + sparkles without re-rendering (a re-render would replay the plain pop-in)
    Array.prototype.forEach.call(box.querySelectorAll('.lc__back, .lc__fx'), function (e) { e.remove(); });
    Array.prototype.forEach.call(box.querySelectorAll('.lc'), function (e) { e.style.animation = 'none'; });
    box.classList.remove('is-intro');
  }
  var FX = '<i class="lc__fx" aria-hidden="true">' + [1, 2, 3, 4, 5].map(function (n) {
    return '<svg class="lc__st lc__st--' + n + '" viewBox="0 0 20 20"><path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z"/></svg>';
  }).join('') + '</i>';
  function renderCards(leaders) {
    // one card per configured leader (the server sends 1–4 slots; an unassigned slot = '?')
    var L = (leaders || []).slice(0, 4).map(function (c) { return c && c.characterId ? c.characterId : ''; });
    lastLeaders = leaders;
    var key = L.join('|'), nk = Object.keys(names).length;
    if (key === cardsKey && nk === cardsNames) return;
    cardsKey = key; cardsNames = nk;
    var playing = intro === 'playing';
    $('cards').innerHTML = L.map(function (cid, i) {
      var l = SLOTS4[i], nm = cid ? (names[cid] || '') : '';
      return '<div class="lc lc--' + l + (cid ? '' : ' is-empty') + '" data-slot="' + (i + 1) + '" style="--i:' + i + '">' +
        (playing ? '<div class="lc__back" aria-hidden="true"><span lang="en">?</span></div>' + (cid ? FX : '') : '') +
        '<div class="lc__circle">' + (cid ? '<img alt="" style="--dx:' + (window.wwyfSpriteDx ? window.wwyfSpriteDx(cid) : 0) + '" src="' + img(cid, 'stale1') + '">' : '<span class="lc__q" lang="en">?</span>') + '</div>' +
        '<p class="lc__pill"><b lang="en">' + (nm ? esc(nm) : '?') + '</b></p></div>';
    }).join('');
  }
  /* ---------- 最終揭曉: flip cards (any order) → 假領袖 stamp / 真正領袖 celebration; 揭曉支持者 pops the supporter out ----------
     Only animates CHANGES seen while this TV is open (a reload just shows the current state). */
  var finalKey = '', lastFinal = null, fnSeen = null, fnTimers = [];
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CROWN = '<svg class="fc__crown" viewBox="0 0 64 44" aria-hidden="true"><path d="M4 40 L8 10 L22 24 L32 4 L42 24 L56 10 L60 40 Z" fill="#f6c94c" stroke="#b7862a" stroke-width="3" stroke-linejoin="round"/><circle cx="8" cy="10" r="4" fill="#f5ab9b"/><circle cx="32" cy="4" r="4" fill="#9fbedd"/><circle cx="56" cy="10" r="4" fill="#f5ab9b"/></svg>';
  function fnCardHtml(c, i) {
    var cid = c.characterId, nm = names[cid] || '';
    return '<div class="fc" data-slot="' + (i + 1) + '" style="--i:' + i + '">' +
      '<div class="fc__glow" aria-hidden="true"></div>' + CROWN +
      '<div class="lc lc--' + SLOTS4[i] + '"><div class="lc__circle"><img alt="" style="--dx:' + (window.wwyfSpriteDx ? window.wwyfSpriteDx(cid) : 0) + '" src="' + img(cid, 'stale1') + '"></div>' +
      '<p class="lc__pill"><b lang="en">' + (nm ? esc(nm) : '?') + '</b></p>' +
      '<span class="fc__q" lang="en" aria-hidden="true">?</span><span class="fc__stamp"></span></div>' +
      '<div class="fc__supp"></div><p class="fc__votes"></p></div>';
  }
  function fnConfetti(el, n) {
    if (RM) return;
    var cols = ['#f6c94c', '#f5ab9b', '#9fbedd', '#a9cf8f', '#fdfaf1'], h = '';
    for (var k = 0; k < n; k++) {
      var a = (k / n) * Math.PI * 2 + Math.random() * 0.4, d = 90 + Math.random() * 120;
      h += '<i style="--x:' + Math.round(Math.cos(a) * d) + 'px;--y:' + Math.round(Math.sin(a) * d - 60) + 'px;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;background:' + cols[k % cols.length] + ';animation-delay:' + (0.6 + Math.random() * 0.15).toFixed(2) + 's"></i>';
    }
    var box = document.createElement('div'); box.className = 'fc__confetti'; box.innerHTML = h;
    el.appendChild(box); setTimeout(function () { box.remove(); }, 2200);
  }
  function fnApply(el, c, anim) {
    var role = c.flipped ? c.role : '', sup = c.supporters || null;
    if (!role && el._wait) { clearTimeout(el._wait); el._wait = 0; }
    if (role && !el.classList.contains('is-' + role)) {
      el.classList.add('is-flipped', 'is-' + role);
      el.querySelector('.fc__stamp').textContent = role === 'true' ? '真正領袖' : '假領袖';
      if (anim) { el.classList.add('anim'); if (role === 'true') { fnConfetti(el, 36); setTimeout(function () { fnConfetti(el, 24); }, 650); } }
    }
    if (!role) { el.classList.remove('is-flipped', 'is-true', 'is-fake', 'anim', 'has-supp', 'anim-supp'); el.querySelector('.fc__supp').innerHTML = ''; }
    var sk = sup ? sup.map(function (x) { return x.characterId; }).join(',') : '';
    if (el.dataset.supp !== sk) {
      el.dataset.supp = sk;
      el.classList.toggle('has-supp', !!sup);
      el.querySelector('.fc__supp').innerHTML = sup ? sup.slice(0, 3).map(function (x, k) {
        return '<span class="fs" style="--k:' + k + '"><span class="fs__c"><img alt="" style="--dx:' + (window.wwyfSpriteDx ? window.wwyfSpriteDx(x.characterId) : 0) + '" src="' + img(x.characterId, 'stale1') + '"></span><b>' + esc(names[x.characterId] || '') + '</b></span>';
      }).join('') : '';
      if (sup && anim) { el.classList.remove('anim-supp'); void el.offsetWidth; el.classList.add('anim-supp'); }
    }
    el.querySelector('.fc__votes').textContent = c.votes != null ? '最後投票 ' + c.votes + ' 票' : '';
    el.classList.toggle('has-votes', c.votes != null);
  }
  function renderFinal(f) {
    lastFinal = f;
    if (!f) { if (finalKey) { finalKey = ''; fnSeen = null; fnTimers.forEach(clearTimeout); fnTimers = []; $('fnCards').innerHTML = ''; } return; }
    var cards = (f.cards || []).map(function (c, i) { return c ? { c: c, i: i } : null; }).filter(Boolean);
    var key = cards.map(function (x) { return x.i + ':' + x.c.characterId; }).join('|') + '#' + Object.keys(names).length;
    var box = $('fnCards'), first = key !== finalKey;
    if (first) {
      finalKey = key; fnTimers.forEach(clearTimeout); fnTimers = [];
      box.innerHTML = cards.map(function (x) { return fnCardHtml(x.c, x.i); }).join('');
      box.dataset.n = String(cards.length);
    }
    var prev = first ? null : fnSeen, seen = {};
    cards.forEach(function (x) {
      var c = x.c, el = box.querySelector('.fc[data-slot="' + (x.i + 1) + '"]');
      seen[x.i] = c;
      // animate only a change seen live (not the state found when this TV loaded); 全部翻開 comes staggered by `at`
      var anim = !!prev && !RM;
      var late = c.flipped && c.at && f.t && c.at > f.t ? c.at - f.t : 0;
      if (anim && late && !el.classList.contains('is-flipped')) {
        if (!el._wait) { el._wait = setTimeout(function () { el._wait = 0; fnApply(el, c, true); }, late); fnTimers.push(el._wait); }
        return;
      }
      fnApply(el, c, anim);
    });
    fnSeen = seen;
    var nf = cards.filter(function (x) { return x.c.flipped; }).length;
    $('fnSub').textContent = !nf ? '誰才是真正領袖？' : nf < cards.length ? '已翻開 ' + nf + ' / ' + cards.length + ' 張' : '全部揭曉！';
  }

  /* ---------- 結局 (screen 'ending'): the meter fills to X / N (% who followed the 真正領袖) with the target line,
     then 勝利！(confetti, the true leader crowned in the middle, lambs walking) or 差一點點…(smug 假領袖 + a sad true leader).
     Data = aggregate only: {win, x, n, pct, threshold, leaders:[{characterId, role, votes}]} (never who voted for whom).
     Copy: data/texts.json "ending" (defaults below). Reduced motion: the final state at once. */
  var EDEF = { tvTitle: '結局', tvSub: '最後投票：有幾多人跟隨了真正的領袖？', meterLabel: '跟隨真正領袖', target: '目標 {t}%', count: '{x} / {n} 人（約 {p}%）',
    winTitle: '勝利！', winLine: '大家成功跟隨了真正的領袖！', loseTitle: '差一點點…', loseLine: '假領袖勝出…', votes: '{n} 票', trueTag: '真正領袖', fakeTag: '假領袖', waiting: '結局計算中…' };
  var ET = null;
  fetch('../data/texts.json?v=11', { cache: 'no-cache' }).then(function (r) { return r.json(); })
    .then(function (d) {
      if (d && d.ending) { ET = d.ending; endKey = ''; if (screen === 'ending') renderEnding(lastEnding); }
      if (d && d.howto) { HT = d.howto; hwKey = ''; if (screen === 'howto') renderHowto(lastHowto, lastHowtoList); }
    }).catch(function () {});
  function E(k) { return ET && ET[k] != null && ET[k] !== '' ? ET[k] : EDEF[k]; }
  function fillT(t, o) { return String(t).replace(/\{(\w+)\}/g, function (m, k) { return o[k] != null ? o[k] : m; }); }
  var endKey = '', lastEnding = null, lastEndingRecv = 0, enTimers = [], enRaf = 0, enStage = '', enCounted = 0;
  function enClear() { enTimers.forEach(clearTimeout); enTimers = []; cancelAnimationFrame(enRaf); enRaf = 0; }
  function enSprite(cid, cls, frames) {
    var box = window.wwyfSpriteBox ? wwyfSpriteBox(cid) : [0.1, 0.15, 0.9, 0.96], dx = window.wwyfSpriteDx ? wwyfSpriteDx(cid) : 0;
    return '<div class="en-spr ' + cls + '" data-cid="' + esc(cid) + '" style="--dx:' + dx + ';--t:' + box[1].toFixed(3) + '"><div class="en-spr__in">' +
      frames.map(function (f, k) { return '<img class="en-f' + (k + 1) + '" alt="" draggable="false" src="' + img(cid, f) + '">'; }).join('') + '</div></div>';
  }
  function enConfetti(waves) {
    if (RM) return;
    var cols = ['#f6c94c', '#f5ab9b', '#9fbedd', '#a9cf8f', '#fdfaf1', '#e9b8e0'], box = $('enConf');
    for (var w = 0; w < waves; w++) (function (w) {
      enTimers.push(setTimeout(function () {
        var h = '';
        for (var k = 0; k < 70; k++) h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;--r:' + Math.round(Math.random() * 900 - 450) + 'deg;--sx:' + Math.round(Math.random() * 120 - 60) + 'px;background:' + cols[k % cols.length] +
          ';animation-duration:' + (2.4 + Math.random() * 1.6).toFixed(2) + 's;animation-delay:' + (Math.random() * 0.8).toFixed(2) + 's"></i>';
        var g = document.createElement('div'); g.className = 'en-conf__w'; g.innerHTML = h; box.appendChild(g);
        enTimers.push(setTimeout(function () { g.remove(); }, 5200));
      }, w * 1800));
    })(w);
  }
  function renderEnding(e) {
    if (e === undefined) { if (endKey || lastEnding) { endKey = ''; lastEnding = null; enStage = ''; enClear(); $('enConf').innerHTML = ''; } return; }
    if (e !== lastEnding) { lastEnding = e; lastEndingRecv = now(); }
    var sec = $('ending');
    $('enTitle').textContent = E('tvTitle');
    if (!e) { if (endKey !== 'none') { endKey = 'none'; enClear(); enStage = 'wait'; sec.className = 'tv-round tv-ending is-wait'; $('enSub').textContent = E('waiting');
      ['enScene', 'enChips', 'enLambs', 'enConf'].forEach(function (id) { $(id).innerHTML = ''; }); } return; }
    var key = [e.win, e.x, e.n, e.pct, e.threshold, e.at, (e.order || []).join(','), (e.leaders || []).map(function (l) { return l.characterId + l.role + l.votes; }).join(','), Object.keys(names).length, ET ? 1 : 0].join('|');
    if (key === endKey) return;
    // where we are on the server's 點票 timeline (ms since 顯示結局) — a reload mid-count resumes, after the end it shows the result
    var EL = (e.el || 0) + (lastEndingRecv ? now() - lastEndingRecv : 0);
    endKey = key; enClear();
    $('enSub').textContent = E('tvSub');
    $('enLabel').textContent = E('meterLabel');
    $('enTargetText').textContent = fillT(E('target'), { t: e.threshold });
    $('enTarget').style.left = Math.max(0, Math.min(100, e.threshold)) + '%';
    $('enResTitle').textContent = e.win ? E('winTitle') : E('loseTitle');
    $('enResLine').textContent = e.win ? E('winLine') : E('loseLine');
    var L = e.leaders || [], tl = L.filter(function (l) { return l.role === 'true'; })[0], fk = L.filter(function (l) { return l.role !== 'true'; });
    // the scene (existing sprites: stale = idle / smug bounce, hit = sad) — hidden until the count is done
    var sc = '';
    if (e.win && tl) sc = '<i class="en-rays"></i>' + enSprite(tl.characterId, 'en-spr--hero', ['stale1', 'stale2']) ;
    else if (!e.win) {
      sc = fk.map(function (l, k) { return enSprite(l.characterId, 'en-spr--smug', ['stale1', 'stale2']).replace('style="', 'style="--k:' + k + ';--o:' + (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 1) + ';'); }).join('') +
        (tl ? enSprite(tl.characterId, 'en-spr--sad', ['hit2']) : '');
    }
    $('enScene').innerHTML = sc;
    var hero = $('enScene').querySelector('.en-spr--hero');
    if (hero) hero.insertAdjacentHTML('beforeend', CROWN.replace('fc__crown', 'en-crown'));
    var sad = $('enScene').querySelector('.en-spr--sad');
    if (sad) sad.insertAdjacentHTML('beforeend', '<svg class="en-drop" viewBox="0 0 20 28"><path d="M10 2C6 10 3 14 3 18a7 7 0 0 0 14 0c0-4-3-8-7-16Z" fill="#9fc7ea" stroke="#5f8fbf" stroke-width="2"/></svg>');
    $('enLambs').innerHTML = e.win ? [40, 150, 260, 700, 810, 900].map(function (x, i) {
      return '<div class="lamb" style="--i:' + i + ';--x:' + x + 'px;--b:' + (i % 3 === 1 ? 10 : 2) + 'px;--s:' + (i % 3 === 1 ? 0.8 : 0.9) + '"><div class="lamb__bob"><img class="lamb__f1" alt="" draggable="false" src="' + LAMB[0] + '"><img class="lamb__f2" alt="" draggable="false" src="' + LAMB[1] + '"></div></div>';
    }).join('') : '';
    $('enChips').innerHTML = L.map(function (l, k) {
      var dx = window.wwyfSpriteDx ? wwyfSpriteDx(l.characterId) : 0;
      return '<div class="en-chip is-' + (l.role === 'true' ? 'true' : 'fake') + '" data-cid="' + esc(l.characterId) + '" style="--k:' + k + '"><span class="en-chip__c"><img alt="" src="' + img(l.characterId, 'stale1') + '" style="--dx:' + dx + '"></span>' +
        '<b class="en-chip__n" lang="en">' + esc(names[l.characterId] || '') + '</b><span class="en-chip__r">' + esc(l.role === 'true' ? E('trueTag') : E('fakeTag')) + '</span>' +
        '<span class="en-chip__v"></span></div>';
    }).join('');
    sec.className = 'tv-round tv-ending is-live ' + (e.win ? 'is-win' : 'is-lose');
    var order = e.order || [], plan = e.plan || { t: [], result: 0 }, n = e.n | 0, trueCid = tl && tl.characterId;
    var cnt = {}, x = 0, chipEl = {};
    [].forEach.call($('enChips').children, function (c) { chipEl[c.getAttribute('data-cid')] = c; cnt[c.getAttribute('data-cid')] = 0; });
    function setFill(p) { $('enFill').style.width = p + '%'; $('enPct').textContent = Math.round(p) + '%'; $('enPct').style.left = Math.max(4, Math.min(96, p)) + '%'; }
    function paint(popCid) {
      var p = n ? Math.round(x * 100 / n) : 0;
      setFill(p);
      $('enCount').textContent = fillT(E('count'), { x: x, n: n, p: Math.round(p) });
      $('enMeter').classList.toggle('is-met', n > 0 && x * 100 >= e.threshold * n);
      Object.keys(chipEl).forEach(function (cid) { chipEl[cid].querySelector('.en-chip__v').textContent = fillT(E('votes'), { n: cnt[cid] }); });
      if (popCid && chipEl[popCid]) { var c = chipEl[popCid]; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
    }
    function step(i, live) {
      var cid = order[i];
      if (cid in cnt) cnt[cid]++;
      if (cid === trueCid) x++;
      enCounted = i + 1;
      $('enMeter').classList.remove('is-tense');
      if (live) { $('enFill').classList.toggle('is-up', cid === trueCid); paint(cid); }
    }
    function done(fresh) {
      enStage = 'done'; enCounted = order.length;
      sec.classList.remove('is-counting'); sec.classList.add('is-done');
      $('enMeter').classList.remove('is-tense');
      if (fresh && e.win) enConfetti(3);
    }
    enCounted = 0;
    if (RM || EL >= plan.result) {
      // reduced motion, or the count already finished (reload / late TV): straight to the result — no replay
      for (var i0 = 0; i0 < order.length; i0++) step(i0, false);
      paint(); done(!RM && EL < plan.result + 3000);
      return;
    }
    enStage = 'count'; sec.classList.add('is-counting');
    var i1 = 0;
    for (; i1 < order.length && plan.t[i1] <= EL; i1++) step(i1, false);
    paint();
    for (var i = i1; i < order.length; i++) (function (i) {
      var gap = plan.t[i] - (i ? plan.t[i - 1] : 0);
      if (gap > 1000 && plan.t[i] - 1100 > EL) enTimers.push(setTimeout(function () { $('enMeter').classList.add('is-tense'); }, plan.t[i] - 1100 - EL));
      enTimers.push(setTimeout(function () { step(i, true); }, plan.t[i] - EL));
    })(i);
    enTimers.push(setTimeout(function () { done(true); }, plan.result - EL));
  }

  /* ---------- 投票中 overlay (round screens): countdown + 已投票 X / N, then 已封票 ---------- */
  var voteKey = '', voteEnd = null, voteTick = 0;
  function renderVote(v) {
    var el = $('tvVote');
    if (!v) { if (!el.hidden) { el.hidden = true; voteKey = ''; clearInterval(voteTick); voteTick = 0; } return; }
    voteEnd = v.sealed || v.remain == null ? null : now() + v.remain;
    var k = [v.round, v.sealed, v.voted, v.total, v.remain == null].join('|');
    if (el.hidden) { el.hidden = false; void el.offsetWidth; }
    if (k !== voteKey) {
      var bump = voteKey && +voteKey.split('|')[2] !== v.voted;
      voteKey = k;
      el.classList.toggle('is-sealed', !!v.sealed);
      el.classList.toggle('is-final', !!v.final);
      $('tvVoteTag').textContent = v.sealed ? '已封票' : v.final ? '最後投票' : '投票中';
      $('tvVoted').textContent = String(v.voted); $('tvTotal').textContent = String(v.total);
      $('tvVoteBar').style.width = (v.total ? Math.min(100, Math.round(v.voted / v.total * 100)) : 0) + '%';
      if (bump) { var d = $('tvVoted'); d.classList.remove('bump'); void d.offsetWidth; d.classList.add('bump'); }
    }
    voteClock();
    if (!voteTick) voteTick = setInterval(voteClock, 250);
  }
  function voteClock() {
    var t = $('tvVoteTime'), el = $('tvVote');
    if (el.classList.contains('is-sealed')) { t.classList.remove('is-text'); t.textContent = '✓'; t.classList.remove('is-low'); return; }
    t.classList.toggle('is-text', voteEnd == null);
    if (voteEnd == null) { t.textContent = '不限時'; t.classList.remove('is-low'); return; }
    var x = Math.max(0, Math.ceil((voteEnd - now()) / 1000));
    t.textContent = ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + (x % 60)).slice(-2);
    t.classList.toggle('is-low', x <= 10);
  }

  /* ---------- Round 3 破解密碼: question + 解鎖進度 + 已作答 X / N (aggregate); answer + result only after close ---------- */
  var quizEnd = null, quizTick = 0, quizKey = '', quizDue = false, quizDueId = '', quizShort = false;
  function renderQuiz(z) {
    var el = $('tvQuiz'), rnd = $('round');
    if (!z) { if (!el.hidden) { el.hidden = true; rnd.classList.remove('has-quiz'); clearInterval(quizTick); quizTick = 0; quizKey = ''; } return; }
    var q = z.q, mode = q && q.open ? 'open' : z.unlocked && z.clue ? 'clue' : 'done';
    if (el.hidden) { el.hidden = false; rnd.classList.add('has-quiz'); }
    el.setAttribute('data-q', mode);
    var dots = (z.states || []).map(function (x, i) { return '<i class="' + x + '">' + (x === 'ok' ? '✓' : i + 1) + '</i>'; }).join('');
    if ($('tqDots').innerHTML !== dots) $('tqDots').innerHTML = dots;
    if (mode === 'clue') { $('tqClueX').textContent = z.clue; clearInterval(quizTick); quizTick = 0; return; }
    $('tqBadge').textContent = '問題 ' + (q.index + 1) + ' / ' + (z.total || 5);
    var k = q.id + '|' + mode + '|' + q.answer + '|' + q.options.join('|');
    if (k !== quizKey) {
      quizKey = k;
      $('tqQ').textContent = q.q; $('tqQ').classList.toggle('is-long', String(q.q).length > 22);
      $('tqOpts').innerHTML = q.options.map(function (o, i) {
        return '<div class="tq-opt' + (q.answer === i ? ' is-right' : '') + (String(o).length > 12 ? ' is-long' : '') + '"><i>' + 'ABCD'[i] + '</i>' + esc(o) + '</div>';
      }).join('');
    }
    var r = q.result;
    if (mode === 'open') {
      quizEnd = q.remain == null ? null : now() + q.remain;
      if (q.id !== quizDueId) { quizDueId = q.id; quizDue = false; }
      quizShort = !!q.duration && q.duration <= 10;
      $('tqSt').innerHTML = '<em>作答中</em><b id="tqTime" lang="en"></b>';
      var tot = z.answerTotal || (r && r.total) || 0;
      $('tqFoot').innerHTML = '已作答 <b>' + (q.answered | 0) + '</b>' + (q.eligible ? ' / <b>' + q.eligible + '</b>' : '') + '<span class="tq-bar"><i style="width:' + (q.eligible ? Math.min(100, Math.round(q.answered / q.eligible * 100)) : 0) + '%"></i></span>每題需 ' + z.threshold + '% 答對';
      quizClock();
      if (!quizTick) quizTick = setInterval(quizClock, 100);
    } else {
      clearInterval(quizTick); quizTick = 0;
      $('tqSt').innerHTML = r ? '<em class="' + (r.success ? 'ok">成功！' : 'fail">未達標') + '</em>' : '<em>作答結束</em>';
      $('tqFoot').innerHTML = r ? '答對 <b>' + r.pct + '%</b><span class="tq-bar"><i style="width:' + Math.min(100, r.pct) + '%"></i></span>' +
        (z.unlocked ? '已解鎖最後的線索！' : z.lost ? '未能解鎖最後的線索' : '已成功 <b>' + z.solved + '</b> / ' + z.need + ' 題') : '';
    }
  }
  function quizClock() {
    var t = $('tqTime'); if (!t) return;
    t.classList.toggle('is-text', quizEnd == null);
    if (quizEnd == null) { t.textContent = '不限時'; t.classList.remove('is-low'); return; }
    var x = Math.max(0, Math.ceil((quizEnd - now()) / 1000));
    t.textContent = ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + (x % 60)).slice(-2);
    t.classList.toggle('is-low', x <= (quizShort ? 3 : 10));
    // time up: ask for the result at once (the server closes the question on that read) instead of waiting for the next poll
    if (!quizDue && now() - quizEnd > 100) { quizDue = true; clearTimeout(pollTimer); if (!inflight) poll(); }
  }

  /* ---------- 發言中 pill (round screens, while no vote is shown): the speaking countdown only ---------- */
  var speakEnd = null, speakTick = 0;
  function renderSpeak(sp) {
    var el = $('tvSpeak');
    if (!sp) { if (!el.hidden) { el.hidden = true; clearInterval(speakTick); speakTick = 0; } return; }
    speakEnd = sp.remain == null ? null : now() + sp.remain;
    el.hidden = false;
    speakClock();
    if (!speakTick) speakTick = setInterval(speakClock, 250);
  }
  function speakClock() {
    var t = $('tvSpeakTime');
    t.classList.toggle('is-text', speakEnd == null);
    if (speakEnd == null) { t.textContent = '不限時'; t.classList.remove('is-low'); return; }
    var x = Math.max(0, Math.ceil((speakEnd - now()) / 1000));
    t.textContent = ('0' + Math.floor(x / 60)).slice(-2) + ':' + ('0' + (x % 60)).slice(-2);
    t.classList.toggle('is-low', x <= 10);
    if (x <= 0) { $('tvSpeak').hidden = true; clearInterval(speakTick); speakTick = 0; }
  }

  /* ---------- lambs easter egg (bottom-right, below the signpost) ----------
     up to LAMB_MAX lambs: one row of ≤ 5 at full size; more = two rows, smaller and closer together */
  var LAMB = ['../../../shared/components/lamb/lamb-walk1.webp?v=1', '../../../shared/components/lamb/lamb-walk2.webp?v=1'];
  var LAMB_MAX = 20, lambCount = -1;
  function renderLambs(n) {
    n = Math.max(0, Math.min(LAMB_MAX, n | 0));
    if (n === lambCount) return;
    lambCount = n;
    var box = $('lambs');
    box.hidden = n === 0;
    var rows = n > 5 ? 2 : 1, cols = Math.ceil(n / rows);
    var sc = rows === 1 ? 1 : Math.max(0.5, Math.min(0.8, 5.2 / cols));
    var step = cols > 1 ? Math.min(30, (196 - 84 * sc) / (cols - 1)) : 0;
    box.innerHTML = Array.from({ length: n }, function (_, i) {
      var row = rows === 2 && i >= cols ? 1 : 0, c = row ? i - cols : i;
      // back row sits higher and a half-step over; stagger each lamb so a flock doesn't march in lockstep
      var x = 20 + c * step + (row ? step / 2 : 0), b = rows === 1 ? 52 - i * 4 : (row ? 66 : 30) - c * 2;
      return '<div class="lamb' + (row ? ' lamb--back' : '') + '" style="--i:' + i + ';--n:' + n + ';--x:' + x.toFixed(1) + 'px;--b:' + b + 'px;--s:' + sc.toFixed(3) + '"><div class="lamb__bob">' +
        '<img class="lamb__f1" alt="" draggable="false" src="' + LAMB[0] + '">' +
        '<img class="lamb__f2" alt="" draggable="false" src="' + LAMB[1] + '"></div></div>';
    }).join('');
  }
  // warm the cache so the first switch to a round is instant
  setTimeout(function () {
    Object.keys(ROUNDS).forEach(function (r) { ['bg', 'banner', 'ext'].forEach(function (p) { new Image().src = roundImg(r, p); }); });
    new Image().src = '../assets/img/banner-blank.webp?v=1';
    LAMB.forEach(function (u) { new Image().src = u; });
  }, 2500);

  function setPhase(p, list) {
    if (p === phase && !(p === 'started' && list && list.length !== startedCount)) return;
    phase = p;
    document.body.classList.toggle('is-started', p === 'started');
    $('title').textContent = p === 'started' ? "Let's play!" : 'Waiting for everyone...';
    $('sub').textContent = p === 'started' ? '遊戲已開始，請留意主持人的指示！' : '等齊所有玩家，一齊開始遊戲！';
    $('started').hidden = p !== 'started';
    if (p === 'started') {
      stopLoop();
      startedCount = (list || []).length;
      $('startedRow').innerHTML = (list || []).map(function (x) {
        return '<img alt="" src="' + img(x.characterId, 'stale1') + '" style="animation-delay:' + ((hash(x.id) % 16) / 10) + 's">';
      }).join('');
    } else {
      // back to the waiting room: everyone starts fresh from their spot
      for (var id in bubbles) { var b = bubbles[id]; if (b.popped) respawn(b); else { var st = startPos(id); b.x = st.x; b.y = st.y; b.vx = b.vy = 0; b.scale = 1; b.shown = 1; b.pops = 0; } }
      startLoop();
    }
  }
  var startedCount = -1;

  // Self-scheduling poll: the next request goes out exactly POLL_MS after the previous one started
  // (or right after it finished if it took longer) — no 50 ms tick quantisation, one request in flight.
  var pollTimer = 0;
  // Round 3 with questions still to come / open: 500 ms, so a 5–10 s question appears and closes on time
  function interval() { return phase === 'started' ? (quizLive ? POLL_QUIZ_MS : POLL_STARTED_MS) : rtState === 'ably' ? POLL_RT_MS : POLL_MS; }
  function schedule() {
    clearTimeout(pollTimer);
    if (document.hidden) return;
    pollTimer = setTimeout(poll, Math.max(0, lastPoll + interval() - now()));
  }
  function poll() {
    if (inflight || document.hidden) return;
    inflight = true; lastPoll = now(); stats.polls = (stats.polls || 0) + 1;
    WWYF.miniState().then(function (s) {
      failures = 0; connEl.hidden = true;
      applyState(s);
    }).catch(function () {
      if (++failures >= 3) connEl.hidden = false;
    }).then(function () { inflight = false; schedule(); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { BE.resetClock(); if (!inflight) poll(); } else clearTimeout(pollTimer); });
  poll();

  /* ---------- 玩法說明 (screen 'howto', before 身份揭曉): one slide per page, the host pages through them.
     mini/state howto = {page, pages, threshold (結局 %), quiz: {n, threshold, need}} — general rules only.
     The leader cards are mystery "?" cards: nobody is shown as a leader before Round 1. Copy: data/texts.json "howto"
     (an array of {title, sub, l1, l2}; {t} {n} {q} {need} {L} {T} {F} are filled in), defaults below. */
  var HDEF = [
    { title: '玩法說明', sub: 'Who Will You Follow? 你會跟隨誰？', l1: '一起找出真正的領袖！', l2: '遊戲大約 15 分鐘' },
    { title: '遊戲目標', sub: '{L} 位領袖，只有 {T} 位是真的', l1: '{L} 位領袖：{T} 位真正領袖、{F} 位假領袖。', l2: '最後投票有 {t}% 或以上的人選中真正領袖，全體勝利！' },
    { title: '角色', sub: '領袖 · 平民', l1: '每位玩家的身份是「領袖」或「平民」。', l2: '身份只會顯示在你自己的手機上，請保密！' },
    { title: 'Round 1 聽佢講', sub: '每位領袖講 3 件關於自己的事', l1: '真正領袖 3 句全真；假領袖 2 真 1 假。', l2: '聽完之後，投票選出你相信的領袖！' },
    { title: 'Round 2 誰是真領袖？', sub: '神秘描述 · 領袖詞語', l1: '平民看神秘描述，領袖各有一個詞語。', l2: '聽領袖描述，猜猜誰是真領袖！' },
    { title: 'Round 3 破解密碼', sub: '{n} 條選擇題', l1: '每題有 {q}% 或以上的人答對，就算成功。', l2: '成功 {need} 題就解鎖最後的線索，然後最後投票！' },
    { title: '最終揭曉', sub: '誰才是真正領袖？', l1: '逐張翻開領袖卡，揭曉誰是真正領袖！', l2: '然後就是結局：大家能一起勝利嗎？' }
  ];
  var HT = null, hwKey = '', lastHowto = null, lastHowtoList = [], hwPage = -1;
  function HX(i, k) { var t = HT && HT[i] && HT[i][k] != null && HT[i][k] !== '' ? HT[i][k] : (HDEF[i] || {})[k]; return t == null ? '' : t; }
  var HW_COL = ['a', 'b', 'c', 'd'];   // card colours only — never shown as labels
  function hwCard(i, extra) { return '<div class="lc lc--' + HW_COL[i % 4] + ' hw-lc' + (extra || '') + '" style="--i:' + i + '"><div class="lc__circle"><span class="lc__q">?</span></div><p class="lc__pill"><b>？？？</b></p></div>'; }
  function hwSpr(cid, i) {
    var dx = window.wwyfSpriteDx ? wwyfSpriteDx(cid) : 0;
    return '<div class="hw-spr" style="--dx:' + dx + ';--i:' + i + '"><img alt="" draggable="false" src="' + img(cid, i % 2 ? 'stale2' : 'stale1') + '"></div>';
  }
  var HW_PHONE = '<svg class="hw-phone" viewBox="0 0 120 190"><rect x="8" y="6" width="104" height="178" rx="22" fill="#fdfaf1" stroke="#6f5a43" stroke-width="5"/>' +
    '<rect x="20" y="24" width="80" height="128" rx="10" fill="#e4eed8"/><rect x="46" y="13" width="28" height="5" rx="2.5" fill="#cdbfa6"/>' +
    '<circle cx="60" cy="168" r="6" fill="none" stroke="#cdbfa6" stroke-width="3"/>';
  var HW_PERSON = '<path d="M60 58c-12 0-21 9-21 20v6h42v-6c0-11-9-20-21-20z" fill="#b8cfa6"/><circle cx="60" cy="56" r="13" fill="#b8cfa6"/>';
  function hwPerson(cls) { return '<svg class="hw-person ' + (cls || '') + '" viewBox="30 30 60 60"><path d="M60 58c-12 0-21 9-21 20v8h42v-8c0-11-9-20-21-20z" fill="currentColor"/><circle cx="60" cy="48" r="13" fill="currentColor"/></svg>'; }
  function HW_BUB(c, i) { return '<svg class="hw-bub" style="--i:' + i + '" viewBox="0 0 70 56"><path d="M10 4h50a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8H30l-12 10v-10h-8a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z" fill="' + c + '" stroke="#6f5a43" stroke-width="3.5" stroke-linejoin="round"/>' +
    '<circle cx="23" cy="23" r="4" fill="#6f5a43"/><circle cx="35" cy="23" r="4" fill="#6f5a43"/><circle cx="47" cy="23" r="4" fill="#6f5a43"/></svg>'; }
  function hwTicks(arr) { return '<span class="hw-ticks">' + arr.map(function (ok) { return '<i class="' + (ok ? 'is-ok' : 'is-no') + '">' + (ok ? '✓' : '✗') + '</i>'; }).join('') + '</span>'; }
  function hwArt(p, list, o) {
    var k, h = '';
    if (p === 0) {
      var ids = list.map(function (x) { return x.characterId; }).filter(Boolean);
      if (!ids.length) ids = Object.keys(window.WWYF_SPRITE_BOX || {}).slice(0, 8);
      ids = ids.slice(0, 9);
      return '<div class="hw-row hw-row--chars">' + ids.map(hwSpr).join('') + '</div>';
    }
    if (p === 1) {
      for (k = 0; k < o.L; k++) h += hwCard(k);
      return '<div class="hw-row">' + h + '</div><div class="hw-goal"><b lang="en">' + o.t + '%</b><span>選中真正領袖 → 全體勝利</span></div>';
    }
    if (p === 2) {
      return '<div class="hw-row hw-row--roles"><div class="hw-role">' + hwCard(0) + '<span class="hw-tag">領袖</span></div>' +
        '<div class="hw-role"><div class="hw-people">' + hwPerson('c1') + hwPerson('c2') + hwPerson('c3') + '</div><span class="hw-tag">平民</span></div>' +
        '<div class="hw-role hw-role--phone">' + HW_PHONE + HW_PERSON + '<text x="60" y="128" text-anchor="middle" font-family="Fredoka, system-ui, sans-serif" font-weight="700" font-size="34" fill="#6f9a63">?</text></svg><span class="hw-tag hw-tag--shh">保密</span></div></div>';
    }
    if (p === 3) {
      return '<div class="hw-row hw-row--r1">' + hwCard(1) +
        '<div class="hw-say"><p><span>真正領袖</span>' + hwTicks([1, 1, 1]) + '</p><p><span>假領袖</span>' + hwTicks([1, 1, 0]) + '</p></div></div>';
    }
    if (p === 4) {
      return '<div class="hw-row hw-row--r2"><div class="hw-desc">' + HW_PHONE + '<rect x="30" y="44" width="60" height="7" rx="3.5" fill="#b8cfa6"/><rect x="30" y="60" width="52" height="7" rx="3.5" fill="#b8cfa6"/>' +
        '<rect x="30" y="76" width="58" height="7" rx="3.5" fill="#b8cfa6"/><rect x="30" y="92" width="40" height="7" rx="3.5" fill="#b8cfa6"/>' +
        '<text x="60" y="138" text-anchor="middle" font-family="Fredoka, system-ui, sans-serif" font-weight="700" font-size="26" fill="#6f9a63">?</text></svg></div>' +
        '<div class="hw-chat">' + HW_BUB('#fdfaf1', 0) + HW_BUB('#fee7e1', 1) + HW_BUB('#e0e9f2', 2) + '</div>' +
        '<div class="hw-ballot"><svg viewBox="0 0 80 80"><rect x="10" y="34" width="60" height="38" rx="8" fill="#fde4c0" stroke="#6f5a43" stroke-width="4"/>' +
        '<rect x="26" y="8" width="28" height="36" rx="4" fill="#fdfaf1" stroke="#6f5a43" stroke-width="4" transform="rotate(-8 40 26)"/><path d="M31 25l6 6 11-12" fill="none" stroke="#6f9a63" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="22" y="40" width="36" height="5" rx="2.5" fill="#6f5a43"/></svg><span>投票</span></div></div>';
    }
    if (p === 5) {
      for (k = 0; k < o.n; k++) h += '<i class="hw-q' + (k < o.need ? ' is-ok' : '') + '" style="--i:' + k + '">' + (k < o.need ? '✓' : (k + 1)) + '</i>';
      return '<div class="hw-row hw-row--r3"><div class="hw-qs">' + h + '</div><div class="hw-lock"><svg viewBox="0 0 80 80"><path d="M24 36V24a16 16 0 0 1 31-5" fill="none" stroke="#6f5a43" stroke-width="7" stroke-linecap="round"/>' +
        '<rect x="14" y="36" width="52" height="38" rx="9" fill="#f6c94c" stroke="#6f5a43" stroke-width="4"/><circle cx="40" cy="52" r="5" fill="#6f5a43"/><rect x="37.5" y="54" width="5" height="10" rx="2.5" fill="#6f5a43"/></svg><span>最後的線索</span></div></div>';
    }
    for (k = 0; k < o.L; k++) h += hwCard(k, k === Math.min(2, o.L - 1) ? ' hw-lc--flip' : '');
    return '<div class="hw-row hw-row--final">' + h + '</div>';
  }
  /* 自動播放: h.auto = {on, sec, left (ms to the next slide)} — relative to the reply, so no clock sync is needed. The TV keeps a
     local anchor and advances on its own between the 1 s polls (re-anchoring only on a page change / >300 ms drift), loops
     back to slide 1 after the last one, and draws a thin progress bar. Manual paging / off just arrive as a new page/anchor. */
  var hwA = null, hwTick = 0;
  function hwProj() {
    var el = hwA.el0 + (now() - hwA.t0);
    return { page: (hwA.page + Math.floor(el / hwA.ms)) % hwA.pages, frac: (el % hwA.ms) / hwA.ms };
  }
  function hwAnchor(h) {
    var a = h && h.auto, pages = (h && h.pages) || HDEF.length;
    if (!a || !a.on || !(a.sec > 0)) { hwA = null; clearInterval(hwTick); hwTick = 0; return; }
    var ms = a.sec * 1000, el0 = Math.max(0, Math.min(ms, ms - (a.left || ms))), p = Math.max(0, Math.min(pages - 1, h.page | 0));
    var pr = hwA && hwA.ms === ms && hwA.pages === pages ? hwProj() : null;
    if (!pr || pr.page !== p || Math.abs(pr.frac * ms - el0) > 300) hwA = { page: p, el0: el0, t0: now(), ms: ms, pages: pages };
    if (!hwTick) hwTick = setInterval(function () { if (screen === 'howto' && hwA && lastHowto) drawHowto(); }, 100);
  }
  function renderHowto(h, list) {
    lastHowto = h; lastHowtoList = list || [];
    hwAnchor(h);
    if (!h) { hwPage = -1; return; }
    drawHowto();
  }
  // page 0 = the cover (landing title art + 遊戲玩法; the 自動播放 loop starts and ends here); pages 1.. = HDEF / texts.json slides
  function drawHowto() {
    var h = lastHowto, pr = hwA ? hwProj() : null, bar = $('hwProg');
    bar.hidden = !pr;
    if (pr) $('hwProgFill').style.transform = 'scaleX(' + pr.frac.toFixed(3) + ')';
    var pages = h.pages || HDEF.length + 1, p = Math.max(0, Math.min(pages - 1, pr ? pr.page : h.page | 0)), q = h.quiz || {}, c = p - 1;
    var ld = h.leaders || {};
    var o = { t: h.threshold != null ? h.threshold : 70, n: q.n || 5, q: q.threshold != null ? q.threshold : 60, need: q.need || 3,
      L: Math.max(1, Math.min(4, ld.total || 4)), T: ld.true != null ? ld.true : 1, F: ld.fake != null ? ld.fake : 3 };
    var chars = c === 0 ? lastHowtoList.map(function (x) { return x.characterId; }).join(',') : '';
    var k = [p, pages, o.t, o.n, o.q, o.need, o.L, o.T, o.F, chars, HT ? 1 : 0].join('|');
    if (k === hwKey) return;
    var turn = hwPage !== p;
    hwKey = k; hwPage = p;
    var sec = $('howto'), cover = p === 0;
    sec.classList.toggle('is-cover', cover);
    $('hwCover').hidden = !cover;
    if (!cover) {
      var f = function (t) { return fillT(t, o); };
      $('hwTitle').textContent = f(HX(c, 'title'));
      $('hwTitle').classList.toggle('is-latin', /[A-Za-z]/.test($('hwTitle').textContent));
      $('hwSub').textContent = f(HX(c, 'sub'));
      $('hwL1').textContent = f(HX(c, 'l1'));
      $('hwL2').textContent = f(HX(c, 'l2'));
      $('hwArt').innerHTML = hwArt(c, lastHowtoList, o);
    }
    var d = '';
    for (var i = 0; i < pages; i++) d += '<i' + (i === p ? ' class="is-on"' : '') + '></i>';
    $('hwDots').innerHTML = d;
    sec.dataset.page = String(p);
    if (turn && !RM) { sec.classList.remove('is-turn'); void sec.offsetWidth; sec.classList.add('is-turn'); }
  }

  // read-only hook for automated checks
  window.WWYF_TV = { bubbles: bubbles, slots: SLOTS, slotOf: slotOf, stats: stats, get rt() { return rtState; }, get phase() { return phase; }, get screen() { return screen; }, get cards() { return cardsKey; }, get intro() { return intro; }, get final() { return lastFinal; }, get ending() { return lastEnding; }, get endingStage() { return enStage; }, get endingCounted() { return enCounted; }, get howto() { return screen === 'howto' ? { page: hwPage, cover: hwPage === 0, title: hwPage === 0 ? $('hwCover').querySelector('h2').getAttribute('aria-label') : $('hwTitle').textContent, auto: !!hwA, prog: hwA ? +hwProj().frac.toFixed(3) : null } : null; }, get lambs() { return lambCount < 0 ? 0 : lambCount; }, get vote() { var e = $('tvVote'); return e.hidden ? null : { tag: $('tvVoteTag').textContent, time: $('tvVoteTime').textContent, voted: +$('tvVoted').textContent, total: +$('tvTotal').textContent, sealed: e.classList.contains('is-sealed') }; }, get speak() { var e = $('tvSpeak'); return e.hidden ? null : { time: $('tvSpeakTime').textContent }; }, renderLambs: renderLambs, get baseR() { return BE.baseR; }, get running() { return BE.running; }, startPos: startPos, queueInput: queueInput };
})();
