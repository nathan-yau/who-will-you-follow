/* No API, storage permissions, downloads or network are required.
   Keep progress for reentry on this projector. Save only the editable bank. */
(function () {
  'use strict';
  const R = window.MajorityRules, show = window.MajorityShow;
  const key = window.GameGroup ? GameGroup.key('majority.bank.v1') : 'majority.bank.v1';
  let round = R.lobby(), bank = { revision: 0, questions: R.defaults };
  try {
    const stored = localStorage.getItem(key);
    if (stored) bank.questions = R.validate(JSON.parse(stored));
  } catch (_) { /* Storage can be blocked for file: URLs. */ }

  function mount(root, {home}) {
    root.innerHTML = `<div class="mj-projector">
      <div class="mj-stage" aria-live="polite"></div>
      <nav class="mj-bar" aria-label="大多數決操作"></nav>
      <div class="mj-dialog" hidden>
        <div class="mj-dialog-card" role="dialog" aria-modal="true" aria-label="編輯題庫">
          <header><strong>大多數決 · 題庫</strong><button type="button">返回遊戲</button></header>
          <p>選擇題號修改中英文題目，儲存後下一局生效。離線版只在這部投影電腦使用。</p>
          <div class="mj-bank"></div>
        </div>
      </div>
    </div>`;
    const container = root.querySelector('.mj-projector'), stage = container.querySelector('.mj-stage');
    const bar = container.querySelector('.mj-bar'), dialog = container.querySelector('.mj-dialog');
    const close = dialog.querySelector('button');
    let current, hide, cancel;
    const editor = window.MajorityEditor(dialog.querySelector('.mj-bank'), questions => {
      bank = { questions, revision: bank.revision + 1 };
      try { localStorage.setItem(key, JSON.stringify(questions)); }
      catch (_) { alert('這個瀏覽器未能儲存離線題庫。新題庫只會保留至關閉分頁。'); }
      return bank;
    });
    editor.sync(bank);

    function wake() {
      container.classList.remove('mj-away');
      clearTimeout(hide);
      if (dialog.hidden) hide = setTimeout(() => container.classList.add('mj-away'), 3000);
    }
    function render() {
      cancel?.();
      cancel = show.watch(R.project(round, bank, performance.now()), draw);
    }
    function draw(frame) {
      if (current?.phase === 'countdown' && frame.phase === 'locked') wake();
      current = frame;
      show.render(stage, current);
      const options = [['home','選單','M'],['edit','題庫','E'],...show.controls(current),['full','全螢幕','F']];
      bar.innerHTML = options.map(([op,title,key]) =>
        `<button type="button" data-code="${op}">${title}<kbd>${key}</kbd></button>`).join('');
    }
    function edit(open) {
      if (!open && editor.dirty && !confirm('放棄未儲存的題目？')) return;
      if (!open && editor.dirty) dialog.querySelector('[data-op="cancel"]').click();
      dialog.hidden = !open;
      bar.hidden = open;
      if (open) close.focus();
      else render();
      wake();
    }
    function execute(op) {
      if (op === 'home') { home(); return; }
      if (op === 'edit') { edit(true); return; }
      if (op === 'full') {
        const task = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
        if (task) task.catch(() => {});
        return;
      }
      if (!show.controls(current).some(([code]) => code === op)) return;
      if (op === 'reset' && !confirm('重新開始？本局結果會清除，題庫保留。')) return;
      round = R.step(round, bank, show.command(op), performance.now());
      render();
    }
    function keydown(e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return;
      if (!dialog.hidden) {
        if (e.key === 'Escape') { e.preventDefault(); edit(false); }
        e.stopPropagation();
        return;
      }
      const op = ({m:'home',e:'edit',f:'full'})[e.key.toLowerCase()] || show.shortcut(e, current);
      if (op) { e.preventDefault(); e.stopPropagation(); execute(op); }
      else wake();
    }
    close.onclick = () => edit(false);
    bar.onclick = e => {
      const b = e.target.closest('[data-code]');
      if (b) { wake(); execute(b.dataset.code); }
    };
    container.onpointerdown = container.onpointermove = wake;
    bar.onfocusin = wake;
    document.addEventListener('keydown', keydown, true);
    render(); wake();
    return () => {
      clearTimeout(hide);
      cancel?.();
      document.removeEventListener('keydown', keydown, true);
      root.replaceChildren();
    };
  }
  window.MajorityOffline = { mount };
})();
