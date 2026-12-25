/* The host can opt out of registration only for games advertising "none".
   The select remains the single draft value. Opening registration never gates gameplay. */
(function () {
  'use strict';
  var labels = GameEntry.labels, clears = GameEntry.clears, hint = GameEntry.hint;
  function mount(select) {
    var choices = document.createElement('div');
    choices.className = 'host-segment join-choice';
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', '是否開放玩家加入');
    choices.hidden = true;
    choices.innerHTML = '<button type="button" data-join="skip">略過加入</button>' +
      '<button type="button" data-join="open">開放加入</button>';
    select.before(choices);
    var methods = [], optional = false, remembered = '';
    function sync() {
      var open = select.value !== 'none';
      if (open) remembered = select.value;
      choices.hidden = !optional;
      select.hidden = optional && (!open || methods.length < 2);
      choices.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String((b.dataset.join === 'open') === open));
      });
    }
    function setDisabled(locked) {
      choices.querySelectorAll('button').forEach(function (b) { b.disabled = locked; });
      select.disabled = locked || methods.length <= 1;
    }
    choices.addEventListener('click', function (event) {
      var b = event.target.closest('[data-join]');
      if (!b || b.disabled || !optional) return;
      var next = b.dataset.join === 'skip' ? 'none' : remembered || methods[0];
      if (next === select.value) return;
      select.value = next;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    select.addEventListener('change', sync);
    function reset(modes, current, game) {
      methods = modes.filter(function (m) { return m !== 'none'; });
      optional = !game?.teamPhone && modes.includes('none') && methods.length > 0;
      remembered = '';
      select.replaceChildren();
      modes.forEach(function (mode) {
        var item = new Option(game?.entryLabels?.[mode] || labels[mode] || mode, mode);
        item.hidden = optional && mode === 'none';
        select.add(item);
      });
      select.value = current;
      sync();
      setDisabled(false);
    }
    return { reset: reset, setDisabled: setDisabled };
  }
  // Optional shortcut for the current game's lobby. Never activate a different
  // game or write a theme here. A concurrent host edit invalidates this draft.
  function shortcut(button, onExpired) {
    var game = document.documentElement.dataset.gnGame;
    var draft, saving = false, modes, manifest;
    var dialog = document.createElement('dialog');
    dialog.className = 'join-dialog';
    dialog.setAttribute('aria-labelledby', 'joinTitle');
    dialog.innerHTML = '<h2 class="host-heading" id="joinTitle">玩家加入方式</h2>' +
      '<div class="join-field"><select aria-label="玩家加入方式"></select></div>' +
      '<p class="host-subtitle" id="joinHint"></p><p id="joinWarning" role="alert"></p>' +
      '<div class="join-actions"><button type="button" class="btn" id="joinCancel">取消</button>' +
      '<button type="button" class="btn btn--primary" id="joinApply">套用設定</button></div>';
    button.closest('.host-workspace').appendChild(dialog);
    var select = dialog.querySelector('select'), choice = mount(select);
    var apply = dialog.querySelector('#joinApply'), cancel = dialog.querySelector('#joinCancel');
    var warning = dialog.querySelector('#joinWarning');
    function refresh() {
      var removing = clears(draft.joinMode, select.value);
      dialog.querySelector('#joinHint').textContent = manifest?.entryHints?.[select.value] || hint(select.value);
      warning.textContent = removing ? '這會清空現有隊伍登記，個人角色會保留。' : '';
      apply.textContent = removing ? '確認清空並套用' : '套用設定';
      apply.disabled = draft.joinMode === select.value || saving;
      cancel.disabled = saving;
      choice.setDisabled(saving);
    }
    function sync(night) {
      button.hidden = !modes || night.active !== game;
      if (button.hidden) {
        dialog.close();
        return;
      }
      button.querySelector('b').textContent = manifest?.entryLabels?.[night.joinMode] || labels[night.joinMode];
      if (dialog.open && !saving && night.revision !== draft.revision) {
        draft = night;
        choice.reset(modes, draft.joinMode, manifest);
        refresh();
        warning.textContent = '活動設定已變更，請重新選擇。';
      }
    }
    button.hidden = true;
    GameNight.onChange(sync);
    GameNight.registry().then(function (data) {
      var current = data.games.find(function (g) { return g.id === game; });
      if (!current || !current.joinModes.includes('none') || current.joinModes.length < 2) return;
      manifest = current;
      modes = current.joinModes;
      if (GameNight.current) sync(GameNight.current);
    }).catch(function () { /* General settings remain available. */ });
    button.addEventListener('click', function () {
      draft = GameNight.current;
      if (!modes || !draft || draft.active !== game || saving) return;
      choice.reset(modes, draft.joinMode, manifest);
      refresh();
      dialog.showModal();
    });
    select.addEventListener('change', refresh);
    cancel.onclick = function () { dialog.close(); };
    dialog.oncancel = function (e) { if (saving) e.preventDefault(); };
    apply.onclick = async function () {
      if (saving || !dialog.open || draft.active !== game || draft.joinMode === select.value) return;
      saving = true;
      refresh();
      try {
        await WWYF.platformAdmin('POST', 'night', { joinMode: select.value, expectedRevision: draft.revision });
        dialog.close();
      } catch (err) {
        if (err.status === 401) { dialog.close(); onExpired(); return; }
        if (err.code === 'stale_night') await GameNight.refresh().catch(function () {});
        saving = false;
        refresh();
        if (GameNight.current.revision !== draft.revision) sync(GameNight.current);
        else warning.textContent = err.message || '未能儲存，請再試。';
      } finally { saving = false; }
    };
  }
  window.HostJoin = { mount: mount, shortcut: shortcut, labels: labels, clears: clears, hint: hint };
})();
