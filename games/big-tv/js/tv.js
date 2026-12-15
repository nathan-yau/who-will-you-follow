/* 大電視 — TV. Polls GET /api/bigtv/state (the word is public: the guesser has their back to the TV).
   The TV shows ONLY the question — no scores, no timer: 準備 / 下一隊 → 玩法說明 (shared slides) → 3-2-1 → the question →
   一隊完成 (just the words) → 最終排名 (animated rank page with the correct / skipped counts, only after the results are published). Scores and the clock live in the admin.
   The question = picture on top, text below, drawn on two canvases (never cropped). While the cover is on, the picture — and the
   text, unless the host turned it off for that question — is pixelated (馬賽克) or blurred (模糊) and clears smoothly over the reveal time. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var W = 1024, H = 576;
  var stage = $('stage');
  function fit() { stage.style.setProperty('--k', String(Math.min(window.innerWidth / W, window.innerHeight / H))); }
  window.addEventListener('resize', fit); fit();
  var howto = GNHowto($('howto'), BT.howto);

  var qKey = '', last = null, got = 0, view = '', lastSeq = null, flashT = 0, endKey = '', overKey = '', lastFlashKind = '';

  /* ---- 3-2-1 (local ticks between polls) ---- */
  function tick() {
    var s = last;
    if (s && s.phase === 'count' && s.turn) {
      var c = Math.max(0, s.turn.countMs - (Date.now() - got));
      $('countN').textContent = c > 0 ? String(Math.ceil(c / 1000)) : 'GO!';
    }
  }
  setInterval(tick, 100);

  /* ---- flash on ✓ / 跳過 / 作廢 ---- */
  var FLASH = { ok: ['答中！', 'ok'], skip: ['跳過', 'skip'], void: ['作廢！', 'void'], undo: ['已還原', 'undo'] };
  function flash(kind) {
    var f = FLASH[kind]; if (!f) return;
    var el = $('flash');
    $('flashT').textContent = f[0];
    el.className = 'bt-flash is-' + f[1];
    el.hidden = false; void el.offsetWidth; el.classList.add('go');
    lastFlashKind = kind;
    if (kind === 'ok') BT_AUDIO.sfx('ok'); else if (kind === 'skip') BT_AUDIO.sfx('skip');
    clearTimeout(flashT);
    flashT = setTimeout(function () { el.hidden = true; el.className = 'bt-flash'; }, 1000);
  }

  /* ---- the question: picture on top, text below ---- */
  var CW = 396, CH = 268, S = 3, GAP = 10, PAD = 6, INK = '#6e462d', OUTLINE = '#fff8e6', bgKey = '';
  var cvImg = $('cvImg'), cvTxt = $('cvTxt');
  var baseImg = document.createElement('canvas'), baseTxt = document.createElement('canvas'), small = document.createElement('canvas');
  /* The host selects a layout. Each theme provides the artwork for that layout in CSS. */
  function setBg(k) {
    if (!BT.BGS[k]) k = 'audience';
    if (k === bgKey) return;
    bgKey = k; stage.setAttribute('data-bg', k);
    var d = BT.BGS[k], b = d.box;
    stage.style.setProperty('--bx', b[0] + 'px'); stage.style.setProperty('--by', b[1] + 'px');
    stage.style.setProperty('--bw', b[2] + 'px'); stage.style.setProperty('--bh', b[3] + 'px');
    stage.style.setProperty('--cx', d.cat[0] + 'px'); stage.style.setProperty('--cy', d.cat[1] + 'px');
    var kd = d.card, cardEl = $('card');
    cardEl.hidden = !kd;
    if (kd) { cardEl.style.left = kd[0] + 'px'; cardEl.style.top = kd[1] + 'px'; cardEl.style.width = kd[2] + 'px'; cardEl.style.height = kd[3] + 'px'; }
    CW = b[2]; CH = b[3]; GAP = Math.round(CW * 0.025); PAD = Math.max(4, Math.round(CW * 0.012));
    [cvImg, cvTxt, baseImg, baseTxt].forEach(function (c) { c.width = CW * S; c.height = CH * S; });
    layer = { img: {}, txt: {} }; qKey = '';
  }
  setBg('audience');
  var img = new Image(), imgId = '', imgReady = false, rafId = 0, clearAnim = null, layer = { img: {}, txt: {} };
  var FONT = '"Huninn TV", "Chiron GoRound TC", "Noto Sans TC", "PingFang TC", system-ui, sans-serif';   // 粉圓 (self-hosted subset) first
  var pic = { p: 0, block: 0, blur: '', cover: false, imgCover: false, txtCover: false, lines: 0, font: 0, imgBox: null, txtBox: null };
  img.onload = function () { imgReady = true; paintBase(); layer = { img: {}, txt: {} }; kick(); };

  function wrap(ctx, text, size, maxW) {
    ctx.font = '400 ' + size + 'px ' + FONT;
    var toks = text.match(/[A-Za-z0-9'’.\-]+|\s|[\s\S]/g) || [], lines = [], cur = '';
    toks.forEach(function (t) {
      var nx = cur + t;
      if (cur && ctx.measureText(nx.replace(/\s+$/, '')).width > maxW) { lines.push(cur.replace(/\s+$/, '')); cur = /^\s$/.test(t) ? '' : t; } else cur = nx;
    });
    if (cur.replace(/\s+$/, '')) lines.push(cur.replace(/\s+$/, ''));
    return lines;
  }
  /* layout: text height first (as big as fits), the picture gets the rest and is shown whole (contain) */
  function paintBase() {
    var t = last && last.turn;
    var ci = baseImg.getContext('2d'), ct = baseTxt.getContext('2d');
    [ci, ct].forEach(function (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CW * S, CH * S); c.setTransform(S, 0, 0, S, 0, 0); });
    if (!t || t.empty) { pic.imgBox = pic.txtBox = null; return; }
    var text = t.word || '', hasI = !!t.img, hasT = !!text;
    var lines = [], font = 0, textH = 0;
    if (hasT) {
      var Lx = BT.BGS[bgKey].lay, slotH = Lx && hasI ? CH - Lx.txtTop : 1e9;
      var maxF = Math.round(CW * (hasI ? (Lx ? 0.092 : 0.08) : 0.17)), minF = Math.round(CW * (hasI ? 0.05 : 0.07)), maxLines = hasI ? 2 : 3;
      for (font = maxF; font >= minF; font -= 2) { lines = wrap(ct, text, font, CW - 16); if (lines.length <= maxLines && lines.length * font * 1.2 <= slotH) break; }
      if (lines.length > maxLines) lines = wrap(ct, text, minF, CW - 40);
      textH = Math.round(lines.length * font * 1.2);
    }
    var Ly = BT.BGS[bgKey].lay;
    var imgH = hasI ? (Ly && hasT ? Ly.imgH : Ly ? CH - 28 : CH - (hasT ? textH + GAP : 0)) : 0;
    pic.imgBox = pic.txtBox = null;
    if (hasI && imgReady && img.naturalWidth) {
      // the picture is shown whole (contain), centred above the text
      var k = Math.min(CW / img.naturalWidth, imgH / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
      var x = (CW - w) / 2, y = (imgH - h) / 2;
      if (Ly) feathered(ci, img, x, y, w, h);
      else { ci.save(); ci.beginPath(); if (ci.roundRect) ci.roundRect(x, y, w, h, 6); else ci.rect(x, y, w, h); ci.clip(); ci.drawImage(img, x, y, w, h); ci.restore(); }
      pic.imgBox = { x: x, y: y, w: w, h: h };
    }
    if (hasT) {
      var top = hasI ? (Ly ? Ly.txtTop + (CH - Ly.txtTop - textH) / 2 : imgH + GAP) : (CH - textH) / 2;
      ct.font = '400 ' + font + 'px ' + FONT; ct.textAlign = 'center'; ct.textBaseline = 'middle';
      if ('letterSpacing' in ct) ct.letterSpacing = Math.max(1, Math.round(font / 14)) + 'px';
      ct.fillStyle = INK; ct.lineJoin = 'round'; ct.strokeStyle = OUTLINE; ct.lineWidth = Math.max(4, font * 0.24);
      lines.forEach(function (ln, i) { var lx = CW / 2 + (('letterSpacing' in ct) ? Math.max(1, Math.round(font / 14)) / 2 : 0), ly = top + font * 1.2 * (i + 0.5); ct.strokeText(ln, lx, ly); ct.fillText(ln, lx, ly); });
      pic.txtBox = { x: 0, y: top, w: CW, h: textH }; pic.lines = lines.length; pic.font = font;
    }
  }
  /* the picture drawn straight on the scenery: rounded corners with a soft (feathered, ~2.5 %) edge, no frame, no box */
  var fcv = document.createElement('canvas'), mcv = document.createElement('canvas');
  function feathered(ctx, im, x, y, w, h) {
    var pw = Math.max(2, Math.ceil(w * S)), ph = Math.max(2, Math.ceil(h * S)), f = Math.max(4, w * 0.025) * S;
    fcv.width = mcv.width = pw; fcv.height = mcv.height = ph;
    var t = fcv.getContext('2d'), m = mcv.getContext('2d');
    t.drawImage(im, 0, 0, pw, ph);
    // mask: a rounded rectangle blurred by the feather width (drawn as a shadow so it works on every browser)
    var ins = f * 0.9, r = Math.min(pw, ph) * 0.07, OFF = 20000;
    m.shadowColor = '#000'; m.shadowBlur = f; m.shadowOffsetX = OFF; m.fillStyle = '#000';
    m.beginPath(); if (m.roundRect) m.roundRect(ins - OFF, ins, pw - 2 * ins, ph - 2 * ins, r); else m.rect(ins - OFF, ins, pw - 2 * ins, ph - 2 * ins); m.fill();
    t.globalCompositeOperation = 'destination-in'; t.drawImage(mcv, 0, 0); t.globalCompositeOperation = 'source-over';
    ctx.drawImage(fcv, x, y, w, h);
  }
  function progress() {
    var s = last, t = s && s.turn;
    if (!t) return 1;
    var q = t.qMs + (s.phase === 'play' ? Date.now() - got : 0);
    var p = t.revealMs ? Math.min(1, q / t.revealMs) : 1;
    if (t.clear && p < 1) {
      if (!clearAnim) clearAnim = { t0: Date.now(), from: p };
      p = clearAnim.from + (1 - clearAnim.from) * Math.min(1, (Date.now() - clearAnim.t0) / 450);
    }
    return p;
  }
  /* put `base` on `cv` through the cover: 馬賽克 blocks shrink from ~1/9 of the content to single pixels, 模糊 fades from heavy blur */
  /* stage units (the stage is 1024 wide; 1 unit = 1.875 px on a 1920 screen): 34 px → 18.13, 9 px → 4.8 */
  var BLOCK0 = 34 * 1024 / 1920, BLUR0 = 9 * 1024 / 1920, BLUR_ONLY = 26 * 1024 / 1920;
  var ease = function (p) { return Math.pow(1 - p, 1.6); };
  function paintLayer(cv, base, st, p, effect, on) {
    var ctx = cv.getContext('2d'), Wc = cv.width, Hc = cv.height;
    if (!on || effect === 'off' || p >= 0.999) {
      if (st.mode !== 'clear') { ctx.clearRect(0, 0, Wc, Hc); ctx.drawImage(base, 0, 0); st.mode = 'clear'; st.block = 0; }
      cv.style.filter = ''; return { block: 0, blur: '' };
    }
    if (effect === 'blur') {
      if (st.mode !== 'blur') { ctx.clearRect(0, 0, Wc, Hc); ctx.drawImage(base, 0, 0); st.mode = 'blur'; st.block = 0; }
      var b = (BLUR_ONLY * ease(p)).toFixed(2);
      cv.style.filter = 'blur(' + b + 'px)'; return { block: 0, blur: 'blur(' + b + 'px)' };
    }
    // 馬賽克: blocks of 34 px (at 1920 wide) + a 9 px blur at the start, both easing smoothly to sharp. Same numbers for the picture and the text.
    var e = ease(p), blk = Math.max(1, Math.round(BLOCK0 * S * e)), bl = BLUR0 * e;
    cv.style.filter = bl > 0.15 ? 'blur(' + bl.toFixed(2) + 'px)' : '';
    var fl = cv.style.filter;
    if (st.mode !== 'pix' || st.block !== blk || st.dirty) {
      var sw = Math.max(1, Math.ceil(Wc / blk)), sh = Math.max(1, Math.ceil(Hc / blk));
      small.width = sw; small.height = sh;
      var sc = small.getContext('2d'); sc.clearRect(0, 0, sw, sh); sc.drawImage(base, 0, 0, sw, sh);
      ctx.clearRect(0, 0, Wc, Hc); ctx.imageSmoothingEnabled = false; ctx.drawImage(small, 0, 0, sw, sh, 0, 0, sw * blk, sh * blk);
      st.mode = 'pix'; st.block = blk; st.dirty = false;
    }
    return { block: blk, blur: fl };
  }
  /* text timing (Nathan: 「文字應該要遲過圖片變得清楚」, 「文字遲個圖片開始變清」): with a picture, the text stays covered until
     textDelaySec seconds AFTER the picture starts clearing, then clears gradually over the same duration as the picture (revealSec),
     so the two overlap, offset by the delay. Text-only questions and the 唔遮 effect keep the old timing. */
  /* IMAGE reveal easing (Nathan: 「first 50% faster but last 50% slower」, e.g. 12 s: 50% clear at 5 s): a smooth ease-out
     p = 1 - (1 - t)^k with k = ln(0.5) / ln(1 - 5/12) ≈ 1.286, so p(5/12) = 0.5 and p(1) = 1, no kink. Picture only; the text keeps its linear timing. */
  /* k solved so that p(midSec / revealSec) = midPct / 100. midSec is clamped to 0.5 .. revealSec - 0.5 (so a stored
     prod revealSec that is not 12 still gives a sensible point), midPct to 5 .. 95. k = 1 is linear; k < 1 is ease-in. */
  function imgEaseK(t) {
    if (t.revealCurve === 'linear') return 1;
    var R = (t.revealMs || 0) / 1000; if (!(R > 0)) return 1;
    var ms = t.revealMidSec == null ? 5 : t.revealMidSec, pct = t.revealMidPct == null ? 50 : t.revealMidPct;
    ms = Math.min(Math.max(ms, 0.5), Math.max(0.5, R - 0.5)); pct = Math.min(95, Math.max(5, pct));
    var tm = ms / R; if (!(tm > 0 && tm < 1)) return 1;
    var k = Math.log(1 - pct / 100) / Math.log(1 - tm);
    return Math.min(20, Math.max(0.05, k));
  }
  function imgEase(t, k) { return t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.pow(1 - t, k == null ? 1 : k); }
  function qClock() { var s = last, t = s.turn; return t.qMs + (s.phase === 'play' ? Date.now() - got : 0); }
  function textProgress(p, t) {
    if (!t.img || t.effect === 'off' || !t.revealMs) return p;
    var delay = t.textDelayMs == null ? 3000 : t.textDelayMs, q = qClock();
    var tp = Math.min(1, Math.max(0, (q - delay) / t.revealMs));
    if (t.clear && tp < 1) {   // 即刻顯示清楚: the text follows the picture's quick clear, keeping the same offset idea (starts right away, same speed-up)
      if (!txtAnim) txtAnim = { t0: Date.now(), from: tp };
      tp = txtAnim.from + (1 - txtAnim.from) * Math.min(1, (Date.now() - txtAnim.t0) / 450);
    }
    return tp;
  }
  var txtAnim = null;
  function frame() {
    rafId = 0;
    var t = last && last.turn;
    if (!t || $('play').hidden || t.empty) return;
    var p = progress(), eff = t.effect, pt = textProgress(p, t);
    var imgOn = !!t.img, txtOn = !!t.cover;
    var a = paintLayer(cvImg, baseImg, layer.img, imgEase(p, imgEaseK(t)), eff, imgOn), b = paintLayer(cvTxt, baseTxt, layer.txt, pt, eff, txtOn);
    pic.p = imgEase(p, imgEaseK(t)); pic.k = imgEaseK(t); pic.tp = pt; pic.block = Math.max(a.block, b.block); pic.blur = a.blur || b.blur;
    pic.imgCover = imgOn && eff !== 'off' && p < 0.999; pic.txtCover = txtOn && eff !== 'off' && pt < 0.999; pic.cover = pic.imgCover || pic.txtCover;
    if (pic.cover || (imgOn && !imgReady)) rafId = requestAnimationFrame(frame);
  }
  function kick() { if (!rafId) rafId = requestAnimationFrame(frame); }
  function repaintQuestion() {
    if (!last || !last.turn || $('play').hidden) return;
    if (last.turn.empty) { qKey = ''; renderQuestion(last.turn); return; }
    paintBase(); layer = { img: {}, txt: {} }; kick();
  }
  GameTheme.onChange(function () {
    var css = getComputedStyle(stage);
    INK = css.getPropertyValue('--gn-ink').trim() || '#6e462d';
    OUTLINE = css.getPropertyValue('--gn-card').trim() || '#fff8e6';
    repaintQuestion();
    if (document.fonts && document.fonts.load) document.fonts.load('80px "Huninn TV"', '大電視菠蘿包').then(repaintQuestion).catch(function () {});
  });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', repaintQuestion);

  function renderQuestion(t) {
    var key = [t.n, t.qi, t.img || '', t.word || ''].join('|');
    var fresh = key !== qKey;
    $('cat').textContent = t.cat ? '類別：' + t.cat : '';
    $('word').textContent = t.empty ? '' : t.word || '';
    if (!fresh) { kick(); return; }
    qKey = key; clearAnim = null; txtAnim = null; layer = { img: {}, txt: {} };
    if (t.img && imgId !== t.img) { imgId = t.img; imgReady = false; img.src = BT.imgUrl(t.img); }
    else if (!t.img) { imgId = ''; imgReady = false; }
    paintBase();
    if (t.empty) { var c = cvTxt.getContext('2d'); c.setTransform(S, 0, 0, S, 0, 0); c.clearRect(0, 0, CW, CH); c.font = '400 ' + Math.round(CW * 0.075) + 'px ' + FONT; c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('呢隊嘅題目用晒喇！', CW / 2, CH / 2); cvImg.getContext('2d').clearRect(0, 0, CW * S, CH * S); layer = { img: {}, txt: {} }; return; }
    kick();
  }

  function renderLobby(s) {
    var su = s.setup, m = BT.MODES[su.mode];
    $('nextL').textContent = s.roundNo && s.roundNo <= (s.roundsTotal || 99) ? '第' + (BT.zhNum ? BT.zhNum(s.roundNo) : s.roundNo) + '回合' : '輪到';
    $('nextT').textContent = s.teams[su.team];
    $('nextT').className = 'bt-next__t bt-c' + su.team;
    $('nextM').hidden = true;   // only one mode: never show a mode name
    $('nextR').innerHTML = (m.ruleLines || [m.rule]).map(function (x) { return '<span>' + BT.esc(x) + '</span>'; }).join('');
  }
  function renderPlay(s) {
    var t = s.turn;
    renderQuestion(t);
    var cnt = s.phase === 'count';
    $('count').hidden = !cnt;
    if (cnt) $('countWho').innerHTML = '<span class="bt-c' + t.team + '">' + BT.esc(s.teams[t.team]) + '</span>';
    $('content').style.visibility = cnt ? 'hidden' : '';
    $('cat').style.visibility = cnt ? 'hidden' : '';
    $('paused').hidden = s.phase !== 'paused';
  }
  var confettiColors = ['var(--gn-gold)', 'var(--gn-hot)', 'var(--gn-accent)', 'var(--gn-cyan)', 'var(--gn-good)'];
  function renderEnd(s) {
    var t = s.turn, key = s.gameId + '|' + t.n;
    if (key === endKey) return;
    endKey = key;
    $('endCard').innerHTML = '<p class="bt-end__why">' + BT.esc(BT.reasonText(t.reason) || '完成') + '</p>' +
      '<p class="bt-end__who">' + (s.roundNo ? '第' + BT.zhNum(s.roundNo) + '回合 · ' : '') + '<span class="bt-c' + t.team + '">' + BT.esc(s.teams[t.team]) + '</span></p>';
    GNReveal.pop($('endCard'));
    if (t.reason === 'clear') GNConfetti.burst(stage, 60, confettiColors);
  }
  /* 最終排名 (after 公佈結果 / the last team's 下一隊): bars grow from last place to first, the numbers count up, then the winner(s) get a crown + glow.
     One clock drives everything (so a screenshot at any moment shows a consistent frame). Never drawn during the game. */
  var CROWN = '<svg class="bt-rk__crown" viewBox="0 0 40 32" aria-hidden="true"><path d="M3 27 L1 8 L11 16 L20 3 L29 16 L39 8 L37 27 Z" fill="var(--gn-gold)" stroke="var(--gn-card)" stroke-width="3" stroke-linejoin="round"/><path d="M3 27 L1 8 L11 16 L20 3 L29 16 L39 8 L37 27 Z" fill="var(--gn-gold)" stroke="var(--gn-ink)" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  var firstApply = true;
  var rk = { key: '', rows: [], t0: 0, raf: 0, final: false, n: 0, top: 0 };
  var ROW_GAP = 0.55, LEAD = 0.5, GROW = 1.6;
  function rkEase(p) { return 1 - Math.pow(1 - p, 3); }
  function rankFrame() {
    var t = (performance.now() - rk.t0) / 1000, allDone = true;
    rk.rows.forEach(function (r) {
      var p = Math.min(1, Math.max(0, (t - r.d) / GROW)), e = rkEase(p), a = Math.min(1, Math.max(0, (t - r.d + 0.35) / 0.35));
      r.el.style.opacity = String(a); r.el.style.transform = 'translateY(' + Math.round((1 - a) * 14) + 'px)';
      r.bar.style.transform = 'scaleX(' + (r.w * e) + ')';
      r.val = Math.round(r.c * e); r.vEl.textContent = String(r.val);
      if (p < 1) allDone = false;
    });
    if (allDone && !rk.final) {
      rk.final = true; $('rank').classList.add('is-final');
      if (rk.top > 0 && rk.winners.length) GNConfetti.burst(stage, 110, confettiColors);
    }
    rk.t = t;
    if (!(allDone && rk.final)) rk.raf = requestAnimationFrame(rankFrame); else rk.raf = 0;
  }
  function renderOver(s) {
    var R = s.ranking || [];
    var key = s.gameId + '|' + s.rankSeq + '|' + R.map(function (r) { return r.team + ':' + r.correct + ':' + r.skipped; }).join(',');
    if (key === rk.key) return;
    var firstLoad = firstApply;   // a page opened on an old result stays quiet; a rank page that appears (or is replayed) while the page is open gets the fanfare
    rk.key = key; cancelAnimationFrame(rk.raf);
    if (!firstLoad) BT_AUDIO.sfx('fanfare');
    var n = R.length, max = Math.max.apply(null, R.map(function (r) { return r.correct; }).concat([1])), top = R.length ? R[0].correct : 0;
    rk.n = n; rk.top = top; rk.final = false; rk.winners = R.filter(function (r) { return r.rank === 1; });
    $('rank').style.setProperty('--n', String(Math.max(2, n))); $('rank').classList.remove('is-final');
    $('rankList').innerHTML = R.map(function (r, i) {
      var win = r.rank === 1 && top > 0, len = Array.from(r.name || '').length, fs = len > 5 ? ' style="font-size:' + Math.max(0.55, 5.5 / len).toFixed(2) + 'em"' : '';
      return '<li class="bt-rk' + (win ? ' is-win' : '') + '" data-c="' + (r.team % 8) + '" data-team="' + r.team + '">' + (win ? CROWN : '') +
        '<span class="bt-rk__n">' + r.rank + '</span><span class="bt-rk__name"' + fs + '>' + BT.esc(r.name) + '</span>' +
        '<span class="bt-rk__track"><i class="bt-rk__bar"></i></span><b class="bt-rk__v">0</b><span class="bt-rk__sk">跳過 ' + r.skipped + '</span></li>';
    }).join('');
    var els = $('rankList').children;
    rk.rows = R.map(function (r, i) { return { el: els[i], bar: els[i].querySelector('.bt-rk__bar'), vEl: els[i].querySelector('.bt-rk__v'), c: r.correct, w: r.correct / max, d: (n - 1 - i) * ROW_GAP + LEAD, val: 0 }; });
    var names = rk.winners.map(function (r) { return BT.esc(r.name); }).join('、');
    $('rankSub').innerHTML = !R.length ? '&nbsp;' : top === 0 ? '大家都係 0 題 · 打和！' : rk.winners.length === 1 ? names + ' 勝出！' : names + ' 並列第一！';
    $('overT').textContent = !R.length ? '' : top === 0 ? '打和！' : rk.winners.length === 1 ? rk.winners[0].name + ' 勝出！' : rk.winners.map(function (r) { return r.name; }).join('、') + ' 並列第一（打和）！';
    rk.t0 = performance.now(); rk.t = 0;
    rankFrame();
  }

  function updateJoinQR(night) {
    var mode = night && night.active === 'big-tv' && night.joinMode;
    var lobby = last && last.phase === 'lobby' && last.screen !== 'howto';
    $('teamQR').hidden = !lobby || (mode !== 'team' && mode !== 'captain');
    $('teamQRLabel').textContent = mode === 'captain' ? '隊長掃碼加入' : mode === 'team' ? '掃碼加入隊伍' : '';
  }
  GameNight.onChange(updateJoinQR);

  function apply(s) {
    last = s; got = Date.now();
    setBg(s.bg);
    var v = s.screen === 'howto' ? 'howto' : s.phase === 'lobby' ? 'lobby' : s.phase === 'over' ? 'over' : s.phase === 'end' ? 'end' : 'play';
    howto[v === 'howto' ? 'show' : 'hide'](s.howto);
    var cover = v === 'lobby' && !s.played;   // cover screen until the first 開始 of the game (played = finished turns)
    updateJoinQR(GameNight.current);
    $('cover').hidden = !cover;
    $('lobby').hidden = v !== 'lobby' || cover;
    $('play').hidden = v !== 'play';
    $('end').hidden = v !== 'end';
    $('over').hidden = v !== 'over';
    if (v === 'lobby') renderLobby(s);
    if (v === 'play') renderPlay(s);
    if (v === 'end') renderEnd(s); else endKey = '';
    if (v === 'over') renderOver(s); else if (rk.key) { rk.key = ''; cancelAnimationFrame(rk.raf); $('rankList').innerHTML = ''; }
    if (v !== 'play') qKey = '';
    // flash: only for changes seen after the page loaded (and never for an old one)
    var f = s.flash;
    if (f && lastSeq !== null && f.seq !== lastSeq && s.t - f.at < 4000 && v === 'play') flash(f.kind);
    lastSeq = f ? f.seq : 0;
    // sound (audio only; nothing is drawn): settings, the music while a team plays, and the soft tick in the last 10 s
    BT_AUDIO.configure(s.audio);
    BT_AUDIO.bgm(s.phase === 'play' && v === 'play');
    tickSync(s);
    firstApply = false;
    if (cover) v = 'cover';
    if (v !== view) { view = v; document.body.setAttribute('data-view', v); }
    tick();
  }

  /* soft tick in the last 10 s of a team's turn: the server only sends the remaining time (tickMs) in that window; a local clock then ticks once per second */
  var tk = { key: '', base: 0, at: 0, sec: -1, id: 0 };
  function tickSync(s) {
    var t = s.turn, ms = t && s.phase === 'play' ? t.tickMs : null;
    if (ms == null) { if (tk.id) { clearInterval(tk.id); tk.id = 0; } return; }   // (paused / not in the last 10 s yet: no ticking; the second already ticked is remembered)
    var key = s.gameId + '|' + t.n;
    if (key !== tk.key) { tk.key = key; tk.sec = -1; }
    tk.base = ms; tk.at = Date.now();
    if (!tk.id) tk.id = setInterval(tickRun, 100);
    tickRun();
  }
  function tickRun() {
    var rem = tk.base - (Date.now() - tk.at), sec = Math.ceil(rem / 1000);
    if (sec >= 1 && sec <= 10 && sec !== tk.sec && (tk.sec === -1 || sec < tk.sec)) { tk.sec = sec; BT_AUDIO.sfx('tick'); }
    if (rem <= -500 && tk.id) { clearInterval(tk.id); tk.id = 0; }
  }

  var timer = 0, fails = 0;
  function poll() {
    clearTimeout(timer);
    WWYF.request('GET', '/state').then(function (s) { fails = 0; $('conn').hidden = true; apply(s); })
      .catch(function () { fails++; if (fails > 2) $('conn').hidden = false; })
      .then(function () {
        if (document.hidden) return;
        var ph = last && last.phase;
        timer = setTimeout(poll, ph === 'play' || ph === 'count' ? 400 : 1000);
      });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  BT.ready.then(poll);

  window.BT_TV = {
    get state() { return last; }, get view() { return view; },
    get word() { return $('word').textContent; },
    get cat() { return $('cat').textContent; },
    /* the cover: p = how clear (0..1), block = pixel size (馬賽克), blur = css filter (模糊), cover flags per layer */
    get reveal() { var t = last && last.turn; return t ? { effect: t.effect, p: pic.p, tp: pic.tp, k: pic.k, block: pic.block, blur: pic.blur, cover: pic.cover, imgCover: pic.imgCover, txtCover: pic.txtCover, hasImg: !!t.img, hasText: !!t.word, clear: !!t.clear, loaded: imgReady, natural: img.naturalWidth, imgBox: pic.imgBox, txtBox: pic.txtBox, lines: pic.lines, font: pic.font } : null; },
    get content() { var r = $('content').getBoundingClientRect(); return { w: r.width, h: r.height, x: r.left, y: r.top }; },
    get bg() { return bgKey; },
    get cardBox() { var e = $('card'); if (e.hidden) return null; var r = e.getBoundingClientRect(), st = stage.getBoundingClientRect(), k = st.width / 1024; return { x: (r.left - st.left) / k, y: (r.top - st.top) / k, w: r.width / k, h: r.height / k }; },
    get count() { return $('count').hidden ? null : $('countN').textContent; },
    get paused() { return !$('paused').hidden; },
    get flash() { return $('flash').hidden ? null : lastFlashKind; },
    get lastFlash() { return lastFlashKind; },
    get next() { return $('lobby').hidden ? null : { team: $('nextT').textContent, mode: $('nextM').textContent }; },
    get end() { return $('end').hidden ? null : $('endCard').textContent; },
    get over() { return $('over').hidden ? null : $('overT').textContent; },
    get rank() { return $('over').hidden ? null : { t: rk.t, final: rk.final, n: rk.n, shown: rk.rows.map(function (r) { return { team: +r.el.getAttribute('data-team'), value: r.val, target: r.c }; }) }; },
    get visibleText() { return stage.innerText; },
    get howto() { return howto.page; }
  };
})();
