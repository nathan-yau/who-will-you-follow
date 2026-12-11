/* 在座各位都係_ _ — helpers shared by this game's pages: the theme from the manifest, character names / artwork
   from the shared roster (platform), and the how-to slides (same text on the TV and in the admin). */
(function () {
  'use strict';
  var chars = {};
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function loadRoster() {
    return WWYF.roster(true).then(function (r) { (r.characters || []).forEach(function (c) { chars[c.id] = c; }); }).catch(function () {});
  }
  // the TV / phone follow the theme set in the manifest (the admin keeps the plain host look)
  var theme = window.GameNight && document.documentElement.hasAttribute('data-theme') ? GameNight.manifest('undercover').then(function (m) { return GameNight.applyTheme(m.theme); }).catch(function () {}) : Promise.resolve();
  var HOWTO = [
    { title: '在座各位都係_ _', body: '<p>每人會收到一個<b>秘密詞語</b>。</p><p>大部分人係<b>平民</b>，詞語一樣；</p><p>有少數人係<b>臥底</b>，詞語相似但唔同！</p>' },
    { title: '睇你嘅詞語', body: '<p>喺手機撳<b>「撳住睇詞語」</b>。</p><p>只有你自己見到，唔好俾人睇！</p><p>你唔會知自己係平民定臥底 🤫</p>' },
    { title: '輪流描述', body: '<p>跟住 TV 上嘅<b>發言次序</b>，</p><p>每人用<b>一句說話</b>描述你嘅詞語。</p><p>唔好講得太白，又唔好扮唔識！</p>' },
    { title: '投票', body: '<p>每輪描述完，用手機<b>投票</b>揀你覺得係臥底嘅人。</p><p>最多票嘅人<b>出局</b>，並公開佢嘅身份。</p><p>平手就無人出局。</p>' },
    { title: '點樣贏？', body: '<p><b>平民</b>：搵出所有臥底就贏！</p><p><b>臥底</b>：撐到臥底人數同平民一樣多就贏！</p><p>出局咗嘅人唔可以再講嘢喇～</p>' }
  ];
  window.UC = {
    esc: esc,
    chars: chars,
    ready: Promise.all([loadRoster(), theme]),
    reloadRoster: loadRoster,
    name: function (cid) { return (chars[cid] && chars[cid].name) || ''; },
    img: function (cid, f) { return WWYF.charImg(cid, f || 'stale1', chars[cid]); },
    howto: HOWTO,
    ROLE: { civ: '平民', uc: '臥底' }
  };
})();
