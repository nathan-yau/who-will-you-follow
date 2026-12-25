/* The same number form runs in the group console and on the offline projector. */
(function () {
  'use strict';
  function mount(root, round, apply) {
    root.innerHTML = `<form class="gift-settings" autocomplete="off">
      <fieldset>
        <legend>號碼範圍</legend>
        <div class="gift-bounds">
          <label>起始號碼<input type="number" inputmode="numeric" name="start" min="1" max="9999" required></label>
          <label>結束號碼<input type="number" inputmode="numeric" name="end" min="1" max="9999" required></label>
        </div>
        <small>可用 1 至 9999，範圍最多包括 1000 個號碼。</small>
        <label>排除號碼（選填）<input type="text" name="exclude" placeholder="例如 4, 8-10" spellcheck="false"></label>
        <small>用逗號或空格分隔。未派出的號碼可以直接排除。</small>
      </fieldset>
      <p role="status"></p>
      <button type="submit">套用號碼設定</button>
    </form>`;
    const form = root.querySelector('form');
    const fields = form.querySelector('fieldset');
    const submit = form.querySelector('[type=submit]');
    const message = form.querySelector('[role=status]');
    const {start,end,exclude} = form.elements;
    let current, saving = false, dirty = false;

    function lock() {
      fields.disabled = submit.disabled = saving || current.history.length > 0;
    }
    function report(note, error = false) {
      message.textContent = note;
      message.classList.toggle('gift-error', error);
    }
    function config() {
      return {type:'configure', start:start.valueAsNumber, end:end.valueAsNumber, exclude:exclude.value};
    }
    function preview() {
      try {
        const next = GiftRules.step(current, config());
        report('可抽 ' + GiftRules.remaining(next).length + ' 個號碼');
      } catch (error) { report(error.message, true); }
    }
    function sync(next) {
      if (current?.revision === next.revision) return;
      const changed = dirty && !saving;
      current = next;
      dirty = false;
      start.value = next.start;
      end.value = next.end;
      exclude.value = next.exclude.join(', ');
      lock();
      if (next.history.length) report('本輪已經開始。重新開局後才可以更改號碼。');
      else if (changed) report('另一位主持人更改了設定，已載入最新號碼。', true);
      else preview();
    }
    form.oninput = () => {
      dirty = true;
      preview();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      try {
        const action = config();
        const preview = GiftRules.step(current, action);
        saving = true;
        lock();
        const updated = await apply(action);
        sync(updated || preview);
        dirty = false;
        report('已儲存，可抽 ' + GiftRules.remaining(current).length + ' 個號碼。');
      } catch (error) {
        report(error.message, true);
      } finally {
        saving = false;
        lock();
      }
    };
    sync(round);
    return {sync, get dirty() { return dirty; }};
  }
  window.GiftSettings = {mount};
})();
