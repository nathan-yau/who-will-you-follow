/* Shared library — voting.
   GNVote.meter(el, v)  TV / admin: "已投票 X / N" + countdown, v = { voted, total, remain (ms|null), open }
   GNVote.picker(el, { candidates: [{ id, characterId }], img(cid), name(cid), mine, disabled, onPick(id) })
     phone: tap a character to choose, tap 確認投票 to send (two steps, so a mis-tap is not a vote). */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function meter(el, v) {
    if (!v) { el.hidden = true; return; }
    el.hidden = false;
    var dl = v.remain == null ? null : Date.now() + v.remain;
    el.innerHTML = '<span class="gn-vote__tag">' + (v.open ? '投票中' : '已封票') + '</span><span class="gn-vote__count">已投票 <b>' + (v.voted | 0) + '</b> / ' + (v.total | 0) + '</span>' +
      (v.open ? '<span class="gn-vote__time"></span>' : '');
    var t = el.querySelector('.gn-vote__time');
    if (el._cd) el._cd.stop();
    el._cd = t && window.GNCountdown ? GNCountdown.bind(t, function () { return dl == null ? null : dl - Date.now(); }) : null;
  }
  function picker(el, o) {
    var sel = o.mine || null;
    function render() {
      el.innerHTML = '<div class="gn-pick">' + o.candidates.map(function (c) {
        return '<button type="button" class="gn-pick__c' + (sel === c.id ? ' is-on' : '') + '" data-id="' + esc(c.id) + '"' + (o.disabled ? ' disabled' : '') + '>' +
          '<img src="' + esc(o.img(c.characterId)) + '" alt="" draggable="false" /><span>' + esc(o.name(c.characterId)) + '</span></button>';
      }).join('') + '</div>' + (o.disabled ? '' : '<button type="button" class="gn-btn gn-pick__go"' + (sel ? '' : ' disabled') + '>確認投票</button>');
    }
    el.onclick = function (e) {
      if (o.disabled) return;
      var b = e.target.closest('.gn-pick__c');
      if (b) { sel = b.getAttribute('data-id'); render(); return; }
      if (e.target.closest('.gn-pick__go') && sel) o.onPick(sel);
    };
    render();
  }
  window.GNVote = { meter: meter, picker: picker };
})();
